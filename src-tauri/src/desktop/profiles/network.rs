use crate::desktop::config_store::read_app_config_store;
use crate::desktop::constants::ProxyClientMode;
use crate::desktop::foundation::{external_http_client, proxy_http_client};
use crate::desktop::models::CoreState;
use crate::desktop::network_control::is_core_running;
use crate::desktop::service_config::read_mixed_port;
use super::super::*;

pub(crate) const DEFAULT_SUBSCRIPTION_USER_AGENT: &str = "clash.meta/alpha-e89af72";
pub(crate) const DEFAULT_REMOTE_PROFILE_NAME: &str = "Subscribe";
pub(crate) const DEFAULT_LOCAL_PROFILE_NAME: &str = "本地配置";
pub(crate) const MAX_REMOTE_PROFILE_BYTES: u64 = 32 * 1024 * 1024;

#[derive(Default)]
pub(crate) struct RemoteFetchOptions<'a> {
    pub(crate) user_agent: Option<&'a str>,
    pub(crate) use_proxy: bool,
}

pub(crate) fn non_empty_trimmed(value: Option<&str>) -> Option<&str> {
    value.map(str::trim).filter(|value| !value.is_empty())
}

pub(crate) fn resolve_remote_user_agent(
    app: &tauri::AppHandle,
    user_agent: Option<&str>,
) -> Result<String, String> {
    if let Some(value) = non_empty_trimmed(user_agent) {
        return Ok(value.to_string());
    }

    let app_config = read_app_config_store(app)?;
    Ok(
        non_empty_trimmed(app_config.get("userAgent").and_then(Value::as_str))
            .unwrap_or(DEFAULT_SUBSCRIPTION_USER_AGENT)
            .to_string(),
    )
}

pub(crate) fn read_bounded_response_text<R: Read>(
    reader: R,
    max_bytes: u64,
) -> Result<String, String> {
    let mut limited = reader.take(max_bytes.saturating_add(1));
    let mut bytes = Vec::new();
    limited.read_to_end(&mut bytes).map_err(|e| e.to_string())?;
    if bytes.len() as u64 > max_bytes {
        let max_mib = (max_bytes / (1024 * 1024)).max(1);
        return Err(format!("远程配置体积超过 {max_mib} MiB 限制"));
    }
    String::from_utf8(bytes).map_err(|e| format!("远程配置不是有效的 UTF-8 文本: {e}"))
}

pub(crate) fn fetch_remote_text(
    app: &tauri::AppHandle,
    url: &str,
    options: RemoteFetchOptions<'_>,
) -> Result<String, String> {
    let trimmed = url.trim();
    if trimmed.is_empty() {
        return Err("远程地址不能为空".to_string());
    }
    if trimmed.starts_with('/') {
        return Err("Tauri 宿主暂不支持相对远程地址".to_string());
    }

    let client = if options.use_proxy {
        let mixed_port = read_mixed_port(app)?;
        if mixed_port == 0 {
            return Err("混合端口为 0，无法通过本地代理获取远程配置".to_string());
        }
        if let Some(state) = app.try_state::<CoreState>() {
            if !is_core_running(app, &state).unwrap_or(false) {
                return Err("核心未运行，无法通过本地代理获取远程配置".to_string());
            }
        }
        let proxy_url = format!("http://127.0.0.1:{mixed_port}");
        proxy_http_client(&proxy_url, ProxyClientMode::All)?
    } else {
        external_http_client()?.clone()
    };

    let response = client
        .get(trimmed)
        .timeout(Duration::from_secs(30))
        .header(reqwest::header::USER_AGENT, resolve_remote_user_agent(app, options.user_agent)?)
        .send()
        .map_err(|e| e.to_string())?;
    if !response.status().is_success() {
        return Err(format!("请求失败: {}", response.status()));
    }

    read_bounded_response_text(response, MAX_REMOTE_PROFILE_BYTES)
}

pub(crate) fn guess_name_from_url(url: &str, fallback: &str) -> String {
    let parsed = reqwest::Url::parse(url).ok();
    let Some(parsed) = parsed else {
        return fallback.to_string();
    };

    let Some(name) = parsed
        .path_segments()
        .and_then(|mut segments| segments.rfind(|segment| !segment.is_empty()))
    else {
        return fallback.to_string();
    };

    urlencoding::decode(name)
        .map(|value| value.into_owned())
        .unwrap_or_else(|_| name.to_string())
}

pub(crate) fn is_generic_subscription_name(name: &str) -> bool {
    let normalized = name.trim().to_ascii_lowercase();
    let normalized = normalized
        .trim_end_matches(".yaml")
        .trim_end_matches(".yml")
        .trim_end_matches(".txt");

    matches!(normalized, "subscribe" | "subscription" | "sub")
}

pub(crate) fn default_remote_profile_name(url: Option<&str>) -> String {
    let Some(url) = url else {
        return DEFAULT_REMOTE_PROFILE_NAME.to_string();
    };

    let name = guess_name_from_url(url, DEFAULT_REMOTE_PROFILE_NAME);
    if name == DEFAULT_REMOTE_PROFILE_NAME || is_generic_subscription_name(&name) {
        DEFAULT_REMOTE_PROFILE_NAME.to_string()
    } else {
        name
    }
}
