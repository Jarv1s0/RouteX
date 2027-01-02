use crate::desktop::common::emit_ipc_event;
use crate::desktop::constants::{APP_CONFIG_FILE, CHAINS_CONFIG_FILE, CONTROLLED_CONFIG_FILE, MAX_TRAFFIC_DAILY_RECORDS, MAX_TRAFFIC_HOURLY_RECORDS, OVERRIDE_CONFIG_FILE, PROFILE_CONFIG_FILE, TRAFFIC_STATS_FILE};
use crate::desktop::core_process::{core_request, reload_core_config_process, restart_core_process};
use crate::desktop::foundation::{current_timestamp_ms, default_app_config_json, invalidate_profile_runtime_config_cache, invalidate_profile_runtime_config_cache_after, merge_json, normalize_profile_config};
use crate::desktop::fs_utils::{CONFIG_DIRECTORY_SWAP_LOCK, read_json_file, storage_file, write_compact_json_file, write_json_file};
use crate::desktop::models::{ChainsConfigData, CoreState, OverrideConfigData, ProfileConfigData, TrafficDailyStats, TrafficHourlyStats, TrafficStatsStore};
use crate::desktop::shell::surfaces::sync_shell_surfaces;
use super::*;

#[derive(Default)]
struct ConfigStoreCache {
    values: HashMap<PathBuf, Value>,
    profiles: Option<(PathBuf, ProfileConfigData)>,
    overrides: Option<(PathBuf, OverrideConfigData)>,
    chains: Option<(PathBuf, ChainsConfigData)>,
}

static CONFIG_STORE_CACHE: OnceLock<std::sync::RwLock<ConfigStoreCache>> = OnceLock::new();

fn config_store_cache() -> &'static std::sync::RwLock<ConfigStoreCache> {
    CONFIG_STORE_CACHE.get_or_init(|| std::sync::RwLock::new(ConfigStoreCache::default()))
}

pub(crate) fn invalidate_config_store_cache() {
    if let Ok(mut cache) = config_store_cache().write() {
        cache.values.clear();
        cache.profiles = None;
        cache.overrides = None;
        cache.chains = None;
    }
}

fn read_cached_value_at(path: &Path, default: Value) -> Result<Value, String> {
    if let Ok(cache) = config_store_cache().read() {
        if let Some(value) = cache.values.get(path) {
            return Ok(value.clone());
        }
    }
    let value = read_json_file(path)?.unwrap_or(default);
    if let Ok(mut cache) = config_store_cache().write() {
        cache.values.insert(path.to_path_buf(), value.clone());
    }
    Ok(value)
}

fn write_cached_value_at(path: &Path, value: &Value) -> Result<(), String> {
    write_json_file(path, value)?;
    if let Ok(mut cache) = config_store_cache().write() {
        cache.values.insert(path.to_path_buf(), value.clone());
    }
    Ok(())
}

pub(crate) fn read_value_store(
    app: &tauri::AppHandle,
    file_name: &str,
    default: Value,
) -> Result<Value, String> {
    let path = storage_file(app, file_name)?;
    read_cached_value_at(&path, default)
}

pub(crate) fn write_value_store(
    app: &tauri::AppHandle,
    file_name: &str,
    value: &Value,
) -> Result<(), String> {
    let path = storage_file(app, file_name)?;
    write_cached_value_at(&path, value)
}

pub(crate) fn read_traffic_stats_store(
    app: &tauri::AppHandle,
) -> Result<TrafficStatsStore, String> {
    let path = storage_file(app, TRAFFIC_STATS_FILE)?;
    let state = app.state::<CoreState>();
    let mut buffer = state.traffic_stats.lock().map_err(|e| e.to_string())?;
    Ok(buffer.load(&path)?.clone())
}

const TRAFFIC_STATS_FLUSH_INTERVAL: Duration = Duration::from_secs(30);

#[derive(Default)]
pub(crate) struct TrafficStatsBuffer {
    stats: Option<TrafficStatsStore>,
    dirty: bool,
    last_write: Option<Instant>,
}

