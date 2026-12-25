use crate::desktop::config_store::read_app_config_store;
use crate::desktop::constants::ProxyClientMode;
use crate::desktop::foundation::{external_http_client, proxy_http_client};
use crate::desktop::models::CoreState;
use crate::desktop::network_control::is_core_running;
use crate::desktop::service::config::read_mixed_port;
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

#[derive(Debug, Clone, Default, PartialEq)]
pub(crate) struct RemoteProfileMetadata {
    pub(crate) extra: Option<Value>,
    pub(crate) home: Option<String>,
    pub(crate) interval: Option<u64>,
    pub(crate) filename: Option<String>,
}

pub(crate) struct RemoteFetchResult {
    pub(crate) content: String,
    pub(crate) metadata: RemoteProfileMetadata,
}

fn parse_userinfo_u64(raw: &str) -> Option<u64> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return None;
    }
    if let Ok(value) = trimmed.parse::<u64>() {
        return Some(value);
    }
    let float_val = trimmed.parse::<f64>().ok()?;
    if float_val.is_finite() && float_val >= 0.0 && float_val <= u64::MAX as f64 {
        Some(float_val.trunc() as u64)
    } else {
        None
    }
}

pub(crate) fn parse_subscription_userinfo(header_value: &str) -> Option<Value> {
    let mut upload: Option<u64> = None;
    let mut download: Option<u64> = None;
    let mut total: Option<u64> = None;
    let mut expire: Option<u64> = None;

    for part in header_value.split(';') {
        let Some((key, raw_value)) = part.split_once('=') else {
            continue;
        };
        let Some(parsed) = parse_userinfo_u64(raw_value) else {
            continue;
        };
        match key.trim().to_ascii_lowercase().as_str() {
            "upload" => upload = Some(parsed),
            "download" => download = Some(parsed),
            "total" => total = Some(parsed),
            "expire" => expire = Some(parsed),
            _ => {}
        }
    }

    if upload.is_none() && download.is_none() && total.is_none() && expire.is_none() {
        return None;
    }

    Some(json!({
        "upload": upload.unwrap_or(0),
        "download": download.unwrap_or(0),
        "total": total.unwrap_or(0),
        "expire": expire.unwrap_or(0),
    }))
}

fn parse_content_disposition_filename(header_value: &str) -> Option<String> {
    let mut filename_star: Option<String> = None;
    let mut filename_plain: Option<String> = None;

    for part in header_value.split(';') {
        let Some((key, raw_value)) = part.split_once('=') else {
            continue;
        };
        let key_lower = key.trim().to_ascii_lowercase();
        let value = raw_value.trim().trim_matches('"').trim_matches('\'').trim();
        if value.is_empty() {
            continue;
        }
        if key_lower == "filename*" {
            let encoded = value
                .split_once("''")
                .map(|(_, rest)| rest)
                .unwrap_or(value);
            let decoded = urlencoding::decode(encoded)
                .map(|v| v.into_owned())
                .unwrap_or_else(|_| encoded.to_string());
            filename_star = Some(decoded);
        } else if key_lower == "filename" {
            let decoded = urlencoding::decode(value)
                .map(|v| v.into_owned())
                .unwrap_or_else(|_| value.to_string());
            filename_plain = Some(decoded);
        }
    }

    let raw_name = filename_star.or(filename_plain)?;
    let basename = raw_name
        .rsplit(['/', '\\'])
        .next()
        .map(str::trim)
        .filter(|s| !s.is_empty())?;
    let stripped = basename
        .strip_suffix(".yaml")
        .or_else(|| basename.strip_suffix(".YAML"))
        .or_else(|| basename.strip_suffix(".yml"))
        .or_else(|| basename.strip_suffix(".YML"))
        .unwrap_or(basename)
        .trim();
    if stripped.is_empty() || is_generic_subscription_name(stripped) {
        None
    } else {
        Some(stripped.to_string())
    }
}

