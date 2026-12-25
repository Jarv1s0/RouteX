use super::geo_data_file_name;
use super::manifest::{
    compute_file_sha256_and_len, manifest_path, record_manifest_entry, GeoManifestFile,
};
use super::validator::validate_geo_data_file;
use crate::desktop::common::emit_ipc_event;
use crate::desktop::config_store::read_controlled_config_store;
use crate::desktop::constants::PROFILE_CHECK_CACHE;
use crate::desktop::core_process::stop_core_process;
use crate::desktop::diagnostics::is_authorized_read_path;
use crate::desktop::foundation::{
    default_geox_url, direct_http_client, invalidate_profile_runtime_config_cache,
};
use crate::desktop::fs_utils::{
    app_data_root, app_geodata_dir, read_json_file, replace_file_with_rollback, write_json_file,
};
use crate::desktop::models::{CoreState, GeoDownloadTaskState};
use crate::desktop::network_control::is_core_running;
use crate::desktop::profiles::restart_core_and_emit;
use crate::desktop::runtime_config::{current_runtime_profile_id, read_diff_work_dir};
use crate::desktop::runtime_dir::{ensure_runtime_dirs, sync_runtime_data_dir_strict};
use crate::desktop::service::config::read_mixed_port;
use crate::desktop::updater::update_client;
use crate::desktop::*;

const DEFAULT_GEO_MIRRORS: [&str; 2] = ["https://ghfast.top/", "https://gh-proxy.com/"];
const GEO_DOWNLOAD_CHUNK_SIZE: usize = 64 * 1024;
const GEO_DOWNLOAD_MAX_ATTEMPTS_PER_SOURCE: usize = 3;
const GEO_DOWNLOAD_REQUEST_TIMEOUT_SECS: u64 = 180;
const GEO_DOWNLOAD_PROGRESS_EMIT_INTERVAL_MS: u128 = 100;

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct GeoDownloadPartMeta {
    url: String,
    etag: Option<String>,
    last_modified: Option<String>,
    total_bytes: Option<u64>,
}

fn validate_http_url(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err("Geo 数据库下载地址不能为空".to_string());
    }
    let parsed =
        reqwest::Url::parse(trimmed).map_err(|e| format!("Geo 数据库下载地址无效: {e}"))?;
    if !matches!(parsed.scheme(), "http" | "https") {
        return Err("Geo 数据库下载地址只支持 http 或 https".to_string());
    }
    Ok(parsed.to_string())
}

fn extract_github_inner_url(url: &str) -> Option<&str> {
    for prefix in ["https://github.com/", "https://raw.githubusercontent.com/"] {
        if url.starts_with(prefix) {
            return Some(url);
        }
        if let Some(index) = url.find(prefix) {
            if url[..index].ends_with('/') {
                return Some(&url[index..]);
            }
        }
    }
    None
}

fn expand_github_mirror_prefix(prefix: &str, canonical_url: &str) -> Option<String> {
    let inner = extract_github_inner_url(canonical_url)?;
    let trimmed = prefix.trim().trim_end_matches('/');
    if trimmed.is_empty() {
        return None;
    }
    validate_http_url(&format!("{trimmed}/{inner}")).ok()
}

