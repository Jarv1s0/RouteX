use std::io::{Read, Seek, SeekFrom};

use super::render::render_ai_diagnostic_bundle;
use super::{
    AiDiagnosticEnvSnapshot, AiDiagnosticGroupStatus, AiDiagnosticInputs, AiDiagnosticOverrideLog,
    MAX_CORE_LOG_ALERT_LINES, MAX_CORE_LOG_RECENT_LINES, MAX_CORE_LOG_TAIL_BYTES,
    MAX_OVERRIDE_LOG_CHARS, MAX_OVERRIDE_LOG_LINES, MAX_VIEW_LOG_LINES, MAX_VIEW_LOG_LINE_CHARS,
};
use crate::desktop::config_store::{read_app_config_store, read_override_config, read_profile_config};
use crate::desktop::diagnostics::proxy_groups::load_mihomo_groups_value;
use crate::desktop::foundation::{override_file_path, read_quick_rules_config_raw};
use crate::desktop::models::{CoreState, QuickRulesConfigData};
use crate::desktop::profiles::{
    active_profile_ids, current_profile_runtime_details, current_runtime_value,
    effective_override_items, get_profile_item_from_config, primary_profile_id,
};
use crate::desktop::runtime_config::{
    read_auto_set_dns_mode, read_control_flags, read_core_name,
};
use crate::desktop::*;

fn read_tail_lines(path: &Path, max_bytes: u64) -> Vec<String> {
    let Ok(mut file) = fs::File::open(path) else {
        return Vec::new();
    };
    let Ok(meta) = file.metadata() else {
        return Vec::new();
    };
    let file_len = meta.len();
    if file_len == 0 {
        return Vec::new();
    }
    let start = file_len.saturating_sub(max_bytes);
    if start > 0 && file.seek(SeekFrom::Start(start)).is_err() {
        return Vec::new();
    }
    let mut buf = Vec::new();
    if file.read_to_end(&mut buf).is_err() {
        return Vec::new();
    }
    let text = String::from_utf8_lossy(&buf);
    let mut lines: Vec<String> = text
        .lines()
        .map(str::trim_end)
        .filter(|line| !line.is_empty())
        .map(str::to_string)
        .collect();
    if start > 0 && !lines.is_empty() {
        lines.remove(0);
    }
    lines
}

fn is_core_alert_line(line: &str) -> bool {
    let upper = line.to_ascii_uppercase();
    upper.contains("WARN") || upper.contains("ERRO") || upper.contains("FATAL")
}

pub(crate) fn split_core_log_tail(lines: Vec<String>) -> (Vec<String>, Vec<String>) {
    let alerts_all: Vec<String> = lines
        .iter()
        .filter(|line| is_core_alert_line(line))
        .cloned()
        .collect();
    let alert_skip = alerts_all.len().saturating_sub(MAX_CORE_LOG_ALERT_LINES);
    let alerts = alerts_all.into_iter().skip(alert_skip).collect();

    let recent_skip = lines.len().saturating_sub(MAX_CORE_LOG_RECENT_LINES);
    let recent = lines.into_iter().skip(recent_skip).collect();

    (recent, alerts)
}

pub(crate) fn truncate_override_log(raw: &str) -> String {
    let lines: Vec<&str> = raw
        .lines()
        .map(str::trim_end)
        .filter(|line| !line.is_empty())
        .collect();
    let skip = lines.len().saturating_sub(MAX_OVERRIDE_LOG_LINES);
    let joined = lines[skip..].join("\n");
    if joined.chars().count() <= MAX_OVERRIDE_LOG_CHARS {
        return joined;
    }
    let truncated: String = joined.chars().take(MAX_OVERRIDE_LOG_CHARS).collect();
    format!("{truncated}...")
}

fn latest_history_delay(item: &Value) -> Option<i64> {
    item.get("history")
        .and_then(Value::as_array)
        .and_then(|history| history.last())
        .and_then(|entry| entry.get("delay"))
        .and_then(Value::as_i64)
}

pub(crate) fn extract_runtime_groups_summary(groups_value: &Value) -> Vec<AiDiagnosticGroupStatus> {
    let Some(groups) = groups_value.as_array() else {
        return Vec::new();
    };
    groups
        .iter()
        .filter_map(|group| {
            let name = group.get("name").and_then(Value::as_str)?.trim();
            if name.is_empty() {
                return None;
            }
            let group_type = group
                .get("type")
                .and_then(Value::as_str)
                .unwrap_or("Unknown")
                .to_string();
            let now = group
                .get("now")
                .and_then(Value::as_str)
                .unwrap_or("-")
                .to_string();
            let fixed = group
                .get("fixed")
                .and_then(Value::as_str)
                .map(str::trim)
                .filter(|value| !value.is_empty())
                .map(str::to_string);
            let child_delay = group
                .get("all")
                .and_then(Value::as_array)
                .and_then(|children| {
                    children.iter().find(|child| {
                        child.get("name").and_then(Value::as_str) == Some(now.as_str())
                    })
                })
                .and_then(latest_history_delay);
            let delay_ms = child_delay.or_else(|| latest_history_delay(group));
            Some(AiDiagnosticGroupStatus {
                name: name.to_string(),
                group_type,
                now,
                fixed,
                delay_ms,
            })
        })
        .collect()
}