impl TrafficStatsBuffer {
    pub(crate) fn is_dirty(&self) -> bool {
        self.dirty
    }

    pub(crate) fn load(&mut self, path: &Path) -> Result<&mut TrafficStatsStore, String> {
        if self.stats.is_none() {
            self.stats = Some(read_traffic_stats_file(path)?.unwrap_or_default());
        }
        Ok(self.stats.as_mut().expect("traffic stats loaded"))
    }

    pub(crate) fn session_totals(&mut self, path: &Path) -> Result<(u64, u64), String> {
        let stats = self.load(path)?;
        Ok((stats.session_upload, stats.session_download))
    }

    pub(crate) fn record(
        &mut self,
        path: &Path,
        upload: u64,
        download: u64,
        now: OffsetDateTime,
    ) -> Result<(u64, u64), String> {
        let stats = self.load(path)?;
        if upload > 0 || download > 0 {
            let date = format!(
                "{:04}-{:02}-{:02}",
                now.year(),
                u8::from(now.month()),
                now.day()
            );
            let hour = format!("{date}-{:02}", now.hour());
            accumulate_hourly_traffic_record(&mut stats.hourly, &hour, upload, download);
            accumulate_daily_traffic_record(&mut stats.daily, &date, upload, download);
            stats.session_upload += upload;
            stats.session_download += download;
            stats.last_update = (now.unix_timestamp_nanos() / 1_000_000).max(0) as u64;
        }
        let totals = (stats.session_upload, stats.session_download);
        self.dirty |= upload > 0 || download > 0;
        Ok(totals)
    }

    pub(crate) fn flush(&mut self, path: &Path, force: bool) -> Result<(), String> {
        if self.dirty
            && (force
                || self
                    .last_write
                    .is_none_or(|at| at.elapsed() >= TRAFFIC_STATS_FLUSH_INTERVAL))
        {
            if let Some(stats) = &self.stats {
                write_compact_json_file(path, stats)?;
            }
            self.dirty = false;
            self.last_write = Some(Instant::now());
        }
        Ok(())
    }
}

pub(crate) fn read_traffic_stats_file(path: &Path) -> Result<Option<TrafficStatsStore>, String> {
    match read_json_file(path) {
        Ok(stats) => Ok(stats),
        Err(original_error) => {
            // Recover only the observed legacy corruption: one complete document plus one '}'.
            let bytes = {
                let _guard = CONFIG_DIRECTORY_SWAP_LOCK
                    .read()
                    .map_err(|e| e.to_string())?;
                fs::read(path).map_err(|e| e.to_string())?
            };
            let mut documents =
                serde_json::Deserializer::from_slice(&bytes).into_iter::<TrafficStatsStore>();
            let Some(Ok(stats)) = documents.next() else {
                return Err(original_error);
            };
            let trailing = &bytes[documents.byte_offset()..];
            if std::str::from_utf8(trailing).map(str::trim).ok() != Some("}") {
                return Err(original_error);
            }
            let parent = path.parent().ok_or("统计文件缺少父目录")?;
            let mut backup = tempfile::Builder::new()
                .prefix("traffic-stats-corrupt-")
                .suffix(".bak")
                .tempfile_in(parent)
                .map_err(|e| e.to_string())?;
            backup.write_all(&bytes).map_err(|e| e.to_string())?;
            backup.as_file().sync_all().map_err(|e| e.to_string())?;
            let (file, backup_path) = backup.keep().map_err(|e| e.to_string())?;
            drop(file);
            write_compact_json_file(path, &stats)?;
            eprintln!(
                "[desktop.traffic] 已恢复统计文件，原文件保留在 {}",
                backup_path.display()
            );
            Ok(Some(stats))
        }
    }
}

pub(crate) fn flush_traffic_stats(app: &tauri::AppHandle) -> Result<(), String> {
    let path = storage_file(app, TRAFFIC_STATS_FILE)?;
    app.state::<CoreState>()
        .traffic_stats
        .lock()
        .map_err(|e| e.to_string())?
        .flush(&path, true)
}

