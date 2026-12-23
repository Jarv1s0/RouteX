use super::read_local_icon_data_url;
use std::{
    fs,
    path::{Path, PathBuf},
};

fn find_linux_desktop_file(app_path: &str) -> Option<PathBuf> {
    let exec_name = Path::new(app_path)
        .file_name()
        .and_then(|value| value.to_str())
        .unwrap_or(app_path)
        .to_string();
    let home = std::env::var("HOME").ok();
    let mut desktop_dirs = vec![PathBuf::from("/usr/share/applications")];
    if let Some(home) = home {
        desktop_dirs.push(PathBuf::from(home).join(".local/share/applications"));
    }

    for dir in desktop_dirs {
        if !dir.exists() {
            continue;
        }

        let Ok(entries) = fs::read_dir(dir) else {
            continue;
        };

        for entry in entries.flatten() {
            let path = entry.path();
            if path.extension().and_then(|value| value.to_str()) != Some("desktop") {
                continue;
            }

            let Ok(content) = fs::read_to_string(&path) else {
                continue;
            };

            let exec_match = content.lines().find_map(|line| {
                line.strip_prefix("Exec=")
                    .map(str::trim)
                    .filter(|value| !value.is_empty())
            });

            if let Some(exec_line) = exec_match {
                let exec_cmd = exec_line.split_whitespace().next().unwrap_or_default();
                let exec_basename = Path::new(exec_cmd)
                    .file_name()
                    .and_then(|value| value.to_str())
                    .unwrap_or_default();
                if exec_cmd == app_path
                    || exec_basename == exec_name
                    || exec_cmd.ends_with(app_path)
                    || app_path.ends_with(exec_basename)
                {
                    return Some(path);
                }
            }

            let expected_name = format!("Name={app_path}");
            let expected_generic_name = format!("GenericName={app_path}");
            if content.lines().any(|line| {
                let trimmed = line.trim();
                trimmed == expected_name || trimmed == expected_generic_name
            }) {
                return Some(path);
            }
        }
    }

    None
}

fn parse_linux_icon_name(content: &str) -> Option<String> {
    content
        .lines()
        .find_map(|line| line.strip_prefix("Icon=").map(str::trim))
        .filter(|value| !value.is_empty())
        .map(str::to_string)
}

fn resolve_linux_icon_path(icon_name: &str) -> Option<PathBuf> {
    let path = PathBuf::from(icon_name);
    if path.is_absolute() && path.exists() {
        return Some(path);
    }

    let home = std::env::var("HOME").ok();
    let mut icon_dirs = vec![
        PathBuf::from("/usr/share/icons/hicolor"),
        PathBuf::from("/usr/share/pixmaps"),
        PathBuf::from("/usr/share/icons/Adwaita"),
    ];
    if let Some(home) = home {
        icon_dirs.push(PathBuf::from(home).join(".local/share/icons"));
    }

    let sizes = [
        "512x512", "256x256", "128x128", "64x64", "48x48", "32x32", "24x24", "16x16",
    ];
    let extensions = ["png", "svg", "xpm"];

    for dir in &icon_dirs {
        for size in sizes {
            for ext in extensions {
                let path = dir
                    .join(size)
                    .join("apps")
                    .join(format!("{icon_name}.{ext}"));
                if path.exists() {
                    return Some(path);
                }
            }
        }
    }

    for ext in extensions {
        let path = PathBuf::from(format!("/usr/share/pixmaps/{icon_name}.{ext}"));
        if path.exists() {
            return Some(path);
        }
    }

    for dir in &icon_dirs {
        for ext in extensions {
            let path = dir.join(format!("{icon_name}.{ext}"));
            if path.exists() {
                return Some(path);
            }
        }
    }

    None
}

pub(super) fn extract_linux_icon_data_url(app_path: &str) -> Option<String> {
    let desktop_file = find_linux_desktop_file(app_path)?;
    let content = fs::read_to_string(desktop_file).ok()?;
    let icon_name = parse_linux_icon_name(&content)?;
    let icon_path = resolve_linux_icon_path(&icon_name)?;
    read_local_icon_data_url(icon_path.to_str()?)
}
