use crate::desktop::foundation::{diagnostics_enabled, read_quick_rules};
use crate::desktop::geodata::{preflight_geo_data_for_active_profiles, preflight_geo_data_for_controlled_patch, preflight_geo_data_for_profile_change, preflight_geo_data_for_profile_text, preflight_geo_data_for_quick_rule_type, preflight_geo_data_for_restart};
use crate::desktop::icons::resolve_icon_data_urls;
use crate::desktop::models::CoreState;
use crate::desktop::network_control::is_core_running;
use crate::desktop::profiles::{is_profile_mutation_channel, with_profile_mutation, with_storage_mutation};
use crate::desktop::updater::check_update_manifest;
use super::*;

mod config;
mod mihomo;
mod network;
mod shell;
mod system;

#[cfg(test)]
pub(crate) use crate::desktop::geodata::validate_geo_data_bytes;

#[inline]
pub(super) fn ipc_handle<F>(handler: F) -> Result<Value, String>
where
    F: FnOnce() -> Result<Value, String>,
{
    handler()
}

#[inline]
pub(super) fn arg_str<'a>(args: &'a [Value], index: usize, err: &str) -> Result<&'a str, String> {
    args.get(index)
        .and_then(Value::as_str)
        .ok_or_else(|| err.to_string())
}

#[inline]
pub(super) fn arg_json<T: serde::de::DeserializeOwned>(
    args: &[Value],
    index: usize,
    default: Value,
) -> Result<T, String> {
    serde_json::from_value::<T>(args.get(index).cloned().unwrap_or(default))
        .map_err(|e| e.to_string())
}

macro_rules! ipc_handler {
    (|| $body:expr) => {
        |_, _, _, _| $crate::desktop::ipc::ipc_handle(|| $body)
    };
    (|$app:pat_param, $window:pat_param, $state:pat_param, $args:pat_param| $body:expr) => {
        |$app, $window, $state, $args| $crate::desktop::ipc::ipc_handle(|| $body)
    };
}
pub(super) use ipc_handler;

#[tauri::command]
pub(crate) async fn desktop_check_update(app: tauri::AppHandle) -> Result<Value, String> {
    let started_at = Instant::now();
    let result = check_update_manifest(&app).await.map(|value| json!(value));

    let elapsed_ms = started_at.elapsed().as_millis();
    match &result {
        Ok(_) if diagnostics_enabled() => {
            eprintln!("[desktop.invoke] checkUpdate {}ms", elapsed_ms)
        }
        Ok(_) => {}
        Err(error) if !should_suppress_update_check_error_log(error) => eprintln!(
            "[desktop.invoke] checkUpdate failed in {}ms: {}",
            elapsed_ms, error
        ),
        Err(_) => {}
    }

    result
}

pub(crate) fn should_suppress_update_check_error_log(error: &str) -> bool {
    error.contains("error sending request for url")
}

pub(crate) fn should_suppress_desktop_invoke_error_log(channel: &str, error: &str) -> bool {
    matches!(channel, "mihomoProxyDelay" | "mihomoGroupDelay")
        && (error.contains("Mihomo API request failed: 503 Service Unavailable")
            || error.contains("Mihomo API request failed: 504 Gateway Timeout"))
}

#[tauri::command]
pub(crate) async fn desktop_get_icon_data_urls(
    app_paths: Vec<String>,
) -> Result<Value, String> {
    let started_at = Instant::now();
    let paths = app_paths;
    let result =
        tauri::async_runtime::spawn_blocking(move || Ok(json!(resolve_icon_data_urls(&paths))))
            .await
            .map_err(|e| e.to_string())?;

    let elapsed_ms = started_at.elapsed().as_millis();
    if elapsed_ms >= 80 {
        match &result {
            Ok(_) => eprintln!("[desktop.invoke] getIconDataURLs {}ms", elapsed_ms),
            Err(error) => eprintln!(
                "[desktop.invoke] getIconDataURLs failed in {}ms: {}",
                elapsed_ms, error
            ),
        }
    }

    result
}