pub(crate) fn initialize_traffic_stats_store(app: &tauri::AppHandle) -> Result<(), String> {
    let path = storage_file(app, TRAFFIC_STATS_FILE)?;
    let state = app.state::<CoreState>();
    let mut buffer = state.traffic_stats.lock().map_err(|e| e.to_string())?;
    let stats = buffer.load(&path)?;
    stats.session_upload = 0;
    stats.session_download = 0;
    stats.last_update = current_timestamp_ms();
    buffer.dirty = true;
    buffer.flush(&path, true)
}

pub(crate) fn trim_recent_records<T>(records: &mut Vec<T>, max_len: usize) {
    if records.len() > max_len {
        let keep_from = records.len().saturating_sub(max_len);
        records.drain(0..keep_from);
    }
}

pub(crate) fn accumulate_hourly_traffic_record(
    records: &mut Vec<TrafficHourlyStats>,
    hour_key: &str,
    upload: u64,
    download: u64,
) {
    if let Some(record) = records.iter_mut().find(|item| item.hour == hour_key) {
        record.upload += upload;
        record.download += download;
        return;
    }

    records.push(TrafficHourlyStats {
        hour: hour_key.to_string(),
        upload,
        download,
    });
    trim_recent_records(records, MAX_TRAFFIC_HOURLY_RECORDS);
}

pub(crate) fn accumulate_daily_traffic_record(
    records: &mut Vec<TrafficDailyStats>,
    date_key: &str,
    upload: u64,
    download: u64,
) {
    if let Some(record) = records.iter_mut().find(|item| item.date == date_key) {
        record.upload += upload;
        record.download += download;
        return;
    }

    records.push(TrafficDailyStats {
        date: date_key.to_string(),
        upload,
        download,
    });
    trim_recent_records(records, MAX_TRAFFIC_DAILY_RECORDS);
}

pub(crate) fn clear_traffic_stats_store(app: &tauri::AppHandle) -> Result<(), String> {
    let path = storage_file(app, TRAFFIC_STATS_FILE)?;
    let state = app.state::<CoreState>();
    let mut buffer = state.traffic_stats.lock().map_err(|e| e.to_string())?;
    let stats = TrafficStatsStore::default();
    write_compact_json_file(&path, &stats)?;
    buffer.stats = Some(stats);
    buffer.dirty = false;
    buffer.last_write = Some(Instant::now());
    Ok(())
}

pub(crate) fn read_app_config_store(app: &tauri::AppHandle) -> Result<Value, String> {
    read_value_store(app, APP_CONFIG_FILE, json!({}))
}

pub(crate) fn patch_app_config_store(
    app: &tauri::AppHandle,
    patch: &Value,
) -> Result<Value, String> {
    let state = app.state::<CoreState>();
    let _guard = state.config_write_lock.lock().map_err(|e| e.to_string())?;
    let mut value = read_app_config_store(app)?;
    let previous = value.clone();
    merge_json(&mut value, patch);
    write_value_store(app, APP_CONFIG_FILE, &value)?;
    if app_config_changes_runtime(&previous, &value) {
        invalidate_profile_runtime_config_cache();
    }
    Ok(value)
}

pub(crate) fn app_config_bool(config: &Value, key: &str) -> bool {
    let fallback = default_app_config_json()
        .get(key)
        .and_then(Value::as_bool)
        .unwrap_or(false);
    config.get(key).and_then(Value::as_bool).unwrap_or(fallback)
}

pub(crate) fn app_config_changes_runtime(previous: &Value, next: &Value) -> bool {
    ["controlDns", "controlSniff"]
        .iter()
        .any(|key| app_config_bool(previous, key) != app_config_bool(next, key))
}

pub(crate) fn patch_requires_shell_surface_sync(patch: &Value) -> bool {
    let Some(patch_map) = patch.as_object() else {
        return false;
    };

    [
        "disableTray",
        "showFloatingWindow",
        "proxyInTray",
        "language",
    ]
    .iter()
    .any(|key| patch_map.contains_key(*key))
        || patch_map.contains_key("sysProxy")
}

