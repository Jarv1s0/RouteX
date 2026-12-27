use crate::desktop::ipc::{arg_str, ipc_handler, IpcHandler};
use crate::desktop::common::{emit_ipc_event, get_app_name_value};
use crate::desktop::config_store::{apply_configuration_change, patch_app_config_store, patch_controlled_config_store, patch_requires_shell_surface_sync, read_app_config_store, read_controlled_config_store};
use crate::desktop::diagnostics::{read_authorized_text, read_runtime_text, write_runtime_text};
use crate::desktop::foundation::{fetch_theme_archive, override_file_path, profile_file_path, read_theme_text, resolve_theme_entries, write_theme_text};
use crate::desktop::monitors::current_controller_url;
use crate::desktop::resources::convert_mrs_ruleset;
use crate::desktop::shell::open_path_in_shell;
use crate::desktop::network_control::refresh_ssid_check;
use crate::desktop::profiles::current_runtime_value_for_renderer;
use crate::desktop::shell::tray_menu::refresh_native_tray_shell;
use crate::desktop::shell::surfaces::sync_shell_surfaces;
use crate::desktop::shell::window::refresh_lightweight_mode;
use crate::desktop::webdav::{notify_webdav_config_changed, sync_webdav_auto_backup_on_app_patch};
use crate::desktop::*;

pub(super) fn register_app_config_handlers(map: &mut HashMap<&'static str, IpcHandler>) {
    map.insert("applyConfig", ipc_handler!(|app, _, state, args| {
        let request = args.first().ok_or("applyConfig requires patches")?;
        let app_patch = request.get("app").cloned().unwrap_or(json!({}));
        let core_patch = request.get("core").cloned().unwrap_or(json!({}));
        let force_restart = request.get("restart").and_then(Value::as_bool).unwrap_or(false);
        let result = apply_configuration_change(app, state, &app_patch, &core_patch, force_restart)?;
        let core_has_changes = core_patch
            .as_object()
            .is_some_and(|object| !object.is_empty());
        sync_webdav_auto_backup_on_app_patch(app, &app_patch, core_has_changes);
        Ok(result)
    }));
    map.insert("getAppConfig", ipc_handler!(|app, _, _, _| read_app_config_store(app)));
    map.insert("patchAppConfig", ipc_handler!(|app, _, _, args| {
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
        sync_webdav_auto_backup_on_app_patch(app, patch, false);
        emit_ipc_event(app, "appConfigUpdated", Value::Null);
        Ok(Value::Null)
    }));
    map.insert("getControledMihomoConfig", ipc_handler!(|app, _, _, _| {
        read_controlled_config_store(app)
    }));
    map.insert("patchControledMihomoConfig", ipc_handler!(|app, _, _, args| {
        patch_controlled_config_store(app, args.first().unwrap_or(&Value::Null))?;
        notify_webdav_config_changed(app);
        refresh_native_tray_shell(app)?;
        emit_ipc_event(app, "controledMihomoConfigUpdated", Value::Null);
        emit_ipc_event(app, "groupsUpdated", Value::Null);
        emit_ipc_event(app, "rulesUpdated", Value::Null);
        Ok(Value::Null)
    }));
    map.insert("getFileStr", ipc_handler!(|app, _, state, args| {
        let path = arg_str(args, 0, "getFileStr requires path")?;
        Ok(json!(read_runtime_text(app, state, path)?))
    }));
    map.insert("setFileStr", ipc_handler!(|app, _, state, args| {
        let path = arg_str(args, 0, "setFileStr requires path")?;
        let content = arg_str(args, 1, "setFileStr requires content")?;
        write_runtime_text(app, state, path, content)?;
        Ok(Value::Null)
    }));
    map.insert("readTextFile", ipc_handler!(|app, _, state, args| {
        let path = arg_str(args, 0, "readTextFile requires path")?;
        Ok(json!(read_authorized_text(app, state, path)?))
    }));
    map.insert("convertMrsRuleset", ipc_handler!(|app, _, state, args| {
        let path = arg_str(args, 0, "convertMrsRuleset requires path")?;
        let behavior = args.get(1).and_then(Value::as_str).unwrap_or("domain");
        Ok(json!(convert_mrs_ruleset(app, state, path, behavior)?))
    }));
    map.insert("openFile", ipc_handler!(|app, _, _, args| {
        let file_type = arg_str(args, 0, "openFile requires file type")?;
        let id = arg_str(args, 1, "openFile requires id")?;
        let ext = args.get(2).and_then(Value::as_str).unwrap_or("yaml");
        let path = if file_type == "profile" {
            profile_file_path(app, id)?
        } else {
            override_file_path(app, id, ext)?
        };
        open_path_in_shell(&path)?;
        Ok(Value::Null)
    }));
    map.insert("resolveThemes", ipc_handler!(|app, _, _, _| {
        Ok(json!(resolve_theme_entries(app)?))
    }));
    map.insert("fetchThemes", ipc_handler!(|app, _, _, _| {
        fetch_theme_archive(app)?;
        Ok(Value::Null)
    }));
    map.insert("readTheme", ipc_handler!(|app, _, _, args| {
        let theme = arg_str(args, 0, "readTheme requires theme name")?;
        Ok(json!(read_theme_text(app, theme)?))
    }));
    map.insert("getAppName", ipc_handler!(|_, _, _, args| {
        let app_path = arg_str(args, 0, "getAppName requires app path")?;
        Ok(json!(get_app_name_value(app_path)))
    }));
    map.insert("writeTheme", ipc_handler!(|app, _, _, args| {
        let theme = arg_str(args, 0, "writeTheme requires theme name")?;
        let css = arg_str(args, 1, "writeTheme requires css content")?;
        write_theme_text(app, theme, css)?;
        Ok(Value::Null)
    }));
    map.insert("getControllerUrl", ipc_handler!(|_, _, state, _| {
        Ok(json!(current_controller_url(state)?))
    }));
    map.insert("getRuntimeConfig", ipc_handler!(|app, _, state, _| {
        current_runtime_value_for_renderer(app, state)
    }));
    map.insert("getRuntimeConfigStr", ipc_handler!(|app, _, state, _| {
        let value = current_runtime_value_for_renderer(app, state)?;
        Ok(json!(serde_yaml::to_string(&value).map_err(|e| e.to_string())?))
    }));
}
