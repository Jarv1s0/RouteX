use crate::desktop::ipc::{ipc_handle, IpcHandler};
use crate::desktop::common::emit_ipc_event;
use crate::desktop::config_store::patch_app_config_store;
use crate::desktop::constants::{FLOATING_WINDOW_LABEL, TRAY_ICON_ID};
use crate::desktop::monitors::open_external_url;
use crate::desktop::network_control::{start_network_detection, stop_network_detection, trigger_sys_proxy};
#[cfg(target_os = "windows")]
use crate::desktop::resources::resolve_core_binary;
use crate::desktop::shell_icons::update_tray_icon_for_state;
use crate::desktop::shell_shortcuts::register_global_shortcut;
use crate::desktop::shell_surfaces::{ensure_floating_window, ensure_tray_icon, show_traymenu_window, sync_shell_surfaces};
use crate::desktop::shell_tray_menu::{hide_traymenu_window, refresh_native_tray_menu};
use crate::desktop::shell_window::{exit_app, exit_app_without_core, hide_main_window, request_quit_confirmation, resolve_quit_confirmation, show_main_window, trigger_main_window};
use crate::desktop::startup::should_show_main_window_after_renderer_ready;
#[cfg(target_os = "windows")]
use crate::desktop::common::powershell_command;
#[cfg(target_os = "windows")]
use crate::desktop::service_tasks::decode_windows_process_output;
use crate::desktop::*;

pub(super) fn register_shell_handlers(map: &mut HashMap<&'static str, IpcHandler>) {
    map.insert("registerShortcut", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
        
            let old_shortcut = args.first().and_then(Value::as_str).unwrap_or_default();
            let new_shortcut = args.get(1).and_then(Value::as_str).unwrap_or_default();
            let action = args
                .get(2)
                .and_then(Value::as_str)
                .ok_or_else(|| "registerShortcut requires action".to_string())?;
            Ok(json!(register_global_shortcut(
                app,
                old_shortcut,
                new_shortcut,
                action
            )?))
        
    }) });
    map.insert("quitWithoutCore", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
        
            exit_app_without_core(app)?;
            Ok(Value::Null)
        
    }) });
    map.insert("quitConfirmResult", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
        
            let confirmed = args.first().and_then(Value::as_bool).unwrap_or(false);
            resolve_quit_confirmation(state, confirmed)?;
            Ok(Value::Null)
        
    }) });
    map.insert("quitApp", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
        
            if request_quit_confirmation(app, state)? {
                exit_app(app)?;
            }
            Ok(Value::Null)
        
    }) });
    map.insert("notDialogQuit", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
        
            exit_app(app)?;
            Ok(Value::Null)
        
    }) });
    map.insert("showMainWindow", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
        
            show_main_window(app)?;
            Ok(Value::Null)
        
    }) });
    map.insert("mainWindowReady", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
        
            if should_show_main_window_after_renderer_ready(app)? {
                show_main_window(app)?;
            }
            Ok(Value::Null)
        
    }) });
    map.insert("triggerMainWindow", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
        
            trigger_main_window(app)?;
            Ok(Value::Null)
        
    }) });
    map.insert("closeMainWindow", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
        
            hide_main_window(app, true)?;
            Ok(Value::Null)
        
    }) });
    map.insert("windowMin", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
        
            let _ = window.minimize();
            Ok(Value::Null)
        
    }) });
    map.insert("windowMax", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
        
            let is_maximized = window.is_maximized().map_err(|e| e.to_string())?;
            if is_maximized {
                let _ = window.unmaximize();
            } else {
                let _ = window.maximize();
            }
            Ok(Value::Null)
        
    }) });
    map.insert("setAlwaysOnTop", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
        
            let always_on_top = args
                .first()
                .and_then(Value::as_bool)
                .ok_or_else(|| "setAlwaysOnTop requires a boolean argument".to_string())?;
            let _ = window.set_always_on_top(always_on_top);
            Ok(Value::Null)
        
    }) });
    map.insert("isAlwaysOnTop", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
         Ok(json!(window
            .is_always_on_top()
            .map_err(|e| e.to_string())?)) 
    }) });
    map.insert("setDockVisible", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
        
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
                let _ = visible;
            }
            Ok(Value::Null)
        
    }) });
    map.insert("showFloatingWindow", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
        
            let window = ensure_floating_window(app)?;
            let _ = window.show();
            let _ = window.set_focus();
            Ok(Value::Null)
        
    }) });
    map.insert("closeFloatingWindow", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
        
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
        
    }) });
    map.insert("showTrayIcon", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
        
            ensure_tray_icon(app)?;
            Ok(Value::Null)
        
    }) });
    map.insert("closeTrayIcon", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
        
            hide_traymenu_window(app);
            if let Some(tray) = app.remove_tray_by_id(TRAY_ICON_ID) {
                let _ = tray.set_visible(false);
            }
            Ok(Value::Null)
        
    }) });
    map.insert("closeTrayMenuWindow", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
        
            hide_traymenu_window(app);
            Ok(Value::Null)
        
    }) });
    map.insert("updateFloatingWindow", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
        
            emit_ipc_event(app, "appConfigUpdated", Value::Null);
            emit_ipc_event(app, "controledMihomoConfigUpdated", Value::Null);
            Ok(Value::Null)
        
    }) });
    map.insert("updateTrayMenu", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
        
            update_tray_icon_for_state(app)?;
            refresh_native_tray_menu(app)?;
            emit_ipc_event(app, "appConfigUpdated", Value::Null);
            emit_ipc_event(app, "controledMihomoConfigUpdated", Value::Null);
            emit_ipc_event(app, "groupsUpdated", Value::Null);
            Ok(Value::Null)
        
    }) });
    map.insert("setupFirewall", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
        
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
        
    }) });
    map.insert("startNetworkDetection", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
        
            start_network_detection(app, state)?;
            Ok(Value::Null)
        
    }) });
    map.insert("stopNetworkDetection", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
        
            stop_network_detection(state)?;
            Ok(Value::Null)
        
    }) });
    map.insert("triggerSysProxy", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
        
            let enable = args
                .first()
                .and_then(Value::as_bool)
                .ok_or_else(|| "triggerSysProxy requires enable".to_string())?;
            let only_active_device = args.get(1).and_then(Value::as_bool).unwrap_or(false);
            trigger_sys_proxy(app, state, enable, only_active_device)?;
            Ok(Value::Null)
        
    }) });
    map.insert("showContextMenu", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
        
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
        
    }) });
    map.insert("openDevTools", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
        
            #[cfg(debug_assertions)]
            {
                window.open_devtools();
            }
            Ok(Value::Null)
        
    }) });
    map.insert("openExternalUrl", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
        
            let url = args
                .first()
                .and_then(Value::as_str)
                .ok_or_else(|| "openExternalUrl requires url".to_string())?;
            open_external_url(url)?;
            Ok(Value::Null)
        
    }) });
}
