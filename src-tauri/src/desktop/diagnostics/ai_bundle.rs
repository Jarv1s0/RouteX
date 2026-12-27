use std::collections::BTreeMap;
use std::io::{Read, Seek, SeekFrom};

use crate::desktop::config_store::{read_app_config_store, read_override_config, read_profile_config};
use crate::desktop::constants::GLOBAL_QUICK_RULES_PROFILE_ID;
use crate::desktop::diagnostics::proxy_groups::load_mihomo_groups_value;
use crate::desktop::foundation::{override_file_path, read_quick_rules_config_raw};
use crate::desktop::models::{CoreState, OverrideConfigData, ProfileConfigData, QuickRulesConfigData};
use crate::desktop::profiles::{
    ProfileMergeReport, active_profile_ids, current_profile_runtime_details, current_runtime_value,
    effective_override_items, get_profile_item_from_config, primary_profile_id,
};
use crate::desktop::runtime_config::{
    read_auto_set_dns_mode, read_control_flags, read_core_name,
};
use crate::desktop::*;

const MAX_RULES_HEAD: usize = 20;
const MAX_RULES_TAIL: usize = 5;
const MAX_CORE_LOG_TAIL_BYTES: u64 = 256 * 1024;
const MAX_CORE_LOG_RECENT_LINES: usize = 80;
const MAX_CORE_LOG_ALERT_LINES: usize = 30;
const MAX_VIEW_LOG_LINES: usize = 120;
const MAX_VIEW_LOG_LINE_CHARS: usize = 512;
const MAX_OVERRIDE_LOG_LINES: usize = 30;
const MAX_OVERRIDE_LOG_CHARS: usize = 2000;

const WHITELISTED_GENERAL_KEYS: &[&str] = &[
    "mode",
    "mixed-port",
    "port",
    "socks-port",
    "redir-port",
    "tproxy-port",
    "ipv6",
    "allow-lan",
    "log-level",
    "unified-delay",
    "tcp-concurrent",
    "find-process-mode",
    "geodata-mode",
    "geodata-loader",
    "geo-auto-update",
    "keep-alive-interval",
    "global-client-fingerprint",
];

const SENSITIVE_KEY_TOKENS: &[&str] = &[
    "secret",
    "token",
    "pass",
    "pwd",
    "auth",
    "cookie",
    "key",
    "uuid",
    "credential",
    "bearer",
    "signature",
    "psk",
];

#[derive(Debug, Clone, Default, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub(crate) struct AiDiagnosticRedactionStats {
    pub(crate) redacted_proxies: usize,
    pub(crate) redacted_urls: usize,
    pub(crate) redacted_secrets: usize,
    pub(crate) redacted_paths: usize,
    pub(crate) bytes: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct AiDiagnosticBundleResult {
    pub(crate) markdown: String,
    pub(crate) stats: AiDiagnosticRedactionStats,
}

