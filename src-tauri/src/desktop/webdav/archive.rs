use super::{MAX_WEBDAV_BACKUP_BYTES, WEBDAV_INTERNAL_METADATA_KEYS};
use crate::desktop::config_store::TrafficStatsBuffer;
use crate::desktop::constants::{
    APP_CONFIG_FILE, CONTROLLED_CONFIG_FILE, OVERRIDE_CONFIG_FILE, OVERRIDE_DIR_NAME,
    PROFILE_CONFIG_FILE, PROFILE_DIR_NAME, TRAFFIC_STATS_FILE,
};
use crate::desktop::foundation::{
    create_id, current_timestamp_ms, invalidate_profile_runtime_config_cache,
};
use crate::desktop::fs_utils::{
    CONFIG_DIRECTORY_SWAP_LOCK, app_storage_root, atomic_write_file, ensure_parent, read_json_file,
};
use crate::desktop::models::{CoreState, OverrideConfigData, ProfileConfigData};
use crate::desktop::profiles::parse_profile_yaml_value;
use crate::desktop::*;

const WEBDAV_LOCAL_PRESERVED_KEYS: &[&str] = &[
    "webdavPassword",
    "githubToken",
    "serviceAuthKey",
    "corePermissionMode",
];

pub(crate) fn sanitize_webdav_backup_entry(
    relative: &Path,
    bytes: Vec<u8>,
) -> Result<Vec<u8>, String> {
    if !relative
        .to_string_lossy()
        .eq_ignore_ascii_case(APP_CONFIG_FILE)
    {
        return Ok(bytes);
    }

    let mut value = serde_json::from_slice::<Value>(&bytes).map_err(|e| e.to_string())?;
    if let Some(object) = value.as_object_mut() {
        for key in WEBDAV_LOCAL_PRESERVED_KEYS {
            object.remove(*key);
        }
        for key in WEBDAV_INTERNAL_METADATA_KEYS {
            object.remove(*key);
        }
    }

    serde_json::to_vec_pretty(&value).map_err(|e| e.to_string())
}

fn merge_local_preserved_app_config(
    root: &Path,
    staged_app_config_path: &Path,
    staged_app_config: &mut Value,
) -> Result<(), String> {
    // 调用方已持有 CONFIG_DIRECTORY_SWAP_LOCK 写锁，此处直接读写文件避免重入锁死锁
    let Ok(raw_local) = fs::read(root.join(APP_CONFIG_FILE)) else {
        return Ok(());
    };
    let Ok(local_app_config) = serde_json::from_slice::<Value>(&raw_local) else {
        return Ok(());
    };
    let Some(local_object) = local_app_config.as_object() else {
        return Ok(());
    };
    let Some(staged_object) = staged_app_config.as_object_mut() else {
        return Ok(());
    };

    let mut merged = false;
    for key in WEBDAV_LOCAL_PRESERVED_KEYS {
        if let Some(value) = local_object.get(*key) {
            if !value.is_null() {
                staged_object.insert((*key).to_string(), value.clone());
                merged = true;
            }
        }
    }

    if merged {
        let bytes = serde_json::to_vec_pretty(staged_app_config).map_err(|e| e.to_string())?;
        fs::write(staged_app_config_path, &bytes).map_err(|e| e.to_string())?;
    }

    Ok(())
}

pub(crate) fn should_include_in_webdav_backup(relative: &Path) -> bool {
    if relative == Path::new(TRAFFIC_STATS_FILE) {
        return false;
    }
    if let Some(file_name) = relative.file_name().and_then(|name| name.to_str()) {
        if file_name.starts_with("traffic-stats-corrupt-") && file_name.ends_with(".bak") {
            return false;
        }
    }
    true
}

