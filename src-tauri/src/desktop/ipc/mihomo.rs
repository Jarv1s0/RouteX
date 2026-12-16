use crate::desktop::ipc::{ipc_handle, IpcHandler};
use crate::desktop::common::emit_ipc_event;
use crate::desktop::core_process::{core_request, reload_core_config_process, restart_core_process, stop_core_process};
use crate::desktop::diagnostics::load_mihomo_groups_value;
use crate::desktop::dialogs::relaunch_current_app;
use crate::desktop::foundation::{apply_window_theme, merge_json};
use crate::desktop::fs_utils::replace_file_with_rollback;
use crate::desktop::geodata::{cancel_geo_data_download, download_geo_data_file, get_geo_data_status, import_geo_data_file};
use crate::desktop::models::CoreState;
use crate::desktop::monitors::close_connections_by_group;
use crate::desktop::profiles::restart_core_and_emit;
use crate::desktop::resources::{download_mihomo_alpha_core, ensure_mihomo_core_available, fetch_mihomo_core_archive, fetch_text_with_update_client, latest_mihomo_version, mihomo_core_target_path, write_mihomo_core_archive};
use crate::desktop::runtime_config::{read_core_name, resolve_delay_test_options};
use crate::desktop::*;

fn emit_mihomo_config_updated(app: &tauri::AppHandle) {
    emit_ipc_event(app, "groupsUpdated", Value::Null);
    emit_ipc_event(app, "rulesUpdated", Value::Null);
}

fn upgrade_mihomo_core(
    app: &tauri::AppHandle,
    state: &State<'_, CoreState>,
    is_alpha: bool,
) -> Result<Value, String> {
    let latest = latest_mihomo_version(app, is_alpha)?;
    let current = core_request(state, reqwest::Method::GET, "/version", None, None)?;
    let current_version = current
        .get("version")
        .and_then(Value::as_str)
        .unwrap_or_default();
    if current_version.contains(&latest) {
        return Err(format!("already using latest version {latest}"));
    }

    let target_path = mihomo_core_target_path(app, is_alpha)?;
    let (asset, bytes) = fetch_mihomo_core_archive(app, &latest, is_alpha)?;
    let parent = target_path.parent().ok_or("内核文件缺少父目录")?;
    fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    let staging = tempfile::Builder::new().prefix("routex-core-")
        .tempdir_in(parent).map_err(|e| e.to_string())?;
    let candidate = staging.path().join(target_path.file_name().ok_or("内核文件名无效")?);
    write_mihomo_core_archive(&asset, bytes, &candidate)?;
    let mut command = Command::new(&candidate);
    #[cfg(target_os = "windows")]
    command.creation_flags(0x08000000);
    let version = command.arg("-v").output().map_err(|e| format!("验证新内核失败: {e}"))?;
    if !version.status.success() {
        return Err("新内核无法运行，已保留旧内核".to_string());
    }
    let _guard = state.profile_mutation_lock.lock().map_err(|e| e.to_string())?;
    stop_core_process(app, state)?;
    let result = replace_file_with_rollback(&candidate, &target_path, || {
        restart_core_process(app, state, None).inspect_err(|_| {
            let _ = stop_core_process(app, state);
        })
    });
    match result {
        Ok(value) => {
            emit_ipc_event(app, "core-started", value.clone());
            emit_mihomo_config_updated(app);
            Ok(value)
        }
        Err(error) => {
            if let Err(restart_error) = restart_core_and_emit(app, state) {
                return Err(format!("{error}; 恢复旧内核运行失败: {restart_error}"));
            }
            Err(error)
        }
    }
}

