use super::value_name;
use crate::desktop::fs_utils::validate_single_path_segment;
use crate::desktop::profiles::{
    profile_merge_provider_dialers, ProfileMergeDiscard, ProfileMergeMember, ProfileMergeRename,
};
use crate::desktop::*;

fn build_merged_name(prefix: &str, name: &str) -> String {
    format!("[{prefix}] {name}")
}

fn create_unique_name(base: &str, taken: &mut HashSet<String>, prefix: &str) -> String {
    if taken.insert(base.to_string()) {
        return base.to_string();
    }

    let mut index = 1;
    let mut candidate = build_merged_name(prefix, base);
    while taken.contains(&candidate) {
        index += 1;
        candidate = format!("{} ({index})", build_merged_name(prefix, base));
    }
    taken.insert(candidate.clone());
    candidate
}

fn is_absolute_config_path(config_path: &str) -> bool {
    let normalized = config_path.replace('\\', "/");
    normalized.starts_with('/')
        || normalized
            .chars()
            .nth(1)
            .map(|value| value == ':')
            .unwrap_or(false)
}

pub(crate) fn rewrite_provider_path(provider: &mut Value, profile_id: &str) -> Result<(), String> {
    let Some(provider_object) = provider.as_object_mut() else {
        return Ok(());
    };
    let Some(path_value) = provider_object.get("path").and_then(Value::as_str) else {
        return Ok(());
    };
    let trimmed = path_value.trim();
    if trimmed.is_empty() {
        return Ok(());
    }
    if trimmed.contains('\0') {
        return Err("Provider 路径包含非法空字节".to_string());
    }

    validate_single_path_segment(profile_id, "订阅 ID")?;
    let normalized = trimmed.replace('\\', "/");
    if is_absolute_config_path(trimmed) || normalized.starts_with('/') {
        return Err(format!("次级订阅不允许使用绝对或 UNC Provider 路径: {trimmed}"));
    }

    let mut clean_segments = Vec::new();
    for segment in normalized.split('/') {
        if segment.is_empty() || segment == "." {
            continue;
        }
        if segment == ".." {
            return Err(format!("次级订阅 Provider 路径不允许目录穿越: {trimmed}"));
        }
        clean_segments.push(segment);
    }
    if clean_segments.is_empty() {
        return Err(format!("次级订阅 Provider 路径无效: {trimmed}"));
    }

    provider_object.insert(
        "path".to_string(),
        Value::String(format!("merged-profiles/{profile_id}/{}", clean_segments.join("/"))),
    );
    Ok(())
}

fn map_named_reference(
    name: &str,
    proxy_name_map: &HashMap<String, String>,
    group_name_map: &HashMap<String, String>,
) -> String {
    proxy_name_map
        .get(name)
        .or_else(|| group_name_map.get(name))
        .cloned()
        .unwrap_or_else(|| name.to_string())
}

