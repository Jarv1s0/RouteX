#[cfg(target_os = "windows")]
use crate::desktop::common::apply_background_command;
use crate::desktop::common::emit_ipc_event;
use crate::desktop::config_store::{read_app_config_store, read_controlled_config_store, set_core_mode};
use crate::desktop::core_process::{restart_core_process, stop_core_process};
use crate::desktop::dns::recover_dns;
use crate::desktop::foundation::{default_delay_test_url, default_pac_script, default_sysproxy_bypass, external_http_client, json_array_strings};
use crate::desktop::models::{CoreState, NetworkDetectionHandle, PacServerHandle, SsidCheckHandle};
use crate::desktop::monitors::{stop_core_events_monitor, stop_network_health_monitor};
use crate::desktop::profiles::{current_runtime_value, stop_profile_updater, with_storage_mutation};
use crate::desktop::service_client::{run_service_command, service_command_args, service_core_status_info};
use crate::desktop::service_config::{build_sysproxy_signature, read_mixed_port, read_only_active_device, read_sysproxy_value};
use crate::desktop::shell_tray_menu::refresh_native_tray_menu;
use crate::desktop::shell_window::stop_lightweight_mode;
use super::*;

fn pac_wake_addr(local_addr: std::net::SocketAddr) -> std::net::SocketAddr {
    match local_addr {
        std::net::SocketAddr::V4(addr) if addr.ip().is_unspecified() => {
            std::net::SocketAddr::from((std::net::Ipv4Addr::LOCALHOST, addr.port()))
        }
        std::net::SocketAddr::V6(addr) if addr.ip().is_unspecified() => {
            std::net::SocketAddr::from((std::net::Ipv6Addr::LOCALHOST, addr.port()))
        }
        other => other,
    }
}

fn spawn_pac_server_on_listener(
    listener: TcpListener,
    script: String,
) -> Result<PacServerHandle, String> {
    let local_addr = listener.local_addr().map_err(|e| e.to_string())?;
    let wake_addr = pac_wake_addr(local_addr);
    let shutdown = Arc::new(AtomicBool::new(false));
    let shutdown_flag = shutdown.clone();

    let thread = thread::spawn(move || loop {
        if shutdown_flag.load(AtomicOrdering::SeqCst) {
            break;
        }

        match listener.accept() {
            Ok((mut stream, _)) => {
                if shutdown_flag.load(AtomicOrdering::SeqCst) {
                    break;
                }
                let _ = serve_pac_connection(&mut stream, &script);
            }
            Err(error) if error.kind() == std::io::ErrorKind::Interrupted => continue,
            Err(_) => break,
        }
    });

    Ok(PacServerHandle {
        shutdown,
        wake_addr,
        thread: Some(thread),
    })
}

fn stop_pac_server_handle(mut handle: PacServerHandle) {
    handle.shutdown.store(true, AtomicOrdering::SeqCst);
    let _ = std::net::TcpStream::connect_timeout(&handle.wake_addr, Duration::from_millis(200));
    if let Some(thread) = handle.thread.take() {
        let _ = thread.join();
    }
}

pub(crate) fn stop_pac_server(state: &State<'_, CoreState>) -> Result<(), String> {
    let handle = state.pac_server.lock().map_err(|e| e.to_string())?.take();
    if let Some(handle) = handle {
        stop_pac_server_handle(handle);
    }
    Ok(())
}

pub(crate) fn serve_pac_connection(
    stream: &mut std::net::TcpStream,
    script: &str,
) -> Result<(), std::io::Error> {
    let _ = stream.set_read_timeout(Some(Duration::from_millis(300)));
    let _ = stream.set_write_timeout(Some(Duration::from_secs(1)));
    let mut buffer = [0_u8; 1024];
    let _ = stream.read(&mut buffer);

    let body = script.as_bytes();
    let response = format!(
        "HTTP/1.1 200 OK\r\nContent-Type: application/x-ns-proxy-autoconfig\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
        body.len()
    );
    stream.write_all(response.as_bytes())?;
    stream.write_all(body)?;
    stream.flush()?;
    Ok(())
}

