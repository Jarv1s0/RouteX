pub(crate) mod app_menu;
pub(crate) mod icons;
pub(crate) mod shortcuts;
pub(crate) mod surfaces;
pub(crate) mod tray_actions;
pub(crate) mod tray_menu;
pub(crate) mod window;

use std::path::Path;

pub(crate) fn open_path_in_shell(path: &Path) -> Result<(), String> {
    open::that_detached(path).map_err(|e| e.to_string())
}

pub(crate) fn open_external_url(url: &str) -> Result<(), String> {
    let parsed = reqwest::Url::parse(url).map_err(|e| format!("无效的外部链接: {e}"))?;
    match parsed.scheme() {
        "http" | "https" | "mailto" => {}
        scheme => {
            return Err(format!("不支持的外部链接协议: {scheme}"));
        }
    }

    open::that_detached(parsed.as_str()).map_err(|e| e.to_string())
}
