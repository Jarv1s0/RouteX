use crate::desktop::data_migration::migrate_directory;
use crate::desktop::fs_utils::{app_data_root, app_geodata_dir, app_runtime_logs_root_path, app_runtime_root_path};
use crate::desktop::resources::{dev_root, resolve_resource_binary};
use super::*;

pub(crate) const RUNTIME_CHECK_DIR_NAME: &str = "check";
pub(crate) const LEGACY_RUNTIME_TEST_DIR_NAME: &str = "test";
pub(crate) const RUNTIME_DATA_FILE_NAMES: [&str; 4] =
    ["geoip.metadb", "geosite.dat", "geoip.dat", "ASN.mmdb"];

pub(crate) fn resolve_bundled_geodata_source(
    app: &tauri::AppHandle,
    file_name: &str,
) -> Option<PathBuf> {
    if !matches!(file_name, "geoip.metadb" | "geosite.dat" | "geoip.dat") {
        return None;
    }

    if let Ok(path) = resolve_resource_binary(app, "tools", file_name) {
        if path.is_file() {
            return Some(path);
        }
    }

    if cfg!(debug_assertions) {
        if let Ok(root) = dev_root() {
            let candidate = root.join("extra").join("files").join(file_name);
            if candidate.is_file() {
                return Some(candidate);
            }
        }
    }

    None
}

pub(crate) fn is_file_locked_error(error_message: &str) -> bool {
    let lower = error_message.to_ascii_lowercase();
    lower.contains("os error 32")
        || lower.contains("os error 5")
        || lower.contains("being used by another process")
        || lower.contains("access is denied")
        || lower.contains("permission denied")
}

fn should_refresh_from_shared(shared_path: &Path, target_path: &Path) -> bool {
    let Ok(shared_meta) = fs::metadata(shared_path) else {
        return false;
    };
    if !shared_meta.is_file() || shared_meta.len() == 0 {
        return false;
    }

    let Ok(target_meta) = fs::metadata(target_path) else {
        return true;
    };
    if !target_meta.is_file() || target_meta.len() == 0 {
        return true;
    }
    if target_meta.len() != shared_meta.len() {
        return true;
    }

    match (shared_meta.modified(), target_meta.modified()) {
        (Ok(shared_mtime), Ok(target_mtime)) => shared_mtime > target_mtime,
        _ => false,
    }
}

pub(crate) fn install_linked_or_copied_file_atomically(
    source_path: &Path,
    target_path: &Path,
) -> Result<(), String> {
    let parent = target_path.parent().ok_or("Geo 数据目标路径缺少父目录")?;
    fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    let temp_file = tempfile::Builder::new()
        .prefix(".geodata-sync-")
        .tempfile_in(parent)
        .map_err(|e| e.to_string())?;
    let temp_path = temp_file.into_temp_path();
    let _ = fs::remove_file(&temp_path);

    link_or_copy_runtime_data_file_with(source_path, &temp_path, |source, target| {
        fs::hard_link(source, target)
    })?;

    if let Err(error) = fs::rename(&temp_path, target_path) {
        let _ = fs::remove_file(&temp_path);
        return Err(error.to_string());
    }
    Ok(())
}

pub(crate) fn migrate_legacy_geodata_to_shared(
    geodata_dir: &Path,
    legacy_dirs: &[PathBuf],
) -> Result<(), String> {
    fs::create_dir_all(geodata_dir).map_err(|e| e.to_string())?;
    for file_name in RUNTIME_DATA_FILE_NAMES {
        let shared_path = geodata_dir.join(file_name);
        if shared_path
            .metadata()
            .map(|m| m.is_file() && m.len() > 0)
            .unwrap_or(false)
        {
            continue;
        }

        for dir in legacy_dirs {
            let candidate = dir.join(file_name);
            let valid_non_empty = candidate
                .metadata()
                .map(|m| m.is_file() && m.len() > 0)
                .unwrap_or(false);
            if valid_non_empty {
                install_linked_or_copied_file_atomically(&candidate, &shared_path)?;
                break;
            }
        }
    }
    Ok(())
}

pub(crate) fn sync_runtime_data_dir_with_shared(
    geodata_dir: &Path,
    data_dir: &Path,
    bundled_lookup: impl Fn(&str) -> Option<PathBuf>,
    allow_locked_skip: bool,
) -> Result<(), String> {
    fs::create_dir_all(data_dir).map_err(|e| e.to_string())?;
    for file_name in RUNTIME_DATA_FILE_NAMES {
        let target_path = data_dir.join(file_name);
        let shared_path = geodata_dir.join(file_name);

        if should_refresh_from_shared(&shared_path, &target_path) {
            match install_linked_or_copied_file_atomically(&shared_path, &target_path) {
                Ok(()) => {}
                Err(error) if allow_locked_skip && target_path.exists() && is_file_locked_error(&error) => {
                    // Windows 上运行中内核可能仍持有旧工作目录文件句柄，待停止旧核后再严格同步。
                }
                Err(error) => return Err(error),
            }
            continue;
        }

        let target_exists_valid = target_path
            .metadata()
            .map(|m| m.is_file() && m.len() > 0)
            .unwrap_or(false);
        if target_exists_valid {
            continue;
        }

        if let Some(bundled_source) = bundled_lookup(file_name) {
            install_linked_or_copied_file_atomically(&bundled_source, &target_path)?;
        }
    }

    Ok(())
}

pub(crate) fn migrate_legacy_runtime_check_dir(profile_base: &Path) -> Result<(), String> {
    let legacy_test_dir = profile_base.join(LEGACY_RUNTIME_TEST_DIR_NAME);
    let check_dir = profile_base.join(RUNTIME_CHECK_DIR_NAME);
    migrate_directory(&legacy_test_dir, &check_dir)
}

