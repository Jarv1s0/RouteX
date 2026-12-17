use crate::desktop::config_store::{read_app_config_store, read_chains_config, read_controlled_config_store, read_profile_config};
use crate::desktop::foundation::{current_profile_runtime_config_revision, inject_quick_rules, merge_json, read_cached_profile_runtime_config, read_profile_text, runtime_config_modified_at_ms, write_cached_profile_runtime_config};
use crate::desktop::fs_utils::validate_single_path_segment;
use crate::desktop::models::{CachedRuntimeConfig, CoreState, ProfileConfigData};
use crate::desktop::profiles::{ProfileMergeDiscard, ProfileMergeMember, ProfileMergeRename, ProfileMergeReport, active_profile_ids, apply_overrides_to_profile, attach_merged_profile_nodes, get_profile_item_from_config, primary_profile_id, profile_merge_provider_dialers};
use crate::desktop::resources::configured_external_controller_address;
use crate::desktop::runtime_config::sanitize_runtime_profile_value;
use super::super::*;

pub(crate) fn value_name(value: &Value) -> Option<String> {
    value
        .as_object()
        .and_then(|object| object.get("name"))
        .and_then(Value::as_str)
        .map(str::to_string)
}

pub(crate) fn array_string_values(value: Option<&Value>) -> Vec<String> {
    value
        .and_then(Value::as_array)
        .map(|items| {
            items
                .iter()
                .filter_map(Value::as_str)
                .filter(|item| !item.is_empty())
                .map(str::to_string)
                .collect::<Vec<_>>()
        })
        .unwrap_or_default()
}

pub(crate) fn escape_regex_text(input: &str) -> String {
    let mut escaped = String::with_capacity(input.len());
    for ch in input.chars() {
        if matches!(
            ch,
            '\\' | '.' | '+' | '*' | '?' | '^' | '$' | '(' | ')' | '[' | ']' | '{' | '}' | '|'
        ) {
            escaped.push('\\');
        }
        escaped.push(ch);
    }
    escaped
}

pub(crate) fn can_reach(graph: &HashMap<String, HashSet<String>>, start: &str, end: &str) -> bool {
    if start == end {
        return true;
    }

    let mut queue = VecDeque::from([start.to_string()]);
    let mut visited = HashSet::from([start.to_string()]);

    while let Some(node) = queue.pop_front() {
        if node == end {
            return true;
        }

        if let Some(neighbors) = graph.get(&node) {
            for next in neighbors {
                if visited.insert(next.clone()) {
                    queue.push_back(next.clone());
                }
            }
        }
    }

    false
}

