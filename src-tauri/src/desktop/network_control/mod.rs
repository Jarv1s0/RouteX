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
