use super::{is_image_file_path, read_local_icon_data_url};
use crate::desktop::foundation::current_timestamp_ms;
use std::{
    fs,
    path::{Path, PathBuf},
    process::Command,
};

fn macos_bundle_ancestors(app_path: &str) -> Vec<PathBuf> {
    Path::new(app_path)
        .ancestors()
        .filter(|path| {
            path.file_name()
                .and_then(|value| value.to_str())
                .map(|name| name.ends_with(".app") || name.ends_with(".xpc"))
                .unwrap_or(false)
        })
        .map(Path::to_path_buf)
        .collect()
}

fn find_macos_bundle_icon_path(bundle_path: &Path) -> Option<PathBuf> {
    let contents_dir = bundle_path.join("Contents");
    if !contents_dir.exists() {
        let mut entries = fs::read_dir(bundle_path)
            .ok()?
            .flatten()
            .collect::<Vec<_>>();
        entries.sort_by_key(|entry| entry.file_name());
        return entries.into_iter().find_map(|entry| {
            let path = entry.path();
            let name = path.file_name()?.to_str()?.to_ascii_lowercase();
            if name.starts_with("appicon") && is_image_file_path(&path) {
                Some(path)
            } else {
                None
            }
        });
    }

    let resources_dir = contents_dir.join("Resources");
    if !resources_dir.exists() {
        return None;
    }

    let mut icons = fs::read_dir(resources_dir)
        .ok()?
        .flatten()
        .map(|entry| entry.path())
        .filter(|path| {
            path.extension()
                .and_then(|value| value.to_str())
                .map(|ext| ext.eq_ignore_ascii_case("icns"))
                .unwrap_or(false)
        })
        .collect::<Vec<_>>();
    icons.sort();
    icons.into_iter().next()
}

fn convert_macos_icon_to_png_data_url(icon_path: &Path) -> Option<String> {
    if is_image_file_path(icon_path)
        && !icon_path
            .extension()
            .and_then(|value| value.to_str())
            .map(|ext| ext.eq_ignore_ascii_case("icns"))
            .unwrap_or(false)
    {
        return read_local_icon_data_url(icon_path.to_str()?);
    }

    let temp_path =
        std::env::temp_dir().join(format!("routex-icon-{}.png", current_timestamp_ms()));
    let output = Command::new("sips")
        .args([
            "-s",
            "format",
            "png",
            icon_path.to_str()?,
            "--out",
            temp_path.to_str()?,
        ])
        .output()
        .ok()?;
    if !output.status.success() {
        let _ = fs::remove_file(&temp_path);
        return None;
    }

    let value = read_local_icon_data_url(temp_path.to_str()?);
    let _ = fs::remove_file(temp_path);
    value
}

pub(super) fn extract_macos_icon_data_url(app_path: &str) -> Option<String> {
    let bundle_path = macos_bundle_ancestors(app_path)
        .into_iter()
        .find(|bundle_path| find_macos_bundle_icon_path(bundle_path).is_some())?;
    let icon_path = find_macos_bundle_icon_path(&bundle_path)?;
    convert_macos_icon_to_png_data_url(&icon_path)
}