pub(crate) fn start_pac_server(
    app: &tauri::AppHandle,
    state: &State<'_, CoreState>,
) -> Result<Option<(String, u16)>, String> {
    stop_pac_server(state)?;

    let sysproxy = read_sysproxy_value(app)?;
    let mode = sysproxy
        .get("mode")
        .and_then(Value::as_str)
        .unwrap_or("manual");
    if mode != "auto" {
        return Ok(None);
    }

    let host = sysproxy
        .get("host")
        .and_then(Value::as_str)
        .unwrap_or("127.0.0.1")
        .to_string();
    let mixed_port = read_mixed_port(app)?;
    let script = sysproxy
        .get("pacScript")
        .and_then(Value::as_str)
        .unwrap_or_else(|| default_pac_script())
        .replace("%mixed-port%", &mixed_port.to_string());

    let listener = TcpListener::bind(format!("{host}:0"))
        .map_err(|e| format!("PAC server bind failed: {e}"))?;
    let port = listener.local_addr().map_err(|e| e.to_string())?.port();
    let handle = spawn_pac_server_on_listener(listener, script)?;

    let mut pac_server = state.pac_server.lock().map_err(|e| e.to_string())?;
    *pac_server = Some(handle);
    Ok(Some((host, port)))
}

pub(crate) fn set_sys_proxy(
    app: &tauri::AppHandle,
    state: &State<'_, CoreState>,
    only_active_device: bool,
) -> Result<(), String> {
    let sysproxy = read_sysproxy_value(app)?;
    let mode = sysproxy
        .get("mode")
        .and_then(Value::as_str)
        .unwrap_or("manual");
    let host = sysproxy
        .get("host")
        .and_then(Value::as_str)
        .unwrap_or("127.0.0.1");
    match mode {
        "auto" => {
            let (pac_host, pac_port) = start_pac_server(app, state)?
                .ok_or_else(|| "PAC server did not start".to_string())?;
            run_service_command(
                app,
                &service_command_args(
                    only_active_device,
                    "pac",
                    vec![
                        String::from("--url"),
                        format!("http://{pac_host}:{pac_port}/pac"),
                    ],
                ),
            )
        }
        _ => {
            let mixed_port = read_mixed_port(app)?;
            if mixed_port == 0 {
                return Ok(());
            }

            let bypass = {
                let values = json_array_strings(sysproxy.get("bypass"));
                if values.is_empty() {
                    default_sysproxy_bypass()
                } else {
                    values
                }
            };
            let bypass_separator = if cfg!(target_os = "windows") {
                ";"
            } else {
                ","
            };
            run_service_command(
                app,
                &service_command_args(
                    only_active_device,
                    "proxy",
                    vec![
                        String::from("--server"),
                        format!("{host}:{mixed_port}"),
                        String::from("--bypass"),
                        bypass.join(bypass_separator),
                    ],
                ),
            )
        }
    }
}

pub(crate) fn disable_sys_proxy(
    app: &tauri::AppHandle,
    state: &State<'_, CoreState>,
    only_active_device: bool,
) -> Result<(), String> {
    stop_pac_server(state)?;
    run_service_command(
        app,
        &service_command_args(only_active_device, "disable", Vec::new()),
    )
}

pub(crate) fn trigger_sys_proxy(
    app: &tauri::AppHandle,
    state: &State<'_, CoreState>,
    enable: bool,
    only_active_device: bool,
) -> Result<(), String> {
    let signature = build_sysproxy_signature(app, enable, only_active_device)?;
    apply_sysproxy_signature(&state.last_sysproxy_signature, signature, || {
        if enable {
            set_sys_proxy(app, state, only_active_device)
        } else {
            disable_sys_proxy(app, state, only_active_device)
        }
    })
}

pub(crate) fn apply_sysproxy_signature(
    cache: &Mutex<Option<String>>,
    signature: String,
    apply: impl FnOnce() -> Result<(), String>,
) -> Result<(), String> {
    let mut last_signature = cache.lock().map_err(|e| e.to_string())?;
    if last_signature.as_deref() == Some(signature.as_str()) {
        return Ok(());
    }
    // A failed command may already have changed PAC or system state.
    *last_signature = None;
    apply()?;
    *last_signature = Some(signature);
    Ok(())
}

pub(crate) fn runtime_tun_device(config: &Value) -> Option<String> {
    config
        .get("tun")
        .and_then(Value::as_object)
        .and_then(|tun| tun.get("device"))
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|device| !device.is_empty())
        .map(str::to_string)
}