#[derive(Debug, Clone, Default)]
pub(crate) struct AiDiagnosticEnvSnapshot {
    pub(crate) app_version: String,
    pub(crate) os: String,
    pub(crate) arch: String,
    pub(crate) core_name: String,
    pub(crate) service_managed: bool,
    pub(crate) sysproxy_enabled: bool,
    pub(crate) tun_enabled: bool,
    pub(crate) control_dns: bool,
    pub(crate) control_sniff: bool,
    pub(crate) auto_set_dns_mode: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct AiDiagnosticGroupStatus {
    pub(crate) name: String,
    pub(crate) group_type: String,
    pub(crate) now: String,
    pub(crate) fixed: Option<String>,
    pub(crate) delay_ms: Option<i64>,
}

#[derive(Debug, Clone)]
pub(crate) struct AiDiagnosticOverrideLog {
    pub(crate) id: String,
    pub(crate) name: String,
    pub(crate) ext: String,
    pub(crate) log_tail: String,
}

#[derive(Debug, Clone, Default)]
pub(crate) struct AiDiagnosticInputs {
    pub(crate) env: AiDiagnosticEnvSnapshot,
    pub(crate) profiles: ProfileConfigData,
    pub(crate) overrides: OverrideConfigData,
    pub(crate) quick_rules: QuickRulesConfigData,
    pub(crate) merge_report: Option<ProfileMergeReport>,
    pub(crate) merge_error: Option<String>,
    pub(crate) runtime_groups: Vec<AiDiagnosticGroupStatus>,
    pub(crate) runtime_config: Option<Value>,
    pub(crate) runtime_error: Option<String>,
    pub(crate) override_logs: Vec<AiDiagnosticOverrideLog>,
    pub(crate) core_log_tail: Vec<String>,
    pub(crate) core_log_alerts: Vec<String>,
    pub(crate) view_logs: Vec<String>,
}

fn is_sensitive_key(key: &str) -> bool {
    let lower = key.to_ascii_lowercase();
    if matches!(
        lower.as_str(),
        "public-dns" | "fake-ip-filter-mode" | "fallback-filter" | "keep-alive-interval"
    ) {
        return false;
    }
    SENSITIVE_KEY_TOKENS.iter().any(|token| lower.contains(token))
}

fn is_url_char(ch: char) -> bool {
    !ch.is_whitespace() && !matches!(ch, '"' | '\'' | '<' | '>' | ')' | ']' | '}' | ',')
}

pub(crate) fn redact_url_to_host_placeholder(
    raw: &str,
    stats: &mut AiDiagnosticRedactionStats,
) -> String {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return String::new();
    }
    if let Ok(parsed) = reqwest::Url::parse(trimmed) {
        let host = parsed.host_str().unwrap_or("unknown");
        let scheme = parsed.scheme();
        let has_sensitive_parts = parsed.query().is_some()
            || !parsed.username().is_empty()
            || parsed.password().is_some()
            || parsed.path().len() > 1;
        if has_sensitive_parts {
            stats.redacted_urls += 1;
            return format!("<REDACTED_URL:{scheme}://{host}>");
        }
        return format!("{scheme}://{host}");
    }
    stats.redacted_urls += 1;
    "<REDACTED_URL>".to_string()
}

fn redact_dns_entry(entry: &str, stats: &mut AiDiagnosticRedactionStats) -> String {
    let trimmed = entry.trim();
    if let Ok(parsed) = reqwest::Url::parse(trimmed) {
        let has_query_or_auth = parsed.query().is_some()
            || !parsed.username().is_empty()
            || parsed.password().is_some();
        let path = parsed.path();
        let non_standard_path =
            path.len() > 1 && path != "/dns-query" && path != "/resolve" && path != "/dns";
        if has_query_or_auth || non_standard_path {
            stats.redacted_urls += 1;
            let scheme = parsed.scheme();
            let host = parsed.host_str().unwrap_or("unknown");
            return format!("{scheme}://{host}/<REDACTED_PATH>");
        }
        return trimmed.to_string();
    }
    redact_free_text(trimmed, stats)
}

fn scrub_user_home_paths(input: &str, stats: &mut AiDiagnosticRedactionStats) -> String {
    let mut output = String::with_capacity(input.len());
    let mut rest = input;

    while !rest.is_empty() {
        let next_win = find_case_insensitive(rest, ":\\users\\");
        let next_win_fwd = find_case_insensitive(rest, ":/users/");
        let next_mac = rest.find("/Users/");
        let next_linux = rest.find("/home/");

        let best = [
            next_win.and_then(|pos| pos.checked_sub(1)).map(|p| (p, 9usize, '\\')),
            next_win_fwd.and_then(|pos| pos.checked_sub(1)).map(|p| (p, 9usize, '/')),
            next_mac.map(|p| (p, 7usize, '/')),
            next_linux.map(|p| (p, 6usize, '/')),
        ]
        .into_iter()
        .flatten()
        .min_by_key(|(pos, _, _)| *pos);

        let Some((start, prefix_len, sep)) = best else {
            output.push_str(rest);
            break;
        };

        output.push_str(&rest[..start]);
        let after_prefix = &rest[start + prefix_len..];
        let user_len = after_prefix
            .find(|ch: char| ch == sep || ch == '/' || ch == '\\' || ch.is_whitespace() || matches!(ch, '"' | '\'' | ':' | ',' | ')' | ']'))
            .unwrap_or(after_prefix.len());
        if user_len == 0 {
            output.push_str(&rest[start..start + prefix_len]);
            rest = after_prefix;
            continue;
        }
        stats.redacted_paths += 1;
        output.push_str("<HOME_DIR>");
        rest = &after_prefix[user_len..];
    }

    output
}

