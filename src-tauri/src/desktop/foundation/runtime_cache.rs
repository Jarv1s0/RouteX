use crate::desktop::constants::{
    DIRECT_HTTP_CLIENT, EXTERNAL_HTTP_CLIENT, MIHOMO_HTTP_CLIENT, PROFILE_RUNTIME_CONFIG_CACHE,
    PROFILE_RUNTIME_CONFIG_REVISION, PROXY_HTTP_CLIENTS, ProxyClientMode,
};
use crate::desktop::profiles::ProfileMergeReport;
use crate::desktop::*;
use std::sync::atomic::Ordering as AtomicOrdering;

pub(crate) fn runtime_tun_enabled(runtime_config: &Value) -> bool {
    runtime_config
        .get("tun")
        .and_then(Value::as_object)
        .and_then(|tun| tun.get("enable"))
        .and_then(Value::as_bool)
        .unwrap_or(false)
}

pub(crate) fn runtime_config_modified_at_ms(path: &Path) -> Option<u64> {
    fs::metadata(path)
        .ok()?
        .modified()
        .ok()?
        .duration_since(UNIX_EPOCH)
        .ok()
        .map(|duration| duration.as_millis() as u64)
}

pub(crate) struct ProfileRuntimeConfigCache {
    revision: u64,
    value: Value,
    report: ProfileMergeReport,
}

pub(crate) fn profile_runtime_config_cache() -> &'static Mutex<Option<ProfileRuntimeConfigCache>> {
    PROFILE_RUNTIME_CONFIG_CACHE.get_or_init(|| Mutex::new(None))
}

pub(crate) fn current_profile_runtime_config_revision() -> u64 {
    PROFILE_RUNTIME_CONFIG_REVISION.load(AtomicOrdering::SeqCst)
}

pub(crate) fn read_cached_profile_runtime_config(
    revision: u64,
) -> Option<(Value, ProfileMergeReport)> {
    profile_runtime_config_cache()
        .lock()
        .ok()
        .and_then(|cache| {
            cache
                .as_ref()
                .filter(|cached| cached.revision == revision)
                .map(|cached| (cached.value.clone(), cached.report.clone()))
        })
}

pub(crate) fn write_cached_profile_runtime_config(
    revision: u64,
    value: &Value,
    report: &ProfileMergeReport,
) {
    if let Ok(mut cache) = profile_runtime_config_cache().lock() {
        if current_profile_runtime_config_revision() == revision {
            *cache = Some(ProfileRuntimeConfigCache {
                revision,
                value: value.clone(),
                report: report.clone(),
            });
        }
    }
}

pub(crate) fn invalidate_profile_runtime_config_cache() {
    PROFILE_RUNTIME_CONFIG_REVISION.fetch_add(1, AtomicOrdering::SeqCst);
    if let Ok(mut cache) = profile_runtime_config_cache().lock() {
        *cache = None;
    }
}

pub(crate) fn invalidate_profile_runtime_config_cache_after<T>(
    result: Result<T, String>,
) -> Result<T, String> {
    let value = result?;
    invalidate_profile_runtime_config_cache();
    Ok(value)
}

pub(crate) fn mihomo_http_client() -> Result<&'static Client, String> {
    match MIHOMO_HTTP_CLIENT.get_or_init(|| {
        Client::builder()
            .timeout(Duration::from_secs(15))
            .no_proxy()
            .build()
            .map_err(|e| e.to_string())
    }) {
        Ok(client) => Ok(client),
        Err(error) => Err(error.clone()),
    }
}

pub(crate) fn external_http_client() -> Result<&'static Client, String> {
    match EXTERNAL_HTTP_CLIENT.get_or_init(|| {
        Client::builder()
            .connect_timeout(Duration::from_secs(5))
            .pool_idle_timeout(Duration::from_secs(15))
            .build()
            .map_err(|e| e.to_string())
    }) {
        Ok(client) => Ok(client),
        Err(error) => Err(error.clone()),
    }
}

pub(crate) fn direct_http_client() -> Result<&'static Client, String> {
    match DIRECT_HTTP_CLIENT.get_or_init(|| {
        Client::builder()
            .no_proxy()
            .connect_timeout(Duration::from_secs(5))
            .pool_idle_timeout(Duration::from_secs(15))
            .build()
            .map_err(|e| e.to_string())
    }) {
        Ok(client) => Ok(client),
        Err(error) => Err(error.clone()),
    }
}

pub(crate) fn proxy_http_client(proxy_url: &str, mode: ProxyClientMode) -> Result<Client, String> {
    const MAX_PROXY_HTTP_CLIENTS: usize = 16;
    let key = (mode, proxy_url.to_string());
    let cache = PROXY_HTTP_CLIENTS.get_or_init(|| {
        Mutex::new(lru::LruCache::new(
            std::num::NonZeroUsize::new(MAX_PROXY_HTTP_CLIENTS).expect("non-zero cache capacity"),
        ))
    });
    if let Ok(mut guard) = cache.lock() {
        if let Some(client) = guard.get(&key) {
            return Ok(client.clone());
        }
    }

    let mut builder = Client::builder()
        .connect_timeout(Duration::from_secs(5))
        .pool_idle_timeout(Duration::from_secs(15));
    let proxy = match mode {
        ProxyClientMode::Http => reqwest::Proxy::http(proxy_url),
        ProxyClientMode::All => reqwest::Proxy::all(proxy_url),
        ProxyClientMode::AllNoSystemProxy => {
            builder = builder.no_proxy();
            reqwest::Proxy::all(proxy_url)
        }
    }
    .map_err(|e| e.to_string())?;

    let client = builder.proxy(proxy).build().map_err(|e| e.to_string())?;
    if let Ok(mut guard) = cache.lock() {
        if let Some(existing) = guard.get(&key) {
            return Ok(existing.clone());
        }
        guard.put(key, client.clone());
    }
    Ok(client)
}