pub(crate) fn parse_remote_profile_metadata(
    headers: &reqwest::header::HeaderMap,
) -> RemoteProfileMetadata {
    let extra = headers
        .get("subscription-userinfo")
        .and_then(|value| value.to_str().ok())
        .and_then(parse_subscription_userinfo);

    let home = headers
        .get("profile-web-page-url")
        .and_then(|value| value.to_str().ok())
        .map(str::trim)
        .filter(|url| url.starts_with("http://") || url.starts_with("https://"))
        .map(str::to_string);

    let interval = headers
        .get("profile-update-interval")
        .and_then(|value| value.to_str().ok())
        .and_then(|raw| raw.trim().parse::<u64>().ok())
        .filter(|hours| *hours > 0)
        .map(|hours| hours.saturating_mul(60));

    let filename = headers
        .get(reqwest::header::CONTENT_DISPOSITION)
        .and_then(|value| value.to_str().ok())
        .and_then(parse_content_disposition_filename);

    RemoteProfileMetadata {
        extra,
        home,
        interval,
        filename,
    }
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

pub(crate) fn fetch_remote_profile(
    app: &tauri::AppHandle,
    url: &str,
    options: RemoteFetchOptions<'_>,
) -> Result<RemoteFetchResult, String> {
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

    let metadata = parse_remote_profile_metadata(response.headers());
    let content = read_bounded_response_text(response, MAX_REMOTE_PROFILE_BYTES)?;
    Ok(RemoteFetchResult { content, metadata })
}

pub(crate) fn fetch_remote_text(
    app: &tauri::AppHandle,
    url: &str,
    options: RemoteFetchOptions<'_>,
) -> Result<String, String> {
    fetch_remote_profile(app, url, options).map(|result| result.content)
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

#[cfg(test)]
mod tests {
    use super::*;
    use reqwest::header::{HeaderMap, HeaderValue};

    #[test]
    fn parses_standard_and_partial_subscription_userinfo() {
        let full = parse_subscription_userinfo(
            "upload=1048576; download=2097152; total=10737418240; expire=1798761600",
        )
        .expect("should parse full header");
        assert_eq!(
            full,
            json!({
                "upload": 1048576u64,
                "download": 2097152u64,
                "total": 10737418240u64,
                "expire": 1798761600u64,
            })
        );

        let scientific = parse_subscription_userinfo("Total=1.5e+10; EXPIRE=0; foo=bar")
            .expect("should parse scientific notation and case-insensitive keys");
        assert_eq!(
            scientific,
            json!({
                "upload": 0u64,
                "download": 0u64,
                "total": 15000000000u64,
                "expire": 0u64,
            })
        );

        assert!(parse_subscription_userinfo("invalid; foo=bar").is_none());
    }

    #[test]
    fn parses_remote_profile_metadata_headers() {
        let mut headers = HeaderMap::new();
        headers.insert(
            "subscription-userinfo",
            HeaderValue::from_static("upload=10; download=20; total=100; expire=1800000000"),
        );
        headers.insert(
            "profile-web-page-url",
            HeaderValue::from_static("https://panel.example.com"),
        );
        headers.insert("profile-update-interval", HeaderValue::from_static("12"));
        headers.insert(
            reqwest::header::CONTENT_DISPOSITION,
            HeaderValue::from_static(
                "attachment; filename=\"fallback.yaml\"; filename*=UTF-8''%E6%9C%BA%E5%9C%BA%E8%AE%A2%E9%98%85.yaml",
            ),
        );

        let metadata = parse_remote_profile_metadata(&headers);
        assert_eq!(
            metadata.extra,
            Some(json!({
                "upload": 10u64,
                "download": 20u64,
                "total": 100u64,
                "expire": 1800000000u64,
            }))
        );
        assert_eq!(metadata.home.as_deref(), Some("https://panel.example.com"));
        assert_eq!(metadata.interval, Some(720));
        assert_eq!(metadata.filename.as_deref(), Some("机场订阅"));
    }

    #[test]
    fn ignores_invalid_home_interval_and_generic_filename() {
        let mut headers = HeaderMap::new();
        headers.insert(
            "profile-web-page-url",
            HeaderValue::from_static("javascript:alert(1)"),
        );
        headers.insert("profile-update-interval", HeaderValue::from_static("0"));
        headers.insert(
            reqwest::header::CONTENT_DISPOSITION,
            HeaderValue::from_static("attachment; filename=\"subscribe.yaml\""),
        );

        let metadata = parse_remote_profile_metadata(&headers);
        assert!(metadata.extra.is_none());
        assert!(metadata.home.is_none());
        assert!(metadata.interval.is_none());
        assert!(metadata.filename.is_none());
    }
}
