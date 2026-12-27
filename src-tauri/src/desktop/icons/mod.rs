#[cfg(target_os = "linux")]
mod linux;
#[cfg(target_os = "macos")]
mod macos;
#[cfg(target_os = "windows")]
mod windows;

#[cfg(all(test, target_os = "windows"))]
pub(crate) use windows::bgra_to_rgba_with_alpha_fallback;

use crate::desktop::common::{default_icon_data_url, guess_mime_from_path, to_data_url};
use crate::desktop::foundation::external_http_client;
use crate::desktop::*;

const MAX_ICON_BYTES: u64 = 5 * 1024 * 1024;
const MAX_ICON_CACHE_ENTRIES: usize = 500;
const MAX_ICON_CACHE_TOTAL_BYTES: usize = 32 * 1024 * 1024;

struct BoundedIconCache {
    entries: lru::LruCache<String, String>,
    total_bytes: usize,
    max_bytes: usize,
}

impl BoundedIconCache {
    fn new(max_entries: usize, max_bytes: usize) -> Self {
        Self {
            entries: lru::LruCache::new(
                std::num::NonZeroUsize::new(max_entries.max(1)).expect("non-zero cache capacity"),
            ),
            total_bytes: 0,
            max_bytes,
        }
    }

    fn get(&mut self, key: &str) -> Option<String> {
        self.entries.get(key).cloned()
    }

    fn put(&mut self, key: String, value: String) {
        let entry_bytes = key.len().saturating_add(value.len());
        if entry_bytes > self.max_bytes {
            return;
        }
        if let Some(previous) = self.entries.pop(&key) {
            self.total_bytes = self
                .total_bytes
                .saturating_sub(key.len().saturating_add(previous.len()));
        }
        while self.total_bytes.saturating_add(entry_bytes) > self.max_bytes {
            let Some((evicted_key, evicted_value)) = self.entries.pop_lru() else {
                break;
            };
            self.total_bytes = self
                .total_bytes
                .saturating_sub(evicted_key.len().saturating_add(evicted_value.len()));
        }
        if let Some((evicted_key, evicted_value)) = self.entries.push(key, value) {
            self.total_bytes = self
                .total_bytes
                .saturating_sub(evicted_key.len().saturating_add(evicted_value.len()));
        }
        self.total_bytes = self.total_bytes.saturating_add(entry_bytes);
    }
}

static ICON_DATA_URL_CACHE: OnceLock<Mutex<BoundedIconCache>> = OnceLock::new();

pub(crate) fn fetch_image_data_url(url: &str) -> Result<String, String> {
    fetch_image_data_url_with_client(url, external_http_client()?)
}

fn fetch_image_data_url_with_client(url: &str, client: &Client) -> Result<String, String> {
    if url.starts_with("data:") {
        return Ok(url.to_string());
    }
    if url.trim_start().starts_with("<svg") {
        return Ok(format!(
            "data:image/svg+xml;utf8,{}",
            urlencoding::encode(url.trim())
        ));
    }

    let parsed = reqwest::Url::parse(url.trim()).map_err(|e| format!("图片地址无效: {e}"))?;
    if !matches!(parsed.scheme(), "http" | "https") {
        return Err(format!("不支持的图片协议: {}", parsed.scheme()));
    }
    let normalized_url = parsed.as_str();
    if let Some(cached) = read_cached_icon_data_url(normalized_url) {
        return Ok(cached);
    }

    let response = client
        .get(parsed.clone())
        .timeout(Duration::from_secs(20))
        .header(reqwest::header::USER_AGENT, "RouteX-Tauri/1.0")
        .send()
        .map_err(|e| e.to_string())?;
    if !response.status().is_success() {
        return Err(format!("图片请求失败: {}", response.status()));
    }
    if response
        .content_length()
        .is_some_and(|len| len > MAX_ICON_BYTES)
    {
        return Err("图片体积超过 5 MiB 上限".to_string());
    }
    let mime = response
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|value| value.to_str().ok())
        .unwrap_or("application/octet-stream")
        .to_string();
    let mut bytes = Vec::new();
    response
        .take(MAX_ICON_BYTES + 1)
        .read_to_end(&mut bytes)
        .map_err(|e| e.to_string())?;
    if bytes.len() as u64 > MAX_ICON_BYTES {
        return Err("图片体积超过 5 MiB 上限".to_string());
    }
    let data_url = to_data_url(&mime, &bytes);
    write_cached_icon_data_url(normalized_url, data_url.clone());
    Ok(data_url)
}

pub(super) fn read_local_icon_data_url(app_path: &str) -> Option<String> {
    let path = PathBuf::from(app_path);
    let metadata = fs::metadata(&path).ok()?;
    if !metadata.is_file() || metadata.len() > MAX_ICON_BYTES {
        return None;
    }

    let mime = guess_mime_from_path(&path);
    let bytes = fs::read(path).ok()?;
    Some(to_data_url(mime, &bytes))
}