fn find_case_insensitive(haystack: &str, needle_lower: &str) -> Option<usize> {
    let lower = haystack.to_ascii_lowercase();
    lower.find(needle_lower)
}

fn scrub_urls_in_text(input: &str, stats: &mut AiDiagnosticRedactionStats) -> String {
    let mut output = String::with_capacity(input.len());
    let mut rest = input;

    while !rest.is_empty() {
        let next_https = rest.find("https://");
        let next_http = rest.find("http://");
        let next_pos = match (next_https, next_http) {
            (Some(a), Some(b)) => Some(a.min(b)),
            (a, b) => a.or(b),
        };

        let Some(pos) = next_pos else {
            output.push_str(rest);
            break;
        };

        output.push_str(&rest[..pos]);
        let candidate_slice = &rest[pos..];
        let end = candidate_slice
            .find(|ch: char| !is_url_char(ch))
            .unwrap_or(candidate_slice.len());
        let raw_url = &candidate_slice[..end];
        let replaced = redact_url_to_host_placeholder(raw_url, stats);
        output.push_str(&replaced);
        rest = &candidate_slice[end..];
    }

    output
}

fn scrub_inline_secrets(input: &str, stats: &mut AiDiagnosticRedactionStats) -> String {
    let mut current = input.to_string();
    for marker in [
        "bearer ",
        "authorization:",
        "token=",
        "password=",
        "secret=",
        "apikey=",
        "api_key=",
        "auth=",
        "userkey=",
    ] {
        let mut rebuilt = String::with_capacity(current.len());
        let mut cursor = 0usize;
        let lower = current.to_ascii_lowercase();
        while let Some(rel) = lower[cursor..].find(marker) {
            let start = cursor + rel;
            let value_start = start + marker.len();
            rebuilt.push_str(&current[cursor..value_start]);

            let tail = &current[value_start..];
            let trimmed_leading = tail.len() - tail.trim_start_matches(' ').len();
            rebuilt.push_str(&tail[..trimmed_leading]);
            let val_slice = &tail[trimmed_leading..];
            let val_end = val_slice
                .find(|ch: char| {
                    ch.is_whitespace() || matches!(ch, '&' | ',' | ';' | '"' | '\'' | ')' | ']' | '}')
                })
                .unwrap_or(val_slice.len());

            if val_end > 0 {
                if !val_slice[..val_end].starts_with("<REDACTED") {
                    stats.redacted_secrets += 1;
                }
                rebuilt.push_str("<REDACTED_SECRET>");
                cursor = value_start + trimmed_leading + val_end;
            } else {
                cursor = value_start + trimmed_leading;
            }
        }
        rebuilt.push_str(&current[cursor..]);
        current = rebuilt;
    }
    current
}

pub(crate) fn redact_free_text(input: &str, stats: &mut AiDiagnosticRedactionStats) -> String {
    let step1 = scrub_user_home_paths(input, stats);
    let step2 = scrub_urls_in_text(&step1, stats);
    scrub_inline_secrets(&step2, stats)
}