pub(crate) fn configured_tun_device_for_cleanup(
    app: &tauri::AppHandle,
    runtime_config: &Value,
) -> Option<String> {
    runtime_tun_device(runtime_config)
        .or_else(|| {
            read_controlled_config_store(app)
                .ok()
                .and_then(|config| runtime_tun_device(&config))
        })
        .or_else(|| {
            if cfg!(target_os = "macos") {
                None
            } else {
                Some("mihomo".to_string())
            }
        })
}

pub(crate) fn runtime_fake_ip_ranges_for_cleanup(runtime_config: &Value) -> Vec<String> {
    let mut ranges = Vec::new();
    if let Some(range) = runtime_config
        .get("dns")
        .and_then(Value::as_object)
        .and_then(|dns| dns.get("fake-ip-range"))
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|range| !range.is_empty())
    {
        ranges.push(range.to_string());
    }

    if ranges.is_empty() {
        ranges.push("198.18.0.0/15".to_string());
    }
    ranges
}

#[cfg(target_os = "windows")]
pub(crate) fn cleanup_stale_tun_artifacts(
    app: &tauri::AppHandle,
    runtime_config: &Value,
) -> Result<(), String> {
    let Some(device) = configured_tun_device_for_cleanup(app, runtime_config) else {
        return Ok(());
    };
    if device.eq_ignore_ascii_case("localhost") || device.eq_ignore_ascii_case("loopback") {
        return Ok(());
    }
    let fake_ip_ranges = runtime_fake_ip_ranges_for_cleanup(runtime_config);

    run_service_command(
        app,
        &[
            "--device".to_string(),
            device,
            "sys".to_string(),
            "tun-cleanup".to_string(),
            "--fake-ip-ranges".to_string(),
            fake_ip_ranges.join(","),
        ],
    )
}

#[cfg(not(target_os = "windows"))]
pub(crate) fn cleanup_stale_tun_artifacts(
    _app: &tauri::AppHandle,
    _runtime_config: &Value,
) -> Result<(), String> {
    Ok(())
}

pub(crate) fn is_core_running(
    app: &tauri::AppHandle,
    state: &State<'_, CoreState>,
) -> Result<bool, String> {
    let _restart_guard = state.restart_lock.lock().map_err(|e| e.to_string())?;
    let service_managed = {
        let mut runtime = state.runtime.lock().map_err(|e| e.to_string())?;
        if let Some(child) = runtime.child.as_mut() {
            let is_running = child.try_wait().map_err(|e| e.to_string())?.is_none();
            if !is_running {
                runtime.child = None;
            }
            return Ok(is_running);
        }
        runtime.service_managed
    };

    if !service_managed {
        return Ok(false);
    }

    match service_core_status_info(app) {
        Ok(Some(_)) => Ok(true),
        Ok(None) => {
            if let Ok(mut runtime) = state.runtime.lock() {
                runtime.service_managed = false;
            }
            Ok(false)
        }
        Err(error) => Err(error),
    }
}

pub(crate) fn has_network_connectivity() -> bool {
    external_http_client()
        .and_then(|client| {
            client
                .get(default_delay_test_url())
                .timeout(Duration::from_secs(2))
                .send()
                .map_err(|e| e.to_string())
        })
        .map(|response| response.status().is_success() || response.status().as_u16() == 204)
        .unwrap_or(false)
}

pub(crate) fn has_up_network_interface(excluded_keywords: &[String]) -> bool {
    let Ok(addrs) = get_if_addrs::get_if_addrs() else {
        return true;
    };

    let excluded = excluded_keywords
        .iter()
        .map(|value| value.to_ascii_lowercase())
        .collect::<Vec<_>>();

    addrs.into_iter().any(|iface| {
        let name_lower = iface.name.to_ascii_lowercase();

        if excluded
            .iter()
            .any(|keyword| !keyword.is_empty() && name_lower.contains(keyword))
        {
            return false;
        }

        let ip = match iface.addr {
            get_if_addrs::IfAddr::V4(v4) => std::net::IpAddr::V4(v4.ip),
            get_if_addrs::IfAddr::V6(v6) => std::net::IpAddr::V6(v6.ip),
        };

        if ip.is_loopback() {
            return false;
        }

        match ip {
            std::net::IpAddr::V4(ipv4) => !ipv4.is_link_local(),
            std::net::IpAddr::V6(ipv6) => (ipv6.segments()[0] & 0xffc0) != 0xfe80,
        }
    })
}

