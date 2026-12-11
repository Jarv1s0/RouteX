use crate::desktop::ipc::{ipc_handle, IpcHandler};
use crate::desktop::common::{emit_ipc_event, read_webdav_config};
use crate::desktop::config_store::{clear_traffic_stats_store, read_traffic_stats_store};
use crate::desktop::core_process::stop_core_process;
use crate::desktop::diagnostics::authorize_read_paths;
use crate::desktop::dialogs::{normalize_dialog_extensions, pick_open_file_paths_native, save_text_file_with_dialog};
use crate::desktop::foundation::platform_name;
use crate::desktop::fs_utils::app_storage_root;
use crate::desktop::gist::get_gist_url_value;
use crate::desktop::icons::{fetch_image_data_url, resolve_icon_data_url, resolve_icon_data_urls};
use crate::desktop::monitors::{create_heap_snapshot, get_app_uptime_seconds, get_network_health_stats_value, open_path_in_shell, start_network_health_monitor, stop_network_health_monitor};
use crate::desktop::resources::{build_proxy_env_command, copy_text_to_clipboard, find_system_mihomo_paths};
use crate::desktop::service_lifecycle::{init_service, install_service, restart_service, service_status_value, start_service, stop_service, test_service_connection_value, uninstall_service};
use crate::desktop::service_permissions::{check_core_permission_value, manual_grant_core_permission, revoke_core_permission};
use crate::desktop::service_tasks::{check_auto_run_enabled, check_elevate_task, delete_elevate_task, disable_auto_run, enable_auto_run};
use crate::desktop::shell_surfaces::sync_shell_surfaces;
use crate::desktop::traffic_monitor::{get_interfaces_value, open_uwp_tool};
use crate::desktop::updater::{cancel_update_download, check_update_manifest, download_and_install_update};
use crate::desktop::webdav::{list_webdav_backup_names, webdav_backup, webdav_delete, webdav_restore};
use crate::desktop::*;