pub(crate) fn redact_json_value(
    value: &Value,
    stats: &mut AiDiagnosticRedactionStats,
    is_dns_branch: bool,
) -> Value {
    match value {
        Value::Object(map) => {
            let mut next = serde_json::Map::new();
            for (k, v) in map {
                if is_sensitive_key(k) {
                    if !v.is_null() {
                        stats.redacted_secrets += 1;
                    }
                    next.insert(k.clone(), Value::String("<REDACTED>".to_string()));
                    continue;
                }
                if k.eq_ignore_ascii_case("url") {
                    if let Some(url_str) = v.as_str() {
                        next.insert(
                            k.clone(),
                            Value::String(redact_url_to_host_placeholder(url_str, stats)),
                        );
                        continue;
                    }
                }
                if k.eq_ignore_ascii_case("path") {
                    if let Some(path_str) = v.as_str() {
                        let file_name = Path::new(path_str)
                            .file_name()
                            .and_then(|s| s.to_str())
                            .unwrap_or("file");
                        if path_str.contains('/') || path_str.contains('\\') {
                            stats.redacted_paths += 1;
                        }
                        next.insert(k.clone(), Value::String(format!("<PATH:{file_name}>")));
                        continue;
                    }
                }
                next.insert(k.clone(), redact_json_value(v, stats, is_dns_branch));
            }
            Value::Object(next)
        }
        Value::Array(items) => Value::Array(
            items
                .iter()
                .map(|item| redact_json_value(item, stats, is_dns_branch))
                .collect(),
        ),
        Value::String(text) => {
            let cleaned = if is_dns_branch {
                redact_dns_entry(text, stats)
            } else {
                redact_free_text(text, stats)
            };
            Value::String(cleaned)
        }
        other => other.clone(),
    }
}