pub(crate) fn migrate_legacy_runtime_work_dir(profile_base: &Path) -> Result<(), String> {
    migrate_directory(&profile_base.join("work"), profile_base)
}

pub(crate) fn prepare_runtime_data_dir_internal(
    app: &tauri::AppHandle,
    data_dir: &Path,
    allow_locked_skip: bool,
) -> Result<(), String> {
    let app_root = app_data_root(app)?;
    let geodata_dir = app_geodata_dir(app)?;
    let runtime_root = app_runtime_root_path(&app_root);
    let mut legacy_dirs = vec![data_dir.to_path_buf()];
    if runtime_root != data_dir {
        legacy_dirs.push(runtime_root);
    }
    migrate_legacy_geodata_to_shared(&geodata_dir, &legacy_dirs)?;

    sync_runtime_data_dir_with_shared(
        &geodata_dir,
        data_dir,
        |file_name| resolve_bundled_geodata_source(app, file_name),
        allow_locked_skip,
    )
}

pub(crate) fn prepare_runtime_data_dir(
    app: &tauri::AppHandle,
    data_dir: &Path,
) -> Result<(), String> {
    prepare_runtime_data_dir_internal(app, data_dir, true)
}

pub(crate) fn sync_runtime_data_dir_strict(
    app: &tauri::AppHandle,
    data_dir: &Path,
) -> Result<(), String> {
    prepare_runtime_data_dir_internal(app, data_dir, false)
}

pub(crate) fn link_or_copy_runtime_data_file_with(
    source_path: &Path,
    target_path: &Path,
    hard_link: impl FnOnce(&Path, &Path) -> std::io::Result<()>,
) -> Result<(), String> {
    match hard_link(source_path, target_path) {
        Ok(()) => Ok(()),
        Err(link_error) => fs::copy(source_path, target_path)
            .map(|_| ())
            .map_err(|copy_error| {
                format!(
                    "无法准备校验数据文件 {}（硬链接失败: {link_error}; 复制失败: {copy_error}）",
                    target_path.display()
                )
            }),
    }
}

fn remove_file_if_exists(path: &Path) -> Result<(), String> {
    match fs::remove_file(path) {
        Ok(()) => Ok(()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(error) => Err(format!("无法删除文件 {}: {error}", path.display())),
    }
}

pub(crate) fn cleanup_runtime_check_cache(check_dir: &Path) {
    if let Err(error) = remove_file_if_exists(&check_dir.join("cache.db")) {
        eprintln!("[desktop.core_check] {error}");
    }
}

pub(crate) fn prepare_runtime_check_dir_with_shared(
    geodata_dir: Option<&Path>,
    runtime_dir: &Path,
    check_dir: &Path,
) -> Result<(), String> {
    fs::create_dir_all(check_dir).map_err(|e| e.to_string())?;
    remove_file_if_exists(&check_dir.join("cache.db"))?;

    for file_name in RUNTIME_DATA_FILE_NAMES {
        let shared_candidate = geodata_dir.map(|dir| dir.join(file_name));
        let source_path = shared_candidate
            .filter(|path| path.metadata().map(|m| m.is_file() && m.len() > 0).unwrap_or(false))
            .unwrap_or_else(|| runtime_dir.join(file_name));
        let target_path = check_dir.join(file_name);
        remove_file_if_exists(&target_path)?;

        if source_path.is_file() {
            link_or_copy_runtime_data_file_with(&source_path, &target_path, |source, target| {
                fs::hard_link(source, target)
            })?;
        }
    }

    Ok(())
}

#[cfg(test)]
pub(crate) fn prepare_runtime_check_dir(
    runtime_dir: &Path,
    check_dir: &Path,
) -> Result<(), String> {
    prepare_runtime_check_dir_with_shared(None, runtime_dir, check_dir)
}

pub(crate) fn runtime_check_dir_for_work_dir(work_dir: &Path) -> PathBuf {
    work_dir.join(RUNTIME_CHECK_DIR_NAME)
}

pub(crate) fn ensure_runtime_dirs(
    app: &tauri::AppHandle,
    current_profile_id: Option<&str>,
    diff_work_dir: bool,
) -> Result<(PathBuf, PathBuf, PathBuf, PathBuf), String> {
    let app_root = app_data_root(app)?;
    let base = app_runtime_root_path(&app_root);
    let logs_base = app_runtime_logs_root_path(&app_root);
    let profile_base = if diff_work_dir {
        current_profile_id
            .filter(|value| !value.trim().is_empty())
            .map(|id| base.join("profiles").join(id))
            .unwrap_or_else(|| base.clone())
    } else {
        base.clone()
    };
    let profile_logs_base = if diff_work_dir {
        current_profile_id
            .filter(|value| !value.trim().is_empty())
            .map(|id| logs_base.join("profiles").join(id))
            .unwrap_or_else(|| logs_base.clone())
    } else {
        logs_base.clone()
    };

    migrate_legacy_runtime_check_dir(&profile_base)?;
    migrate_legacy_runtime_work_dir(&profile_base)?;

    let logs_dir = profile_logs_base;
    let check_dir = runtime_check_dir_for_work_dir(&profile_base);
    let work_dir = profile_base;
    let log_path = logs_dir.join("mihomo.log");

    fs::create_dir_all(&work_dir).map_err(|e| e.to_string())?;
    fs::create_dir_all(&logs_dir).map_err(|e| e.to_string())?;
    fs::create_dir_all(&check_dir).map_err(|e| e.to_string())?;

    Ok((base, work_dir, log_path, check_dir))
}
