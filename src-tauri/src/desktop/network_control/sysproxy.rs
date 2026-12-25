use super::pac::{start_pac_server, stop_pac_server};
use crate::desktop::config_store::read_controlled_config_store;
use crate::desktop::foundation::{default_sysproxy_bypass, json_array_strings};
use crate::desktop::models::CoreState;
use crate::desktop::service::client::{run_service_command, service_command_args};
use crate::desktop::service::config::{
    build_sysproxy_signature, read_mixed_port, read_sysproxy_value,
};
use crate::desktop::*;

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