fn build_redacted_config_skeleton(
    runtime: &Value,
    stats: &mut AiDiagnosticRedactionStats,
) -> Value {
    let mut out = serde_json::Map::new();
    let Some(obj) = runtime.as_object() else {
        return Value::Object(out);
    };

    for key in WHITELISTED_GENERAL_KEYS {
        if let Some(val) = obj.get(*key) {
            out.insert((*key).to_string(), redact_json_value(val, stats, false));
        }
    }

    if let Some(ec) = obj.get("external-controller").and_then(Value::as_str) {
        let is_loopback = ec.starts_with("127.0.0.1:")
            || ec.starts_with("localhost:")
            || ec.starts_with("[::1]:")
            || ec.starts_with(':');
        out.insert(
            "external-controller".to_string(),
            Value::String(if is_loopback {
                ec.to_string()
            } else {
                "<REDACTED_CONTROLLER_ADDR>".to_string()
            }),
        );
    }
    if obj.get("secret").and_then(Value::as_str).is_some_and(|s| !s.is_empty()) {
        stats.redacted_secrets += 1;
        out.insert("secret".to_string(), Value::String("<CONFIGURED>".to_string()));
    }

    if let Some(sniffer) = obj.get("sniffer") {
        out.insert("sniffer".to_string(), redact_json_value(sniffer, stats, false));
    }
    if let Some(dns) = obj.get("dns") {
        out.insert("dns".to_string(), redact_json_value(dns, stats, true));
    }
    if let Some(tun) = obj.get("tun") {
        out.insert("tun".to_string(), redact_json_value(tun, stats, false));
    }

    if let Some(proxies) = obj.get("proxies").and_then(Value::as_array) {
        let mut by_type: BTreeMap<String, usize> = BTreeMap::new();
        for node in proxies {
            let kind = node
                .get("type")
                .and_then(Value::as_str)
                .unwrap_or("unknown")
                .to_string();
            *by_type.entry(kind).or_insert(0) += 1;
        }
        stats.redacted_proxies += proxies.len();
        out.insert(
            "proxies-summary".to_string(),
            json!({
                "total": proxies.len(),
                "by-type": by_type,
            }),
        );
    }

    if let Some(providers) = obj.get("proxy-providers").and_then(Value::as_object) {
        let mut list = Vec::with_capacity(providers.len());
        for (name, provider) in providers {
            let mut item = serde_json::Map::new();
            item.insert("name".to_string(), Value::String(name.clone()));
            if let Some(kind) = provider.get("type").and_then(Value::as_str) {
                item.insert("type".to_string(), Value::String(kind.to_string()));
            }
            if let Some(interval) = provider.get("interval").and_then(Value::as_u64) {
                item.insert("interval".to_string(), json!(interval));
            }
            if let Some(url) = provider.get("url").and_then(Value::as_str) {
                item.insert(
                    "url".to_string(),
                    Value::String(redact_url_to_host_placeholder(url, stats)),
                );
            }
            if provider.get("header").is_some() {
                stats.redacted_secrets += 1;
                item.insert("header".to_string(), Value::String("<REDACTED>".to_string()));
            }
            list.push(Value::Object(item));
        }
        if !list.is_empty() {
            out.insert("proxy-providers-summary".to_string(), Value::Array(list));
        }
    }

    if let Some(groups) = obj.get("proxy-groups").and_then(Value::as_array) {
        let mut summarized = Vec::with_capacity(groups.len());
        for group in groups {
            let mut item = serde_json::Map::new();
            if let Some(name) = group.get("name").and_then(Value::as_str) {
                item.insert("name".to_string(), Value::String(name.to_string()));
            }
            if let Some(kind) = group.get("type").and_then(Value::as_str) {
                item.insert("type".to_string(), Value::String(kind.to_string()));
            }
            if let Some(proxies) = group.get("proxies").and_then(Value::as_array) {
                item.insert("proxies-count".to_string(), json!(proxies.len()));
            }
            if let Some(uses) = group.get("use").and_then(Value::as_array) {
                let use_names: Vec<String> = uses
                    .iter()
                    .filter_map(Value::as_str)
                    .map(str::to_string)
                    .collect();
                if !use_names.is_empty() {
                    item.insert("use".to_string(), json!(use_names));
                }
            }
            for opt_key in ["filter", "exclude-filter", "include-all", "include-all-proxies", "include-all-providers"] {
                if let Some(v) = group.get(opt_key) {
                    item.insert(opt_key.to_string(), redact_json_value(v, stats, false));
                }
            }
            summarized.push(Value::Object(item));
        }
        if !summarized.is_empty() {
            out.insert("proxy-groups".to_string(), Value::Array(summarized));
        }
    }

    if let Some(rule_providers) = obj.get("rule-providers").and_then(Value::as_object) {
        let mut list = Vec::with_capacity(rule_providers.len());
        for (name, rp) in rule_providers {
            let mut item = serde_json::Map::new();
            item.insert("name".to_string(), Value::String(name.clone()));
            for field in ["type", "behavior", "format", "interval"] {
                if let Some(v) = rp.get(field) {
                    item.insert(field.to_string(), v.clone());
                }
            }
            if let Some(url) = rp.get("url").and_then(Value::as_str) {
                item.insert(
                    "url".to_string(),
                    Value::String(redact_url_to_host_placeholder(url, stats)),
                );
            }
            list.push(Value::Object(item));
        }
        if !list.is_empty() {
            out.insert("rule-providers-summary".to_string(), Value::Array(list));
        }
    }

    if let Some(rules) = obj.get("rules").and_then(Value::as_array) {
        let total = rules.len();
        let head: Vec<String> = rules
            .iter()
            .take(MAX_RULES_HEAD)
            .filter_map(Value::as_str)
            .map(|r| redact_free_text(r, stats))
            .collect();
        let tail: Vec<String> = if total > MAX_RULES_HEAD {
            let skip = total.saturating_sub(MAX_RULES_TAIL).max(MAX_RULES_HEAD);
            rules
                .iter()
                .skip(skip)
                .filter_map(Value::as_str)
                .map(|r| redact_free_text(r, stats))
                .collect()
        } else {
            Vec::new()
        };
        out.insert(
            "rules-sample".to_string(),
            json!({
                "total": total,
                "head": head,
                "tail": tail,
            }),
        );
    }

    Value::Object(out)
}