pub(super) fn register_system_handlers(map: &mut HashMap<&'static str, IpcHandler>) {
    map.insert("getVersion", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
         Ok(json!(app.package_info().version.to_string())) 
    }) });
    map.insert("platform", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
         Ok(json!(platform_name())) 
    }) });
    map.insert("checkAutoRun", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
         Ok(json!(check_auto_run_enabled(app)?)) 
    }) });
    map.insert("enableAutoRun", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
        
            enable_auto_run(app)?;
            Ok(Value::Null)
        
    }) });
    map.insert("disableAutoRun", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
        
            disable_auto_run()?;
            Ok(Value::Null)
        
    }) });
    map.insert("checkUpdate", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
         Ok(json!(tauri::async_runtime::block_on(
            check_update_manifest(app)
        )?)) 
    }) });
    map.insert("downloadAndInstallUpdate", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
        
            let version = args
                .first()
                .and_then(Value::as_str)
                .ok_or_else(|| String::from("缺少更新版本号"))?;
            tauri::async_runtime::block_on(download_and_install_update(app, state, version))?;
            Ok(Value::Null)
        
    }) });
    map.insert("cancelUpdate", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
        
            cancel_update_download(state)?;
            Ok(Value::Null)
        
    }) });
    map.insert("getUserAgent", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
         Ok(json!(format!(
            "RouteX-Tauri/{}",
            app.package_info().version
        ))) 
    }) });
    map.insert("openConfigDir", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;

            open_path_in_shell(&app_storage_root(app)?)?;
            Ok(Value::Null)

    }) });
    map.insert("getGistUrl", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
         Ok(json!(get_gist_url_value(app)?)) 
    }) });
    map.insert("copyEnv", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
        
            let shell_type = args
                .first()
                .and_then(Value::as_str)
                .ok_or_else(|| "copyEnv requires shell type".to_string())?;
            let command = build_proxy_env_command(app, shell_type)?;
            copy_text_to_clipboard(&command)?;
            Ok(Value::Null)
        
    }) });
    map.insert("createHeapSnapshot", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
         Ok(json!(create_heap_snapshot(app, state)?)) 
    }) });
    map.insert("getFilePath", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
        
            let extensions = serde_json::from_value::<Vec<String>>(
                args.first().cloned().unwrap_or_else(|| json!([])),
            )
            .map_err(|e| e.to_string())?;
            let extensions = normalize_dialog_extensions(&extensions);
            let picked = pick_open_file_paths_native(&extensions)?;
            if let Some(paths) = picked.as_ref() {
                authorize_read_paths(state, paths)?;
            }
            Ok(json!(picked))
        
    }) });
    map.insert("saveFile", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
        
            let content = args
                .first()
                .and_then(Value::as_str)
                .ok_or_else(|| "saveFile requires content".to_string())?;
            let default_name = args
                .get(1)
                .and_then(Value::as_str)
                .ok_or_else(|| "saveFile requires default name".to_string())?;
            let ext = args
                .get(2)
                .and_then(Value::as_str)
                .ok_or_else(|| "saveFile requires extension".to_string())?;
            Ok(json!(save_text_file_with_dialog(
                content,
                default_name,
                ext
            )?))
        
    }) });
    map.insert("resetAppConfig", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
        
            stop_core_process(app, state)?;
            let root = app_storage_root(app)?;
            if root.exists() {
                let _ = fs::remove_dir_all(root);
            }
            sync_shell_surfaces(app)?;
            emit_ipc_event(app, "appConfigUpdated", Value::Null);
            emit_ipc_event(app, "controledMihomoConfigUpdated", Value::Null);
            emit_ipc_event(app, "profileConfigUpdated", Value::Null);
            emit_ipc_event(app, "overrideConfigUpdated", Value::Null);
            emit_ipc_event(app, "groupsUpdated", Value::Null);
            emit_ipc_event(app, "rulesUpdated", Value::Null);
            Ok(Value::Null)
        
    }) });
    map.insert("manualGrantCorePermition", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
        
            let cores = serde_json::from_value::<Option<Vec<String>>>(
                args.first().cloned().unwrap_or(Value::Null),
            )
            .map_err(|e| e.to_string())?;
            manual_grant_core_permission(app, cores)?;
            Ok(Value::Null)
        
    }) });
    map.insert("checkCorePermission", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
         check_core_permission_value(app) 
    }) });
    map.insert("checkElevateTask", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
         Ok(json!(check_elevate_task())) 
    }) });
    map.insert("deleteElevateTask", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
        
            delete_elevate_task()?;
            Ok(Value::Null)
        
    }) });
    map.insert("revokeCorePermission", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
        
            let cores = serde_json::from_value::<Option<Vec<String>>>(
                args.first().cloned().unwrap_or(Value::Null),
            )
            .map_err(|e| e.to_string())?;
            revoke_core_permission(app, cores)?;
            Ok(Value::Null)
        
    }) });
    map.insert("serviceStatus", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
         service_status_value(app) 
    }) });
    map.insert("testServiceConnection", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
         Ok(json!(test_service_connection_value(app))) 
    }) });
    map.insert("initService", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
        
            init_service(app, args.first().cloned())?;
            Ok(Value::Null)
        
    }) });
    map.insert("installService", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
        
            install_service(app)?;
            Ok(Value::Null)
        
    }) });
    map.insert("uninstallService", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
        
            uninstall_service(app)?;
            Ok(Value::Null)
        
    }) });
    map.insert("startService", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
        
            start_service(app)?;
            Ok(Value::Null)
        
    }) });
    map.insert("restartService", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
        
            restart_service(app)?;
            Ok(Value::Null)
        
    }) });
    map.insert("stopService", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
        
            stop_service(app)?;
            Ok(Value::Null)
        
    }) });
    map.insert("findSystemMihomo", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
         Ok(json!(find_system_mihomo_paths())) 
    }) });
    map.insert("getImageDataURL", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
        
            let url = args
                .first()
                .and_then(Value::as_str)
                .ok_or_else(|| "getImageDataURL requires url".to_string())?;
            fetch_image_data_url(url).map(|value| json!(value))
        
    }) });
    map.insert("getIconDataURL", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
        
            let app_path = args
                .first()
                .and_then(Value::as_str)
                .ok_or_else(|| "getIconDataURL requires path".to_string())?;
            Ok(json!(resolve_icon_data_url(app_path)))
        
    }) });
    map.insert("getIconDataURLs", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
        
            let app_paths = serde_json::from_value::<Vec<String>>(
                args.first().cloned().unwrap_or_else(|| json!([])),
            )
            .map_err(|e| e.to_string())?;
            Ok(json!(resolve_icon_data_urls(&app_paths)))
        
    }) });
    map.insert("getInterfaces", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
         Ok(get_interfaces_value()) 
    }) });
    map.insert("getTrafficStats", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
         Ok(json!(read_traffic_stats_store(app)?)) 
    }) });
    map.insert("clearTrafficStats", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
        
            clear_traffic_stats_store(app)?;
            Ok(Value::Null)
        
    }) });
    map.insert("startNetworkHealthMonitor", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
        
            start_network_health_monitor(app, state)?;
            Ok(Value::Null)
        
    }) });
    map.insert("stopNetworkHealthMonitor", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
        
            stop_network_health_monitor(state)?;
            Ok(Value::Null)
        
    }) });
    map.insert("getNetworkHealthStats", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
         get_network_health_stats_value(state) 
    }) });
    map.insert("getAppUptime", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
         Ok(json!(get_app_uptime_seconds())) 
    }) });
    map.insert("webdavBackup", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
         Ok(json!(webdav_backup(app)?)) 
    }) });
    map.insert("listWebdavBackups", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
         Ok(json!(list_webdav_backup_names(&read_webdav_config(app)?)?)) 
    }) });
    map.insert("webdavRestore", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
        
            let filename = args
                .first()
                .and_then(Value::as_str)
                .ok_or_else(|| "webdavRestore requires filename".to_string())?;
            webdav_restore(app, filename)?;
            Ok(Value::Null)
        
    }) });
    map.insert("webdavDelete", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
        
            let filename = args
                .first()
                .and_then(Value::as_str)
                .ok_or_else(|| "webdavDelete requires filename".to_string())?;
            webdav_delete(app, filename)?;
            Ok(Value::Null)
        
    }) });
    map.insert("openUWPTool", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
        
            open_uwp_tool(app)?;
            Ok(Value::Null)
        
    }) });
}