pub(crate) fn read_pause_ssids(app: &tauri::AppHandle) -> Result<Vec<String>, String> {
    Ok(json_array_strings(
        read_app_config_store(app)?.get("pauseSSID"),
    ))
}

pub(crate) fn current_ssid() -> Option<String> {
    #[cfg(target_os = "windows")]
    {
        let mut command = Command::new("netsh");
        apply_background_command(&mut command);
        let output = command.args(["wlan", "show", "interfaces"]).output().ok()?;
        let stdout = String::from_utf8_lossy(&output.stdout);
        for line in stdout.lines().map(str::trim) {
            if line.starts_with("SSID") && !line.starts_with("BSSID") {
                return line
                    .split_once(':')
                    .map(|(_, value)| value.trim().to_string())
                    .filter(|value| !value.is_empty());
            }
        }
        return None;
    }

    #[cfg(target_os = "linux")]
    {
        let output = Command::new("sh")
            .args(["-c", "iwgetid -r 2>/dev/null"])
            .output()
            .ok()?;
        let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
        return if stdout.is_empty() {
            None
        } else {
            Some(stdout)
        };
    }

    #[cfg(target_os = "macos")]
    {
        let output = Command::new(
            "/System/Library/PrivateFrameworks/Apple80211.framework/Versions/Current/Resources/airport",
        )
        .arg("-I")
        .output()
        .ok()?;
        let stdout = String::from_utf8_lossy(&output.stdout);
        for line in stdout.lines().map(str::trim) {
            if line.starts_with("SSID") {
                return line
                    .split_once(':')
                    .map(|(_, value)| value.trim().to_string())
                    .filter(|value| !value.is_empty());
            }
        }
        return None;
    }

    #[allow(unreachable_code)]
    None
}

pub(crate) fn apply_ssid_mode(
    app: &tauri::AppHandle,
    state: &State<'_, CoreState>,
    ssid: Option<&str>,
) -> Result<(), String> {
    with_storage_mutation(app, state, false, || {
        let pause_ssids = read_pause_ssids(app)?;
        if pause_ssids.is_empty() {
            return Ok(());
        }

        let next_mode = if ssid
            .map(|value| pause_ssids.iter().any(|item| item == value))
            .unwrap_or(false)
        {
            "direct"
        } else {
            "rule"
        };

        let current_mode = read_controlled_config_store(app)?
            .get("mode")
            .and_then(Value::as_str)
            .unwrap_or("rule")
            .to_string();
        if current_mode == next_mode {
            return Ok(());
        }

        set_core_mode(app, state, next_mode)?;
        let _ = refresh_native_tray_menu(app);
        Ok(())
    })
}

pub(crate) fn stop_ssid_check(app: &tauri::AppHandle) -> Result<(), String> {
    if let Some(handle) = app
        .state::<CoreState>()
        .ssid_check
        .lock()
        .map_err(|e| e.to_string())?
        .take()
    {
        let _ = handle.shutdown.send(());
    }
    Ok(())
}

pub(crate) fn refresh_ssid_check(app: &tauri::AppHandle) -> Result<(), String> {
    stop_ssid_check(app)?;

    if read_pause_ssids(app)?.is_empty() {
        return Ok(());
    }

    let (shutdown_tx, shutdown_rx) = mpsc::channel();
    {
        let state = app.state::<CoreState>();
        let mut handle = state.ssid_check.lock().map_err(|e| e.to_string())?;
        *handle = Some(SsidCheckHandle {
            shutdown: shutdown_tx,
        });
    }

    let app_handle = app.clone();
    thread::spawn(move || {
        let state = app_handle.state::<CoreState>();
        let mut last_ssid: Option<String> = None;

        loop {
            let current = current_ssid();
            if current != last_ssid {
                let _ = apply_ssid_mode(&app_handle, &state, current.as_deref());
                last_ssid = current;
            }

            if shutdown_rx.recv_timeout(Duration::from_secs(30)).is_ok() {
                break;
            }
        }
    });

    Ok(())
}

