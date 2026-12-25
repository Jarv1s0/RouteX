use crate::desktop::ipc::{arg_json, arg_str, ipc_handler, IpcHandler};
use crate::desktop::common::{emit_ipc_event, read_webdav_config};
use crate::desktop::config_store::{clear_traffic_stats_store, read_traffic_stats_store};
use crate::desktop::core_process::stop_core_process;
use crate::desktop::diagnostics::authorize_read_paths;
use crate::desktop::dialogs::{normalize_dialog_extensions, pick_open_file_paths_native, save_text_file_with_dialog};
use crate::desktop::fs_utils::app_storage_root;
use crate::desktop::gist::get_gist_url_value;
use crate::desktop::icons::{fetch_image_data_url, resolve_icon_data_url, resolve_icon_data_urls};
use crate::desktop::monitors::{get_app_uptime_seconds, get_network_health_stats_value, start_network_health_monitor, stop_network_health_monitor};
use crate::desktop::shell::open_path_in_shell;
use crate::desktop::resources::{build_proxy_env_command, copy_text_to_clipboard};
use crate::desktop::service::lifecycle::{init_service, install_service, restart_service, service_status_value, start_service, stop_service, test_service_connection_value, uninstall_service};
use crate::desktop::service::permissions::{check_core_permission_value, manual_grant_core_permission, revoke_core_permission};
use crate::desktop::service::tasks::{check_auto_run_enabled, check_elevate_task, delete_elevate_task, disable_auto_run, enable_auto_run};
use crate::desktop::shell::surfaces::sync_shell_surfaces;
use crate::desktop::traffic_monitor::get_interfaces_value;
use crate::desktop::updater::{cancel_update_download, check_update_manifest, download_and_install_update};
use crate::desktop::webdav::{list_webdav_backup_names, webdav_backup, webdav_delete, webdav_restore};
use crate::desktop::*;

