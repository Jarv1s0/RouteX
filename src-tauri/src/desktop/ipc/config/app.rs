use crate::desktop::ipc::{ipc_handle, IpcHandler};
use crate::desktop::common::{emit_ipc_event, get_app_name_value};
use crate::desktop::config_store::{apply_configuration_change, patch_app_config_store, patch_controlled_config_store, patch_requires_shell_surface_sync, read_app_config_store, read_controlled_config_store};
use crate::desktop::diagnostics::{read_authorized_text, read_runtime_text, write_runtime_text};
use crate::desktop::foundation::{fetch_theme_archive, override_file_path, profile_file_path, read_theme_text, resolve_theme_entries, write_theme_text};
use crate::desktop::monitors::{convert_mrs_ruleset, current_controller_url, open_path_in_shell};
use crate::desktop::network_control::refresh_ssid_check;
use crate::desktop::profiles::current_runtime_value_for_renderer;
use crate::desktop::shell_tray_menu::refresh_native_tray_shell;
use crate::desktop::shell_surfaces::sync_shell_surfaces;
use crate::desktop::shell_window::refresh_lightweight_mode;
use crate::desktop::*;

pub(super) fn register_app_config_handlers(map: &mut HashMap<&'static str, IpcHandler>) {
    map.insert("applyConfig", |app, _window, state, args| {
        ipc_handle(|| {
            let request = args.first().ok_or("applyConfig requires patches")?;
            let app_patch = request.get("app").cloned().unwrap_or(json!({}));
            let core_patch = request.get("core").cloned().unwrap_or(json!({}));
            let force_restart = request.get("restart").and_then(Value::as_bool).unwrap_or(false);
            apply_configuration_change(app, state, &app_patch, &core_patch, force_restart)
        })
    });
    map.insert("getAppConfig", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
         read_app_config_store(app) 
    }) });
    map.insert("patchAppConfig", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
        
            let patch = args.first().unwrap_or(&Value::Null);
            patch_app_config_store(app, patch)?;
            if patch_requires_shell_surface_sync(patch) {
                sync_shell_surfaces(app)?;
            }
            if patch.get("pauseSSID").is_some() {
                refresh_ssid_check(app)?;
            }
            if patch.get("autoLightweight").is_some()
                || patch.get("autoLightweightDelay").is_some()
                || patch.get("autoLightweightMode").is_some()
                || patch.get("showFloatingWindow").is_some()
            {
                let _ = refresh_lightweight_mode(app);
            }
            emit_ipc_event(app, "appConfigUpdated", Value::Null);
            Ok(Value::Null)
        
    }) });
    map.insert("getControledMihomoConfig", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
         read_controlled_config_store(app) 
    }) });
    map.insert("patchControledMihomoConfig", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
        
            patch_controlled_config_store(app, args.first().unwrap_or(&Value::Null))?;
            refresh_native_tray_shell(app)?;
            emit_ipc_event(app, "controledMihomoConfigUpdated", Value::Null);
            emit_ipc_event(app, "groupsUpdated", Value::Null);
            emit_ipc_event(app, "rulesUpdated", Value::Null);
            Ok(Value::Null)
        
    }) });
    map.insert("getFileStr", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
        
            let path = args
                .first()
                .and_then(Value::as_str)
                .ok_or_else(|| "getFileStr requires path".to_string())?;
            Ok(json!(read_runtime_text(app, state, path)?))
        
    }) });
    map.insert("setFileStr", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
        
            let path = args
                .first()
                .and_then(Value::as_str)
                .ok_or_else(|| "setFileStr requires path".to_string())?;
            let content = args
                .get(1)
                .and_then(Value::as_str)
                .ok_or_else(|| "setFileStr requires content".to_string())?;
            write_runtime_text(app, state, path, content)?;
            Ok(Value::Null)
        
    }) });
    map.insert("readTextFile", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
        
            let path = args
                .first()
                .and_then(Value::as_str)
                .ok_or_else(|| "readTextFile requires path".to_string())?;
            Ok(json!(read_authorized_text(app, state, path)?))
        
    }) });
    map.insert("convertMrsRuleset", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
        
            let path = args
                .first()
                .and_then(Value::as_str)
                .ok_or_else(|| "convertMrsRuleset requires path".to_string())?;
            let behavior = args.get(1).and_then(Value::as_str).unwrap_or("domain");
            Ok(json!(convert_mrs_ruleset(app, state, path, behavior)?))
        
    }) });
    map.insert("openFile", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
        
            let file_type = args
                .first()
                .and_then(Value::as_str)
                .ok_or_else(|| "openFile requires file type".to_string())?;
            let id = args
                .get(1)
                .and_then(Value::as_str)
                .ok_or_else(|| "openFile requires id".to_string())?;
            let ext = args.get(2).and_then(Value::as_str).unwrap_or("yaml");
            let path = if file_type == "profile" {
                profile_file_path(app, id)?
            } else {
                override_file_path(app, id, ext)?
            };
            open_path_in_shell(&path)?;
            Ok(Value::Null)
        
    }) });
    map.insert("resolveThemes", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
         Ok(json!(resolve_theme_entries(app)?)) 
    }) });
    map.insert("fetchThemes", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
        
            fetch_theme_archive(app)?;
            Ok(Value::Null)
        
    }) });
    map.insert("readTheme", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
        
            let theme = args
                .first()
                .and_then(Value::as_str)
                .ok_or_else(|| "readTheme requires theme name".to_string())?;
            Ok(json!(read_theme_text(app, theme)?))
        
    }) });
    map.insert("getAppName", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
        
            let app_path = args
                .first()
                .and_then(Value::as_str)
                .ok_or_else(|| "getAppName requires app path".to_string())?;
            Ok(json!(get_app_name_value(app_path)))
        
    }) });
    map.insert("writeTheme", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
        
            let theme = args
                .first()
                .and_then(Value::as_str)
                .ok_or_else(|| "writeTheme requires theme name".to_string())?;
            let css = args
                .get(1)
                .and_then(Value::as_str)
                .ok_or_else(|| "writeTheme requires css content".to_string())?;
            write_theme_text(app, theme, css)?;
            Ok(Value::Null)
        
    }) });
    map.insert("getControllerUrl", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
         Ok(json!(current_controller_url(state)?)) 
    }) });
    map.insert("getRuntimeConfig", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
         current_runtime_value_for_renderer(app, state) 
    }) });
    map.insert("getRuntimeConfigStr", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
        
            let value = current_runtime_value_for_renderer(app, state)?;
            Ok(json!(
                serde_yaml::to_string(&value).map_err(|e| e.to_string())?
            ))
        
    }) });
}