pub(crate) fn stop_network_detection(state: &State<'_, CoreState>) -> Result<(), String> {
    let handle = state
        .network_detection
        .lock()
        .map_err(|e| e.to_string())?
        .take();
    if let Some(handle) = handle {
        let _ = handle.shutdown.send(());
    }
    let mut network_down_handled = state
        .network_down_handled
        .lock()
        .map_err(|e| e.to_string())?;
    *network_down_handled = false;
    Ok(())
}

pub(crate) fn should_stop_network_detection(
    state: &CoreState,
    shutdown_rx: &mpsc::Receiver<()>,
) -> bool {
    state.shutdown_started.load(AtomicOrdering::SeqCst)
        || !matches!(shutdown_rx.try_recv(), Err(mpsc::TryRecvError::Empty))
}

pub(crate) fn start_network_detection(
    app: &tauri::AppHandle,
    state: &State<'_, CoreState>,
) -> Result<(), String> {
    stop_network_detection(state)?;

    let app_config = read_app_config_store(app)?;
    let only_active_device = app_config
        .get("onlyActiveDevice")
        .and_then(Value::as_bool)
        .unwrap_or(false);
    let mut excluded = json_array_strings(app_config.get("networkDetectionBypass"));
    let interval_secs = app_config
        .get("networkDetectionInterval")
        .and_then(Value::as_u64)
        .unwrap_or(10)
        .max(1);
    let sysproxy_enabled = app_config
        .get("sysProxy")
        .and_then(Value::as_object)
        .and_then(|value| value.get("enable"))
        .and_then(Value::as_bool)
        .unwrap_or(false);
    let tun_device = read_controlled_config_store(app)?
        .get("tun")
        .and_then(Value::as_object)
        .and_then(|value| value.get("device"))
        .and_then(Value::as_str)
        .map(str::to_string)
        .or_else(|| {
            if cfg!(target_os = "macos") {
                None
            } else {
                Some("mihomo".to_string())
            }
        });
    for item in [
        tun_device,
        Some("lo".to_string()),
        Some("docker0".to_string()),
        Some("utun".to_string()),
    ]
    .into_iter()
    .flatten()
    {
        excluded.push(item);
    }

    let (shutdown_tx, shutdown_rx) = mpsc::channel();
    let app_handle = app.clone();
    thread::spawn(move || loop {
        if !matches!(
            shutdown_rx.recv_timeout(Duration::from_secs(interval_secs)),
            Err(mpsc::RecvTimeoutError::Timeout)
        ) {
            break;
        }

        let state = app_handle.state::<CoreState>();
        if should_stop_network_detection(&state, &shutdown_rx) {
            break;
        }

        let is_online = has_up_network_interface(&excluded) && has_network_connectivity();
        if should_stop_network_detection(&state, &shutdown_rx) {
            break;
        }

        // 仅在读取或更新状态位时短暂持锁，避免跨慢速启停核操作阻塞退出路径
        let was_down_handled = match state.network_down_handled.lock() {
            Ok(value) => *value,
            Err(_) => break,
        };

        if is_online {
            if was_down_handled {
                match is_core_running(&app_handle, &state) {
                    Ok(false) => {
                        if should_stop_network_detection(&state, &shutdown_rx) {
                            break;
                        }
                        let runtime_config = current_runtime_value(&app_handle, &state).ok();
                        if let Ok(value) =
                            restart_core_process(&app_handle, &state, runtime_config.as_ref())
                        {
                            if should_stop_network_detection(&state, &shutdown_rx) {
                                break;
                            }
                            emit_ipc_event(&app_handle, "core-started", value);
                            emit_ipc_event(&app_handle, "groupsUpdated", Value::Null);
                            emit_ipc_event(&app_handle, "rulesUpdated", Value::Null);
                            if sysproxy_enabled {
                                let _ = trigger_sys_proxy(
                                    &app_handle,
                                    &state,
                                    true,
                                    only_active_device,
                                );
                            }
                            if let Ok(mut guard) = state.network_down_handled.lock() {
                                if !state.shutdown_started.load(AtomicOrdering::SeqCst) {
                                    *guard = false;
                                }
                            }
                        }
                    }
                    Ok(true) => {
                        if let Ok(mut guard) = state.network_down_handled.lock() {
                            if !state.shutdown_started.load(AtomicOrdering::SeqCst) {
                                *guard = false;
                            }
                        }
                    }
                    Err(error) => {
                        eprintln!("[desktop.network] 无法确认内核运行状态，将重试: {error}");
                    }
                }
            }
            continue;
        }

        if !was_down_handled {
            if should_stop_network_detection(&state, &shutdown_rx) {
                break;
            }
            if sysproxy_enabled {
                let _ = trigger_sys_proxy(&app_handle, &state, false, only_active_device);
            }
            let _ = recover_dns(&app_handle);
            let _ = stop_core_process(&app_handle, &state);
            if should_stop_network_detection(&state, &shutdown_rx) {
                break;
            }
            if let Ok(mut guard) = state.network_down_handled.lock() {
                if !state.shutdown_started.load(AtomicOrdering::SeqCst) {
                    *guard = true;
                }
            }
        }
    });

    let mut handle = state.network_detection.lock().map_err(|e| e.to_string())?;
    *handle = Some(NetworkDetectionHandle {
        shutdown: shutdown_tx,
    });
    Ok(())
}