pub(crate) fn build_geo_download_candidates(
    key: &str,
    explicit_primary: Option<&str>,
    configured_url: Option<&str>,
) -> Result<Vec<String>, String> {
    let _ = geo_data_file_name(key)?;
    let default_url = default_geox_url(key);
    let primary = explicit_primary
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .or_else(|| {
            configured_url
                .map(str::trim)
                .filter(|value| !value.is_empty())
        })
        .or(default_url)
        .ok_or_else(|| format!("缺少 {key} 默认下载地址"))?;

    let validated_primary = validate_http_url(primary)?;
    let github_canonical = extract_github_inner_url(&validated_primary)
        .or_else(|| default_url.and_then(extract_github_inner_url))
        .unwrap_or(&validated_primary)
        .to_string();

    let mut candidates = Vec::new();
    let mut seen = HashSet::new();
    let mut push_unique = |candidate: String| {
        if seen.insert(candidate.clone()) {
            candidates.push(candidate);
        }
    };

    push_unique(validated_primary.clone());

    if let Some(default) = default_url {
        if let Ok(validated_default) = validate_http_url(default) {
            push_unique(validated_default);
        }
    }

    for mirror in DEFAULT_GEO_MIRRORS {
        if let Some(expanded) = expand_github_mirror_prefix(mirror, &github_canonical) {
            push_unique(expanded);
        }
    }

    Ok(candidates)
}

pub(crate) fn parse_content_range_header(header_value: &str) -> Option<(u64, Option<u64>)> {
    let trimmed = header_value.trim();
    let rest = if trimmed.len() >= 6 && trimmed[..6].eq_ignore_ascii_case("bytes ") {
        &trimmed[6..]
    } else {
        return None;
    };
    let (range_part, total_part) = rest.split_once('/')?;
    let (start_str, _end_str) = range_part.split_once('-')?;
    let start = start_str.trim().parse::<u64>().ok()?;
    let total = match total_part.trim() {
        "*" => None,
        value => Some(value.parse::<u64>().ok()?),
    };
    Some((start, total))
}

#[allow(clippy::too_many_arguments)]
fn emit_geo_download_status(
    app: &tauri::AppHandle,
    key: &str,
    status: &str,
    downloaded_bytes: u64,
    total_bytes: Option<u64>,
    source: &str,
    attempt: usize,
    error: Option<&str>,
) {
    let progress = total_bytes
        .filter(|total| *total > 0)
        .map(|total| ((downloaded_bytes.saturating_mul(100)) / total).min(100))
        .unwrap_or_else(|| if status == "completed" { 100 } else { 0 });
    let mut payload = json!({
        "key": key,
        "status": status,
        "downloadedBytes": downloaded_bytes,
        "totalBytes": total_bytes,
        "progress": progress,
        "source": source,
        "attempt": attempt,
    });
    if let Some(message) = error {
        payload["error"] = json!(message);
    }
    emit_ipc_event(app, "geoDataDownloadStatus", payload);
}

fn sleep_with_cancel(
    duration: Duration,
    cancel_flag: &AtomicBool,
    shutdown_flag: &AtomicBool,
) -> bool {
    let start = Instant::now();
    while start.elapsed() < duration {
        if cancel_flag.load(AtomicOrdering::SeqCst) || shutdown_flag.load(AtomicOrdering::SeqCst) {
            return true;
        }
        let remaining = duration.saturating_sub(start.elapsed());
        thread::sleep(remaining.min(Duration::from_millis(100)));
    }
    cancel_flag.load(AtomicOrdering::SeqCst) || shutdown_flag.load(AtomicOrdering::SeqCst)
}

enum GeoDownloadAcquire<'a> {
    Leader(GeoDownloadTaskGuard<'a>),
    Follower(Arc<GeoDownloadTaskState>),
}

struct GeoDownloadTaskGuard<'a> {
    state: &'a CoreState,
    key: String,
    task: Arc<GeoDownloadTaskState>,
    outcome: Option<Result<(), String>>,
}

impl<'a> GeoDownloadTaskGuard<'a> {
    fn acquire(
        state: &'a CoreState,
        key: &str,
        primary_url: &str,
    ) -> Result<GeoDownloadAcquire<'a>, String> {
        let mut guard = state.geo_download_tasks.lock().map_err(|e| e.to_string())?;
        if let Some(existing) = guard.get(key) {
            if existing.primary_url != primary_url {
                return Err(format!(
                    "已有 {key} Geo 数据库下载任务使用不同下载源，请等待任务结束后重试"
                ));
            }
            return Ok(GeoDownloadAcquire::Follower(existing.clone()));
        }
        let task = Arc::new(GeoDownloadTaskState::new(primary_url));
        guard.insert(key.to_string(), task.clone());
        Ok(GeoDownloadAcquire::Leader(Self {
            state,
            key: key.to_string(),
            task,
            outcome: None,
        }))
    }

    fn finish(mut self, result: Result<(), String>) {
        self.outcome = Some(result);
    }
}