pub(crate) fn merge_profile_nodes(
    target_profile: &mut Value,
    source_profile: &Value,
    profile_id: &str,
    profile_name: &str,
) -> ProfileMergeMember {
    let mut report = ProfileMergeMember {
        id: profile_id.to_string(),
        name: profile_name.to_string(),
        ..Default::default()
    };
    let Some(target_object) = target_profile.as_object_mut() else {
        return report;
    };
    let Some(source_object) = source_profile.as_object() else {
        return report;
    };

    let mut target_proxies = target_object
        .get("proxies")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();
    let target_groups = target_object
        .get("proxy-groups")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();
    let mut target_proxy_providers = target_object
        .get("proxy-providers")
        .and_then(Value::as_object)
        .cloned()
        .unwrap_or_default();

    let source_proxies = source_object
        .get("proxies")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();
    let source_groups = source_object
        .get("proxy-groups")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();
    let source_proxy_providers = source_object
        .get("proxy-providers")
        .and_then(Value::as_object)
        .cloned()
        .unwrap_or_default();

    let proxy_names = target_proxies
        .iter()
        .filter_map(value_name)
        .collect::<HashSet<_>>();
    let group_names = target_groups
        .iter()
        .filter_map(value_name)
        .collect::<HashSet<_>>();
    let mut provider_names = target_proxy_providers
        .keys()
        .cloned()
        .collect::<HashSet<_>>();
    let builtin_names = ["DIRECT", "REJECT", "COMPATIBLE", "PASS"]
        .into_iter()
        .map(str::to_string)
        .collect::<HashSet<_>>();
    let mut taken_names = proxy_names.clone();
    taken_names.extend(group_names.iter().cloned());
    taken_names.extend(builtin_names.iter().cloned());

    let mut group_name_map = HashMap::new();
    for group in &source_groups {
        if let Some(group_name) = value_name(group) {
            if group_names.contains(&group_name) {
                group_name_map.insert(group_name.clone(), group_name);
            }
        }
    }

    let mut proxy_name_map = HashMap::new();
    for proxy in &source_proxies {
        if let Some(proxy_name) = value_name(proxy) {
            let next_proxy_name = create_unique_name(&proxy_name, &mut taken_names, profile_name);
            if next_proxy_name != proxy_name {
                report.renamed.push(ProfileMergeRename {
                    kind: "node",
                    from: proxy_name.clone(),
                    to: next_proxy_name.clone(),
                });
            }
            proxy_name_map.insert(proxy_name, next_proxy_name);
        }
    }

    for (provider_name, mut provider) in source_proxy_providers {
        let next_name = create_unique_name(&provider_name, &mut provider_names, profile_name);
        if let Err(reason) = rewrite_provider_path(&mut provider, profile_id) {
            report.discarded_providers.push(ProfileMergeDiscard {
                name: next_name,
                dialer_proxy: format!("invalid-path:{reason}"),
            });
            continue;
        }
        if next_name != provider_name {
            report.renamed.push(ProfileMergeRename {
                kind: "provider",
                from: provider_name,
                to: next_name.clone(),
            });
        }
        if let Some(overrides) = provider.get_mut("override").and_then(Value::as_object_mut) {
            if let Some(dialer) = overrides.get("dialer-proxy").and_then(Value::as_str) {
                let resolved = map_named_reference(dialer, &proxy_name_map, &group_name_map);
                overrides.insert("dialer-proxy".to_string(), Value::String(resolved));
            }
        }
        if let Some(payload) = provider.get_mut("payload").and_then(Value::as_array_mut) {
            for node in payload {
                if let Some(dialer) = node.get("dialer-proxy").and_then(Value::as_str) {
                    node["dialer-proxy"] = Value::String(map_named_reference(
                        dialer,
                        &proxy_name_map,
                        &group_name_map,
                    ));
                }
            }
        }
        report.providers.push(next_name.clone());
        target_proxy_providers.insert(next_name, provider);
    }

    let mut merged_proxies = Vec::new();
    for proxy in source_proxies {
        let mut cloned_proxy = proxy;
        let Some(proxy_object) = cloned_proxy.as_object_mut() else {
            continue;
        };

        if let Some(proxy_name) = proxy_object.get("name").and_then(Value::as_str) {
            if let Some(mapped_name) = proxy_name_map.get(proxy_name) {
                proxy_object.insert("name".to_string(), Value::String(mapped_name.clone()));
            }
        }

        if let Some(dialer_proxy) = proxy_object.get("dialer-proxy").and_then(Value::as_str) {
            let resolved = map_named_reference(dialer_proxy, &proxy_name_map, &group_name_map);
            proxy_object.insert("dialer-proxy".to_string(), Value::String(resolved));
        }

        merged_proxies.push(cloned_proxy);
    }
    // A filtered node can itself be the dialer of another node. Recompute the
    // surviving names until removing a dependency no longer leaves dangling edges.
    loop {
        let surviving_names = merged_proxies
            .iter()
            .filter_map(value_name)
            .collect::<HashSet<_>>();
        let previous_len = merged_proxies.len();
        merged_proxies.retain(|proxy| {
            let keep = proxy
                .get("dialer-proxy")
                .and_then(Value::as_str)
                .is_none_or(|name| {
                    builtin_names.contains(name)
                        || proxy_names.contains(name)
                        || group_names.contains(name)
                        || surviving_names.contains(name)
                });
            if !keep {
                report.discarded.push(ProfileMergeDiscard {
                    name: value_name(proxy).unwrap_or_default(),
                    dialer_proxy: proxy["dialer-proxy"]
                        .as_str()
                        .unwrap_or_default()
                        .to_string(),
                });
            }
            keep
        });
        if merged_proxies.len() == previous_len {
            break;
        }
    }
    report.nodes = merged_proxies.iter().filter_map(value_name).collect();
    // A provider may refer to a secondary node/group that cannot survive the
    // merge. Drop that provider too, including from include-all provider groups.
    let mut unavailable_dialers = report
        .discarded
        .iter()
        .map(|node| node.name.clone())
        .collect::<HashSet<_>>();
    unavailable_dialers.extend(source_groups.iter().filter_map(value_name).filter(|name| {
        !group_names.contains(name) && !proxy_names.contains(name) && !report.nodes.contains(name)
    }));
    for name in &report.providers {
        if let Some(provider) = target_proxy_providers.get(name) {
            if let Some(dialer) = profile_merge_provider_dialers(provider)
                .into_iter()
                .find(|dialer| unavailable_dialers.contains(dialer))
            {
                report.discarded_providers.push(ProfileMergeDiscard {
                    name: name.clone(),
                    dialer_proxy: dialer,
                });
            }
        }
    }
    for provider in &report.discarded_providers {
        target_proxy_providers.remove(&provider.name);
    }
    report
        .providers
        .retain(|name| target_proxy_providers.contains_key(name));
    target_proxies.extend(merged_proxies);

    target_object.insert("proxies".to_string(), Value::Array(target_proxies));
    target_object.insert("proxy-groups".to_string(), Value::Array(target_groups));
    target_object.insert(
        "proxy-providers".to_string(),
        Value::Object(target_proxy_providers),
    );
    report
}