pub(crate) fn read_controlled_config_store(app: &tauri::AppHandle) -> Result<Value, String> {
    read_value_store(app, CONTROLLED_CONFIG_FILE, json!({}))
}

pub(crate) fn patch_controlled_config_store(
    app: &tauri::AppHandle,
    patch: &Value,
) -> Result<Value, String> {
    let state = app.state::<CoreState>();
    let _guard = state.config_write_lock.lock().map_err(|e| e.to_string())?;
    let mut value = read_controlled_config_store(app)?;
    let app_config = read_app_config_store(app)?;
    let control_dns = app_config_bool(&app_config, "controlDns");
    let control_sniff = app_config_bool(&app_config, "controlSniff");

    if let Some(object) = value.as_object_mut() {
        if !control_dns {
            object.remove("dns");
            object.remove("hosts");
        }
        if !control_sniff {
            object.remove("sniffer");
        }
    }

    merge_json(&mut value, patch);

    if let Some(object) = value.as_object_mut() {
        if !control_dns {
            object.remove("dns");
            object.remove("hosts");
        }
        if !control_sniff {
            object.remove("sniffer");
        }
    }

    invalidate_profile_runtime_config_cache_after(
        write_value_store(app, CONTROLLED_CONFIG_FILE, &value).map(|_| value),
    )
}

pub(crate) fn read_profile_config(app: &tauri::AppHandle) -> Result<ProfileConfigData, String> {
    let path = storage_file(app, PROFILE_CONFIG_FILE)?;
    if let Ok(cache) = config_store_cache().read() {
        if let Some((cached_path, data)) = cache.profiles.as_ref() {
            if cached_path == &path {
                return Ok(data.clone());
            }
        }
    }
    let data = normalize_profile_config(read_json_file(&path)?.unwrap_or_default());
    if let Ok(mut cache) = config_store_cache().write() {
        cache.profiles = Some((path, data.clone()));
    }
    Ok(data)
}

pub(crate) fn write_profile_config(
    app: &tauri::AppHandle,
    config: &ProfileConfigData,
) -> Result<(), String> {
    let path = storage_file(app, PROFILE_CONFIG_FILE)?;
    let normalized = normalize_profile_config(config.clone());
    invalidate_profile_runtime_config_cache_after(write_json_file(&path, &normalized))?;
    if let Ok(mut cache) = config_store_cache().write() {
        cache.profiles = Some((path, normalized));
    }
    Ok(())
}

pub(crate) fn read_override_config(app: &tauri::AppHandle) -> Result<OverrideConfigData, String> {
    let path = storage_file(app, OVERRIDE_CONFIG_FILE)?;
    if let Ok(cache) = config_store_cache().read() {
        if let Some((cached_path, data)) = cache.overrides.as_ref() {
            if cached_path == &path {
                return Ok(data.clone());
            }
        }
    }
    let data: OverrideConfigData = read_json_file(&path)?.unwrap_or_default();
    if let Ok(mut cache) = config_store_cache().write() {
        cache.overrides = Some((path, data.clone()));
    }
    Ok(data)
}

pub(crate) fn write_override_config(
    app: &tauri::AppHandle,
    config: &OverrideConfigData,
) -> Result<(), String> {
    let path = storage_file(app, OVERRIDE_CONFIG_FILE)?;
    invalidate_profile_runtime_config_cache_after(write_json_file(&path, config))?;
    if let Ok(mut cache) = config_store_cache().write() {
        cache.overrides = Some((path, config.clone()));
    }
    Ok(())
}

pub(crate) fn read_chains_config(app: &tauri::AppHandle) -> Result<ChainsConfigData, String> {
    let path = storage_file(app, CHAINS_CONFIG_FILE)?;
    if let Ok(cache) = config_store_cache().read() {
        if let Some((cached_path, data)) = cache.chains.as_ref() {
            if cached_path == &path {
                return Ok(data.clone());
            }
        }
    }
    let data: ChainsConfigData = read_json_file(&path)?.unwrap_or_default();
    if let Ok(mut cache) = config_store_cache().write() {
        cache.chains = Some((path, data.clone()));
    }
    Ok(data)
}