pub(super) fn register_system_handlers(map: &mut HashMap<&'static str, IpcHandler>) {
    map.insert("getVersion", ipc_handler!(|app, _, _, _| {
        Ok(json!(app.package_info().version.to_string()))
    }));
    map.insert("checkAutoRun", ipc_handler!(|app, _, _, _| {
        Ok(json!(check_auto_run_enabled(app)?))
    }));
    map.insert("enableAutoRun", ipc_handler!(|app, _, _, _| {
        enable_auto_run(app)?;
        Ok(Value::Null)
    }));
    map.insert("disableAutoRun", ipc_handler!(|| {
        disable_auto_run()?;
        Ok(Value::Null)
    }));
    map.insert("checkUpdate", ipc_handler!(|app, _, _, _| {
        Ok(json!(tauri::async_runtime::block_on(
            check_update_manifest(app)
        )?))
    }));
    map.insert("downloadAndInstallUpdate", ipc_handler!(|app, _, state, args| {
        let version = arg_str(args, 0, "缺少更新版本号")?;
        tauri::async_runtime::block_on(download_and_install_update(app, state, version))?;
        Ok(Value::Null)
    }));
    map.insert("cancelUpdate", ipc_handler!(|_, _, state, _| {
        cancel_update_download(state)?;
        Ok(Value::Null)
    }));
    map.insert("getUserAgent", ipc_handler!(|app, _, _, _| {
        Ok(json!(format!("RouteX-Tauri/{}", app.package_info().version)))
    }));
    map.insert("openConfigDir", ipc_handler!(|app, _, _, _| {
        open_path_in_shell(&app_storage_root(app)?)?;
        Ok(Value::Null)
    }));
    map.insert("getGistUrl", ipc_handler!(|app, _, _, _| {
        Ok(json!(get_gist_url_value(app)?))
    }));
    map.insert("copyEnv", ipc_handler!(|app, _, _, args| {
        let shell_type = arg_str(args, 0, "copyEnv requires shell type")?;
        let command = build_proxy_env_command(app, shell_type)?;
        copy_text_to_clipboard(&command)?;
        Ok(Value::Null)
    }));
    map.insert("getFilePath", ipc_handler!(|_, _, state, args| {
        let extensions = arg_json::<Vec<String>>(args, 0, json!([]))?;
        let extensions = normalize_dialog_extensions(&extensions);
        let picked = pick_open_file_paths_native(&extensions)?;
        if let Some(paths) = picked.as_ref() {
            authorize_read_paths(state, paths)?;
        }
        Ok(json!(picked))
    }));
    map.insert("saveFile", ipc_handler!(|_, _, _, args| {
        let content = arg_str(args, 0, "saveFile requires content")?;
        let default_name = arg_str(args, 1, "saveFile requires default name")?;
        let ext = arg_str(args, 2, "saveFile requires extension")?;
        Ok(json!(save_text_file_with_dialog(content, default_name, ext)?))
    }));
    map.insert("resetAppConfig", ipc_handler!(|app, _, state, _| {
        stop_core_process(app, state)?;
        let root = app_storage_root(app)?;
        if root.exists() {
            let _ = fs::remove_dir_all(root);
        }
        crate::desktop::config_store::invalidate_config_store_cache();
        crate::desktop::foundation::invalidate_profile_runtime_config_cache();
        sync_shell_surfaces(app)?;
        emit_ipc_event(app, "appConfigUpdated", Value::Null);
        emit_ipc_event(app, "controledMihomoConfigUpdated", Value::Null);
        emit_ipc_event(app, "profileConfigUpdated", Value::Null);
        emit_ipc_event(app, "overrideConfigUpdated", Value::Null);
        emit_ipc_event(app, "groupsUpdated", Value::Null);
        emit_ipc_event(app, "rulesUpdated", Value::Null);
        Ok(Value::Null)
    }));
    map.insert("manualGrantCorePermition", ipc_handler!(|app, _, _, args| {
        let cores = arg_json::<Option<Vec<String>>>(args, 0, Value::Null)?;
        manual_grant_core_permission(app, cores)?;
        Ok(Value::Null)
    }));
    map.insert("checkCorePermission", ipc_handler!(|app, _, _, _| {
        check_core_permission_value(app)
    }));
    map.insert("checkElevateTask", ipc_handler!(|| Ok(json!(check_elevate_task()))));
    map.insert("deleteElevateTask", ipc_handler!(|| {
        delete_elevate_task()?;
        Ok(Value::Null)
    }));
    map.insert("revokeCorePermission", ipc_handler!(|app, _, _, args| {
        let cores = arg_json::<Option<Vec<String>>>(args, 0, Value::Null)?;
        revoke_core_permission(app, cores)?;
        Ok(Value::Null)
    }));
    map.insert("serviceStatus", ipc_handler!(|app, _, _, _| service_status_value(app)));
    map.insert("testServiceConnection", ipc_handler!(|app, _, _, _| {
        Ok(json!(test_service_connection_value(app)))
    }));
    map.insert("initService", ipc_handler!(|app, _, _, args| {
        init_service(app, args.first().cloned())?;
        Ok(Value::Null)
    }));
    map.insert("installService", ipc_handler!(|app, _, _, _| {
        install_service(app)?;
        Ok(Value::Null)
    }));
    map.insert("uninstallService", ipc_handler!(|app, _, _, _| {
        uninstall_service(app)?;
        Ok(Value::Null)
    }));
    map.insert("startService", ipc_handler!(|app, _, _, _| {
        start_service(app)?;
        Ok(Value::Null)
    }));
    map.insert("restartService", ipc_handler!(|app, _, _, _| {
        restart_service(app)?;
        Ok(Value::Null)
    }));
    map.insert("stopService", ipc_handler!(|app, _, _, _| {
        stop_service(app)?;
        Ok(Value::Null)
    }));
    map.insert("getImageDataURL", ipc_handler!(|_, _, _, args| {
        let url = arg_str(args, 0, "getImageDataURL requires url")?;
        fetch_image_data_url(url).map(|value| json!(value))
    }));
    map.insert("getIconDataURL", ipc_handler!(|_, _, _, args| {
        let app_path = arg_str(args, 0, "getIconDataURL requires path")?;
        Ok(json!(resolve_icon_data_url(app_path)))
    }));
    map.insert("getIconDataURLs", ipc_handler!(|_, _, _, args| {
        let app_paths = arg_json::<Vec<String>>(args, 0, json!([]))?;
        Ok(json!(resolve_icon_data_urls(&app_paths)))
    }));
    map.insert("getInterfaces", ipc_handler!(|| Ok(get_interfaces_value())));
    map.insert("getTrafficStats", ipc_handler!(|app, _, _, _| {
        Ok(json!(read_traffic_stats_store(app)?))
    }));
    map.insert("clearTrafficStats", ipc_handler!(|app, _, _, _| {
        clear_traffic_stats_store(app)?;
        Ok(Value::Null)
    }));
    map.insert("startNetworkHealthMonitor", ipc_handler!(|app, _, state, _| {
        start_network_health_monitor(app, state)?;
        Ok(Value::Null)
    }));
    map.insert("stopNetworkHealthMonitor", ipc_handler!(|_, _, state, _| {
        stop_network_health_monitor(state)?;
        Ok(Value::Null)
    }));
    map.insert("getNetworkHealthStats", ipc_handler!(|_, _, state, _| {
        get_network_health_stats_value(state)
    }));
    map.insert("getAppUptime", ipc_handler!(|| Ok(json!(get_app_uptime_seconds()))));
    map.insert("webdavBackup", ipc_handler!(|app, _, _, _| {
        Ok(json!(webdav_backup(app)?))
    }));
    map.insert("listWebdavBackups", ipc_handler!(|app, _, _, _| {
        Ok(json!(list_webdav_backup_names(&read_webdav_config(app)?)?))
    }));
    map.insert("webdavRestore", ipc_handler!(|app, _, _, args| {
        let filename = arg_str(args, 0, "webdavRestore requires filename")?;
        webdav_restore(app, filename)?;
        Ok(Value::Null)
    }));
    map.insert("webdavDelete", ipc_handler!(|app, _, _, args| {
        let filename = arg_str(args, 0, "webdavDelete requires filename")?;
        webdav_delete(app, filename)?;
        Ok(Value::Null)
    }));
}
