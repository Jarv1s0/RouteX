use std::collections::BTreeMap;

use super::{
    AiDiagnosticRedactionStats, MAX_RULES_HEAD, MAX_RULES_TAIL, SENSITIVE_KEY_TOKENS,
    WHITELISTED_GENERAL_KEYS,
};
use crate::desktop::*;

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
            .find(|ch: char| {
                ch == sep
                    || ch == '/'
                    || ch == '\\'
                    || ch.is_whitespace()
                    || matches!(ch, '"' | '\'' | ':' | ',' | ')' | ']')
            })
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

pub(super) fn build_redacted_config_skeleton(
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
    if obj
        .get("secret")
        .and_then(Value::as_str)
        .is_some_and(|s| !s.is_empty())
    {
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
            for opt_key in [
                "filter",
                "exclude-filter",
                "include-all",
                "include-all-proxies",
                "include-all-providers",
            ] {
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