fn stop_background_monitors(app: &tauri::AppHandle, state: &State<'_, CoreState>) {
    let _ = stop_profile_updater(state);
    let _ = stop_network_detection(state);
    let _ = stop_network_health_monitor(state);
    let _ = stop_ssid_check(app);
    let _ = stop_lightweight_mode(app);
}

pub(crate) fn shutdown_runtime(app: &tauri::AppHandle, state: &State<'_, CoreState>) {
    stop_background_monitors(app, state);
    let only_active_device = read_only_active_device(app).unwrap_or(false);
    let _ = trigger_sys_proxy(app, state, false, only_active_device);
    let _ = stop_pac_server(state);
    let _ = recover_dns(app);
    let _ = stop_core_process(app, state);
}

pub(crate) fn shutdown_runtime_once(app: &tauri::AppHandle) {
    let state = app.state::<CoreState>();
    if state
        .shutdown_started
        .compare_exchange(false, true, AtomicOrdering::SeqCst, AtomicOrdering::SeqCst)
        .is_err()
    {
        return;
    }

    if state.preserve_core_on_exit.load(AtomicOrdering::SeqCst) {
        let _ = stop_core_events_monitor(&state);
        stop_background_monitors(app, &state);
        let _ = stop_pac_server(&state);
        return;
    }

    shutdown_runtime(app, &state);
}

pub(crate) fn install_process_signal_handlers(app: &tauri::AppHandle) -> Result<(), String> {
    let app_handle = app.clone();
    ctrlc::set_handler(move || {
        shutdown_runtime_once(&app_handle);
        std::process::exit(0);
    })
    .map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pac_wake_addr_maps_unspecified_addresses_to_loopback() {
        let v4 = pac_wake_addr("0.0.0.0:17890".parse().unwrap());
        assert_eq!(v4, "127.0.0.1:17890".parse().unwrap());

        let v6 = pac_wake_addr("[::]:17891".parse().unwrap());
        assert_eq!(v6, "[::1]:17891".parse().unwrap());

        let specific = pac_wake_addr("127.0.0.1:17892".parse().unwrap());
        assert_eq!(specific, "127.0.0.1:17892".parse().unwrap());
    }

    #[test]
    fn blocking_pac_server_serves_script_and_stops_promptly() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = listener.local_addr().unwrap();
        let script = "function FindProxyForURL() { return 'DIRECT'; }".to_string();
        let handle = spawn_pac_server_on_listener(listener, script.clone()).unwrap();

        let mut stream = std::net::TcpStream::connect(addr).unwrap();
        stream
            .write_all(b"GET /pac HTTP/1.1\r\nHost: localhost\r\n\r\n")
            .unwrap();
        let mut response = String::new();
        stream.read_to_string(&mut response).unwrap();
        assert!(response.starts_with("HTTP/1.1 200 OK\r\n"));
        assert!(response.ends_with(&script));

        let started = Instant::now();
        stop_pac_server_handle(handle);
        assert!(started.elapsed() < Duration::from_secs(1));
    }
}