fn icon_data_url_cache() -> &'static Mutex<BoundedIconCache> {
    ICON_DATA_URL_CACHE.get_or_init(|| {
        Mutex::new(BoundedIconCache::new(
            MAX_ICON_CACHE_ENTRIES,
            MAX_ICON_CACHE_TOTAL_BYTES,
        ))
    })
}

fn is_icon_remote_or_data_resource(app_path: &str) -> bool {
    app_path.starts_with("data:")
        || app_path.starts_with("http://")
        || app_path.starts_with("https://")
}

pub(super) fn current_exe_path_string() -> Option<String> {
    std::env::current_exe()
        .ok()
        .and_then(|path| path.to_str().map(str::to_string))
}

fn normalize_icon_request_path(app_path: &str) -> String {
    if app_path == "mihomo" {
        return current_exe_path_string().unwrap_or_else(|| app_path.to_string());
    }

    #[cfg(target_os = "windows")]
    {
        if let Some(canonical_path) = windows::canonical_windows_icon_request_path(app_path) {
            return canonical_path;
        }
    }

    app_path.to_string()
}

fn read_cached_icon_data_url(app_path: &str) -> Option<String> {
    icon_data_url_cache()
        .lock()
        .ok()
        .and_then(|mut cache| cache.get(app_path))
}

fn write_cached_icon_data_url(app_path: &str, data_url: String) {
    if let Ok(mut cache) = icon_data_url_cache().lock() {
        cache.put(app_path.to_string(), data_url);
    }
}

pub(super) fn is_image_file_path(path: &Path) -> bool {
    matches!(
        path.extension()
            .and_then(|value| value.to_str())
            .unwrap_or_default()
            .to_ascii_lowercase()
            .as_str(),
        "png" | "jpg" | "jpeg" | "gif" | "svg" | "webp" | "ico" | "bmp" | "icns" | "xpm"
    )
}

fn resolve_icon_data_url_uncached(normalized_path: &str) -> String {
    let path = Path::new(&normalized_path);
    if path.exists() && path.is_file() && is_image_file_path(path) {
        return read_local_icon_data_url(normalized_path)
            .unwrap_or_else(|| default_icon_data_url().to_string());
    }

    #[cfg(target_os = "windows")]
    {
        if let Some(value) = windows::extract_windows_icon_data_url(normalized_path) {
            return value;
        }
    }

    #[cfg(target_os = "macos")]
    {
        if let Some(value) = macos::extract_macos_icon_data_url(normalized_path) {
            return value;
        }
    }

    #[cfg(target_os = "linux")]
    {
        if let Some(value) = linux::extract_linux_icon_data_url(normalized_path) {
            return value;
        }
    }

    read_local_icon_data_url(normalized_path).unwrap_or_else(|| default_icon_data_url().to_string())
}

pub(crate) fn resolve_icon_data_url(app_path: &str) -> String {
    if is_icon_remote_or_data_resource(app_path) {
        return app_path.to_string();
    }

    let normalized_path = normalize_icon_request_path(app_path);
    if let Some(cached) = read_cached_icon_data_url(&normalized_path) {
        return cached;
    }

    let resolved = resolve_icon_data_url_uncached(&normalized_path);
    write_cached_icon_data_url(&normalized_path, resolved.clone());
    resolved
}

