use crate::desktop::common::{build_webdav_url, emit_ipc_event, ensure_webdav_config, read_webdav_config};
use crate::desktop::config_store::{TrafficStatsBuffer, patch_app_config_store, read_app_config_store};
use crate::desktop::constants::{APP_CONFIG_FILE, CONTROLLED_CONFIG_FILE, OVERRIDE_CONFIG_FILE, OVERRIDE_DIR_NAME, PROFILE_CONFIG_FILE, PROFILE_DIR_NAME, TRAFFIC_STATS_FILE};
use crate::desktop::foundation::{create_id, current_local_timestamp_string, current_timestamp_ms, external_http_client, invalidate_profile_runtime_config_cache};
use crate::desktop::fs_utils::{CONFIG_DIRECTORY_SWAP_LOCK, app_storage_root, atomic_write_file, ensure_parent, read_json_file};
use crate::desktop::models::{CoreState, OverrideConfigData, ProfileConfigData, ProfileItemData, ProfileItemInput, WebdavAutoBackupHandle, WebdavAutoBackupSignal, WebdavConfig};
use crate::desktop::profiles::parse_profile_yaml_value;
use super::*;

const MAX_WEBDAV_BACKUP_BYTES: u64 = 512 * 1024 * 1024;
pub(crate) const DEFAULT_WEBDAV_MAX_BACKUPS: usize = 10;
const WEBDAV_AUTO_BACKUP_DEBOUNCE: Duration = Duration::from_secs(30);
const WEBDAV_AUTO_BACKUP_STARTUP_DELAY: Duration = Duration::from_secs(15);
const WEBDAV_AUTO_BACKUP_RETRY_BACKOFF: Duration = Duration::from_secs(30 * 60);
const WEBDAV_INTERNAL_METADATA_KEYS: &[&str] = &[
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
        object.remove("webdavPassword");
        object.remove("githubToken");
        object.remove("serviceAuthKey");
        object.remove("corePermissionMode");
        for key in WEBDAV_INTERNAL_METADATA_KEYS {
            object.remove(*key);
        }
    }

    serde_json::to_vec_pretty(&value).map_err(|e| e.to_string())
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
    let app_config = read_json_file::<Value>(&staging.path().join(APP_CONFIG_FILE))?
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

pub(crate) fn is_managed_webdav_backup_name(name: &str) -> bool {
    name.starts_with("routex-") && name.ends_with(".zip")
}

pub(crate) fn select_webdav_backups_to_prune(
    names: &[String],
    max_backups: usize,
) -> Vec<String> {
    if max_backups == 0 {
        return Vec::new();
    }

    let mut managed = names
        .iter()
        .filter(|name| is_managed_webdav_backup_name(name))
        .cloned()
        .collect::<Vec<_>>();
    managed.sort();
    managed.dedup();
    managed.reverse();
    managed.into_iter().skip(max_backups).collect()
}

pub(crate) fn app_config_patch_triggers_webdav_backup(patch: &Value) -> bool {
    let Some(object) = patch.as_object() else {
        return false;
    };
    object
        .keys()
        .any(|key| !WEBDAV_INTERNAL_METADATA_KEYS.contains(&key.as_str()))
}

pub(crate) fn profile_submission_triggers_webdav_backup(
    existing: Option<&ProfileItemData>,
    input: &ProfileItemInput,
) -> bool {
    let Some(existing) = existing else {
        return true;
    };
    if existing.item_type != "remote" {
        return true;
    }
    if input
        .name
        .as_deref()
        .is_some_and(|next| next != existing.name)
    {
        return true;
    }
    if input
        .url
        .as_deref()
        .is_some_and(|next| existing.url.as_deref() != Some(next))
    {
        return true;
    }
    if input
        .fingerprint
        .as_deref()
        .is_some_and(|next| existing.fingerprint.as_deref() != Some(next))
    {
        return true;
    }
    if input
        .ua
        .as_deref()
        .is_some_and(|next| existing.ua.as_deref() != Some(next))
    {
        return true;
    }
    if input.verify.is_some_and(|next| existing.verify != Some(next)) {
        return true;
    }
    if input
        .interval
        .is_some_and(|next| existing.interval != Some(next))
    {
        return true;
    }
    if input
        .home
        .as_deref()
        .is_some_and(|next| existing.home.as_deref() != Some(next))
    {
        return true;
    }
    if input
        .override_ids
        .as_ref()
        .is_some_and(|next| existing.override_ids.as_ref() != Some(next))
    {
        return true;
    }
    if input
        .use_proxy
        .is_some_and(|next| existing.use_proxy != Some(next))
    {
        return true;
    }
    if input
        .auto_update
        .is_some_and(|next| existing.auto_update != Some(next))
    {
        return true;
    }
    if input.locked.is_some_and(|next| existing.locked != Some(next)) {
        return true;
    }
    false
}