pub(crate) type IpcHandler = fn(
    &tauri::AppHandle,
    &tauri::WebviewWindow,
    &State<'_, CoreState>,
    &[Value],
) -> Result<Value, String>;

static IPC_HANDLERS: OnceLock<HashMap<&'static str, IpcHandler>> = OnceLock::new();
static LOG_CHANNELS: OnceLock<HashSet<&'static str>> = OnceLock::new();

fn init_ipc_handlers() -> HashMap<&'static str, IpcHandler> {
    let mut map = HashMap::new();
    config::register_config_handlers(&mut map);
    network::register_network_handlers(&mut map);
    system::register_system_handlers(&mut map);
    shell::register_shell_handlers(&mut map);
    mihomo::register_mihomo_handlers(&mut map);
    map
}

fn init_log_channels() -> HashSet<&'static str> {
    HashSet::from([
        "getRuntimeConfig",
        "getRuntimeConfigStr",
        "mihomoRules",
        "mihomoRuleProviders",
        "mihomoProxyProviders",
    ])
}

fn should_log_desktop_invoke_ok(channel: &str, elapsed_ms: u128, diagnostics: bool) -> bool {
    elapsed_ms >= 80
        || (diagnostics
            && LOG_CHANNELS
                .get_or_init(init_log_channels)
                .contains(channel))
}

fn should_log_desktop_invoke_err(
    channel: &str,
    elapsed_ms: u128,
    error: &str,
    diagnostics: bool,
) -> bool {
    !should_suppress_desktop_invoke_error_log(channel, error)
        && (elapsed_ms >= 80
            || diagnostics
            || LOG_CHANNELS
                .get_or_init(init_log_channels)
                .contains(channel))
}

fn patch_touches_geo_keys(value: &Value) -> bool {
    value.get("geodata-mode").is_some()
        || value.get("geox-url").is_some()
        || value.get("dns").is_some()
        || value.get("rules").is_some()
        || value.get("rule-providers").is_some()
}

fn quick_rule_preflight_type_from_args(
    channel: &str,
    args: &[Value],
    existing_rule: Option<(&str, bool)>,
) -> Option<String> {
    match channel {
        "addQuickRule" => {
            let input = args.get(1)?;
            let enabled = input
                .get("enabled")
                .and_then(Value::as_bool)
                .unwrap_or(true);
            if !enabled {
                return None;
            }
            input
                .get("type")
                .and_then(Value::as_str)
                .map(str::to_string)
        }
        "updateQuickRule" => {
            let patch = args.get(2)?;
            let enabled = patch
                .get("enabled")
                .and_then(Value::as_bool)
                .or_else(|| existing_rule.map(|(_, existing_enabled)| existing_enabled))
                .unwrap_or(true);
            if !enabled {
                return None;
            }
            patch
                .get("type")
                .and_then(Value::as_str)
                .or_else(|| existing_rule.map(|(rule_type, _)| rule_type))
                .map(str::to_string)
        }
        _ => None,
    }
}