pub(crate) fn resolve_icon_data_urls(app_paths: &[String]) -> HashMap<String, String> {
    let mut resolved = HashMap::new();

    #[cfg(target_os = "windows")]
    let mut pending_windows_paths = HashSet::new();
    #[cfg(target_os = "windows")]
    let mut original_paths_by_normalized = HashMap::<String, Vec<String>>::new();

    for app_path in app_paths {
        if app_path.is_empty() {
            continue;
        }

        if is_icon_remote_or_data_resource(app_path) {
            resolved.insert(app_path.clone(), app_path.clone());
            continue;
        }

        let normalized_path = normalize_icon_request_path(app_path);
        if let Some(cached) = read_cached_icon_data_url(&normalized_path) {
            resolved.insert(app_path.clone(), cached);
            continue;
        }

        let path = Path::new(&normalized_path);
        if path.exists() && path.is_file() && is_image_file_path(path) {
            let value = read_local_icon_data_url(&normalized_path)
                .unwrap_or_else(|| default_icon_data_url().to_string());
            write_cached_icon_data_url(&normalized_path, value.clone());
            resolved.insert(app_path.clone(), value);
            continue;
        }

        #[cfg(target_os = "windows")]
        {
            if windows::is_windows_icon_extractable_path(path) {
                pending_windows_paths.insert(normalized_path.clone());
                original_paths_by_normalized
                    .entry(normalized_path)
                    .or_default()
                    .push(app_path.clone());
                continue;
            }
        }

        let value = resolve_icon_data_url_uncached(&normalized_path);
        write_cached_icon_data_url(&normalized_path, value.clone());
        resolved.insert(app_path.clone(), value);
    }

    #[cfg(target_os = "windows")]
    if !pending_windows_paths.is_empty() {
        let pending_paths = pending_windows_paths.into_iter().collect::<Vec<_>>();
        let batched = windows::extract_windows_icon_data_urls_batch(&pending_paths);

        for (normalized_path, original_paths) in original_paths_by_normalized {
            let value = batched
                .get(&normalized_path)
                .cloned()
                .unwrap_or_else(|| resolve_icon_data_url_uncached(&normalized_path));
            write_cached_icon_data_url(&normalized_path, value.clone());

            for original_path in original_paths {
                resolved.insert(original_path, value.clone());
            }
        }
    }

    resolved
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::AtomicUsize;

    #[test]
    fn fetch_image_data_url_rejects_non_http_scheme() {
        let client = Client::builder().no_proxy().build().unwrap();
        let error = fetch_image_data_url_with_client("file:///etc/passwd", &client).unwrap_err();
        assert!(error.contains("不支持的图片协议"));
    }

    #[test]
    fn fetch_image_data_url_rejects_oversized_response() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}/huge.png", listener.local_addr().unwrap());
        let server = thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            let mut req = [0u8; 512];
            let _ = stream.read(&mut req);
            let header = format!(
                "HTTP/1.1 200 OK\r\nContent-Type: image/png\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                MAX_ICON_BYTES + 1
            );
            let _ = stream.write_all(header.as_bytes());
        });

        let client = Client::builder().no_proxy().build().unwrap();
        let error = fetch_image_data_url_with_client(&url, &client).unwrap_err();
        server.join().unwrap();
        assert!(error.contains("5 MiB"));
    }

    #[test]
    fn fetch_image_data_url_caches_remote_response() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}/icon.png", listener.local_addr().unwrap());
        let hits = Arc::new(AtomicUsize::new(0));
        let server_hits = hits.clone();
        let server = thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            server_hits.fetch_add(1, AtomicOrdering::SeqCst);
            let mut req = [0u8; 512];
            let _ = stream.read(&mut req);
            let body = b"\x89PNG\r\n\x1a\n";
            let header = format!(
                "HTTP/1.1 200 OK\r\nContent-Type: image/png\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                body.len()
            );
            stream.write_all(header.as_bytes()).unwrap();
            stream.write_all(body).unwrap();
        });

        let client = Client::builder().no_proxy().build().unwrap();
        let first = fetch_image_data_url_with_client(&url, &client).unwrap();
        let second = fetch_image_data_url_with_client(&url, &client).unwrap();
        server.join().unwrap();

        assert!(first.starts_with("data:image/png;base64,"));
        assert_eq!(first, second);
        assert_eq!(hits.load(AtomicOrdering::SeqCst), 1);
    }

    #[test]
    fn read_local_icon_data_url_rejects_oversized_file() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("oversized.png");
        let file = fs::File::create(&path).unwrap();
        file.set_len(MAX_ICON_BYTES + 1).unwrap();
        assert!(read_local_icon_data_url(path.to_str().unwrap()).is_none());
    }

    #[test]
    fn fetch_image_data_url_encodes_inline_svg_hash() {
        let client = Client::builder().no_proxy().build().unwrap();
        let encoded =
            fetch_image_data_url_with_client(" <svg fill=\"#ff00aa\"></svg> ", &client).unwrap();
        assert!(encoded.starts_with("data:image/svg+xml;utf8,"));
        assert!(!encoded.contains('#'));
        assert!(encoded.contains("%23ff00aa"));
    }

    #[test]
    fn bounded_icon_cache_evicts_lru_entries_when_byte_budget_exceeded() {
        let mut cache = BoundedIconCache::new(10, 32);
        cache.put("k1".to_string(), "aaaaaaaaaa".to_string()); // 12 bytes
        cache.put("k2".to_string(), "bbbbbbbbbb".to_string()); // 12 bytes -> total 24
        assert_eq!(cache.get("k1").as_deref(), Some("aaaaaaaaaa")); // k1 becomes MRU

        cache.put("k3".to_string(), "cccccccccc".to_string()); // 12 bytes -> evicts k2
        assert_eq!(cache.get("k2"), None);
        assert_eq!(cache.get("k1").as_deref(), Some("aaaaaaaaaa"));
        assert_eq!(cache.get("k3").as_deref(), Some("cccccccccc"));
        assert!(cache.total_bytes <= 32);

        // Oversized single entry is ignored without clearing existing cache.
        cache.put("huge".to_string(), "x".repeat(40));
        assert_eq!(cache.get("huge"), None);
        assert_eq!(cache.get("k1").as_deref(), Some("aaaaaaaaaa"));
    }
}
