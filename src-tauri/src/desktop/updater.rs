use crate::desktop::common::emit_ipc_event;
use crate::desktop::config_store::read_app_config_store;
use crate::desktop::constants::ProxyClientMode;
use crate::desktop::foundation::{direct_http_client, proxy_http_client};
use crate::desktop::models::CoreState;
use crate::desktop::network_control::is_core_running;
use crate::desktop::service::config::read_mixed_port;
use super::*;

pub(crate) fn update_channel(app: &tauri::AppHandle) -> Result<String, String> {
    let app_config = read_app_config_store(app)?;
    let configured = app_config
        .get("updateChannel")
        .and_then(Value::as_str)
        .unwrap_or("stable");
    Ok(normalize_update_channel(configured).to_string())
}

pub(crate) fn normalize_update_channel(channel: &str) -> &'static str {
    match channel {
        "autobuild" | "beta" => "autobuild",
        _ => "stable",
    }
}

pub(crate) fn default_update_manifest_url(channel: &str) -> &'static str {
    if normalize_update_channel(channel) == "autobuild" {
        "https://github.com/Jarv1s0/RouteX/releases/download/autobuild-main/latest.json"
    } else {
        "https://github.com/Jarv1s0/RouteX/releases/latest/download/latest.json"
    }
}

pub(crate) fn update_manifest_url(app: &tauri::AppHandle) -> Result<String, String> {
    let update_channel = update_channel(app)?;
    let fallback = default_update_manifest_url(&update_channel);
    let env_endpoint = if update_channel == "autobuild" {
        option_env!("ROUTEX_UPDATER_AUTOBUILD_ENDPOINT")
    } else {
        option_env!("ROUTEX_UPDATER_STABLE_ENDPOINT")
    };

    Ok(env_endpoint
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .unwrap_or(fallback)
        .to_string())
}

pub(crate) fn update_client(app: &tauri::AppHandle) -> Result<Client, String> {
    let app_config = read_app_config_store(app)?;
    let proxy_host = app_config
        .get("sysProxy")
        .and_then(Value::as_object)
        .and_then(|value| value.get("host"))
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .unwrap_or("127.0.0.1");
    let mixed_port = read_mixed_port(app)?;

    if mixed_port != 0 {
        proxy_http_client(
            &format!("http://{proxy_host}:{mixed_port}"),
            ProxyClientMode::AllNoSystemProxy,
        )
    } else {
        Ok(direct_http_client()?.clone())
    }
}

pub(crate) fn emit_update_status(
    app: &tauri::AppHandle,
    downloading: bool,
    progress: u64,
    error: Option<&str>,
) {
    let payload = match error {
        Some(message) => json!({
            "downloading": downloading,
            "progress": progress,
            "error": message,
        }),
        None => json!({
            "downloading": downloading,
            "progress": progress,
        }),
    };
    emit_ipc_event(app, "update-status", payload);
}

pub(crate) fn start_update_download(
    state: &State<'_, CoreState>,
) -> Result<Arc<AtomicBool>, String> {
    let mut guard = state
        .update_download_cancel
        .lock()
        .map_err(|_| String::from("更新状态锁已损坏"))?;
    if guard.is_some() {
        return Err(String::from("已有更新下载任务正在进行"));
    }

    let cancel_flag = Arc::new(AtomicBool::new(false));
    *guard = Some(cancel_flag.clone());
    Ok(cancel_flag)
}

pub(crate) fn finish_update_download(state: &State<'_, CoreState>) {
    if let Ok(mut guard) = state.update_download_cancel.lock() {
        *guard = None;
    }
}

pub(crate) fn is_public_key_char(value: char) -> bool {
    value.is_ascii_alphanumeric() || value == '+' || value == '/' || value == '='
}

pub(crate) fn public_key_candidates(value: &str) -> Vec<String> {
    value
        .replace("\\n", "\n")
        .lines()
        .filter_map(|line| {
            let trimmed = line.trim().trim_matches(['"', '\'']);
            if trimmed.is_empty() || trimmed.to_ascii_lowercase().contains("comment") {
                return None;
            }

            let source = if let Some((label, rest)) = trimmed.split_once(':') {
                if label
                    .chars()
                    .filter(|ch| !ch.is_whitespace())
                    .collect::<String>()
                    .eq_ignore_ascii_case("publickey")
                {
                    rest.trim()
                } else {
                    trimmed
                }
            } else if let Some((label, rest)) = trimmed.split_once('=') {
                if label.eq_ignore_ascii_case("ROUTEX_UPDATER_PUBLIC_KEY") {
                    rest.trim()
                } else {
                    trimmed
                }
            } else {
                trimmed
            };

            source
                .split_whitespace()
                .rev()
                .find(|part| part.len() >= 32 && part.chars().all(is_public_key_char))
                .map(ToString::to_string)
        })
        .collect()
}

pub(crate) fn updater_public_key() -> Result<String, String> {
    let public_key = option_env!("ROUTEX_UPDATER_PUBLIC_KEY")
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .ok_or_else(|| String::from("缺少 ROUTEX_UPDATER_PUBLIC_KEY，无法启用官方更新校验"))?;

    public_key_candidates(public_key)
        .pop()
        .ok_or_else(|| String::from("ROUTEX_UPDATER_PUBLIC_KEY 格式无效，无法提取 updater 公钥"))
}

fn should_use_updater_proxy(app: &tauri::AppHandle) -> bool {
    let mixed_port = read_mixed_port(app).unwrap_or(0);
    if mixed_port == 0 {
        return false;
    }
    app.try_state::<CoreState>()
        .is_some_and(|state| is_core_running(app, &state).unwrap_or(false))
}

