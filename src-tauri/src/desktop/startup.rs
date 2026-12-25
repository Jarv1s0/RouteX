use crate::desktop::config_store::read_app_config_store;
use crate::desktop::constants::ROUTEX_STARTUP_ARG;
use crate::desktop::geodata::preflight_geo_data_for_restart;
use crate::desktop::models::CoreState;
use crate::desktop::network_control::{refresh_ssid_check, start_network_detection, trigger_sys_proxy};
use crate::desktop::profiles::restart_core_and_emit;
use crate::desktop::shell::surfaces::sync_shell_surfaces;
use crate::desktop::shell::window::hide_main_window;
use super::*;

pub(crate) struct StartupAlignmentConfig {
    pub(crate) sysproxy_enabled: bool,
    pub(crate) only_active_device: bool,
    pub(crate) network_detection: bool,
}

pub(crate) fn read_startup_alignment_config(
    app: &tauri::AppHandle,
) -> Result<StartupAlignmentConfig, String> {
    let config = read_app_config_store(app)?;
    let silent_start = config
        .get("silentStart")
        .and_then(Value::as_bool)
        .unwrap_or(false);
    let startup_launch = std::env::args().any(|arg| arg.eq_ignore_ascii_case(ROUTEX_STARTUP_ARG));
    #[cfg(target_os = "macos")]
    {
        let use_dock_icon = config
            .get("useDockIcon")
            .and_then(Value::as_bool)
            .unwrap_or(true);
        let _ = app.set_dock_visibility(use_dock_icon);
    }
    let sysproxy_enabled = config
        .get("sysProxy")
        .and_then(Value::as_object)
        .and_then(|value| value.get("enable"))
        .and_then(Value::as_bool)
        .unwrap_or(false);
    let only_active_device = config
        .get("onlyActiveDevice")
        .and_then(Value::as_bool)
        .unwrap_or(false);
    let network_detection = config
        .get("networkDetection")
        .and_then(Value::as_bool)
        .unwrap_or(false);
    sync_shell_surfaces(app)?;

    if silent_start && startup_launch {
        let _ = hide_main_window(app, true);
    }

    Ok(StartupAlignmentConfig {
        sysproxy_enabled,
        only_active_device,
        network_detection,
    })
}

pub(crate) fn should_show_main_window_after_renderer_ready(
    app: &tauri::AppHandle,
) -> Result<bool, String> {
    let config = read_app_config_store(app)?;
    let silent_start = config
        .get("silentStart")
        .and_then(Value::as_bool)
        .unwrap_or(false);
    let startup_launch = std::env::args().any(|arg| arg.eq_ignore_ascii_case(ROUTEX_STARTUP_ARG));

    Ok(!(silent_start && startup_launch))
}

pub(crate) fn run_startup_alignment(
    app: &tauri::AppHandle,
    startup_config: &StartupAlignmentConfig,
) -> Result<(), String> {
    let state = app.state::<CoreState>();

    if startup_config.sysproxy_enabled {
        let _ = trigger_sys_proxy(app, &state, true, startup_config.only_active_device);
    }

    if startup_config.network_detection {
        let _ = start_network_detection(app, &state);
    }

    let _ = refresh_ssid_check(app);

    if let Err(error) = preflight_geo_data_for_restart(app, &state, None) {
        eprintln!("startup GeoData preparation failed: {error}");
        return Ok(());
    }
    let _ = restart_core_and_emit(app, &state);

    Ok(())
}