pub(crate) fn normalize_view_logs(args: &[Value]) -> Vec<String> {
    let Some(raw_logs) = args
        .first()
        .and_then(|value| value.get("viewLogs"))
        .and_then(Value::as_array)
    else {
        return Vec::new();
    };
    let filtered: Vec<String> = raw_logs
        .iter()
        .filter_map(Value::as_str)
        .map(str::trim)
        .filter(|line| !line.is_empty())
        .map(|line| {
            let single_line = line.replace(['\r', '\n'], " ");
            if single_line.chars().count() <= MAX_VIEW_LOG_LINE_CHARS {
                single_line
            } else {
                let truncated: String = single_line.chars().take(MAX_VIEW_LOG_LINE_CHARS).collect();
                format!("{truncated}...")
            }
        })
        .collect();
    let skip = filtered.len().saturating_sub(MAX_VIEW_LOG_LINES);
    filtered.into_iter().skip(skip).collect()
}

pub(crate) fn export_ai_diagnostic_bundle_value(
    app: &tauri::AppHandle,
    state: &State<'_, CoreState>,
    args: &[Value],
) -> Result<Value, String> {
    let app_config = read_app_config_store(app).unwrap_or_else(|_| json!({}));
    let profiles = read_profile_config(app).unwrap_or_default();
    let overrides = read_override_config(app).unwrap_or_default();
    let quick_rules = read_quick_rules_config_raw(app).unwrap_or_else(|_| QuickRulesConfigData {
        version: 1,
        migrated_profile_quick_rules_to_global: false,
        profiles: HashMap::new(),
    });

    let core_name = read_core_name(app).unwrap_or_else(|_| "mihomo".to_string());
    let (control_dns, control_sniff) = read_control_flags(app).unwrap_or((false, false));
    let auto_set_dns_mode = read_auto_set_dns_mode(app).unwrap_or_else(|_| "auto".to_string());
    let sysproxy_enabled = app_config
        .get("sysProxy")
        .and_then(|v| v.get("enable"))
        .and_then(Value::as_bool)
        .unwrap_or(false);

    let (service_managed, log_path) = {
        let runtime = state.runtime.lock().map_err(|e| e.to_string())?;
        (runtime.service_managed, runtime.log_path.clone())
    };

    let (merge_report, merge_error) = {
        let _guard = state
            .profile_mutation_lock
            .lock()
            .map_err(|e| e.to_string())?;
        match current_profile_runtime_details(app) {
            Ok((_, report)) => (Some(report), None),
            Err(err) => (None, Some(err)),
        }
    };

    let (runtime_config, runtime_error) = match current_runtime_value(app, state) {
        Ok(value) => (Some(value), None),
        Err(err) => (None, Some(err)),
    };
    let runtime_groups = load_mihomo_groups_value(app, state)
        .ok()
        .map(|value| extract_runtime_groups_summary(&value))
        .unwrap_or_default();

    let tun_enabled = runtime_config
        .as_ref()
        .and_then(|v| v.get("tun"))
        .and_then(|t| t.get("enable"))
        .and_then(Value::as_bool)
        .unwrap_or(false);

    let active_ids = active_profile_ids(&profiles);
    let primary_id = primary_profile_id(&profiles, &active_ids);
    let primary_item = get_profile_item_from_config(&profiles, primary_id.as_deref());
    let mut override_logs = Vec::new();
    for item in effective_override_items(&overrides, primary_item.as_ref()) {
        if let Ok(path) = override_file_path(app, &item.id, "log") {
            if path.exists() {
                if let Ok(content) = fs::read_to_string(&path) {
                    let trimmed = content.trim();
                    if !trimmed.is_empty() {
                        override_logs.push(AiDiagnosticOverrideLog {
                            id: item.id.clone(),
                            name: item.name.clone(),
                            ext: item.ext.clone(),
                            log_tail: truncate_override_log(trimmed),
                        });
                    }
                }
            }
        }
    }

    let (core_log_tail, core_log_alerts) = log_path
        .as_deref()
        .map(|path| split_core_log_tail(read_tail_lines(path, MAX_CORE_LOG_TAIL_BYTES)))
        .unwrap_or_default();
    let view_logs = normalize_view_logs(args);

    let inputs = AiDiagnosticInputs {
        env: AiDiagnosticEnvSnapshot {
            app_version: env!("CARGO_PKG_VERSION").to_string(),
            os: std::env::consts::OS.to_string(),
            arch: std::env::consts::ARCH.to_string(),
            core_name,
            service_managed,
            sysproxy_enabled,
            tun_enabled,
            control_dns,
            control_sniff,
            auto_set_dns_mode,
        },
        profiles,
        overrides,
        quick_rules,
        merge_report,
        merge_error,
        runtime_groups,
        runtime_config,
        runtime_error,
        override_logs,
        core_log_tail,
        core_log_alerts,
        view_logs,
    };

    let result = render_ai_diagnostic_bundle(&inputs);
    Ok(json!(result))
}