fn build_official_updater(
    app: &tauri::AppHandle,
    timeout_secs: u64,
    allow_proxy: bool,
) -> Result<tauri_plugin_updater::Updater, String> {
    let endpoint = reqwest::Url::parse(&update_manifest_url(app)?).map_err(|e| e.to_string())?;
    let public_key = updater_public_key()?;
    let mut builder = app
        .updater_builder()
        .pubkey(&public_key)
        .endpoints(vec![endpoint])
        .map_err(|e| e.to_string())?
        .timeout(Duration::from_secs(timeout_secs));

    if allow_proxy {
        let mixed_port = read_mixed_port(app)?;
        if mixed_port != 0 {
            let proxy = reqwest::Url::parse(&format!("http://127.0.0.1:{mixed_port}"))
                .map_err(|e| e.to_string())?;
            builder = builder.proxy(proxy);
        }
    } else {
        builder = builder.no_proxy();
    }

    builder.build().map_err(|e| e.to_string())
}

async fn check_update_with_fallback(
    app: &tauri::AppHandle,
    timeout_secs: u64,
) -> Result<Option<tauri_plugin_updater::Update>, String> {
    let try_proxy = should_use_updater_proxy(app);
    let updater = build_official_updater(app, timeout_secs, try_proxy)?;
    match updater.check().await {
        Ok(update) => Ok(update),
        Err(proxy_error) if try_proxy => {
            // 核心代理不可用或刚切换重启时，自动回退直连再尝试一次
            let direct_updater = build_official_updater(app, timeout_secs, false)?;
            direct_updater
                .check()
                .await
                .map_err(|direct_error| format!("{proxy_error}; 直连回退失败: {direct_error}"))
        }
        Err(error) => Err(error.to_string()),
    }
}

const UPDATE_PROGRESS_EMIT_INTERVAL: Duration = Duration::from_millis(100);

struct UpdateProgressThrottle {
    last_progress: Option<u64>,
    last_emit: Option<Instant>,
}

impl UpdateProgressThrottle {
    fn new(initial_progress: u64, now: Instant) -> Self {
        Self {
            last_progress: Some(initial_progress),
            last_emit: Some(now),
        }
    }

    fn should_emit(&mut self, progress: u64, now: Instant) -> bool {
        if self.last_progress == Some(progress) {
            return false;
        }
        let elapsed_ok = self
            .last_emit
            .is_none_or(|at| now.saturating_duration_since(at) >= UPDATE_PROGRESS_EMIT_INTERVAL);
        if progress >= 100 || elapsed_ok {
            self.last_progress = Some(progress);
            self.last_emit = Some(now);
            return true;
        }
        false
    }
}

pub(crate) async fn download_and_install_update(
    app: &tauri::AppHandle,
    state: &State<'_, CoreState>,
    version: &str,
) -> Result<(), String> {
    let _cancel_flag = start_update_download(state)?;
    let result = async {
        let update = check_update_with_fallback(app, 600)
            .await?
            .ok_or_else(|| String::from("未找到可用更新，请重新检查更新"))?;
        if update.version != version {
            return Err(String::from("更新信息已变化，请重新检查更新"));
        }

        emit_update_status(app, true, 0, None);
        let mut downloaded_bytes = 0_u64;
        let mut throttle = UpdateProgressThrottle::new(0, Instant::now());
        update
            .download_and_install(
                |chunk_length, content_length| {
                    downloaded_bytes += chunk_length as u64;
                    let progress = content_length
                        .map(|size| ((downloaded_bytes * 100) / size.max(1)).min(100))
                        .unwrap_or(0);
                    if throttle.should_emit(progress, Instant::now()) {
                        emit_update_status(app, true, progress, None);
                    }
                },
                || {
                    emit_update_status(app, false, 100, None);
                },
            )
            .await
            .map_err(|e| e.to_string())
    }
    .await;

    if let Err(error) = &result {
        emit_update_status(app, false, 0, Some(error));
    }
    finish_update_download(state);
    result
}

pub(crate) fn cancel_update_download(state: &State<'_, CoreState>) -> Result<(), String> {
    let guard = state
        .update_download_cancel
        .lock()
        .map_err(|_| String::from("更新状态锁已损坏"))?;
    if let Some(cancel_flag) = guard.as_ref() {
        cancel_flag.store(true, AtomicOrdering::SeqCst);
        return Err(String::from("官方 updater 下载开始后暂不支持取消"));
    }
    Ok(())
}

pub(crate) async fn check_update_manifest(app: &tauri::AppHandle) -> Result<Option<Value>, String> {
    let update = check_update_with_fallback(app, 20).await?;
    Ok(update.map(|update| {
        json!({
            "version": update.version,
            "releaseNotes": update.body.unwrap_or_default(),
        })
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn update_progress_throttle_coalesces_bursts_and_always_emits_completion() {
        let t0 = Instant::now();
        let mut throttle = UpdateProgressThrottle::new(0, t0);

        assert!(!throttle.should_emit(0, t0 + Duration::from_millis(10)));
        assert!(!throttle.should_emit(1, t0 + Duration::from_millis(20)));
        assert!(!throttle.should_emit(2, t0 + Duration::from_millis(80)));
        assert!(throttle.should_emit(3, t0 + Duration::from_millis(110)));
        assert!(!throttle.should_emit(3, t0 + Duration::from_millis(250)));
        assert!(throttle.should_emit(100, t0 + Duration::from_millis(120)));
        assert!(!throttle.should_emit(100, t0 + Duration::from_millis(300)));
    }
}