impl Drop for GeoDownloadTaskGuard<'_> {
    fn drop(&mut self) {
        if let Ok(mut guard) = self.state.geo_download_tasks.lock() {
            if guard
                .get(&self.key)
                .is_some_and(|existing| Arc::ptr_eq(existing, &self.task))
            {
                guard.remove(&self.key);
            }
        }
        let result = self
            .outcome
            .take()
            .unwrap_or_else(|| Err(format!("Geo 数据库 {} 下载任务意外中止", self.key)));
        self.task.finish(result);
    }
}

fn clear_part_files(part_path: &Path, meta_path: &Path) {
    let _ = fs::remove_file(part_path);
    let _ = fs::remove_file(meta_path);
}

fn is_download_cancelled(cancel_flag: &AtomicBool, shutdown_flag: &AtomicBool) -> bool {
    cancel_flag.load(AtomicOrdering::SeqCst) || shutdown_flag.load(AtomicOrdering::SeqCst)
}

fn read_header_string(
    headers: &reqwest::header::HeaderMap,
    name: reqwest::header::HeaderName,
) -> Option<String> {
    headers
        .get(name)
        .and_then(|v| v.to_str().ok())
        .map(str::trim)
        .filter(|v| !v.is_empty())
        .map(ToString::to_string)
}

fn build_geo_download_request(
    client: &Client,
    url: &str,
    resume_offset: u64,
    current_meta: Option<&GeoDownloadPartMeta>,
) -> reqwest::blocking::RequestBuilder {
    let mut request = client
        .get(url)
        .timeout(Duration::from_secs(GEO_DOWNLOAD_REQUEST_TIMEOUT_SECS))
        .header(reqwest::header::USER_AGENT, "RouteX-Tauri/1.0");
    if resume_offset > 0 {
        request = request.header(reqwest::header::RANGE, format!("bytes={resume_offset}-"));
        if let Some(validator) =
            current_meta.and_then(|meta| meta.etag.as_deref().or(meta.last_modified.as_deref()))
        {
            request = request.header(reqwest::header::IF_RANGE, validator);
        }
    }
    request
}

enum OpenPartOutcome {
    Ready(fs::File, u64, Option<u64>),
    Retry(String),
}