pub(crate) fn inject_chain_proxies(
    profile: &mut Value,
    app: &tauri::AppHandle,
) -> Result<(), String> {
    let chains_config = read_chains_config(app)?;
    if chains_config.items.is_empty() {
        return Ok(());
    }

    let Some(profile_object) = profile.as_object_mut() else {
        return Ok(());
    };

    let mut proxies = profile_object
        .get("proxies")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();
    let mut proxy_groups = profile_object
        .get("proxy-groups")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();

    let mut dependency_graph = HashMap::<String, HashSet<String>>::new();

    for group in &proxy_groups {
        let Some(group_name) = value_name(group) else {
            continue;
        };

        let neighbors = dependency_graph.entry(group_name).or_default();
        if let Some(group_object) = group.as_object() {
            for proxy_name in array_string_values(group_object.get("proxies")) {
                neighbors.insert(proxy_name);
            }
        }
    }

    for proxy in &proxies {
        let Some(proxy_object) = proxy.as_object() else {
            continue;
        };
        let Some(proxy_name) = proxy_object.get("name").and_then(Value::as_str) else {
            continue;
        };
        let Some(dialer_proxy) = proxy_object.get("dialer-proxy").and_then(Value::as_str) else {
            continue;
        };

        dependency_graph
            .entry(proxy_name.to_string())
            .or_default()
            .insert(dialer_proxy.to_string());
    }

    let mut active_chains = chains_config
        .items
        .into_iter()
        .filter(|chain| chain.enabled.unwrap_or(true))
        .filter(|chain| {
            !chain.name.trim().is_empty()
                && !chain.target_proxy.trim().is_empty()
                && !chain.dialer_proxy.trim().is_empty()
        })
        .collect::<Vec<_>>();

    if !active_chains.is_empty() {
        let chain_names = active_chains
            .iter()
            .map(|chain| escape_regex_text(&chain.name))
            .collect::<Vec<_>>()
            .join("|");

        for group in &mut proxy_groups {
            let Some(group_object) = group.as_object_mut() else {
                continue;
            };

            let has_filter = group_object
                .get("filter")
                .and_then(Value::as_str)
                .map(|value| !value.is_empty())
                .unwrap_or(false)
                || group_object
                    .get("_filter")
                    .and_then(Value::as_str)
                    .map(|value| !value.is_empty())
                    .unwrap_or(false);

            if !has_filter {
                continue;
            }

            let current_exclude = group_object
                .get("exclude-filter")
                .and_then(Value::as_str)
                .unwrap_or("");

            let next_exclude = if current_exclude.is_empty() {
                chain_names.clone()
            } else {
                format!("{current_exclude}|{chain_names}")
            };

            group_object.insert("exclude-filter".to_string(), Value::String(next_exclude));
        }
    }

    for chain in &active_chains {
        let dependencies = dependency_graph.entry(chain.name.clone()).or_default();
        dependencies.insert(chain.dialer_proxy.clone());
        dependencies.insert(chain.target_proxy.clone());
    }

    let mut safe_chains = Vec::new();
    for mut chain in active_chains.drain(..) {
        let neighbors = dependency_graph
            .get(&chain.name)
            .cloned()
            .unwrap_or_default();

        let is_self_loop = neighbors
            .iter()
            .any(|neighbor| can_reach(&dependency_graph, neighbor, &chain.name));
        if is_self_loop {
            continue;
        }

        if !chain.target_groups.is_empty() {
            let mut safe_target_groups = Vec::new();
            for group_name in &chain.target_groups {
                if can_reach(&dependency_graph, &chain.name, group_name) {
                    continue;
                }

                safe_target_groups.push(group_name.clone());
                dependency_graph
                    .entry(group_name.clone())
                    .or_default()
                    .insert(chain.name.clone());
            }
            chain.target_groups = safe_target_groups;
        }

        safe_chains.push(chain);
    }

    let builtin_names = HashSet::from([
        "DIRECT".to_string(),
        "REJECT".to_string(),
        "COMPATIBLE".to_string(),
    ]);

    for chain in safe_chains {
        proxies.retain(|proxy| value_name(proxy).as_deref() != Some(chain.name.as_str()));

        let target_proxy_config = proxies
            .iter()
            .find(|proxy| value_name(proxy).as_deref() == Some(chain.target_proxy.as_str()))
            .cloned();
        let Some(mut chain_proxy) = target_proxy_config else {
            continue;
        };

        let target_exists = proxies
            .iter()
            .any(|proxy| value_name(proxy).as_deref() == Some(chain.target_proxy.as_str()))
            || proxy_groups
                .iter()
                .any(|group| value_name(group).as_deref() == Some(chain.target_proxy.as_str()));
        if !target_exists {
            continue;
        }

        let dialer_exists = builtin_names.contains(&chain.dialer_proxy)
            || proxies
                .iter()
                .any(|proxy| value_name(proxy).as_deref() == Some(chain.dialer_proxy.as_str()))
            || proxy_groups
                .iter()
                .any(|group| value_name(group).as_deref() == Some(chain.dialer_proxy.as_str()));
        if !dialer_exists {
            continue;
        }

        if let Some(chain_proxy_object) = chain_proxy.as_object_mut() {
            chain_proxy_object.insert("name".to_string(), Value::String(chain.name.clone()));
            chain_proxy_object.insert(
                "dialer-proxy".to_string(),
                Value::String(chain.dialer_proxy.clone()),
            );
        }

        proxies.push(chain_proxy);

        for group_name in &chain.target_groups {
            let Some(target_group) = proxy_groups
                .iter_mut()
                .find(|group| value_name(group).as_deref() == Some(group_name.as_str()))
            else {
                continue;
            };

            let Some(target_group_object) = target_group.as_object_mut() else {
                continue;
            };

            let proxies_entry = target_group_object
                .entry("proxies".to_string())
                .or_insert_with(|| Value::Array(Vec::new()));
            if !proxies_entry.is_array() {
                *proxies_entry = Value::Array(Vec::new());
            }

            let Some(group_proxy_array) = proxies_entry.as_array_mut() else {
                continue;
            };

            let already_exists = group_proxy_array
                .iter()
                .any(|value| value.as_str() == Some(chain.name.as_str()));
            if !already_exists {
                group_proxy_array.push(Value::String(chain.name.clone()));
            }
        }
    }

    profile_object.insert("proxies".to_string(), Value::Array(proxies));
    profile_object.insert("proxy-groups".to_string(), Value::Array(proxy_groups));
    Ok(())
}

pub(crate) fn build_merged_name(prefix: &str, name: &str) -> String {
    format!("[{prefix}] {name}")
}

