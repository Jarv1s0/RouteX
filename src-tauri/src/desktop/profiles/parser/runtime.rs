use super::chains::inject_chain_proxies;
use super::merge::merge_profile_nodes;
use super::{parse_profile_yaml_value, value_name};
use crate::desktop::config_store::{
    read_app_config_store, read_controlled_config_store, read_profile_config,
};
use crate::desktop::foundation::{
    current_profile_runtime_config_revision, inject_quick_rules, merge_json,
    read_cached_profile_runtime_config, read_profile_text, runtime_config_modified_at_ms,
    write_cached_profile_runtime_config,
};
use crate::desktop::models::{CachedRuntimeConfig, CoreState, ProfileConfigData};
use crate::desktop::profiles::{
    active_profile_ids, apply_overrides_to_profile, apply_profile_only_overrides,
    attach_merged_profile_nodes, get_profile_item_from_config, primary_profile_id,
    ProfileMergeMember, ProfileMergeReport,
};
use crate::desktop::resources::configured_external_controller_address;
use crate::desktop::runtime_config::sanitize_runtime_profile_value;
use crate::desktop::*;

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

fn assemble_profile_runtime_details(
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
        let primary_id = current.as_deref().unwrap_or_default();
        let mut loaded_profiles = Vec::new();
        for profile_id in &active_ids {
            let item = get_profile_item_from_config(profile_config, Some(profile_id));
            let text = match read_or_override_profile_text(app, profile_id, override_profile) {
                Ok(text) => text,
                Err(_) if item.is_none() => continue,
                Err(error) => return Err(error),
            };
            let mut profile_doc = parse_profile_yaml_value(&text)?;
            // Secondary profiles only run their own profile-bound overrides before merging;
            // primary + global overrides run once on the merged node pool below.
            if profile_id != primary_id {
                apply_profile_only_overrides(
                    app,
                    Some(profile_id),
                    &mut profile_doc,
                    write_override_logs,
                )?;
            }
            let display_name = item
                .map(|value| value.name)
                .filter(|name| !name.trim().is_empty())
                .unwrap_or_else(|| profile_id.clone());
            loaded_profiles.push((profile_id.clone(), display_name, profile_doc));
        }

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
        apply_overrides_to_profile(
            app,
            current.as_deref(),
            &mut merged_profile,
            write_override_logs,
        )?;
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

fn strip_profile_managed_runtime_fields(profile: &mut Value) {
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
