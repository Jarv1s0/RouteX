use super::downloader::download_geo_data_file;
use super::manifest::{
    geodata_manifest_matches_file, manifest_path, read_manifest_resilient, GeoManifestEntry,
    GeoManifestFile,
};
use super::validator::validate_geo_data_file;
use super::{geo_data_file_name, GeoDataStatusItem, GEO_DATA_KEYS};
use crate::desktop::config_store::{read_controlled_config_store, read_profile_config};
use crate::desktop::foundation::merge_json;
use crate::desktop::fs_utils::{app_data_root, app_geodata_root_path, app_runtime_root_path};
use crate::desktop::geo_detection::detect_required_geo_keys;
use crate::desktop::models::CoreState;
use crate::desktop::profiles::{
    build_profile_item, compute_active_profiles_config, compute_change_current_profile_config,
    current_profile_runtime_config, preview_candidate_runtime_config, profile_affects_runtime,
    PreparedProfileSubmission,
};
use crate::desktop::runtime_dir::{
    migrate_legacy_geodata_to_shared, resolve_bundled_geodata_source,
};
use crate::desktop::*;

fn is_non_empty_file(path: &Path) -> bool {
    fs::metadata(path)
        .map(|meta| meta.is_file() && meta.len() > 0)
        .unwrap_or(false)
}

fn is_geodata_path_valid(
    key: &str,
    path: &Path,
    manifest_entry: Option<&GeoManifestEntry>,
) -> bool {
    let Ok(meta) = fs::metadata(path) else {
        return false;
    };
    if !meta.is_file() || meta.len() == 0 {
        return false;
    }
    match manifest_entry {
        Some(entry) if entry.size_bytes == meta.len() => geodata_manifest_matches_file(entry, path),
        Some(_) => false,
        None => validate_geo_data_file(key, path).is_ok(),
    }
}

#[cfg(test)]
pub(crate) fn is_shared_geodata_valid(geodata_dir: &Path, key: &str) -> Result<bool, String> {
    let file_name = geo_data_file_name(key)?;
    let manifest = read_manifest_resilient(&manifest_path(geodata_dir));
    Ok(is_geodata_path_valid(
        key,
        &geodata_dir.join(file_name),
        manifest.entries.get(key),
    ))
}

fn is_geo_key_available_in_paths(
    app: &tauri::AppHandle,
    geodata_dir: &Path,
    manifest: &GeoManifestFile,
    active_work_dir: Option<&Path>,
    key: &str,
) -> Result<bool, String> {
    let file_name = geo_data_file_name(key)?;
    if is_geodata_path_valid(key, &geodata_dir.join(file_name), manifest.entries.get(key)) {
        return Ok(true);
    }

    if let Some(dir) = active_work_dir {
        if is_geodata_path_valid(key, &dir.join(file_name), None) {
            return Ok(true);
        }
    }

    if let Some(bundled_path) = resolve_bundled_geodata_source(app, file_name) {
        if is_non_empty_file(&bundled_path) {
            return Ok(true);
        }
    }

    Ok(false)
}

pub(crate) fn get_geo_data_status(
    app: &tauri::AppHandle,
    state: &State<'_, CoreState>,
) -> Result<Vec<GeoDataStatusItem>, String> {
    let app_root = app_data_root(app)?;
    let geodata_dir = app_geodata_root_path(&app_root);
    let active_work_dir = state
        .runtime
        .lock()
        .map_err(|e| e.to_string())?
        .work_dir
        .clone();
    let manifest = read_manifest_resilient(&manifest_path(&geodata_dir));

    let mut items = Vec::with_capacity(GEO_DATA_KEYS.len());
    for key in GEO_DATA_KEYS {
        let available = is_geo_key_available_in_paths(
            app,
            &geodata_dir,
            &manifest,
            active_work_dir.as_deref(),
            key,
        )?;

        items.push(GeoDataStatusItem {
            key: key.to_string(),
            available,
        });
    }

    Ok(items)
}

pub(crate) fn is_geo_data_key_available_locally(
    app: &tauri::AppHandle,
    state: &State<'_, CoreState>,
    key: &str,
) -> Result<bool, String> {
    let _file_name = geo_data_file_name(key)?;
    let active_work_dir = state
        .runtime
        .lock()
        .map_err(|e| e.to_string())?
        .work_dir
        .clone();
    let app_root = app_data_root(app)?;
    let geodata_dir = app_geodata_root_path(&app_root);
    let runtime_root = app_runtime_root_path(&app_root);
    let mut legacy_dirs = Vec::new();
    if let Some(dir) = active_work_dir.as_ref() {
        legacy_dirs.push(dir.clone());
    }
    legacy_dirs.push(runtime_root);
    let _ = migrate_legacy_geodata_to_shared(&geodata_dir, &legacy_dirs);

    let manifest = read_manifest_resilient(&manifest_path(&geodata_dir));
    is_geo_key_available_in_paths(app, &geodata_dir, &manifest, active_work_dir.as_deref(), key)
}