fn open_download_part_file(
    url: &str,
    part_path: &Path,
    meta_path: &Path,
    resume_offset: u64,
    current_meta: Option<&GeoDownloadPartMeta>,
    response: &reqwest::blocking::Response,
) -> Result<OpenPartOutcome, String> {
    let status = response.status();
    let resp_etag = read_header_string(response.headers(), reqwest::header::ETAG);
    let resp_last_modified =
        read_header_string(response.headers(), reqwest::header::LAST_MODIFIED);

    if status == reqwest::StatusCode::PARTIAL_CONTENT && resume_offset > 0 {
        let parsed_range = response
            .headers()
            .get(reqwest::header::CONTENT_RANGE)
            .and_then(|v| v.to_str().ok())
            .and_then(parse_content_range_header);
        let etag_changed = current_meta
            .and_then(|m| m.etag.as_deref())
            .zip(resp_etag.as_deref())
            .is_some_and(|(old, new)| old != new);
        let Some((start, total)) = parsed_range.filter(|(s, _)| *s == resume_offset) else {
            clear_part_files(part_path, meta_path);
            return Ok(OpenPartOutcome::Retry(
                "服务端返回的 Content-Range 无效，重新下载".to_string(),
            ));
        };
        if etag_changed {
            clear_part_files(part_path, meta_path);
            return Ok(OpenPartOutcome::Retry(
                "远端 Geo 数据库已更新，重新从头下载".to_string(),
            ));
        }
        let file = OpenOptions::new()
            .create(true)
            .append(true)
            .open(part_path)
            .map_err(|e| e.to_string())?;
        let total_bytes = total.or_else(|| current_meta.and_then(|m| m.total_bytes));
        let next_meta = GeoDownloadPartMeta {
            url: url.to_string(),
            etag: resp_etag.or_else(|| current_meta.and_then(|m| m.etag.clone())),
            last_modified: resp_last_modified
                .or_else(|| current_meta.and_then(|m| m.last_modified.clone())),
            total_bytes,
        };
        write_json_file(meta_path, &next_meta)?;
        Ok(OpenPartOutcome::Ready(file, start, total_bytes))
    } else {
        clear_part_files(part_path, meta_path);
        let total_bytes = response.content_length();
        let next_meta = GeoDownloadPartMeta {
            url: url.to_string(),
            etag: resp_etag,
            last_modified: resp_last_modified,
            total_bytes,
        };
        write_json_file(meta_path, &next_meta)?;
        let file = OpenOptions::new()
            .create(true)
            .write(true)
            .truncate(true)
            .open(part_path)
            .map_err(|e| e.to_string())?;
        Ok(OpenPartOutcome::Ready(file, 0, total_bytes))
    }
}

enum StreamDownloadOutcome {
    Completed(u64),
    Cancelled,
    Retry(u64, String),
}

#[allow(clippy::too_many_arguments)]
fn stream_response_to_part_file(
    response: &mut reqwest::blocking::Response,
    file: &mut fs::File,
    mut downloaded: u64,
    total_bytes: Option<u64>,
    attempt: usize,
    cancel_flag: &AtomicBool,
    shutdown_flag: &AtomicBool,
    on_progress: &mut impl FnMut(&str, u64, Option<u64>, usize),
) -> StreamDownloadOutcome {
    on_progress("downloading", downloaded, total_bytes, attempt);
    let mut last_emit = Instant::now();
    let mut buf = vec![0u8; GEO_DOWNLOAD_CHUNK_SIZE];

    loop {
        if is_download_cancelled(cancel_flag, shutdown_flag) {
            let _ = file.flush();
            return StreamDownloadOutcome::Cancelled;
        }

        match response.read(&mut buf) {
            Ok(0) => {
                let _ = file.flush();
                return StreamDownloadOutcome::Completed(downloaded);
            }
            Ok(n) => {
                if let Err(error) = file.write_all(&buf[..n]) {
                    let _ = file.flush();
                    return StreamDownloadOutcome::Retry(downloaded, error.to_string());
                }
                downloaded += n as u64;
                if last_emit.elapsed().as_millis() >= GEO_DOWNLOAD_PROGRESS_EMIT_INTERVAL_MS {
                    on_progress("downloading", downloaded, total_bytes, attempt);
                    last_emit = Instant::now();
                }
            }
            Err(error) => {
                let _ = file.flush();
                return StreamDownloadOutcome::Retry(downloaded, error.to_string());
            }
        }
    }
}

