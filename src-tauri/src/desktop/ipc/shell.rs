use crate::desktop::ipc::{arg_str, ipc_handler, IpcHandler};
use crate::desktop::common::emit_ipc_event;
use crate::desktop::config_store::patch_app_config_store;
use crate::desktop::constants::{FLOATING_WINDOW_LABEL, TRAY_ICON_ID};
use crate::desktop::monitors::open_external_url;
use crate::desktop::network_control::{start_network_detection, stop_network_detection, trigger_sys_proxy};
#[cfg(target_os = "windows")]
use crate::desktop::resources::resolve_core_binary;
use crate::desktop::shell::icons::update_tray_icon_for_state;
use crate::desktop::shell::shortcuts::register_global_shortcut;
use crate::desktop::shell::surfaces::{ensure_floating_window, ensure_tray_icon, show_traymenu_window, sync_shell_surfaces};
use crate::desktop::shell::tray_menu::{hide_traymenu_window, refresh_native_tray_menu};
use crate::desktop::shell::window::{exit_app, exit_app_without_core, hide_main_window, request_quit_confirmation, resolve_quit_confirmation, show_main_window, trigger_main_window};
use crate::desktop::startup::should_show_main_window_after_renderer_ready;
#[cfg(target_os = "windows")]
use crate::desktop::common::powershell_command;
#[cfg(target_os = "windows")]
use crate::desktop::service::tasks::decode_windows_process_output;
use crate::desktop::*;