pub(crate) fn create_unique_name(base: &str, taken: &mut HashSet<String>, prefix: &str) -> String {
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

pub(crate) fn is_absolute_config_path(config_path: &str) -> bool {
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

pub(crate) fn map_named_reference(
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

pub(crate) fn parse_profile_yaml_value(text: &str) -> Result<Value, String> {
    let trimmed = text.trim();
    if trimmed.is_empty() {
        return Ok(json!({}));
    }

    let value = serde_yaml::from_str::<Value>(trimmed).map_err(|e| e.to_string())?;
    if value.is_object() {
        Ok(value)
    } else {
        Err("配置内容必须是 Mihomo YAML 对象".to_string())
    }
}

pub(crate) const JS_OVERRIDE_LOOP_ITERATION_LIMIT: u64 = 1_000_000;
pub(crate) const JS_OVERRIDE_RECURSION_LIMIT: usize = 128;

pub(crate) fn current_profile_runtime_config(app: &tauri::AppHandle) -> Result<Value, String> {
    current_profile_runtime_details(app).map(|(value, _)| value)
}

fn read_or_override_profile_text(
    app: &tauri::AppHandle,
    profile_id: &str,
    override_profile: Option<(&str, &str)>,
) -> Result<String, String> {
    if let Some((target_id, content)) = override_profile {
        if target_id == profile_id {
            return Ok(content.to_string());
        }
    }
    read_profile_text(app, profile_id)
}

pub(crate) fn assemble_profile_runtime_details(
    app: &tauri::AppHandle,
    profile_config: &ProfileConfigData,
    override_profile: Option<(&str, &str)>,
    controlled_patch: Option<&Value>,
    write_override_logs: bool,
) -> Result<(Value, ProfileMergeReport), String> {
    let active_ids = active_profile_ids(profile_config);
    let current = primary_profile_id(profile_config, &active_ids);
    let mut report = ProfileMergeReport {
        primary_id: current.clone(),
        ..Default::default()
    };
    let app_config = read_app_config_store(app)?;
    let control_dns = app_config
        .get("controlDns")
        .and_then(Value::as_bool)
        .unwrap_or(true);
    let control_sniff = app_config
        .get("controlSniff")
        .and_then(Value::as_bool)
        .unwrap_or(true);

    let mut profile_value = if active_ids.len() > 1 {
        let mut loaded_profiles = Vec::new();
        for profile_id in &active_ids {
            let item = get_profile_item_from_config(profile_config, Some(profile_id));
            let text = match read_or_override_profile_text(app, profile_id, override_profile) {
                Ok(text) => text,
                Err(_) if item.is_none() => continue,
                Err(error) => return Err(error),
            };
            let raw_profile = parse_profile_yaml_value(&text)?;
            let mut overridden_profile = raw_profile.clone();
            apply_overrides_to_profile(
                app,
                Some(profile_id),
                &mut overridden_profile,
                write_override_logs,
            )?;
            let display_name = item
                .map(|value| value.name)
                .filter(|name| !name.trim().is_empty())
                .unwrap_or_else(|| profile_id.clone());
            loaded_profiles.push((profile_id.clone(), display_name, overridden_profile));
        }

        let primary_id = current.as_deref().unwrap_or_default();
        let primary_profile = loaded_profiles
            .iter()
            .find(|(profile_id, _, _)| profile_id == primary_id)
            .or_else(|| loaded_profiles.first())
            .map(|(_, _, profile)| profile.clone())
            .unwrap_or_else(|| json!({}));

        let mut merged_profile = primary_profile;
        if let Some((id, name, value)) = loaded_profiles.iter().find(|(id, _, _)| id == primary_id)
        {
            report.members.push(ProfileMergeMember {
                id: id.clone(),
                name: name.clone(),
                primary: true,
                nodes: value
                    .get("proxies")
                    .and_then(Value::as_array)
                    .map(|nodes| nodes.iter().filter_map(value_name).collect())
                    .unwrap_or_default(),
                providers: value
                    .get("proxy-providers")
                    .and_then(Value::as_object)
                    .map(|providers| providers.keys().cloned().collect())
                    .unwrap_or_default(),
                ..Default::default()
            });
        }
        for (profile_id, profile_name, profile_value) in loaded_profiles {
            if profile_id == primary_id {
                continue;
            }
            report.members.push(merge_profile_nodes(
                &mut merged_profile,
                &profile_value,
                &profile_id,
                &profile_name,
            ));
        }
        merged_profile
    } else if let Some(profile_id) = current.as_deref() {
        let mut profile = parse_profile_yaml_value(&read_or_override_profile_text(
            app,
            profile_id,
            override_profile,
        )?)?;
        apply_overrides_to_profile(app, current.as_deref(), &mut profile, write_override_logs)?;
        report.members.push(ProfileMergeMember {
            id: profile_id.to_string(),
            name: get_profile_item_from_config(profile_config, Some(profile_id))
                .map(|item| item.name)
                .unwrap_or_default(),
            primary: true,
            nodes: profile
                .get("proxies")
                .and_then(Value::as_array)
                .map(|nodes| nodes.iter().filter_map(value_name).collect())
                .unwrap_or_default(),
            providers: profile
                .get("proxy-providers")
                .and_then(Value::as_object)
                .map(|providers| providers.keys().cloned().collect())
                .unwrap_or_default(),
            ..Default::default()
        });
        profile
    } else {
        json!({})
    };

    strip_profile_managed_runtime_fields(&mut profile_value);

    let mut controlled_config = read_controlled_config_store(app)?;
    if let Some(patch) = controlled_patch {
        merge_json(&mut controlled_config, patch);
    }
    if let Some(controlled_object) = controlled_config.as_object_mut() {
        if !control_dns {
            controlled_object.remove("dns");
            controlled_object.remove("hosts");
        }
        if !control_sniff {
            controlled_object.remove("sniffer");
        }
    }

    merge_json(&mut profile_value, &controlled_config);
    let target_names = current
        .as_ref()
        .and_then(|id| profile_config.merge_targets.get(id))
        .cloned()
        .unwrap_or_default();
    attach_merged_profile_nodes(&mut profile_value, &target_names, &mut report);
    inject_chain_proxies(&mut profile_value, app)?;
    sanitize_runtime_profile_value(&mut profile_value, control_dns, control_sniff);
    inject_quick_rules(app, &mut profile_value)?;

    Ok((profile_value, report))
}

pub(crate) fn preview_candidate_runtime_config(
    app: &tauri::AppHandle,
    profile_config: &ProfileConfigData,
    override_profile: Option<(&str, &str)>,
    controlled_patch: Option<&Value>,
) -> Result<Value, String> {
    assemble_profile_runtime_details(
        app,
        profile_config,
        override_profile,
        controlled_patch,
        false,
    )
    .map(|(value, _)| value)
}

pub(crate) fn current_profile_runtime_details(
    app: &tauri::AppHandle,
) -> Result<(Value, ProfileMergeReport), String> {
    let cache_revision = current_profile_runtime_config_revision();
    if let Some(cached) = read_cached_profile_runtime_config(cache_revision) {
        return Ok(cached);
    }

    let profile_config = read_profile_config(app)?;
    let (profile_value, report) =
        assemble_profile_runtime_details(app, &profile_config, None, None, true)?;
    write_cached_profile_runtime_config(cache_revision, &profile_value, &report);

    Ok((profile_value, report))
}

pub(crate) fn strip_profile_managed_runtime_fields(profile: &mut Value) {
    let Some(config) = profile.as_object_mut() else {
        return;
    };

    for key in [
        "port",
        "socks-port",
        "redir-port",
        "tproxy-port",
        "mixed-port",
        "external-controller",
        "external-controller-pipe",
        "external-controller-unix",
        "external-controller-cors",
        "external-ui",
        "external-ui-url",
        "authentication",
        "skip-auth-prefixes",
    ] {
        config.remove(key);
    }
}

pub(crate) fn current_runtime_value(
    app: &tauri::AppHandle,
    state: &State<'_, CoreState>,
) -> Result<Value, String> {
    let config_path = {
        let runtime = state.runtime.lock().map_err(|e| e.to_string())?;
        runtime.config_path.clone()
    };

    if let Some(config_path) = config_path {
        let modified_at_ms = runtime_config_modified_at_ms(&config_path);
        if let Some(runtime) = state
            .runtime
            .lock()
            .map_err(|e| e.to_string())?
            .cached_runtime_config
            .clone()
        {
            if runtime.path == config_path && runtime.modified_at_ms == modified_at_ms {
                return Ok(runtime.value);
            }
        }

        if config_path.exists() {
            let text = fs::read_to_string(&config_path).map_err(|e| e.to_string())?;
            let yaml = serde_yaml::from_str::<Value>(&text).map_err(|e| e.to_string())?;

            let mut runtime = state.runtime.lock().map_err(|e| e.to_string())?;
            if runtime.config_path.as_ref() == Some(&config_path) {
                runtime.cached_runtime_config = Some(CachedRuntimeConfig {
                    path: config_path,
                    modified_at_ms,
                    value: yaml.clone(),
                });
            }

            return Ok(yaml);
        }
    }

    current_profile_runtime_config(app)
}

pub(crate) fn current_runtime_value_for_renderer(
    app: &tauri::AppHandle,
    state: &State<'_, CoreState>,
) -> Result<Value, String> {
    let mut value = current_runtime_value(app, state)?;

    let Some(object) = value.as_object_mut() else {
        return Ok(value);
    };

    match configured_external_controller_address(Some(&read_controlled_config_store(app)?)) {
        Some(external_controller) => {
            object.insert(
                "external-controller".to_string(),
                Value::String(external_controller),
            );
        }
        None => {
            object.remove("external-controller");
        }
    }

    Ok(value)
}