pub(crate) fn render_ai_diagnostic_bundle(inputs: &AiDiagnosticInputs) -> AiDiagnosticBundleResult {
    let mut stats = AiDiagnosticRedactionStats::default();
    let mut md = String::with_capacity(4096);

    md.push_str("# RouteX 脱敏诊断上下文\n\n");

    // 1. Environment & mode
    md.push_str("## 1. 运行环境与模式\n");
    md.push_str(&format!("- 应用版本: RouteX {}\n", inputs.env.app_version));
    md.push_str(&format!("- 操作系统: {} ({})\n", inputs.env.os, inputs.env.arch));
    md.push_str(&format!(
        "- 内核与模式: {} / 服务模式: {}\n",
        inputs.env.core_name, inputs.env.service_managed
    ));
    md.push_str(&format!(
        "- 接管开关: 系统代理={}, TUN={}, controlDns={}, controlSniff={}, autoSetDNSMode={}\n\n",
        inputs.env.sysproxy_enabled,
        inputs.env.tun_enabled,
        inputs.env.control_dns,
        inputs.env.control_sniff,
        inputs.env.auto_set_dns_mode
    ));

    // 2. Profiles & overrides topology
    let active_ids = active_profile_ids(&inputs.profiles);
    let primary_id = primary_profile_id(&inputs.profiles, &active_ids);
    let primary_item = get_profile_item_from_config(&inputs.profiles, primary_id.as_deref());

    md.push_str("## 2. 订阅与覆写拓扑\n");
    if let Some(primary) = primary_item.as_ref() {
        let bound_overrides = primary
            .override_ids
            .as_ref()
            .map(|ids| ids.join(", "))
            .unwrap_or_default();
        md.push_str(&format!(
            "- 主订阅: {} (id={}, type={}, 绑定覆写=[{}])\n",
            primary.name, primary.id, primary.item_type, bound_overrides
        ));
    } else {
        md.push_str("- 主订阅: 无\n");
    }
    md.push_str(&format!(
        "- 聚合订阅 ({}): [{}]\n",
        active_ids.len(),
        active_ids.join(", ")
    ));

    let effective_overrides = effective_override_items(&inputs.overrides, primary_item.as_ref());
    if effective_overrides.is_empty() {
        md.push_str("- 生效覆写: 无\n");
    } else {
        let ovr_list: Vec<String> = effective_overrides
            .iter()
            .map(|item| {
                let scope = if item.global.unwrap_or(false) {
                    "global"
                } else {
                    "profile"
                };
                format!("{} ({}, {})", item.name, item.ext, scope)
            })
            .collect();
        md.push_str(&format!("- 生效覆写顺序: [{}]\n", ovr_list.join(", ")));
    }

    let mut quick_rule_by_type: BTreeMap<String, usize> = BTreeMap::new();
    let mut enabled_quick_rules = 0usize;
    if let Some(global_qr) = inputs.quick_rules.profiles.get(GLOBAL_QUICK_RULES_PROFILE_ID) {
        if global_qr.enabled {
            for rule in &global_qr.rules {
                if rule.enabled {
                    enabled_quick_rules += 1;
                    *quick_rule_by_type.entry(rule.rule_type.clone()).or_insert(0) += 1;
                }
            }
        }
    }
    if enabled_quick_rules == 0 {
        md.push_str("- 快捷规则: 未启用或 0 条\n\n");
    } else {
        let breakdown: Vec<String> = quick_rule_by_type
            .iter()
            .map(|(k, v)| format!("{k}: {v}"))
            .collect();
        md.push_str(&format!(
            "- 快捷规则: 已启用 {} 条 ({})\n\n",
            enabled_quick_rules,
            breakdown.join(", ")
        ));
    }

    // 3. Profile merge report
    md.push_str("## 3. 多订阅聚合报告 (ProfileMergeReport)\n");
    if let Some(err) = inputs.merge_error.as_deref() {
        md.push_str(&format!(
            "- 生成聚合报告失败: {}\n\n",
            redact_free_text(err, &mut stats)
        ));
    } else if let Some(report) = inputs.merge_report.as_ref() {
        if report.members.is_empty() {
            md.push_str("- 成员统计: 无聚合记录\n");
        } else {
            md.push_str("- 成员统计:\n");
            for member in &report.members {
                let role = if member.primary { "主" } else { "副" };
                md.push_str(&format!(
                    "  - {} ({}, id={}): 节点 {} / Provider {} / 重命名 {} / 丢弃节点 {} / 丢弃 Provider {}\n",
                    member.name,
                    role,
                    member.id,
                    member.nodes.len(),
                    member.providers.len(),
                    member.renamed.len(),
                    member.discarded.len(),
                    member.discarded_providers.len()
                ));
            }
        }
        if !report.missing_targets.is_empty() {
            md.push_str(&format!(
                "- 缺失目标策略组: [{}]\n",
                report.missing_targets.join(", ")
            ));
        }
        if !report.targets.is_empty() {
            let target_summary: Vec<String> = report
                .targets
                .iter()
                .map(|t| {
                    format!(
                        "{} (+{} 节点, +{} Provider, 跳过 {})",
                        t.name,
                        t.added_nodes,
                        t.added_providers,
                        t.skipped_nodes.len() + t.skipped_providers.len()
                    )
                })
                .collect();
            md.push_str(&format!("- 注入结果: {}\n", target_summary.join("; ")));
        }
        md.push('\n');
    } else {
        md.push_str("- 无聚合报告\n\n");
    }

    // 4. Runtime proxy group selections & latency
    md.push_str("## 4. 运行时策略组状态\n");
    if inputs.runtime_groups.is_empty() {
        md.push_str("- 无可用运行时策略组状态（内核未运行或直连模式）\n\n");
    } else {
        for group in &inputs.runtime_groups {
            let delay_text = match group.delay_ms {
                Some(0) => "timeout".to_string(),
                Some(ms) if ms > 0 => format!("{ms}ms"),
                _ => "untested".to_string(),
            };
            let fixed_text = group
                .fixed
                .as_deref()
                .filter(|value| !value.is_empty())
                .map(|value| format!(", fixed={value}"))
                .unwrap_or_default();
            md.push_str(&format!(
                "- {} ({}) -> {} ({}{})\n",
                group.name, group.group_type, group.now, delay_text, fixed_text
            ));
        }
        md.push('\n');
    }

    // 5. Redacted config skeleton
    md.push_str("## 5. 脱敏配置骨架\n");
    if let Some(err) = inputs.runtime_error.as_deref() {
        md.push_str(&format!(
            "- 读取运行配置失败: {}\n\n",
            redact_free_text(err, &mut stats)
        ));
    } else if let Some(runtime) = inputs.runtime_config.as_ref() {
        let skeleton = build_redacted_config_skeleton(runtime, &mut stats);
        let yaml = serde_yaml::to_string(&skeleton).unwrap_or_else(|_| "{}".to_string());
        md.push_str("```yaml\n");
        md.push_str(yaml.trim_end());
        md.push_str("\n```\n\n");
    } else {
        md.push_str("- 当前无生效运行配置\n\n");
    }

    // 6. Override & core logs
    md.push_str("## 6. 覆写与内核日志摘要\n");
    if inputs.override_logs.is_empty() {
        md.push_str("- 覆写执行日志: 无错误记录\n");
    } else {
        for log in &inputs.override_logs {
            md.push_str(&format!(
                "- 覆写日志 {} ({}, id={}):\n```text\n{}\n```\n",
                log.name,
                log.ext,
                log.id,
                redact_free_text(&log.log_tail, &mut stats)
            ));
        }
    }

    if inputs.core_log_alerts.is_empty() && inputs.core_log_tail.is_empty() {
        md.push_str("- 内核日志尾部: 无可用日志\n");
    } else {
        if !inputs.core_log_alerts.is_empty() {
            md.push_str(&format!(
                "- 内核告警与错误日志 (最近 {} 条已脱敏):\n```text\n",
                inputs.core_log_alerts.len()
            ));
            for line in &inputs.core_log_alerts {
                md.push_str(&redact_free_text(line, &mut stats));
                md.push('\n');
            }
            md.push_str("```\n");
        }
        if !inputs.core_log_tail.is_empty() {
            md.push_str(&format!(
                "- 内核最近日志 (最近 {} 条，含 INFO，已脱敏):\n```text\n",
                inputs.core_log_tail.len()
            ));
            for line in &inputs.core_log_tail {
                md.push_str(&redact_free_text(line, &mut stats));
                md.push('\n');
            }
            md.push_str("```\n");
        }
    }

    if !inputs.view_logs.is_empty() {
        md.push_str(&format!(
            "- 日志页当前视图日志 (共 {} 条已脱敏):\n```text\n",
            inputs.view_logs.len()
        ));
        for line in &inputs.view_logs {
            md.push_str(&redact_free_text(line, &mut stats));
            md.push('\n');
        }
        md.push_str("```\n");
    }

    stats.bytes = md.len();
    AiDiagnosticBundleResult {
        markdown: md,
        stats,
    }
}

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