pub(crate) fn write_chains_config(
    app: &tauri::AppHandle,
    config: &ChainsConfigData,
) -> Result<(), String> {
    let path = storage_file(app, CHAINS_CONFIG_FILE)?;
    invalidate_profile_runtime_config_cache_after(write_json_file(&path, config))?;
    if let Ok(mut cache) = config_store_cache().write() {
        cache.chains = Some((path, config.clone()));
    }
    Ok(())
}

// Callers share with_storage_mutation so file changes and runtime application roll back together.
pub(crate) fn apply_configuration_change(
    app: &tauri::AppHandle,
    state: &State<'_, CoreState>,
    app_patch: &Value,
    core_patch: &Value,
    force_restart: bool,
) -> Result<Value, String> {
    if !app_patch.is_object() || !core_patch.is_object() {
        return Err("配置补丁必须是对象".to_string());
    }
    patch_app_config_store(app, app_patch)?;
    patch_controlled_config_store(app, core_patch)?;
    let hot_reload = read_app_config_store(app)?
        .get("hotReloadCoreOnSave")
        .and_then(Value::as_bool)
        .unwrap_or(true);
    let running = state
        .runtime
        .lock()
        .map_err(|e| e.to_string())?
        .controller_url
        .is_some();
    let result = if running && hot_reload && !force_restart {
        reload_core_config_process(app, state, true)?
    } else {
        restart_core_process(app, state, None)?
    };
    if patch_requires_shell_surface_sync(app_patch) {
        sync_shell_surfaces(app)?;
    } else if core_patch
        .as_object()
        .is_some_and(|map| map.contains_key("tun") || map.contains_key("mode"))
    {
        crate::desktop::shell::tray_menu::refresh_native_tray_shell(app)?;
    }
    emit_ipc_event(app, "appConfigUpdated", Value::Null);
    emit_ipc_event(app, "controledMihomoConfigUpdated", Value::Null);
    emit_ipc_event(app, "core-started", result.clone());
    emit_ipc_event(app, "groupsUpdated", Value::Null);
    emit_ipc_event(app, "rulesUpdated", Value::Null);
    Ok(result)
}

pub(crate) fn set_core_mode(
    app: &tauri::AppHandle,
    state: &State<'_, CoreState>,
    mode: &str,
) -> Result<(), String> {
    patch_controlled_config_store(app, &json!({ "mode": mode }))?;
    if let Err(error) = core_request(
        state,
        reqwest::Method::PATCH,
        "/configs",
        None,
        Some(json!({ "mode": mode })),
    ) {
        if error != "Mihomo controller is not available" {
            return Err(error);
        }
    }
    emit_ipc_event(app, "controledMihomoConfigUpdated", Value::Null);
    emit_ipc_event(app, "groupsUpdated", Value::Null);
    emit_ipc_event(app, "rulesUpdated", Value::Null);
    Ok(())
}

#[cfg(test)]
mod config_cache_tests {
    use super::{invalidate_config_store_cache, read_cached_value_at, write_cached_value_at};
    use serde_json::json;

    #[test]
    fn value_store_cache_hits_updates_and_invalidates() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("app-config.json");
        invalidate_config_store_cache();

        // Write-through populates both disk and cache.
        write_cached_value_at(&path, &json!({ "language": "zh-CN" })).unwrap();
        assert_eq!(
            read_cached_value_at(&path, json!({})).unwrap(),
            json!({ "language": "zh-CN" })
        );

        // Overwriting disk directly still serves cached value until invalidated.
        std::fs::write(&path, r#"{"language":"en-US"}"#).unwrap();
        assert_eq!(
            read_cached_value_at(&path, json!({})).unwrap(),
            json!({ "language": "zh-CN" })
        );

        // After invalidation, disk content is reloaded.
        invalidate_config_store_cache();
        assert_eq!(
            read_cached_value_at(&path, json!({})).unwrap(),
            json!({ "language": "en-US" })
        );
    }
}