pub(crate) fn ensure_geo_data_ready_for_candidate_config(
    app: &tauri::AppHandle,
    state: &State<'_, CoreState>,
    candidate_runtime: &Value,
) -> Result<(), String> {
    let required_keys = detect_required_geo_keys(candidate_runtime);
    if required_keys.is_empty() {
        return Ok(());
    }

    let geox_urls = candidate_runtime.get("geox-url").and_then(Value::as_object);
    for key in required_keys {
        if is_geo_data_key_available_locally(app, state, key)? {
            continue;
        }
        let override_url = geox_urls
            .and_then(|map| map.get(key))
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|value| !value.is_empty());
        download_geo_data_file(app, state, key, override_url, false).map_err(|error| {
            let file_name = geo_data_file_name(key).unwrap_or(key);
            format!(
                "当前配置需要 {file_name}，自动按需下载失败：{error}\n\n请检查网络或镜像设置，或前往「规则 - GeoData」手动离线导入 {file_name}；现有配置保持不变。"
            )
        })?;
    }

    Ok(())
}

pub(crate) fn preflight_geo_data_for_profile_change(
    app: &tauri::AppHandle,
    state: &State<'_, CoreState>,
    profile_id: &str,
) -> Result<(), String> {
    let current_config = read_profile_config(app)?;
    let candidate_config = compute_change_current_profile_config(&current_config, profile_id);
    let candidate_runtime = preview_candidate_runtime_config(app, &candidate_config, None, None)?;
    ensure_geo_data_ready_for_candidate_config(app, state, &candidate_runtime)
}

pub(crate) fn preflight_geo_data_for_active_profiles(
    app: &tauri::AppHandle,
    state: &State<'_, CoreState>,
    ids: &[String],
    current: Option<&str>,
) -> Result<(), String> {
    let current_config = read_profile_config(app)?;
    let candidate_config = compute_active_profiles_config(&current_config, ids, current);
    let candidate_runtime = preview_candidate_runtime_config(app, &candidate_config, None, None)?;
    ensure_geo_data_ready_for_candidate_config(app, state, &candidate_runtime)
}

pub(crate) fn preflight_geo_data_for_profile_text(
    app: &tauri::AppHandle,
    state: &State<'_, CoreState>,
    profile_id: &str,
    content: &str,
) -> Result<(), String> {
    let current_config = read_profile_config(app)?;
    if !profile_affects_runtime(&current_config, profile_id) {
        return Ok(());
    }
    let candidate_runtime =
        preview_candidate_runtime_config(app, &current_config, Some((profile_id, content)), None)?;
    ensure_geo_data_ready_for_candidate_config(app, state, &candidate_runtime)
}

pub(crate) fn preflight_geo_data_for_profile_submission(
    app: &tauri::AppHandle,
    state: &State<'_, CoreState>,
    submission: &PreparedProfileSubmission,
) -> Result<(), String> {
    if !submission.runtime_profile_affected {
        return Ok(());
    }

    let mut candidate_config = read_profile_config(app)?;
    let mut next_item = build_profile_item(
        submission.item.clone(),
        submission.existing.as_ref(),
        submission.content.is_some(),
    );
    next_item.id = submission.id.clone();

    if let Some(index) = candidate_config
        .items
        .iter()
        .position(|item| item.id == submission.id)
    {
        candidate_config.items[index] = next_item;
    } else {
        candidate_config.items.push(next_item);
    }

    if candidate_config.current.is_none() {
        candidate_config.current = Some(submission.id.clone());
        candidate_config.actives = Some(vec![submission.id.clone()]);
    }

    let candidate_runtime = preview_candidate_runtime_config(
        app,
        &candidate_config,
        submission
            .content
            .as_deref()
            .map(|text| (submission.id.as_str(), text)),
        None,
    )?;
    ensure_geo_data_ready_for_candidate_config(app, state, &candidate_runtime)
}

pub(crate) fn preflight_geo_data_for_controlled_patch(
    app: &tauri::AppHandle,
    state: &State<'_, CoreState>,
    patch: Option<&Value>,
) -> Result<(), String> {
    let current_config = read_profile_config(app)?;
    let candidate_runtime = preview_candidate_runtime_config(app, &current_config, None, patch)?;
    ensure_geo_data_ready_for_candidate_config(app, state, &candidate_runtime)
}

pub(crate) fn preflight_geo_data_for_restart(
    app: &tauri::AppHandle,
    state: &State<'_, CoreState>,
    config_patch: Option<&Value>,
) -> Result<(), String> {
    let mut candidate_runtime = current_profile_runtime_config(app)?;
    if let Some(patch) = config_patch {
        merge_json(&mut candidate_runtime, patch);
    }
    ensure_geo_data_ready_for_candidate_config(app, state, &candidate_runtime)
}

pub(crate) fn preflight_geo_data_for_quick_rule_type(
    app: &tauri::AppHandle,
    state: &State<'_, CoreState>,
    rule_type: &str,
) -> Result<(), String> {
    let normalized = rule_type.trim().to_ascii_uppercase();
    let required_key = match normalized.as_str() {
        "IP-ASN" => Some("asn"),
        "GEOSITE" => Some("geosite"),
        "GEOIP" | "SRC-GEOIP" => {
            let geodata_mode = read_controlled_config_store(app)
                .ok()
                .and_then(|value| value.get("geodata-mode").and_then(Value::as_bool))
                .unwrap_or(false);
            Some(if geodata_mode { "geoip" } else { "mmdb" })
        }
        _ => None,
    };

    let Some(key) = required_key else {
        return Ok(());
    };
    if is_geo_data_key_available_locally(app, state, key)? {
        return Ok(());
    }
    download_geo_data_file(app, state, key, None, false)
}