#[allow(clippy::too_many_arguments)]
pub(crate) fn download_url_to_validated_part_with_clients(
    key: &str,
    url: &str,
    part_path: &Path,
    meta_path: &Path,
    clients: &[Client],
    cancel_flag: &AtomicBool,
    shutdown_flag: &AtomicBool,
    mut on_progress: impl FnMut(&str, u64, Option<u64>, usize),
) -> Result<(), String> {
    if let Some(parent) = part_path.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }

    let existing_meta = read_json_file::<GeoDownloadPartMeta>(meta_path)
        .ok()
        .flatten();
    if let Some(meta) = existing_meta.as_ref() {
        if meta.url != url {
            clear_part_files(part_path, meta_path);
        }
    }

    let mut last_error = String::new();
    for attempt in 1..=GEO_DOWNLOAD_MAX_ATTEMPTS_PER_SOURCE {
        if is_download_cancelled(cancel_flag, shutdown_flag) {
            return Err("Geo 数据库下载已取消".to_string());
        }

        if attempt > 1 {
            let backoff = Duration::from_secs(1u64 << (attempt - 2));
            if sleep_with_cancel(backoff, cancel_flag, shutdown_flag) {
                return Err("Geo 数据库下载已取消".to_string());
            }
        }

        for client in clients {
            if is_download_cancelled(cancel_flag, shutdown_flag) {
                return Err("Geo 数据库下载已取消".to_string());
            }

            let part_len = fs::metadata(part_path)
                .map(|m| if m.is_file() { m.len() } else { 0 })
                .unwrap_or(0);
            let current_meta = read_json_file::<GeoDownloadPartMeta>(meta_path)
                .ok()
                .flatten()
                .filter(|m| m.url == url);
            let resume_offset = if part_len > 0 && current_meta.is_some() {
                part_len
            } else {
                0
            };

            let mut response = match build_geo_download_request(
                client,
                url,
                resume_offset,
                current_meta.as_ref(),
            )
            .send()
            {
                Ok(response) => response,
                Err(error) => {
                    last_error = error.to_string();
                    continue;
                }
            };

            let status = response.status();
            if status == reqwest::StatusCode::RANGE_NOT_SATISFIABLE {
                clear_part_files(part_path, meta_path);
                last_error = "HTTP 416 Range Not Satisfiable".to_string();
                continue;
            }
            if !status.is_success() {
                last_error = format!("HTTP {status}");
                continue;
            }

            let (mut file, initial_downloaded, total_bytes) = match open_download_part_file(
                url,
                part_path,
                meta_path,
                resume_offset,
                current_meta.as_ref(),
                &response,
            )? {
                OpenPartOutcome::Ready(file, downloaded, total_bytes) => {
                    (file, downloaded, total_bytes)
                }
                OpenPartOutcome::Retry(error) => {
                    last_error = error;
                    continue;
                }
            };

            let downloaded = match stream_response_to_part_file(
                &mut response,
                &mut file,
                initial_downloaded,
                total_bytes,
                attempt,
                cancel_flag,
                shutdown_flag,
                &mut on_progress,
            ) {
                StreamDownloadOutcome::Completed(bytes) => bytes,
                StreamDownloadOutcome::Cancelled => return Err("Geo 数据库下载已取消".to_string()),
                StreamDownloadOutcome::Retry(bytes, error) => {
                    drop(file);
                    on_progress("downloading", bytes, total_bytes, attempt);
                    last_error = error;
                    continue;
                }
            };
            drop(file);

            if let Some(expected_total) = total_bytes {
                if downloaded < expected_total {
                    on_progress("downloading", downloaded, total_bytes, attempt);
                    last_error = format!("下载未完成 ({downloaded}/{expected_total} bytes)");
                    continue;
                }
            }

            on_progress(
                "verifying",
                downloaded,
                total_bytes.or(Some(downloaded)),
                attempt,
            );
            if let Err(error) = validate_geo_data_file(key, part_path) {
                clear_part_files(part_path, meta_path);
                last_error = format!("校验下载文件失败: {error}");
                continue;
            }

            return Ok(());
        }
    }

    Err(if last_error.is_empty() {
        format!("下载 Geo 数据库 {key} 失败")
    } else {
        last_error
    })
}

fn build_http_clients_for_download(
    app: &tauri::AppHandle,
    state: &State<'_, CoreState>,
) -> Result<Vec<Client>, String> {
    let mut clients = Vec::new();
    let mixed_port = read_mixed_port(app).unwrap_or(0);
    if is_core_running(app, state).unwrap_or(false) && mixed_port != 0 {
        if let Ok(proxy_client) = update_client(app) {
            clients.push(proxy_client);
        }
    }
    clients.push(direct_http_client()?.clone());
    Ok(clients)
}