pub(crate) fn build_webdav_backup_archive(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let root = app_storage_root(app)?;

    let temp_path = std::env::temp_dir().join(format!(
        "routex-webdav-backup-{}-{}.zip",
        current_timestamp_ms(),
        create_id()
    ));

    let build_result = (|| -> Result<(), String> {
        let _swap_guard = CONFIG_DIRECTORY_SWAP_LOCK
            .read()
            .map_err(|e| e.to_string())?;
        let file = fs::File::create(&temp_path).map_err(|e| e.to_string())?;
        let mut writer = ZipWriter::new(file);
        let options = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);

        for entry in WalkDir::new(&root) {
            let entry = entry.map_err(|e| e.to_string())?;
            let path = entry.path();
            let relative = path.strip_prefix(&root).map_err(|e| e.to_string())?;

            if relative.as_os_str().is_empty() || !should_include_in_webdav_backup(relative) {
                continue;
            }

            let name = relative.to_string_lossy().replace('\\', "/");
            if path.is_dir() {
                writer
                    .add_directory(format!("{name}/"), options)
                    .map_err(|e| e.to_string())?;
            } else {
                writer
                    .start_file(name, options)
                    .map_err(|e| e.to_string())?;
                let bytes = fs::read(path).map_err(|e| e.to_string())?;
                let bytes = sanitize_webdav_backup_entry(relative, bytes)?;
                writer.write_all(&bytes).map_err(|e| e.to_string())?;
            }
        }

        writer.finish().map_err(|e| e.to_string())?;
        Ok(())
    })();

    if let Err(error) = build_result {
        let _ = fs::remove_file(&temp_path);
        return Err(error);
    }

    Ok(temp_path)
}

pub(crate) fn restore_webdav_backup_archive_reader<R: std::io::Read + std::io::Seek>(
    app: &tauri::AppHandle,
    reader: R,
    archive_len: u64,
) -> Result<(), String> {
    let root = app_storage_root(app)?;
    let state = app.state::<CoreState>();
    let mut traffic = state.traffic_stats.lock().map_err(|e| e.to_string())?;
    restore_webdav_backup_reader_to_root(&root, reader, archive_len)?;
    *traffic = TrafficStatsBuffer::default();
    invalidate_profile_runtime_config_cache();
    Ok(())
}

#[cfg(test)]
pub(crate) fn restore_webdav_backup_to_root(root: &Path, bytes: &[u8]) -> Result<(), String> {
    restore_webdav_backup_reader_to_root(root, Cursor::new(bytes), bytes.len() as u64)
}

