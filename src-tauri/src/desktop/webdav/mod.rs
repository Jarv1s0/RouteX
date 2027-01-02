mod archive;
mod auto_backup;

use crate::desktop::common::{build_webdav_url, ensure_webdav_config, read_webdav_config};
use crate::desktop::foundation::{current_local_timestamp_string, external_http_client};
use crate::desktop::models::{CoreState, WebdavConfig};
use super::*;

pub(crate) use archive::{
    build_webdav_backup_archive, restore_webdav_backup_archive_reader,
};
#[cfg(test)]
pub(crate) use archive::{
    restore_webdav_backup_reader_to_root, restore_webdav_backup_to_root,
    sanitize_webdav_backup_entry, should_include_in_webdav_backup,
};
pub(crate) use auto_backup::{
    cancel_webdav_auto_backup_timer, notify_webdav_config_changed,
    profile_submission_triggers_webdav_backup, prune_old_webdav_backups,
    record_webdav_backup_success, start_webdav_auto_backup, stop_webdav_auto_backup,
    sync_webdav_auto_backup_on_app_patch,
};
#[cfg(test)]
pub(crate) use auto_backup::{
    app_config_patch_triggers_webdav_backup, apply_auto_backup_signal,
    has_usable_webdav_auto_backup_config, next_auto_backup_wait, select_webdav_backups_to_prune,
    should_notify_webdav_auto_backup_failure,
};

pub(super) const MAX_WEBDAV_BACKUP_BYTES: u64 = 512 * 1024 * 1024;
pub(crate) const DEFAULT_WEBDAV_MAX_BACKUPS: usize = 10;
pub(super) const WEBDAV_INTERNAL_METADATA_KEYS: &[&str] = &[
    "webdavLastBackupAt",
    "webdavLastBackupError",
    "webdavBackupPending",
];

pub(crate) fn webdav_request(
    client: &Client,
    method: reqwest::Method,
    url: &str,
    config: &WebdavConfig,
) -> reqwest::blocking::RequestBuilder {
    let request = client.request(method, url);
    if config.username.trim().is_empty() {
        request
    } else {
        request.basic_auth(&config.username, Some(&config.password))
    }
}

pub(crate) fn ensure_webdav_directory(config: &WebdavConfig) -> Result<(), String> {
    ensure_webdav_config(config)?;

    let client = external_http_client()?;

    let method = reqwest::Method::from_bytes(b"MKCOL").map_err(|e| e.to_string())?;
    let mut current = config.url.trim_end_matches('/').to_string();
    for segment in config
        .dir
        .split('/')
        .filter(|segment| !segment.trim().is_empty())
    {
        current.push('/');
        current.push_str(&urlencoding::encode(segment));

        let response = webdav_request(client, method.clone(), &current, config)
            .timeout(Duration::from_secs(30))
            .send()
            .map_err(|e| e.to_string())?;
        let status = response.status();
        if !status.is_success()
            && status != reqwest::StatusCode::METHOD_NOT_ALLOWED
            && status != reqwest::StatusCode::CONFLICT
        {
            return Err(format!("创建 WebDAV 目录失败: {}", status));
        }
    }

    Ok(())
}

pub(crate) fn list_webdav_backup_names(config: &WebdavConfig) -> Result<Vec<String>, String> {
    ensure_webdav_config(config)?;

    let client = external_http_client()?;

    let method = reqwest::Method::from_bytes(b"PROPFIND").map_err(|e| e.to_string())?;
    let response = webdav_request(client, method, &build_webdav_url(config, None), config)
        .timeout(Duration::from_secs(30))
        .header("Depth", "1")
        .body(String::new())
        .send()
        .map_err(|e| e.to_string())?;
    let status = response.status();
    if !status.is_success() && status.as_u16() != 207 {
        return Err(format!("读取 WebDAV 目录失败: {}", status));
    }

    let body = response.text().map_err(|e| e.to_string())?;
    let mut reader = Reader::from_str(&body);
    reader.config_mut().trim_text(true);

    let mut names = Vec::new();
    loop {
        match reader.read_event() {
            Ok(Event::Start(event)) if event.local_name().as_ref() == "href" => {
                let text = reader.read_text(event.name()).map_err(|e| e.to_string())?;
                let basename = text
                    .split('/')
                    .rfind(|segment| !segment.is_empty())
                    .unwrap_or_default();
                let decoded = urlencoding::decode(basename)
                    .map(|value| value.into_owned())
                    .unwrap_or_else(|_| basename.to_string());
                if decoded.ends_with(".zip") && !names.contains(&decoded) {
                    names.push(decoded);
                }
            }
            Ok(Event::Eof) => break,
            Ok(_) => {}
            Err(error) => return Err(error.to_string()),
        }
    }

    names.sort();
    names.reverse();
    Ok(names)
}