fn promote_validated_geodata_file(
    app: &tauri::AppHandle,
    state: &State<'_, CoreState>,
    key: &str,
    candidate_path: &Path,
    source_tag: &str,
    reload_if_running: bool,
) -> Result<(), String> {
    let file_name = geo_data_file_name(key)?;
    let geodata_dir = app_geodata_dir(app)?;
    let target_path = geodata_dir.join(file_name);
    let (sha256, size_bytes) = compute_file_sha256_and_len(candidate_path)?;

    let _mutation_guard = state
        .profile_mutation_lock
        .lock()
        .map_err(|e| e.to_string())?;
    let was_running = if reload_if_running {
        is_core_running(app, state)?
    } else {
        false
    };
    if was_running && reload_if_running {
        // 先停核再替换共享与工作区文件，避免硬链接占用与半替换状态
        stop_core_process(app, state)?;
    }

    let mpath = manifest_path(&geodata_dir);
    let previous_manifest = read_json_file::<GeoManifestFile>(&mpath).ok().flatten();

    let result = replace_file_with_rollback(candidate_path, &target_path, || {
        record_manifest_entry(&geodata_dir, key, file_name, size_bytes, sha256, source_tag)?;
        invalidate_profile_runtime_config_cache();
        if let Ok(mut cache) = PROFILE_CHECK_CACHE.get_or_init(|| Mutex::new(None)).lock() {
            *cache = None;
        }
        if reload_if_running {
            if was_running {
                restart_core_and_emit(app, state)?;
            } else {
                sync_current_runtime_geodata_and_reload(app, state)?;
            }
        }
        Ok(())
    });

    if result.is_err() {
        if let Some(manifest) = previous_manifest {
            let _ = write_json_file(&mpath, &manifest);
        } else if mpath.exists() {
            let _ = fs::remove_file(&mpath);
        }
        invalidate_profile_runtime_config_cache();
        if let Ok(mut cache) = PROFILE_CHECK_CACHE.get_or_init(|| Mutex::new(None)).lock() {
            *cache = None;
        }
        if was_running && reload_if_running {
            let _ = restart_core_and_emit(app, state);
        }
    }

    result
}

fn sync_current_runtime_geodata_and_reload(
    app: &tauri::AppHandle,
    state: &State<'_, CoreState>,
) -> Result<(), String> {
    let running = {
        let runtime = state.runtime.lock().map_err(|e| e.to_string())?;
        runtime.controller_url.is_some()
    };

    if running {
        restart_core_and_emit(app, state)?;
        return Ok(());
    }

    let current_profile_id = current_runtime_profile_id(app)?;
    let diff_work_dir = read_diff_work_dir(app)?;
    let (_, work_dir, _, _) =
        ensure_runtime_dirs(app, current_profile_id.as_deref(), diff_work_dir)?;
    sync_runtime_data_dir_strict(app, &work_dir)
}

pub(crate) fn download_geo_data_file(
    app: &tauri::AppHandle,
    state: &State<'_, CoreState>,
    key: &str,
    explicit_url: Option<&str>,
    reload_if_running: bool,
) -> Result<(), String> {
    let controlled = read_controlled_config_store(app)?;
    let configured_url = controlled
        .get("geox-url")
        .and_then(Value::as_object)
        .and_then(|map| map.get(key))
        .and_then(Value::as_str);
    let candidates = build_geo_download_candidates(key, explicit_url, configured_url)?;
    match GeoDownloadTaskGuard::acquire(state, key, &candidates[0])? {
        GeoDownloadAcquire::Follower(task) => {
            task.wait()?;
            if reload_if_running && !task.was_reloaded() {
                let _mutation_guard = state
                    .profile_mutation_lock
                    .lock()
                    .map_err(|e| e.to_string())?;
                sync_current_runtime_geodata_and_reload(app, state)?;
            }
            Ok(())
        }
        GeoDownloadAcquire::Leader(task_guard) => {
            let task = task_guard.task.clone();
            let result = download_geo_data_file_leader(
                app,
                state,
                key,
                &candidates,
                reload_if_running,
                &task,
            );
            task_guard.finish(result.clone());
            result
        }
    }
}