fn preflight_geo_data_for_ipc_channel(
    app: &tauri::AppHandle,
    state: &State<'_, CoreState>,
    channel: &str,
    args: &[Value],
) -> Result<(), String> {
    match channel {
        "changeCurrentProfile" => {
            if let Some(id) = args.first().and_then(Value::as_str) {
                preflight_geo_data_for_profile_change(app, state, id)?;
            }
        }
        "setActiveProfiles" => {
            let ids = args
                .first()
                .and_then(Value::as_array)
                .map(|values| {
                    values
                        .iter()
                        .filter_map(Value::as_str)
                        .map(str::to_string)
                        .collect::<Vec<_>>()
                })
                .unwrap_or_default();
            let current = args.get(1).and_then(Value::as_str);
            preflight_geo_data_for_active_profiles(app, state, &ids, current)?;
        }
        "setProfileStr" => {
            if let (Some(id), Some(content)) = (
                args.first().and_then(Value::as_str),
                args.get(1).and_then(Value::as_str),
            ) {
                preflight_geo_data_for_profile_text(app, state, id, content)?;
            }
        }
        "applyConfig" => {
            let core_patch = args.first().and_then(|request| request.get("core"));
            // applyConfig starts a stopped core even without an explicit restart request.
            let starting_stopped_core = !is_core_running(app, state).unwrap_or(false);
            if starting_stopped_core || core_patch.is_some_and(patch_touches_geo_keys) {
                preflight_geo_data_for_controlled_patch(app, state, core_patch)?;
            }
        }
        "patchControledMihomoConfig" => {
            let patch = args.first();
            if patch.is_some_and(patch_touches_geo_keys) {
                preflight_geo_data_for_controlled_patch(app, state, patch)?;
            }
        }
        "restartCore" => {
            preflight_geo_data_for_restart(app, state, args.first())?;
        }
        "addQuickRule" => {
            if let Some(rule_type) = quick_rule_preflight_type_from_args(channel, args, None) {
                preflight_geo_data_for_quick_rule_type(app, state, &rule_type)?;
            }
        }
        "updateQuickRule" => {
            let profile_id = args.first().and_then(Value::as_str).unwrap_or("default");
            let existing = args
                .get(1)
                .and_then(Value::as_str)
                .and_then(|rule_id| {
                    read_quick_rules(app, profile_id).ok().and_then(|profile| {
                        profile
                            .rules
                            .into_iter()
                            .find(|rule| rule.id == rule_id)
                            .map(|rule| (rule.rule_type, rule.enabled))
                    })
                });
            let existing_ref = existing
                .as_ref()
                .map(|(rule_type, enabled)| (rule_type.as_str(), *enabled));
            if let Some(rule_type) =
                quick_rule_preflight_type_from_args(channel, args, existing_ref)
            {
                preflight_geo_data_for_quick_rule_type(app, state, &rule_type)?;
            }
        }
        "setAllQuickRulesEnabled" if args.get(1).and_then(Value::as_bool) == Some(true) => {
            let profile_id = args.first().and_then(Value::as_str).unwrap_or("default");
            if let Ok(profile) = read_quick_rules(app, profile_id) {
                let mut seen_types = HashSet::new();
                for rule in profile.rules {
                    if seen_types.insert(rule.rule_type.clone()) {
                        preflight_geo_data_for_quick_rule_type(app, state, &rule.rule_type)?;
                    }
                }
            }
        }
        _ => {}
    }

    Ok(())
}

pub(crate) fn desktop_invoke_sync(
    app: &tauri::AppHandle,
    window: &tauri::WebviewWindow,
    state: State<'_, CoreState>,
    channel: String,
    args: Vec<Value>,
) -> Result<Value, String> {
    let started_at = Instant::now();
    let map = IPC_HANDLERS.get_or_init(init_ipc_handlers);
    let result = match map.get(channel.as_str()) {
        Some(handler) if channel == "webdavRestore" => {
            // Restore stages and validates the complete directory itself.
            let _guard = state
                .profile_mutation_lock
                .lock()
                .map_err(|e| e.to_string())?;
            handler(app, window, &state, &args)
        }
        Some(handler) if channel == "addProfileItem" => {
            // Fetch remote YAML and download any required missing Geo files outside the lock.
            handler(app, window, &state, &args)
        }
        Some(handler)
            if matches!(
                channel.as_str(),
                "patchAppConfig" | "patchControledMihomoConfig" | "applyConfig" | "closeFloatingWindow"
            ) =>
        {
            preflight_geo_data_for_ipc_channel(app, &state, &channel, &args)?;
            with_storage_mutation(app, &state, false, || {
                handler(app, window, &state, &args)
            })
        }
        Some(handler) if is_profile_mutation_channel(&channel) => {
            preflight_geo_data_for_ipc_channel(app, &state, &channel, &args)?;
            with_profile_mutation(app, &state, || handler(app, window, &state, &args))
        }
        Some(handler) => {
            preflight_geo_data_for_ipc_channel(app, &state, &channel, &args)?;
            handler(app, window, &state, &args)
        }
        None => Err(format!("Unsupported Tauri desktop channel: {channel}")),
    };

    let elapsed_ms = started_at.elapsed().as_millis();
    let diagnostics = diagnostics_enabled();
    match &result {
        Ok(_) if should_log_desktop_invoke_ok(&channel, elapsed_ms, diagnostics) => {
            eprintln!("[desktop.invoke] {} {}ms", channel, elapsed_ms)
        }
        Err(error) if should_log_desktop_invoke_err(&channel, elapsed_ms, error, diagnostics) => {
            eprintln!(
                "[desktop.invoke] {} failed in {}ms: {}",
                channel, elapsed_ms, error
            )
        }
        _ => {}
    }

    result
}