pub(super) fn delete_webdav_file(config: &WebdavConfig, filename: &str) -> Result<(), String> {
    ensure_webdav_config(config)?;
    let client = external_http_client()?;
    let response = webdav_request(
        client,
        reqwest::Method::DELETE,
        &build_webdav_url(config, Some(filename)),
        config,
    )
    .timeout(Duration::from_secs(30))
    .send()
    .map_err(|e| e.to_string())?;

    if !response.status().is_success() && response.status() != reqwest::StatusCode::NOT_FOUND {
        return Err(format!("删除 WebDAV 备份失败: {}", response.status()));
    }

    Ok(())
}

pub(crate) fn webdav_backup(app: &tauri::AppHandle) -> Result<bool, String> {
    let state = app.state::<CoreState>();
    let _guard = state.webdav_backup_lock.lock().map_err(|e| e.to_string())?;
    let config = read_webdav_config(app)?;
    ensure_webdav_directory(&config)?;

    let archive_path = build_webdav_backup_archive(app)?;
    let archive = fs::File::open(&archive_path).map_err(|e| {
        let _ = fs::remove_file(&archive_path);
        e.to_string()
    })?;
    let file_name = format!("routex-{}.zip", current_local_timestamp_string());
    let client = external_http_client()?;

    let upload_result = webdav_request(
        client,
        reqwest::Method::PUT,
        &build_webdav_url(&config, Some(&file_name)),
        &config,
    )
    .timeout(Duration::from_secs(60))
    .body(archive)
    .send()
    .map_err(|e| e.to_string());
    let _ = fs::remove_file(&archive_path);
    let response = upload_result?;

    if !response.status().is_success() {
        return Err(format!("上传 WebDAV 备份失败: {}", response.status()));
    }

    prune_old_webdav_backups(&config);
    record_webdav_backup_success(app);
    cancel_webdav_auto_backup_timer(app);

    Ok(true)
}

pub(crate) fn webdav_restore(app: &tauri::AppHandle, filename: &str) -> Result<(), String> {
    let config = read_webdav_config(app)?;
    ensure_webdav_config(&config)?;

    let client = external_http_client()?;

    let response = webdav_request(
        client,
        reqwest::Method::GET,
        &build_webdav_url(&config, Some(filename)),
        &config,
    )
    .timeout(Duration::from_secs(60))
    .send()
    .map_err(|e| e.to_string())?;

    if !response.status().is_success() {
        return Err(format!("下载 WebDAV 备份失败: {}", response.status()));
    }
    if response
        .content_length()
        .is_some_and(|len| len > MAX_WEBDAV_BACKUP_BYTES)
    {
        return Err("备份压缩包大小超过 512 MiB".to_string());
    }

    // 流式落盘至匿名临时文件再解压，避免数百 MiB 压缩包长期占用堆内存
    let mut temp_file = tempfile::tempfile().map_err(|e| e.to_string())?;
    let mut limited = response.take(MAX_WEBDAV_BACKUP_BYTES + 1);
    let written = std::io::copy(&mut limited, &mut temp_file).map_err(|e| e.to_string())?;
    if written > MAX_WEBDAV_BACKUP_BYTES {
        return Err("备份压缩包大小超过 512 MiB".to_string());
    }
    std::io::Seek::seek(&mut temp_file, std::io::SeekFrom::Start(0)).map_err(|e| e.to_string())?;
    restore_webdav_backup_archive_reader(app, temp_file, written)?;
    cancel_webdav_auto_backup_timer(app);
    Ok(())
}

pub(crate) fn webdav_delete(app: &tauri::AppHandle, filename: &str) -> Result<(), String> {
    let config = read_webdav_config(app)?;
    delete_webdav_file(&config, filename)
}