fn download_geo_data_file_leader(
    app: &tauri::AppHandle,
    state: &State<'_, CoreState>,
    key: &str,
    candidates: &[String],
    reload_if_running: bool,
    task: &GeoDownloadTaskState,
) -> Result<(), String> {
    let file_name = geo_data_file_name(key)?;
    let cancel_flag = task.cancel.clone();
    let clients = build_http_clients_for_download(app, state)?;
    let geodata_dir = app_geodata_dir(app)?;
    let tmp_dir = geodata_dir.join(".tmp");
    fs::create_dir_all(&tmp_dir).map_err(|e| e.to_string())?;
    let part_path = tmp_dir.join(format!("{file_name}.part"));
    let meta_path = tmp_dir.join(format!("{file_name}.part.json"));

    let mut errors = Vec::new();
    for url in candidates {
        let result = download_url_to_validated_part_with_clients(
            key,
            url,
            &part_path,
            &meta_path,
            &clients,
            &cancel_flag,
            &state.shutdown_started,
            |status, downloaded, total, attempt| {
                emit_geo_download_status(app, key, status, downloaded, total, url, attempt, None);
            },
        );

        match result {
            Ok(()) => {
                let staged_path = tmp_dir.join(format!("{file_name}.ready"));
                let _ = fs::remove_file(&staged_path);
                fs::rename(&part_path, &staged_path).map_err(|e| e.to_string())?;
                let _ = fs::remove_file(&meta_path);

                let promote_result = promote_validated_geodata_file(
                    app,
                    state,
                    key,
                    &staged_path,
                    "downloaded",
                    reload_if_running,
                );
                if let Err(error) = promote_result {
                    let _ = fs::remove_file(&staged_path);
                    emit_geo_download_status(app, key, "failed", 0, None, url, 1, Some(&error));
                    return Err(error);
                }
                if reload_if_running {
                    task.mark_reloaded();
                }

                let final_len = fs::metadata(geodata_dir.join(file_name))
                    .map(|m| m.len())
                    .unwrap_or(0);
                emit_geo_download_status(
                    app,
                    key,
                    "completed",
                    final_len,
                    Some(final_len),
                    url,
                    1,
                    None,
                );
                return Ok(());
            }
            Err(error) => {
                if cancel_flag.load(AtomicOrdering::SeqCst)
                    || state.shutdown_started.load(AtomicOrdering::SeqCst)
                {
                    emit_geo_download_status(app, key, "cancelled", 0, None, url, 1, Some(&error));
                    return Err(error);
                }
                errors.push(format!("{url}: {error}"));
            }
        }
    }

    let summary = format!("所有 Geo 下载源均失败 ({key}): {}", errors.join(" | "));
    emit_geo_download_status(app, key, "failed", 0, None, "", 1, Some(&summary));
    Err(summary)
}