pub(crate) fn apply_auto_backup_signal(
    signal: WebdavAutoBackupSignal,
    pending_deadline: &mut Option<Instant>,
    retry_at: &mut Option<Instant>,
    now: Instant,
) -> bool {
    match signal {
        WebdavAutoBackupSignal::ConfigChanged => {
            *pending_deadline = Some(now + WEBDAV_AUTO_BACKUP_DEBOUNCE);
            *retry_at = None;
            true
        }
        WebdavAutoBackupSignal::Reset => {
            *pending_deadline = None;
            *retry_at = None;
            true
        }
        WebdavAutoBackupSignal::Shutdown => false,
    }
}

pub(crate) fn next_auto_backup_wait(
    pending_deadline: Option<Instant>,
    retry_at: Option<Instant>,
    now: Instant,
) -> Option<Duration> {
    let earliest = match (pending_deadline, retry_at) {
        (Some(a), Some(b)) => Some(a.min(b)),
        (Some(a), None) => Some(a),
        (None, Some(b)) => Some(b),
        (None, None) => None,
    }?;
    Some(earliest.saturating_duration_since(now))
}

fn delete_webdav_file(config: &WebdavConfig, filename: &str) -> Result<(), String> {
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

fn prune_old_webdav_backups(config: &WebdavConfig) {
    if config.max_backups == 0 {
        return;
    }
    match list_webdav_backup_names(config) {
        Ok(names) => {
            for filename in select_webdav_backups_to_prune(&names, config.max_backups) {
                if let Err(error) = delete_webdav_file(config, &filename) {
                    eprintln!("prune old WebDAV backup {filename} failed: {error}");
                }
            }
        }
        Err(error) => {
            eprintln!("list WebDAV backups for pruning failed: {error}");
        }
    }
}

fn record_webdav_backup_success(app: &tauri::AppHandle) {
    if let Err(error) = patch_app_config_store(
        app,
        &json!({
            "webdavLastBackupAt": current_timestamp_ms(),
            "webdavLastBackupError": Value::Null,
            "webdavBackupPending": false,
        }),
    ) {
        eprintln!("failed to record WebDAV backup success: {error}");
        return;
    }
    emit_ipc_event(app, "appConfigUpdated", Value::Null);
}

fn record_webdav_backup_failure(app: &tauri::AppHandle, error_message: &str) {
    if let Err(error) = patch_app_config_store(
        app,
        &json!({
            "webdavLastBackupError": error_message,
            "webdavBackupPending": true,
        }),
    ) {
        eprintln!("failed to record WebDAV backup failure: {error}");
        return;
    }
    emit_ipc_event(app, "appConfigUpdated", Value::Null);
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

fn run_webdav_auto_backup_attempt(app: &tauri::AppHandle) -> Result<bool, String> {
    let config = read_webdav_config(app)?;
    if !config.auto_backup || !config.backup_pending || config.url.trim().is_empty() {
        return Ok(false);
    }
    webdav_backup(app)
}

pub(crate) fn start_webdav_auto_backup(app: &tauri::AppHandle) -> Result<(), String> {
    let state = app.state::<CoreState>();
    let mut handle = state
        .webdav_auto_backup
        .lock()
        .map_err(|e| e.to_string())?;
    if handle.is_some() {
        return Ok(());
    }

    let (tx, rx) = mpsc::channel::<WebdavAutoBackupSignal>();
    let app_handle = app.clone();
    thread::spawn(move || {
        let mut pending_deadline: Option<Instant> = None;
        let mut retry_at: Option<Instant> = None;

        // Startup check: flush any pending backup left over from a prior offline session.
        let startup_deadline = Instant::now() + WEBDAV_AUTO_BACKUP_STARTUP_DELAY;
        while let Some(remaining) = startup_deadline.checked_duration_since(Instant::now()) {
            match rx.recv_timeout(remaining) {
                Ok(sig) => {
                    if !apply_auto_backup_signal(
                        sig,
                        &mut pending_deadline,
                        &mut retry_at,
                        Instant::now(),
                    ) {
                        return;
                    }
                }
                Err(mpsc::RecvTimeoutError::Disconnected) => return,
                Err(mpsc::RecvTimeoutError::Timeout) => break,
            }
        }

        if pending_deadline.is_none() {
            if let Ok(config) = read_webdav_config(&app_handle) {
                if config.auto_backup && config.backup_pending && !config.url.trim().is_empty() {
                    pending_deadline = Some(Instant::now());
                }
            }
        }

        loop {
            let wait = next_auto_backup_wait(pending_deadline, retry_at, Instant::now());
            let signal = match wait {
                Some(Duration::ZERO) => None,
                Some(duration) => match rx.recv_timeout(duration) {
                    Ok(sig) => Some(sig),
                    Err(mpsc::RecvTimeoutError::Timeout) => None,
                    Err(mpsc::RecvTimeoutError::Disconnected) => break,
                },
                None => match rx.recv() {
                    Ok(sig) => Some(sig),
                    Err(_) => break,
                },
            };

            if let Some(sig) = signal {
                if !apply_auto_backup_signal(
                    sig,
                    &mut pending_deadline,
                    &mut retry_at,
                    Instant::now(),
                ) {
                    break;
                }
                continue;
            }

            let state = app_handle.state::<CoreState>();
            if state.shutdown_started.load(AtomicOrdering::SeqCst) {
                break;
            }

            pending_deadline = None;
            retry_at = None;
            match run_webdav_auto_backup_attempt(&app_handle) {
                Ok(_) => {}
                Err(error) => {
                    eprintln!("WebDAV auto backup failed: {error}");
                    record_webdav_backup_failure(&app_handle, &error);
                    retry_at = Some(Instant::now() + WEBDAV_AUTO_BACKUP_RETRY_BACKOFF);
                }
            }
        }
    });

    *handle = Some(WebdavAutoBackupHandle { sender: tx });
    Ok(())
}

pub(crate) fn stop_webdav_auto_backup(state: &State<'_, CoreState>) -> Result<(), String> {
    let mut handle = state
        .webdav_auto_backup
        .lock()
        .map_err(|e| e.to_string())?;
    if let Some(handle) = handle.take() {
        let _ = handle.sender.send(WebdavAutoBackupSignal::Shutdown);
    }
    Ok(())
}

pub(crate) fn cancel_webdav_auto_backup_timer(app: &tauri::AppHandle) {
    let state = app.state::<CoreState>();
    let sender = state
        .webdav_auto_backup
        .lock()
        .ok()
        .and_then(|guard| guard.as_ref().map(|handle| handle.sender.clone()));
    if let Some(sender) = sender {
        let _ = sender.send(WebdavAutoBackupSignal::Reset);
    }
}

pub(crate) fn sync_webdav_auto_backup_on_app_patch(
    app: &tauri::AppHandle,
    app_patch: &Value,
    core_has_changes: bool,
) {
    if app_patch.get("webdavAutoBackup").and_then(Value::as_bool) == Some(false) {
        cancel_webdav_auto_backup_timer(app);
        let should_clear = read_app_config_store(app).ok().is_some_and(|config| {
            config
                .get("webdavBackupPending")
                .and_then(Value::as_bool)
                .unwrap_or(false)
                || config
                    .get("webdavLastBackupError")
                    .is_some_and(|value| !value.is_null())
        });
        if should_clear
            && patch_app_config_store(
                app,
                &json!({
                    "webdavBackupPending": false,
                    "webdavLastBackupError": Value::Null,
                }),
            )
            .is_ok()
        {
            emit_ipc_event(app, "appConfigUpdated", Value::Null);
        }
        return;
    }

    if core_has_changes || app_config_patch_triggers_webdav_backup(app_patch) {
        notify_webdav_config_changed(app);
    }
}

pub(crate) fn notify_webdav_config_changed(app: &tauri::AppHandle) {
    let Ok(config) = read_webdav_config(app) else {
        return;
    };
    if !config.auto_backup || config.url.trim().is_empty() {
        return;
    }

    if !config.backup_pending
        && patch_app_config_store(app, &json!({ "webdavBackupPending": true })).is_ok()
    {
        emit_ipc_event(app, "appConfigUpdated", Value::Null);
    }

    let state = app.state::<CoreState>();
    let sender = state
        .webdav_auto_backup
        .lock()
        .ok()
        .and_then(|guard| guard.as_ref().map(|handle| handle.sender.clone()));
    if let Some(sender) = sender {
        let _ = sender.send(WebdavAutoBackupSignal::ConfigChanged);
    }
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
