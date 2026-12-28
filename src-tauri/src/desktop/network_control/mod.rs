mod monitor;
mod pac;
mod sysproxy;

pub(crate) use monitor::{
    is_core_running, refresh_ssid_check, start_network_detection, stop_network_detection,
};
#[cfg(test)]
pub(crate) use monitor::should_stop_network_detection;
use monitor::stop_ssid_check;
use pac::stop_pac_server;
#[cfg(test)]
pub(crate) use sysproxy::apply_sysproxy_signature;
pub(crate) use sysproxy::{cleanup_stale_tun_artifacts, trigger_sys_proxy};

use crate::desktop::core_process::stop_core_process;
use crate::desktop::dns::recover_dns;
use crate::desktop::models::CoreState;
use crate::desktop::monitors::{stop_core_events_monitor, stop_network_health_monitor};
use crate::desktop::profiles::stop_profile_updater;
use crate::desktop::webdav::stop_webdav_auto_backup;
use crate::desktop::service::config::read_only_active_device;
use crate::desktop::shell::window::stop_lightweight_mode;
use crate::desktop::*;

fn stop_background_monitors(app: &tauri::AppHandle, state: &State<'_, CoreState>) {
    let _ = stop_profile_updater(state);
    let _ = stop_webdav_auto_backup(state);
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

pub(crate) fn get_interfaces_value() -> Value {
    use std::net::IpAddr;

    let mut interfaces = serde_json::Map::new();

    let Ok(addrs) = get_if_addrs::get_if_addrs() else {
        return Value::Object(interfaces);
    };

    for iface in addrs {
        let name = iface.name;
        let (ip, family) = match iface.addr {
            get_if_addrs::IfAddr::V4(v4) => (IpAddr::V4(v4.ip), "IPv4"),
            get_if_addrs::IfAddr::V6(v6) => (IpAddr::V6(v6.ip), "IPv6"),
        };

        if ip.is_loopback() {
            continue;
        }

        // Filter out link-local and APIPA (169.254.* and fe80::*)
        match ip {
            IpAddr::V4(ipv4) => {
                if ipv4.is_link_local() {
                    continue;
                }
            }
            IpAddr::V6(ipv6) => {
                if (ipv6.segments()[0] & 0xffc0) == 0xfe80 {
                    continue;
                }
            }
        }

        let address = ip.to_string();

        let entry = interfaces
            .entry(name)
            .or_insert_with(|| Value::Array(Vec::new()));

        if let Some(items) = entry.as_array_mut() {
            items.push(json!({
                "address": address,
                "family": family,
                "internal": false,
                "cidr": Value::Null,
                "mac": Value::Null,
                "netmask": Value::Null,
            }));
        }
    }

    Value::Object(interfaces)
}