pub(crate) fn import_geo_data_file(
    app: &tauri::AppHandle,
    state: &State<'_, CoreState>,
    key: &str,
    source_path: &str,
) -> Result<(), String> {
    let file_name = geo_data_file_name(key)?;
    let app_root = app_data_root(app)?;
    let mut internal_roots = vec![app_root];
    if let Ok(runtime) = state.runtime.lock() {
        if let Some(work_dir) = runtime.work_dir.as_ref() {
            internal_roots.push(work_dir.clone());
        }
    }

    let authorized_path = {
        let authorized = state
            .authorized_read_paths
            .lock()
            .map_err(|e| e.to_string())?;
        is_authorized_read_path(source_path, &authorized, &internal_roots)?
    };
    if !authorized_path.is_file() {
        return Err("所选 Geo 数据库文件不存在或不可读取".to_string());
    }

    let geodata_dir = app_geodata_dir(app)?;
    let tmp_dir = geodata_dir.join(".tmp");
    fs::create_dir_all(&tmp_dir).map_err(|e| e.to_string())?;
    let temp_file = tempfile::Builder::new()
        .prefix("import-")
        .suffix(&format!("-{file_name}"))
        .tempfile_in(&tmp_dir)
        .map_err(|e| e.to_string())?;
    let temp_path = temp_file.into_temp_path();

    fs::copy(&authorized_path, &temp_path).map_err(|e| e.to_string())?;
    validate_geo_data_file(key, &temp_path)?;

    let staged_path = tmp_dir.join(format!("{file_name}.import"));
    let _ = fs::remove_file(&staged_path);
    fs::rename(&temp_path, &staged_path).map_err(|e| e.to_string())?;

    let promote_result =
        promote_validated_geodata_file(app, state, key, &staged_path, "imported", true);
    let _ = fs::remove_file(&staged_path);
    promote_result
}

pub(crate) fn cancel_geo_data_download(
    state: &State<'_, CoreState>,
    key: Option<&str>,
) -> Result<(), String> {
    let guard = state.geo_download_tasks.lock().map_err(|e| e.to_string())?;
    if let Some(target_key) = key.filter(|v| !v.trim().is_empty()) {
        if let Some(task) = guard.get(target_key) {
            task.request_cancel();
        }
    } else {
        for task in guard.values() {
            task.request_cancel();
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn geo_download_tasks_share_only_the_same_source() {
        let state = CoreState::default();
        let primary_url = "https://example.com/geoip.dat";
        let other_url = "https://mirror.example.com/geoip.dat";
        let GeoDownloadAcquire::Leader(leader) =
            GeoDownloadTaskGuard::acquire(&state, "geoip", primary_url).unwrap()
        else {
            panic!("first request must lead");
        };
        let GeoDownloadAcquire::Follower(follower) =
            GeoDownloadTaskGuard::acquire(&state, "geoip", primary_url).unwrap()
        else {
            panic!("same-source request must share the task");
        };
        assert!(Arc::ptr_eq(&leader.task, &follower));
        let Err(error) = GeoDownloadTaskGuard::acquire(&state, "geoip", other_url) else {
            panic!("different-source request must be rejected");
        };
        assert!(error.contains("不同下载源"));
        assert_eq!(state.geo_download_tasks.lock().unwrap().len(), 1);

        leader.finish(Ok(()));
        assert_eq!(follower.wait(), Ok(()));
        assert!(state.geo_download_tasks.lock().unwrap().is_empty());

        let GeoDownloadAcquire::Leader(next) =
            GeoDownloadTaskGuard::acquire(&state, "geoip", other_url).unwrap()
        else {
            panic!("different source must be allowed after completion");
        };
        assert_eq!(next.task.primary_url, other_url);
        next.finish(Ok(()));
    }

    #[test]
    fn abandoned_geo_download_notifies_followers_and_releases_key() {
        let state = CoreState::default();
        let url = "https://example.com/geoip.dat";
        let GeoDownloadAcquire::Leader(leader) =
            GeoDownloadTaskGuard::acquire(&state, "geoip", url).unwrap()
        else {
            panic!("first request must lead");
        };
        let GeoDownloadAcquire::Follower(follower) =
            GeoDownloadTaskGuard::acquire(&state, "geoip", url).unwrap()
        else {
            panic!("same-source request must share the task");
        };
        drop(leader);
        assert!(follower.wait().unwrap_err().contains("意外中止"));
        assert!(state.geo_download_tasks.lock().unwrap().is_empty());
    }
}