pub(crate) fn restore_webdav_backup_reader_to_root<R: std::io::Read + std::io::Seek>(
    root: &Path,
    reader: R,
    archive_len: u64,
) -> Result<(), String> {
    if archive_len > MAX_WEBDAV_BACKUP_BYTES {
        return Err("备份压缩包大小超过 512 MiB".to_string());
    }
    let parent = root.parent().ok_or("配置目录缺少父目录")?;
    fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    let staging = tempfile::Builder::new()
        .prefix("routex-restore-")
        .tempdir_in(parent)
        .map_err(|e| e.to_string())?;
    let mut archive = ZipArchive::new(reader).map_err(|e| e.to_string())?;
    if archive.len() > 10_000 {
        return Err("备份文件数量超过上限".to_string());
    }
    let mut expanded_bytes = 0u64;
    let mut entries = HashSet::new();
    for index in 0..archive.len() {
        let file = archive.by_index(index).map_err(|e| e.to_string())?;
        let relative_path = file.enclosed_name().ok_or("备份包含无效路径")?;
        if file
            .name()
            .map_err(|e| e.to_string())?
            .contains([':', '\\'])
            || relative_path.as_os_str().is_empty()
        {
            return Err("备份包含无效路径".to_string());
        }
        for component in &relative_path {
            let component = component.to_string_lossy();
            let stem = component
                .split('.')
                .next()
                .unwrap_or_default()
                .to_ascii_uppercase();
            if component.ends_with([' ', '.'])
                || matches!(stem.as_str(), "CON" | "PRN" | "AUX" | "NUL")
                || (stem.len() == 4
                    && (stem.starts_with("COM") || stem.starts_with("LPT"))
                    && matches!(stem.as_bytes()[3], b'1'..=b'9'))
            {
                return Err("备份包含不兼容的文件名".to_string());
            }
        }
        let name = relative_path
            .to_string_lossy()
            .trim_end_matches('/')
            .to_lowercase();
        if !entries.insert(name) {
            return Err("备份包含重复路径".to_string());
        }
        if file
            .unix_mode()
            .is_some_and(|mode| mode & 0o170000 == 0o120000)
        {
            return Err("备份不能包含符号链接".to_string());
        }
        expanded_bytes = expanded_bytes.checked_add(file.size()).ok_or("备份过大")?;
        if expanded_bytes > MAX_WEBDAV_BACKUP_BYTES {
            return Err("备份解压大小超过 512 MiB".to_string());
        }
        let output_path = staging.path().join(&relative_path);
        if file.is_dir() {
            fs::create_dir_all(&output_path).map_err(|e| e.to_string())?;
            continue;
        }

        ensure_parent(&output_path)?;
        let mut bytes = Vec::new();
        let expected_size = file.size();
        file.take(expected_size + 1)
            .read_to_end(&mut bytes)
            .map_err(|e| e.to_string())?;
        if bytes.len() as u64 != expected_size {
            return Err("备份文件大小不匹配".to_string());
        }
        let bytes = sanitize_webdav_backup_entry(relative_path.as_path(), bytes)?;
        if relative_path
            .extension()
            .is_some_and(|extension| extension == "json")
        {
            let value = serde_json::from_slice::<Value>(&bytes)
                .map_err(|e| format!("备份 JSON 无效: {e}"))?;
            if [
                APP_CONFIG_FILE,
                CONTROLLED_CONFIG_FILE,
                PROFILE_CONFIG_FILE,
                OVERRIDE_CONFIG_FILE,
            ]
            .iter()
            .any(|name| relative_path == Path::new(name))
                && !value.is_object()
            {
                return Err("备份配置必须是对象".to_string());
            }
        }
        if (relative_path.starts_with(PROFILE_DIR_NAME)
            || relative_path.starts_with(OVERRIDE_DIR_NAME))
            && relative_path
                .extension()
                .is_some_and(|ext| ext == "yaml" || ext == "yml")
        {
            let text = std::str::from_utf8(&bytes).map_err(|e| e.to_string())?;
            parse_profile_yaml_value(text)?;
        }
        atomic_write_file(&output_path, &bytes)?;
    }
    let staged_app_config_path = staging.path().join(APP_CONFIG_FILE);
    let mut app_config = read_json_file::<Value>(&staged_app_config_path)?
        .ok_or("备份缺少应用配置")?;
    if !app_config.is_object() {
        return Err("备份应用配置必须是对象".to_string());
    }
    validate_restored_metadata(staging.path())?;
    let backup = parent.join(format!("routex-config-backup-{}", create_id()));
    let swap_guard = CONFIG_DIRECTORY_SWAP_LOCK
        .write()
        .map_err(|e| e.to_string())?;
    let had_original = root.exists();
    if had_original {
        merge_local_preserved_app_config(root, &staged_app_config_path, &mut app_config)?;
        fs::rename(root, &backup).map_err(|e| format!("无法保留原配置: {e}"))?;
    }
    if let Err(error) = fs::rename(staging.path(), root) {
        if had_original {
            fs::rename(&backup, root).map_err(|restore_error| {
                format!(
                    "恢复失败: {error}; 原配置保留在 {}，回滚失败: {restore_error}",
                    backup.display()
                )
            })?;
        }
        return Err(format!("替换配置失败: {error}"));
    }
    drop(swap_guard);
    crate::desktop::config_store::invalidate_config_store_cache();
    crate::desktop::foundation::invalidate_profile_runtime_config_cache();
    if had_original {
        if let Err(error) = fs::remove_dir_all(&backup) {
            eprintln!(
                "[desktop.restore] 原配置备份保留在 {}: {error}",
                backup.display()
            );
        }
    }
    Ok(())
}

fn validate_restored_metadata(root: &Path) -> Result<(), String> {
    let profiles: ProfileConfigData =
        read_json_file(&root.join(PROFILE_CONFIG_FILE))?.unwrap_or_default();
    let overrides: OverrideConfigData =
        read_json_file(&root.join(OVERRIDE_CONFIG_FILE))?.unwrap_or_default();
    for (relative, label) in profiles
        .items
        .iter()
        .map(|item| {
            (
                PathBuf::from(PROFILE_DIR_NAME).join(format!("{}.yaml", item.id)),
                "订阅",
            )
        })
        .chain(overrides.items.iter().map(|item| {
            (
                PathBuf::from(OVERRIDE_DIR_NAME).join(format!("{}.{}", item.id, item.ext)),
                "覆写",
            )
        }))
    {
        // IDs and extensions must remain individual names within the staged tree.
        if relative.components().count() != 2
            || !relative
                .components()
                .all(|part| matches!(part, std::path::Component::Normal(_)))
            || !root.join(&relative).is_file()
        {
            return Err(format!(
                "备份{label}文件缺失或路径无效: {}",
                relative.display()
            ));
        }
    }
    Ok(())
}
