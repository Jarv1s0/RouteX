use crate::desktop::constants::{DEFAULT_THEME_FILE_NAME, THEME_DIR_NAME, THEME_ZIP_URL};
use crate::desktop::foundation::external_http_client;
use crate::desktop::fs_utils::{atomic_write_file, ensure_parent, storage_dir, validate_single_path_segment};
use crate::desktop::*;

pub(crate) const DEFAULT_THEME_CSS: &str = include_str!("default.css");

pub(crate) fn theme_file_path(app: &tauri::AppHandle, theme: &str) -> Result<PathBuf, String> {
    let theme = validate_single_path_segment(theme, "主题文件名")?;
    if !theme.to_ascii_lowercase().ends_with(".css") {
        return Err("主题文件名必须以 .css 结尾".to_string());
    }
    Ok(storage_dir(app, THEME_DIR_NAME)?.join(theme))
}

pub(crate) fn is_default_theme(theme: &str) -> bool {
    theme == DEFAULT_THEME_FILE_NAME
}

pub(crate) fn theme_sort_rank(theme: &str) -> u8 {
    if is_default_theme(theme) {
        return 0;
    }

    1
}

pub(crate) fn read_theme_text(app: &tauri::AppHandle, theme: &str) -> Result<String, String> {
    if is_default_theme(theme) {
        return Ok(DEFAULT_THEME_CSS.to_string());
    }

    let path = theme_file_path(app, theme)?;
    if path.exists() {
        return fs::read_to_string(path).map_err(|e| e.to_string());
    }

    Ok(String::new())
}

pub(crate) fn write_theme_text(
    app: &tauri::AppHandle,
    theme: &str,
    css: &str,
) -> Result<(), String> {
    if is_default_theme(theme) {
        return Ok(());
    }

    let path = theme_file_path(app, theme)?;
    ensure_parent(&path)?;
    atomic_write_file(&path, css.as_bytes())
}

pub(crate) fn theme_display_label(file_name: &str, content: &str) -> String {
    let first_line = content
        .strip_prefix('\u{feff}')
        .unwrap_or(content)
        .lines()
        .next()
        .unwrap_or_default()
        .trim();

    if let Some(comment) = first_line.strip_prefix("/*") {
        if let Some(end) = comment.find("*/") {
            let label = comment[..end].trim();
            if !label.is_empty() {
                return label.to_string();
            }
        }
    }

    file_name.to_string()
}

pub(crate) fn resolve_theme_entries(app: &tauri::AppHandle) -> Result<Vec<Value>, String> {
    let themes_dir = storage_dir(app, THEME_DIR_NAME)?;
    let mut entries = Vec::new();

    entries.push(json!({
        "key": DEFAULT_THEME_FILE_NAME,
        "label": theme_display_label(DEFAULT_THEME_FILE_NAME, DEFAULT_THEME_CSS),
        "content": DEFAULT_THEME_CSS,
    }));

    for entry in fs::read_dir(&themes_dir).map_err(|e| e.to_string())? {
        let entry = entry.map_err(|e| e.to_string())?;
        let path = entry.path();
        if !path.is_file() {
            continue;
        }

        let Some(name) = path.file_name().and_then(|name| name.to_str()) else {
            continue;
        };

        if !name.ends_with(".css") || is_default_theme(name) {
            continue;
        }

        let content = fs::read_to_string(&path).unwrap_or_default();
        let label = theme_display_label(name, &content);
        entries.push(json!({
            "key": name,
            "label": label,
            "content": content,
        }));
    }

    entries.sort_by(|left, right| {
        let left_key = left.get("key").and_then(Value::as_str).unwrap_or_default();
        let right_key = right.get("key").and_then(Value::as_str).unwrap_or_default();
        theme_sort_rank(left_key)
            .cmp(&theme_sort_rank(right_key))
            .then_with(|| left_key.cmp(right_key))
    });

    Ok(entries)
}

const MAX_THEME_ARCHIVE_BYTES: u64 = 16 * 1024 * 1024;
const MAX_THEME_ARCHIVE_ENTRIES: usize = 256;
const MAX_THEME_FILE_BYTES: u64 = 2 * 1024 * 1024;
const MAX_THEME_EXTRACTED_BYTES: u64 = 32 * 1024 * 1024;