pub(super) fn register_mihomo_handlers(
    map: &mut HashMap<&'static str, IpcHandler>,
) {
    map.insert("ensureMihomoCoreAvailable", |app, window, state, args| {
        ipc_handle(|| {
            let _app = app;
            let _window = window;
            let _state = state;
            let _args = args;

            let core = args.first().and_then(Value::as_str).unwrap_or("mihomo");
            let refresh = args.get(1).and_then(Value::as_bool).unwrap_or(false);
            if refresh && core == "mihomo-alpha" {
                let target_path = mihomo_core_target_path(app, true)?;
                download_mihomo_alpha_core(app, &target_path)?;
            }
            let path = ensure_mihomo_core_available(app, core)?;
            Ok(json!(path.to_string_lossy().to_string()))
        })
    });
    map.insert("mihomoVersion", |app, window, state, args| {
        ipc_handle(|| {
            let _app = app;
            let _window = window;
            let _state = state;
            let _args = args;
            core_request(state, reqwest::Method::GET, "/version", None, None)
        })
    });
    map.insert("mihomoConfig", |app, window, state, args| {
        ipc_handle(|| {
            let _app = app;
            let _window = window;
            let _state = state;
            let _args = args;
            core_request(state, reqwest::Method::GET, "/configs", None, None)
        })
    });
    map.insert("mihomoConnections", |app, window, state, args| {
        ipc_handle(|| {
            let _app = app;
            let _window = window;
            let _state = state;
            let _args = args;

            core_request(state, reqwest::Method::GET, "/connections", None, None)
        })
    });
    map.insert("mihomoRules", |app, window, state, args| {
        ipc_handle(|| {
            let _app = app;
            let _window = window;
            let _state = state;
            let _args = args;
            core_request(state, reqwest::Method::GET, "/rules", None, None)
        })
    });
    map.insert("mihomoProxies", |app, window, state, args| {
        ipc_handle(|| {
            let _app = app;
            let _window = window;
            let _state = state;
            let _args = args;
            core_request(state, reqwest::Method::GET, "/proxies", None, None)
        })
    });
    map.insert("mihomoGroups", |app, window, state, args| {
        ipc_handle(|| {
            let _app = app;
            let _window = window;
            let _state = state;
            let _args = args;

            load_mihomo_groups_value(app, state)
        })
    });
    map.insert("mihomoProxyProviders", |app, window, state, args| {
        ipc_handle(|| {
            let _app = app;
            let _window = window;
            let _state = state;
            let _args = args;
            core_request(
                state,
                reqwest::Method::GET,
                "/providers/proxies",
                None,
                None,
            )
        })
    });
    map.insert("mihomoRuleProviders", |app, window, state, args| {
        ipc_handle(|| {
            let _app = app;
            let _window = window;
            let _state = state;
            let _args = args;

            core_request(state, reqwest::Method::GET, "/providers/rules", None, None)
        })
    });
    map.insert("patchMihomoConfig", |app, window, state, args| {
        ipc_handle(|| {
            let _app = app;
            let _window = window;
            let _state = state;
            let _args = args;

            let patch = args.first().cloned().unwrap_or(Value::Null);
            core_request(
                state,
                reqwest::Method::PATCH,
                "/configs",
                None,
                Some(patch.clone()),
            )
            .map(|_| {
                if let Ok(mut runtime) = state.runtime.lock() {
                    if let Some(cached) = runtime.cached_runtime_config.as_mut() {
                        merge_json(&mut cached.value, &patch);
                    }
                }
                emit_mihomo_config_updated(app);
                Value::Null
            })
        })
    });
    map.insert("reloadCoreConfig", |app, window, state, args| {
        ipc_handle(|| {
            let _app = app;
            let _window = window;
            let _state = state;
            let _args = args;

            let close_connections = args.first().and_then(Value::as_bool).unwrap_or(false);
            reload_core_config_process(app, state, close_connections).inspect(|_value| {
                emit_mihomo_config_updated(app);
            })
        })
    });
    map.insert("mihomoChangeProxy", |app, window, state, args| {
        ipc_handle(|| {
            let _app = app;
            let _window = window;
            let _state = state;
            let _args = args;

            let group = args
                .first()
                .and_then(Value::as_str)
                .ok_or_else(|| "mihomoChangeProxy requires group".to_string())?;
            let proxy = args
                .get(1)
                .and_then(Value::as_str)
                .ok_or_else(|| "mihomoChangeProxy requires proxy".to_string())?;
            core_request(
                state,
                reqwest::Method::PUT,
                &format!("/proxies/{}", urlencoding::encode(group)),
                None,
                Some(json!({ "name": proxy })),
            )
            .inspect(|_value| {
                emit_ipc_event(app, "groupsUpdated", Value::Null);
            })
        })
    });
    map.insert("mihomoUnfixedProxy", |app, window, state, args| {
        ipc_handle(|| {
            let _app = app;
            let _window = window;
            let _state = state;
            let _args = args;

            let group = args
                .first()
                .and_then(Value::as_str)
                .ok_or_else(|| "mihomoUnfixedProxy requires group".to_string())?;
            core_request(
                state,
                reqwest::Method::DELETE,
                &format!("/proxies/{}", urlencoding::encode(group)),
                None,
                None,
            )
            .inspect(|_value| {
                emit_ipc_event(app, "groupsUpdated", Value::Null);
            })
        })
    });
    map.insert("mihomoCloseConnection", |app, window, state, args| {
        ipc_handle(|| {
            let _app = app;
            let _window = window;
            let _state = state;
            let _args = args;

            let id = args
                .first()
                .and_then(Value::as_str)
                .ok_or_else(|| "mihomoCloseConnection requires connection id".to_string())?;
            core_request(
                state,
                reqwest::Method::DELETE,
                &format!("/connections/{}", urlencoding::encode(id)),
                None,
                None,
            )
            .map(|_| Value::Null)
        })
    });
    map.insert("mihomoCloseAllConnections", |app, window, state, args| {
        ipc_handle(|| {
            let _app = app;
            let _window = window;
            let _state = state;
            let _args = args;

            if let Some(name) = args.first().and_then(Value::as_str) {
                close_connections_by_group(state, name)?;
                Ok(Value::Null)
            } else {
                core_request(state, reqwest::Method::DELETE, "/connections", None, None)
                    .map(|_| Value::Null)
            }
        })
    });
    map.insert("mihomoProxyDelay", |app, window, state, args| {
        ipc_handle(|| {
            let _app = app;
            let _window = window;
            let _state = state;
            let _args = args;

            let proxy = args
                .first()
                .and_then(Value::as_str)
                .ok_or_else(|| "mihomoProxyDelay requires proxy".to_string())?;
            let (url, timeout) =
                resolve_delay_test_options(app, args.get(1).and_then(Value::as_str))?;
            core_request(
                state,
                reqwest::Method::GET,
                &format!("/proxies/{}/delay", urlencoding::encode(proxy)),
                Some(&[("url", url), ("timeout", timeout)]),
                None,
            )
        })
    });
    map.insert("mihomoGroupDelay", |app, window, state, args| {
        ipc_handle(|| {
            let _app = app;
            let _window = window;
            let _state = state;
            let _args = args;

            let group = args
                .first()
                .and_then(Value::as_str)
                .ok_or_else(|| "mihomoGroupDelay requires group".to_string())?;
            let (url, timeout) =
                resolve_delay_test_options(app, args.get(1).and_then(Value::as_str))?;
            core_request(
                state,
                reqwest::Method::GET,
                &format!("/group/{}/delay", urlencoding::encode(group)),
                Some(&[("url", url), ("timeout", timeout)]),
                None,
            )
        })
    });
    map.insert("mihomoDnsQuery", |app, window, state, args| {
        ipc_handle(|| {
            let _app = app;
            let _window = window;
            let _state = state;
            let _args = args;

            let name = args
                .first()
                .and_then(Value::as_str)
                .ok_or_else(|| "mihomoDnsQuery requires name".to_string())?
                .to_string();
            let record_type = args
                .get(1)
                .and_then(Value::as_str)
                .unwrap_or("A")
                .to_string();
            core_request(
                state,
                reqwest::Method::GET,
                "/dns/query",
                Some(&[("name", name), ("type", record_type)]),
                None,
            )
        })
    });
    map.insert("mihomoToggleRuleDisabled", |app, window, state, args| {
        ipc_handle(|| {
            let _app = app;
            let _window = window;
            let _state = state;
            let _args = args;
            core_request(
                state,
                reqwest::Method::PATCH,
                "/rules/disable",
                None,
                Some(args.first().cloned().unwrap_or_else(|| json!({}))),
            )
            .map(|_| {
                emit_ipc_event(app, "rulesUpdated", Value::Null);
                Value::Null
            })
        })
    });
    map.insert("mihomoUpdateProxyProviders", |app, window, state, args| {
        ipc_handle(|| {
            let _app = app;
            let _window = window;
            let _state = state;
            let _args = args;

            let name = args
                .first()
                .and_then(Value::as_str)
                .ok_or_else(|| "mihomoUpdateProxyProviders requires name".to_string())?;
            core_request(
                state,
                reqwest::Method::PUT,
                &format!("/providers/proxies/{}", urlencoding::encode(name)),
                None,
                None,
            )
            .map(|_| {
                emit_ipc_event(app, "groupsUpdated", Value::Null);
                Value::Null
            })
        })
    });
    map.insert("mihomoUpdateRuleProviders", |app, window, state, args| {
        ipc_handle(|| {
            let _app = app;
            let _window = window;
            let _state = state;
            let _args = args;

            let name = args
                .first()
                .and_then(Value::as_str)
                .ok_or_else(|| "mihomoUpdateRuleProviders requires name".to_string())?;
            core_request(
                state,
                reqwest::Method::PUT,
                &format!("/providers/rules/{}", urlencoding::encode(name)),
                None,
                None,
            )
            .map(|_| {
                emit_ipc_event(app, "rulesUpdated", Value::Null);
                Value::Null
            })
        })
    });
    map.insert("mihomoUpgrade", |app, window, state, args| {
        ipc_handle(|| {
            let _app = app;
            let _window = window;
            let _state = state;
            let _args = args;
            upgrade_mihomo_core(app, state, read_core_name(app)? == "mihomo-alpha")
        })
    });
    map.insert("mihomoUpgradeGeo", |app, window, state, args| {
        ipc_handle(|| {
            let _app = app;
            let _window = window;
            let _state = state;
            let _args = args;

            core_request(state, reqwest::Method::POST, "/upgrade/geo", None, None)
                .map(|_| Value::Null)
        })
    });
    map.insert("mihomoUpgradeGeoFile", |app, window, state, args| {
        ipc_handle(|| {
            let _window = window;

            let key = args
                .first()
                .and_then(Value::as_str)
                .ok_or_else(|| "mihomoUpgradeGeoFile requires file key".to_string())?;
            let url = args
                .get(1)
                .and_then(Value::as_str)
                .ok_or_else(|| "mihomoUpgradeGeoFile requires url".to_string())?;
            download_geo_data_file(app, state, key, Some(url), true)?;
            Ok(Value::Null)
        })
    });
    map.insert("getGeoDataStatus", |app, _window, state, _args| {
        ipc_handle(|| Ok(json!(get_geo_data_status(app, state)?)))
    });
    map.insert("importGeoDataFile", |app, _window, state, args| {
        ipc_handle(|| {
            let key = args
                .first()
                .and_then(Value::as_str)
                .ok_or_else(|| "importGeoDataFile requires file key".to_string())?;
            let source_path = args
                .get(1)
                .and_then(Value::as_str)
                .ok_or_else(|| "importGeoDataFile requires source path".to_string())?;
            import_geo_data_file(app, state, key, source_path)?;
            Ok(Value::Null)
        })
    });
    map.insert("cancelGeoDataDownload", |_app, _window, state, args| {
        ipc_handle(|| {
            let key = args.first().and_then(Value::as_str);
            cancel_geo_data_download(state, key)?;
            Ok(Value::Null)
        })
    });
    map.insert("mihomoUpgradeUI", |app, window, state, args| {
        ipc_handle(|| {
            let _app = app;
            let _window = window;
            let _state = state;
            let _args = args;
            core_request(state, reqwest::Method::POST, "/upgrade/ui", None, None)
                .map(|_| Value::Null)
        })
    });
    map.insert("checkMihomoLatestVersion", |app, window, state, args| {
        ipc_handle(|| {
            let _app = app;
            let _window = window;
            let _state = state;
            let _args = args;

            let is_alpha = args.first().and_then(Value::as_bool).unwrap_or(false);
            let url = if is_alpha {
                "https://github.com/MetaCubeX/mihomo/releases/download/Prerelease-Alpha/version.txt"
            } else {
                "https://github.com/MetaCubeX/mihomo/releases/latest/download/version.txt"
            };
            match fetch_text_with_update_client(app, url, 10) {
                Ok(text) => Ok(json!(text.trim())),
                Err(_) => Ok(Value::Null),
            }
        })
    });
    map.insert("restartCore", |app, window, state, args| {
        ipc_handle(|| {
            let _app = app;
            let _window = window;
            let _state = state;
            let _args = args;
            restart_core_process(app, state, args.first()).inspect(|value| {
                emit_ipc_event(app, "core-started", value.clone());
                emit_ipc_event(app, "groupsUpdated", Value::Null);
                emit_ipc_event(app, "rulesUpdated", Value::Null);
            })
        })
    });
    map.insert("setNativeTheme", |app, window, state, args| {
        ipc_handle(|| {
            let _app = app;
            let _window = window;
            let _state = state;
            let _args = args;

            let theme = args.first().and_then(Value::as_str);
            apply_window_theme(window, theme);
            Ok(Value::Null)
        })
    });
    map.insert("relaunchApp", |app, window, state, args| {
        ipc_handle(|| {
            let _app = app;
            let _window = window;
            let _state = state;
            let _args = args;

            relaunch_current_app(app, state)?;
            Ok(Value::Null)
        })
    });
}