pub(super) fn register_shell_handlers(map: &mut HashMap<&'static str, IpcHandler>) {
    map.insert("registerShortcut", ipc_handler!(|app, _, _, args| {
        let old_shortcut = args.first().and_then(Value::as_str).unwrap_or_default();
        let new_shortcut = args.get(1).and_then(Value::as_str).unwrap_or_default();
        let action = arg_str(args, 2, "registerShortcut requires action")?;
        Ok(json!(register_global_shortcut(
            app,
            old_shortcut,
            new_shortcut,
            action
        )?))
    }));
    map.insert("quitWithoutCore", ipc_handler!(|app, _, _, _| {
        exit_app_without_core(app)?;
        Ok(Value::Null)
    }));
    map.insert("quitConfirmResult", ipc_handler!(|_, _, state, args| {
        let confirmed = args.first().and_then(Value::as_bool).unwrap_or(false);
        resolve_quit_confirmation(state, confirmed)?;
        Ok(Value::Null)
    }));
    map.insert("quitApp", ipc_handler!(|app, _, state, _| {
        if request_quit_confirmation(app, state)? {
            exit_app(app)?;
        }
        Ok(Value::Null)
    }));
    map.insert("notDialogQuit", ipc_handler!(|app, _, _, _| {
        exit_app(app)?;
        Ok(Value::Null)
    }));
    map.insert("showMainWindow", ipc_handler!(|app, _, _, _| {
        show_main_window(app)?;
        Ok(Value::Null)
    }));
    map.insert("mainWindowReady", ipc_handler!(|app, _, _, _| {
        if should_show_main_window_after_renderer_ready(app)? {
            show_main_window(app)?;
        }
        Ok(Value::Null)
    }));
    map.insert("triggerMainWindow", ipc_handler!(|app, _, _, _| {
        trigger_main_window(app)?;
        Ok(Value::Null)
    }));
    map.insert("closeMainWindow", ipc_handler!(|app, _, _, _| {
        hide_main_window(app, true)?;
        Ok(Value::Null)
    }));
    map.insert("windowMin", ipc_handler!(|_, window, _, _| {
        let _ = window.minimize();
        Ok(Value::Null)
    }));
    map.insert("windowMax", ipc_handler!(|_, window, _, _| {
        let is_maximized = window.is_maximized().map_err(|e| e.to_string())?;
        if is_maximized {
            let _ = window.unmaximize();
        } else {
            let _ = window.maximize();
        }
        Ok(Value::Null)
    }));
    map.insert("setDockVisible", ipc_handler!(|app, _, _, args| {
        let visible = args
            .first()
            .and_then(Value::as_bool)
            .ok_or_else(|| "setDockVisible requires visible".to_string())?;
        #[cfg(target_os = "macos")]
        {
            let _ = app.set_dock_visibility(visible);
        }
        #[cfg(not(target_os = "macos"))]
        {
            let _ = (app, visible);
        }
        Ok(Value::Null)
    }));
    map.insert("showFloatingWindow", ipc_handler!(|app, _, _, _| {
        let window = ensure_floating_window(app)?;
        let _ = window.show();
        let _ = window.set_focus();
        Ok(Value::Null)
    }));
    map.insert("closeFloatingWindow", ipc_handler!(|app, _, _, _| {
        if let Some(window) = app.get_webview_window(FLOATING_WINDOW_LABEL) {
            let _ = window.close();
        }
        patch_app_config_store(
            app,
            &json!({
                "showFloatingWindow": false,
                "disableTray": false
            }),
        )?;
        sync_shell_surfaces(app)?;
        emit_ipc_event(app, "appConfigUpdated", Value::Null);
        Ok(Value::Null)
    }));
    map.insert("showTrayIcon", ipc_handler!(|app, _, _, _| {
        ensure_tray_icon(app)?;
        Ok(Value::Null)
    }));
    map.insert("closeTrayIcon", ipc_handler!(|app, _, _, _| {
        hide_traymenu_window(app);
        if let Some(tray) = app.remove_tray_by_id(TRAY_ICON_ID) {
            let _ = tray.set_visible(false);
        }
        Ok(Value::Null)
    }));
    map.insert("closeTrayMenuWindow", ipc_handler!(|app, _, _, _| {
        hide_traymenu_window(app);
        Ok(Value::Null)
    }));
    map.insert("updateFloatingWindow", ipc_handler!(|app, _, _, _| {
        emit_ipc_event(app, "appConfigUpdated", Value::Null);
        emit_ipc_event(app, "controledMihomoConfigUpdated", Value::Null);
        Ok(Value::Null)
    }));
    map.insert("updateTrayMenu", ipc_handler!(|app, _, _, _| {
        update_tray_icon_for_state(app)?;
        refresh_native_tray_menu(app)?;
        emit_ipc_event(app, "appConfigUpdated", Value::Null);
        emit_ipc_event(app, "controledMihomoConfigUpdated", Value::Null);
        emit_ipc_event(app, "groupsUpdated", Value::Null);
        Ok(Value::Null)
    }));
    map.insert("setupFirewall", ipc_handler!(|app, _, _, _| {
        #[cfg(not(target_os = "windows"))]
        let _ = app;
        #[cfg(target_os = "windows")]
        {
            let mihomo_exe = resolve_core_binary(app, "mihomo")?;
            let current_exe = std::env::current_exe().map_err(|e| e.to_string())?;
            let script = r#"
                $rules = @("mihomo", "mihomo-alpha", "RouteX")
                foreach ($rule in $rules) {
                  if (Get-NetFirewallRule -DisplayName $rule -ErrorAction SilentlyContinue) {
                    Remove-NetFirewallRule -DisplayName $rule -ErrorAction Stop
                  }
                }
                New-NetFirewallRule -DisplayName "mihomo" -Direction Inbound -Action Allow -Program $env:ROUTEX_MIHOMO_EXE -Enabled True -Profile Any -ErrorAction Stop | Out-Null
                New-NetFirewallRule -DisplayName "RouteX" -Direction Inbound -Action Allow -Program $env:ROUTEX_APP_EXE -Enabled True -Profile Any -ErrorAction Stop | Out-Null
                "#;
            let mut command = powershell_command();
            let output = command
                .env("ROUTEX_MIHOMO_EXE", &mihomo_exe)
                .env("ROUTEX_APP_EXE", &current_exe)
                .args(["-NoProfile", "-NonInteractive", "-Command", script])
                .output()
                .map_err(|e| e.to_string())?;
            if !output.status.success() {
                let stderr = decode_windows_process_output(&output.stderr);
                let stdout = decode_windows_process_output(&output.stdout);
                let detail = if !stderr.is_empty() {
                    stderr
                } else if !stdout.is_empty() {
                    stdout
                } else {
                    format!("powershell exited with status {}", output.status)
                };
                return Err(detail);
            }
        }
        Ok(Value::Null)
    }));
    map.insert("startNetworkDetection", ipc_handler!(|app, _, state, _| {
        start_network_detection(app, state)?;
        Ok(Value::Null)
    }));
    map.insert("stopNetworkDetection", ipc_handler!(|_, _, state, _| {
        stop_network_detection(state)?;
        Ok(Value::Null)
    }));
    map.insert("triggerSysProxy", ipc_handler!(|app, _, state, args| {
        let enable = args
            .first()
            .and_then(Value::as_bool)
            .ok_or_else(|| "triggerSysProxy requires enable".to_string())?;
        let only_active_device = args.get(1).and_then(Value::as_bool).unwrap_or(false);
        trigger_sys_proxy(app, state, enable, only_active_device)?;
        Ok(Value::Null)
    }));
    map.insert("showContextMenu", ipc_handler!(|app, window, _, _| {
        let position = window.outer_position().map_err(|e| e.to_string())?;
        let size = window.outer_size().map_err(|e| e.to_string())?;
        show_traymenu_window(
            app,
            Some((
                position.x as f64 + size.width as f64 / 2.0,
                position.y as f64,
            )),
        )?;
        Ok(Value::Null)
    }));
    map.insert("openDevTools", ipc_handler!(|_, window, _, _| {
        #[cfg(not(debug_assertions))]
        let _ = window;
        #[cfg(debug_assertions)]
        {
            window.open_devtools();
        }
        Ok(Value::Null)
    }));
    map.insert("openExternalUrl", ipc_handler!(|_, _, _, args| {
        let url = arg_str(args, 0, "openExternalUrl requires url")?;
        open_external_url(url)?;
        Ok(Value::Null)
    }));
}
