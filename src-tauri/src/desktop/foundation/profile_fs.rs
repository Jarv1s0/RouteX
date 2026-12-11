use crate::desktop::constants::{DEFAULT_PROFILE_TEXT, PROFILE_DIR_NAME};
use crate::desktop::foundation::invalidate_profile_runtime_config_cache_after;
use crate::desktop::fs_utils::{atomic_write_file, ensure_parent, storage_dir, validate_single_path_segment};
use crate::desktop::profiles::parse_profile_yaml_value;
use crate::desktop::*;

pub(crate) fn profile_file_path(app: &tauri::AppHandle, id: &str) -> Result<PathBuf, String> {
    let id = validate_single_path_segment(id, "订阅 ID")?;
    Ok(storage_dir(app, PROFILE_DIR_NAME)?.join(format!("{id}.yaml")))
}

pub(crate) fn read_profile_text(app: &tauri::AppHandle, id: &str) -> Result<String, String> {
    let path = profile_file_path(app, id)?;
    if path.exists() {
        return fs::read_to_string(path).map_err(|e| e.to_string());
    }

    Ok(DEFAULT_PROFILE_TEXT.to_string())
}

pub(crate) fn write_profile_text(
    app: &tauri::AppHandle,
    id: &str,
    content: &str,
) -> Result<(), String> {
    parse_profile_yaml_value(content)?;
    let path = profile_file_path(app, id)?;
    ensure_parent(&path)?;
    invalidate_profile_runtime_config_cache_after(atomic_write_file(&path, content.as_bytes()))
}