fn extract_theme_archive_to_dir<R: Read + Seek>(
    reader: R,
    archive_len: u64,
    themes_dir: &Path,
) -> Result<(), String> {
    if archive_len > MAX_THEME_ARCHIVE_BYTES {
        return Err("主题压缩包体积超过 16 MiB 上限".to_string());
    }
    let mut archive = ZipArchive::new(reader).map_err(|e| e.to_string())?;
    if archive.len() > MAX_THEME_ARCHIVE_ENTRIES {
        return Err("主题压缩包文件数量超过上限".to_string());
    }

    let mut total_extracted = 0u64;
    for index in 0..archive.len() {
        let file = archive.by_index(index).map_err(|e| e.to_string())?;
        if file.is_dir() {
            continue;
        }
        if file
            .unix_mode()
            .is_some_and(|mode| mode & 0o170000 == 0o120000)
        {
            return Err("主题压缩包不能包含符号链接".to_string());
        }

        let name = file.name().map_err(|e| e.to_string())?.replace('\\', "/");
        let file_name = Path::new(&name)
            .file_name()
            .and_then(|value| value.to_str())
            .unwrap_or_default();
        if !file_name.to_ascii_lowercase().ends_with(".css") || is_default_theme(file_name) {
            continue;
        }
        let safe_name = validate_single_path_segment(file_name, "主题文件名")?;

        if file.size() > MAX_THEME_FILE_BYTES {
            return Err(format!("主题文件 {safe_name} 体积超过 2 MiB 上限"));
        }

        let mut contents = Vec::new();
        file.take(MAX_THEME_FILE_BYTES + 1)
            .read_to_end(&mut contents)
            .map_err(|e| e.to_string())?;
        let actual_len = contents.len() as u64;
        if actual_len > MAX_THEME_FILE_BYTES {
            return Err(format!("主题文件 {safe_name} 体积超过 2 MiB 上限"));
        }
        total_extracted = total_extracted
            .checked_add(actual_len)
            .ok_or("主题压缩包解压体积溢出")?;
        if total_extracted > MAX_THEME_EXTRACTED_BYTES {
            return Err("主题压缩包解压总大小超过 32 MiB 上限".to_string());
        }

        let path = themes_dir.join(safe_name);
        atomic_write_file(&path, &contents)?;
    }

    Ok(())
}

pub(crate) fn fetch_theme_archive(app: &tauri::AppHandle) -> Result<(), String> {
    let response = external_http_client()?
        .get(THEME_ZIP_URL)
        .timeout(Duration::from_secs(30))
        .header(reqwest::header::USER_AGENT, "RouteX-Tauri/1.0")
        .send()
        .map_err(|e| e.to_string())?;
    if !response.status().is_success() {
        return Err(format!("主题下载失败: {}", response.status()));
    }
    if response
        .content_length()
        .is_some_and(|len| len > MAX_THEME_ARCHIVE_BYTES)
    {
        return Err("主题压缩包体积超过 16 MiB 上限".to_string());
    }

    let mut bytes = Vec::new();
    response
        .take(MAX_THEME_ARCHIVE_BYTES + 1)
        .read_to_end(&mut bytes)
        .map_err(|e| e.to_string())?;
    let archive_len = bytes.len() as u64;
    let themes_dir = storage_dir(app, THEME_DIR_NAME)?;
    extract_theme_archive_to_dir(Cursor::new(bytes), archive_len, &themes_dir)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn build_zip(entries: &[(&str, &[u8])]) -> Vec<u8> {
        let mut cursor = Cursor::new(Vec::new());
        {
            let mut writer = ZipWriter::new(&mut cursor);
            let options =
                SimpleFileOptions::default().compression_method(CompressionMethod::Stored);
            for (name, content) in entries {
                writer.start_file(*name, options).unwrap();
                writer.write_all(content).unwrap();
            }
            writer.finish().unwrap();
        }
        cursor.into_inner()
    }

    #[test]
    fn extract_theme_archive_writes_valid_css_and_skips_default_or_non_css() {
        let dir = tempfile::tempdir().unwrap();
        let archive = build_zip(&[
            ("themes/nord.css", b"/* Nord */\nbody { color: #fff; }"),
            ("themes/default.css", b"body { color: #000; }"),
            ("README.md", b"# ignored"),
        ]);
        let len = archive.len() as u64;
        extract_theme_archive_to_dir(Cursor::new(archive), len, dir.path()).unwrap();

        assert_eq!(
            fs::read_to_string(dir.path().join("nord.css")).unwrap(),
            "/* Nord */\nbody { color: #fff; }"
        );
        assert!(!dir.path().join("default.css").exists());
        assert!(!dir.path().join("README.md").exists());
    }

    #[test]
    fn extract_theme_archive_rejects_reserved_name_and_oversized_archive() {
        let dir = tempfile::tempdir().unwrap();
        let reserved = build_zip(&[("themes/CON.css", b"body {}")]);
        let len = reserved.len() as u64;
        let error =
            extract_theme_archive_to_dir(Cursor::new(reserved), len, dir.path()).unwrap_err();
        assert!(error.contains("保留文件名"));

        let oversized_error = extract_theme_archive_to_dir(
            Cursor::new(Vec::new()),
            MAX_THEME_ARCHIVE_BYTES + 1,
            dir.path(),
        )
        .unwrap_err();
        assert!(oversized_error.contains("16 MiB"));
    }
}