#[tauri::command]
pub(crate) async fn desktop_invoke(
    app: tauri::AppHandle,
    window: tauri::WebviewWindow,
    channel: String,
    args: Vec<Value>,
) -> Result<Value, String> {
    let app_for_task = app.clone();
    let window_for_task = window.clone();
    let channel_for_task = channel.clone();

    tauri::async_runtime::spawn_blocking(move || {
        let state = app_for_task.state::<CoreState>();
        desktop_invoke_sync(
            &app_for_task,
            &window_for_task,
            state,
            channel_for_task,
            args,
        )
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::{
        quick_rule_preflight_type_from_args, should_log_desktop_invoke_err,
        should_log_desktop_invoke_ok,
    };
    use serde_json::json;

    #[test]
    fn desktop_invoke_logging_gates_routine_channel_logs_by_diagnostics_flag() {
        assert!(!should_log_desktop_invoke_ok("mihomoRules", 12, false));
        assert!(should_log_desktop_invoke_ok("mihomoRules", 12, true));
        assert!(should_log_desktop_invoke_ok("mihomoRules", 80, false));
        assert!(!should_log_desktop_invoke_ok("mihomoVersion", 12, true));
        assert!(should_log_desktop_invoke_ok("mihomoVersion", 95, false));

        assert!(should_log_desktop_invoke_err(
            "mihomoRules",
            12,
            "failed to read rules",
            false
        ));
        assert!(!should_log_desktop_invoke_err(
            "mihomoProxyDelay",
            200,
            "Mihomo API request failed: 504 Gateway Timeout",
            true
        ));
    }

    #[test]
    fn quick_rule_preflight_reads_rule_type_at_actual_ipc_arg_positions() {
        let add_args = vec![
            json!("__global__"),
            json!({ "type": "GEOSITE", "payload": "openai", "enabled": true }),
        ];
        assert_eq!(
            quick_rule_preflight_type_from_args("addQuickRule", &add_args, None).as_deref(),
            Some("GEOSITE")
        );

        let add_disabled = vec![
            json!("__global__"),
            json!({ "type": "GEOIP", "payload": "CN", "enabled": false }),
        ];
        assert_eq!(
            quick_rule_preflight_type_from_args("addQuickRule", &add_disabled, None),
            None
        );

        let toggle_enable_args = vec![
            json!("__global__"),
            json!("rule-1"),
            json!({ "enabled": true }),
        ];
        assert_eq!(
            quick_rule_preflight_type_from_args(
                "updateQuickRule",
                &toggle_enable_args,
                Some(("GEOIP", false))
            )
            .as_deref(),
            Some("GEOIP")
        );

        let toggle_disable_args = vec![
            json!("__global__"),
            json!("rule-1"),
            json!({ "enabled": false }),
        ];
        assert_eq!(
            quick_rule_preflight_type_from_args(
                "updateQuickRule",
                &toggle_disable_args,
                Some(("GEOIP", true))
            ),
            None
        );

        let edit_type_on_disabled_rule = vec![
            json!("__global__"),
            json!("rule-1"),
            json!({ "type": "GEOSITE" }),
        ];
        assert_eq!(
            quick_rule_preflight_type_from_args(
                "updateQuickRule",
                &edit_type_on_disabled_rule,
                Some(("DOMAIN", false))
            ),
            None
        );
        assert_eq!(
            quick_rule_preflight_type_from_args(
                "updateQuickRule",
                &edit_type_on_disabled_rule,
                Some(("DOMAIN", true))
            )
            .as_deref(),
            Some("GEOSITE")
        );
    }
}
