use super::paths::{resolve_core_binary, runtime_core_binary_path};
use crate::desktop::common::apply_background_command;
use crate::desktop::diagnostics::resolve_runtime_file_path;
use crate::desktop::foundation::{create_id, direct_http_client};
use crate::desktop::fs_utils::ensure_parent;
use crate::desktop::models::{CoreState, GitHubReleaseAsset, GitHubReleaseResponse};
use crate::desktop::updater::update_client;
use crate::desktop::*;

const MAX_CORE_ARCHIVE_BYTES: u64 = 128 * 1024 * 1024;
const MAX_CORE_BINARY_BYTES: u64 = 256 * 1024 * 1024;

fn get_mihomo_asset_prefix_candidates() -> Result<Vec<&'static str>, String> {
    match (std::env::consts::OS, std::env::consts::ARCH) {
        ("windows", "x86_64") => Ok(vec![
            "mihomo-windows-amd64-compatible",
            "mihomo-windows-amd64-v1",
            "mihomo-windows-amd64-v2",
            "mihomo-windows-amd64-v3",
            "mihomo-windows-amd64",
        ]),
        ("windows", "x86") => Ok(vec!["mihomo-windows-386"]),
        ("windows", "aarch64") => Ok(vec!["mihomo-windows-arm64"]),
        ("macos", "x86_64") => Ok(vec![
            "mihomo-darwin-amd64-compatible",
            "mihomo-darwin-amd64-v1",
            "mihomo-darwin-amd64",
        ]),
        ("macos", "aarch64") => Ok(vec!["mihomo-darwin-arm64"]),
        ("linux", "x86_64") => Ok(vec![
            "mihomo-linux-amd64-compatible",
            "mihomo-linux-amd64-v1",
            "mihomo-linux-amd64-v2",
            "mihomo-linux-amd64-v3",
            "mihomo-linux-amd64",
        ]),
        ("linux", "aarch64") => Ok(vec!["mihomo-linux-arm64"]),
        ("linux", "loongarch64") => Ok(vec!["mihomo-linux-loong64-abi2", "mihomo-linux-loong64"]),
        (os, arch) => Err(format!("unsupported mihomo platform \"{os}-{arch}\"")),
    }
}

pub(crate) fn mihomo_asset_matches(
    asset_name: &str,
    version: &str,
    is_alpha: bool,
    ext: &str,
    prefixes: &[&str],
) -> bool {
    let suffix = format!("-{version}{ext}");
    if !asset_name.ends_with(&suffix) {
        return false;
    }

    prefixes.iter().any(|prefix| {
        if !asset_name.starts_with(prefix) {
            return false;
        }
        let middle = &asset_name[prefix.len()..asset_name.len() - suffix.len()];
        if is_alpha {
            middle.is_empty() || middle == "-alpha" || middle.starts_with("-alpha-")
        } else {
            middle.is_empty()
                || middle.strip_prefix("-go").is_some_and(|suffix| {
                    !suffix.is_empty() && suffix.chars().all(|ch| ch.is_ascii_digit())
                })
        }
    })
}

fn score_mihomo_asset_name(asset_name: &str, version: &str, is_alpha: bool, ext: &str) -> i32 {
    let suffix = format!("-{version}{ext}");
    let middle = asset_name.strip_suffix(&suffix).unwrap_or(asset_name);
    if is_alpha {
        if middle.ends_with("-alpha") {
            return 0;
        }
        if middle.contains("-alpha-go") {
            return 1;
        }
        2
    } else if middle.contains("-go") {
        1
    } else {
        0
    }
}

fn fetch_mihomo_release_assets(
    app: &tauri::AppHandle,
    tag: &str,
) -> Result<Vec<GitHubReleaseAsset>, String> {
    let release = fetch_mihomo_release(app, &format!("tags/{tag}"))?;
    Ok(release.assets.unwrap_or_default())
}

fn fetch_mihomo_release(
    app: &tauri::AppHandle,
    release_path: &str,
) -> Result<GitHubReleaseResponse, String> {
    let client = update_client(app)?;
    let response = client
        .get(format!(
            "https://api.github.com/repos/MetaCubeX/mihomo/releases/{release_path}"
        ))
        .timeout(Duration::from_secs(30))
        .header(reqwest::header::ACCEPT, "application/vnd.github+json")
        .header(reqwest::header::USER_AGENT, "RouteX-Tauri/1.0")
        .send()
        .map_err(|e| e.to_string())?;
    if !response.status().is_success() {
        return Err(format!("请求 Mihomo release 失败: {}", response.status()));
    }

    response
        .json::<GitHubReleaseResponse>()
        .map_err(|e| e.to_string())
}

pub(crate) fn fallback_mihomo_asset(
    version: &str,
    tag: &str,
    prefixes: &[&str],
    ext: &str,
) -> GitHubReleaseAsset {
    let file_name = format!("{}-{version}{ext}", prefixes[0]);
    GitHubReleaseAsset {
        name: file_name.clone(),
        browser_download_url: format!(
            "https://github.com/MetaCubeX/mihomo/releases/download/{tag}/{file_name}"
        ),
    }
}

fn resolve_mihomo_asset(
    app: &tauri::AppHandle,
    version: &str,
    is_alpha: bool,
) -> Result<GitHubReleaseAsset, String> {
    let ext = if cfg!(target_os = "windows") {
        ".zip"
    } else {
        ".gz"
    };
    let prefixes = get_mihomo_asset_prefix_candidates()?;
    let tag = if is_alpha {
        "Prerelease-Alpha"
    } else {
        version
    };

    match fetch_mihomo_release_assets(app, tag) {
        Ok(assets) => assets
            .into_iter()
            .filter(|asset| mihomo_asset_matches(&asset.name, version, is_alpha, ext, &prefixes))
            .min_by_key(|asset| {
                let prefix_score = prefixes
                    .iter()
                    .position(|prefix| asset.name.starts_with(prefix))
                    .unwrap_or(prefixes.len());
                (
                    prefix_score,
                    score_mihomo_asset_name(&asset.name, version, is_alpha, ext),
                )
            })
            .ok_or_else(|| format!("未找到匹配的 Mihomo 资源: {version}")),
        Err(_) => Ok(fallback_mihomo_asset(version, tag, &prefixes, ext)),
    }
}

fn send_with_update_client<T>(
    app: &tauri::AppHandle,
    url: &str,
    timeout_secs: u64,
    action_label: &str,
    read_response: impl Fn(reqwest::blocking::Response) -> Result<T, String>,
) -> Result<T, String> {
    let send = |client: Client| -> Result<T, String> {
        let response = client
            .get(url)
            .timeout(Duration::from_secs(timeout_secs))
            .header(reqwest::header::USER_AGENT, "RouteX-Tauri/1.0")
            .send()
            .map_err(|e| e.to_string())?;
        if !response.status().is_success() {
            return Err(format!("{action_label}失败: {}", response.status()));
        }
        read_response(response)
    };

    let has_proxy = crate::desktop::service::config::read_mixed_port(app).unwrap_or(0) != 0;
    if !has_proxy {
        return send(direct_http_client()?.clone());
    }

    match update_client(app).and_then(send) {
        Ok(value) => Ok(value),
        Err(proxy_error) => {
            let client = direct_http_client()?.clone();
            send(client).map_err(|direct_error| {
                format!(
                    "代理{action_label}失败: {proxy_error}; 直连{action_label}失败: {direct_error}"
                )
            })
        }
    }
}

fn download_with_update_client(
    app: &tauri::AppHandle,
    url: &str,
    timeout_secs: u64,
) -> Result<Vec<u8>, String> {
    send_with_update_client(app, url, timeout_secs, "下载", |response| {
        if response
            .content_length()
            .is_some_and(|len| len > MAX_CORE_ARCHIVE_BYTES)
        {
            return Err("内核压缩包体积超过 128 MiB 上限".to_string());
        }
        let mut bytes = Vec::new();
        response
            .take(MAX_CORE_ARCHIVE_BYTES + 1)
            .read_to_end(&mut bytes)
            .map_err(|e| e.to_string())?;
        if bytes.len() as u64 > MAX_CORE_ARCHIVE_BYTES {
            return Err("内核压缩包体积超过 128 MiB 上限".to_string());
        }
        Ok(bytes)
    })
}

pub(crate) fn fetch_text_with_update_client(
    app: &tauri::AppHandle,
    url: &str,
    timeout_secs: u64,
) -> Result<String, String> {
    send_with_update_client(app, url, timeout_secs, "请求", |response| {
        response.text().map_err(|e| e.to_string())
    })
}

fn find_mihomo_zip_entry(archive: &mut ZipArchive<Cursor<Vec<u8>>>) -> Result<usize, String> {
    for index in 0..archive.len() {
        let file = archive.by_index(index).map_err(|e| e.to_string())?;
        if file.is_dir() {
            continue;
        }
        let name = file.name().map_err(|e| e.to_string())?.replace('\\', "/");
        let file_name = Path::new(&name)
            .file_name()
            .and_then(|value| value.to_str())
            .unwrap_or_default();
        if file_name.ends_with(".exe") || file_name.contains("mihomo") {
            return Ok(index);
        }
    }
    Err("Mihomo 下载完成但压缩包内未找到可执行文件".to_string())
}

fn write_mihomo_executable_with_limit(
    target_path: &Path,
    source: &mut impl Read,
    max_bytes: u64,
) -> Result<(), String> {
    ensure_parent(target_path)?;
    let parent = target_path.parent().ok_or("内核文件缺少父目录")?;
    let mut output = tempfile::NamedTempFile::new_in(parent).map_err(|e| e.to_string())?;
    let mut limited = source.take(max_bytes.saturating_add(1));
    let bytes = std::io::copy(&mut limited, &mut output).map_err(|e| e.to_string())?;
    if bytes == 0 {
        return Err("内核文件为空".to_string());
    }
    if bytes > max_bytes {
        let max_mib = (max_bytes / (1024 * 1024)).max(1);
        return Err(format!("内核可执行文件体积超过 {max_mib} MiB 上限"));
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        output
            .as_file()
            .set_permissions(fs::Permissions::from_mode(0o755))
            .map_err(|e| e.to_string())?;
    }
    output.as_file().sync_all().map_err(|e| e.to_string())?;
    output.persist(target_path).map_err(|e| e.to_string())?;
    Ok(())
}

fn write_mihomo_executable(target_path: &Path, source: &mut impl Read) -> Result<(), String> {
    write_mihomo_executable_with_limit(target_path, source, MAX_CORE_BINARY_BYTES)
}

pub(crate) fn write_mihomo_zip_entry(bytes: Vec<u8>, target_path: &Path) -> Result<(), String> {
    let reader = Cursor::new(bytes);
    let mut archive = ZipArchive::new(reader).map_err(|e| e.to_string())?;
    let entry_index = find_mihomo_zip_entry(&mut archive)?;
    let mut file = archive.by_index(entry_index).map_err(|e| e.to_string())?;
    write_mihomo_executable(target_path, &mut file)
}

#[cfg(not(target_os = "windows"))]
fn write_mihomo_gzip_bytes(bytes: Vec<u8>, target_path: &Path) -> Result<(), String> {
    let mut decoder = flate2::read::GzDecoder::new(Cursor::new(bytes));
    write_mihomo_executable(target_path, &mut decoder)
}

pub(crate) fn fetch_mihomo_core_archive(
    app: &tauri::AppHandle,
    version: &str,
    is_alpha: bool,
) -> Result<(GitHubReleaseAsset, Vec<u8>), String> {
    let asset = resolve_mihomo_asset(app, version, is_alpha)?;
    let bytes = download_with_update_client(app, &asset.browser_download_url, 120)?;
    Ok((asset, bytes))
}

pub(crate) fn write_mihomo_core_archive(
    asset: &GitHubReleaseAsset,
    bytes: Vec<u8>,
    target_path: &Path,
) -> Result<(), String> {
    if asset.name.ends_with(".zip") {
        write_mihomo_zip_entry(bytes, target_path)?;
    } else if asset.name.ends_with(".gz") {
        #[cfg(target_os = "windows")]
        {
            return Err(format!("不支持的 Mihomo 压缩格式: {}", asset.name));
        }
        #[cfg(not(target_os = "windows"))]
        {
            write_mihomo_gzip_bytes(bytes, target_path)?;
        }
    } else {
        return Err(format!("不支持的 Mihomo 资源格式: {}", asset.name));
    }

    Ok(())
}

pub(crate) fn download_mihomo_alpha_core(
    app: &tauri::AppHandle,
    target_path: &Path,
) -> Result<(), String> {
    let version = latest_mihomo_version(app, true)?;
    let (asset, bytes) = fetch_mihomo_core_archive(app, &version, true)?;
    write_mihomo_core_archive(&asset, bytes, target_path)
}

pub(crate) fn latest_mihomo_version(
    app: &tauri::AppHandle,
    is_alpha: bool,
) -> Result<String, String> {
    let version = if is_alpha {
        fetch_text_with_update_client(
            app,
            "https://github.com/MetaCubeX/mihomo/releases/download/Prerelease-Alpha/version.txt",
            30,
        )
        .map(|text| text.trim().to_string())
    } else {
        fetch_mihomo_release(app, "latest")
            .and_then(|release| {
                release
                    .tag_name
                    .map(|tag| tag.trim().to_string())
                    .filter(|tag| !tag.is_empty())
                    .ok_or_else(|| "Mihomo latest release tag 为空".to_string())
            })
            .or_else(|_| {
                fetch_text_with_update_client(
                    app,
                    "https://github.com/MetaCubeX/mihomo/releases/latest/download/version.txt",
                    30,
                )
                .map(|text| text.trim().to_string())
            })
    }?;
    if version.is_empty() {
        let label = if is_alpha { "Mihomo Alpha" } else { "Mihomo" };
        return Err(format!("{label} version 为空"));
    }
    Ok(version)
}

pub(crate) fn mihomo_core_target_path(
    app: &tauri::AppHandle,
    is_alpha: bool,
) -> Result<PathBuf, String> {
    let extension = if cfg!(target_os = "windows") {
        ".exe"
    } else {
        ""
    };
    let name = if is_alpha { "mihomo-alpha" } else { "mihomo" };
    runtime_core_binary_path(app, &format!("{name}{extension}"))
}

pub(crate) fn ensure_mihomo_core_available(
    app: &tauri::AppHandle,
    core: &str,
) -> Result<PathBuf, String> {
    if let Ok(path) = resolve_core_binary(app, core) {
        return Ok(path);
    }

    if core != "mihomo-alpha" {
        let extension = if cfg!(target_os = "windows") {
            ".exe"
        } else {
            ""
        };
        return Err(format!("Mihomo core not found: {core}{extension}"));
    }

    let target_path = mihomo_core_target_path(app, true)?;
    download_mihomo_alpha_core(app, &target_path)?;
    resolve_core_binary(app, core)
}

pub(crate) fn convert_mrs_ruleset(
    app: &tauri::AppHandle,
    state: &State<'_, CoreState>,
    raw_path: &str,
    behavior: &str,
) -> Result<String, String> {
    let behavior = match behavior
        .trim()
        .to_ascii_lowercase()
        .replace(['-', '_'], "")
        .as_str()
    {
        "domain" => "domain",
        "ipcidr" => "ipcidr",
        "classical" => "classical",
        other => return Err(format!("不支持的 MRS 规则类型: {other}")),
    };
    let source = resolve_runtime_file_path(app, state, raw_path)?;
    if !source.exists() {
        return Err(format!("规则文件不存在: {}", source.display()));
    }

    let binary = resolve_core_binary(app, "mihomo")?;
    let output = std::env::temp_dir().join(format!("routex-mrs-{}.txt", create_id()));

    let mut command = Command::new(binary);
    apply_background_command(&mut command);
    let output_result = command
        .arg("convert-ruleset")
        .arg(behavior)
        .arg("mrs")
        .arg(&source)
        .arg(&output)
        .stdin(Stdio::null())
        .output()
        .map_err(|e| e.to_string())?;

    if !output_result.status.success() {
        let stderr = String::from_utf8_lossy(&output_result.stderr)
            .trim()
            .to_string();
        let stdout = String::from_utf8_lossy(&output_result.stdout)
            .trim()
            .to_string();
        let detail = if !stderr.is_empty() {
            stderr
        } else if !stdout.is_empty() {
            stdout
        } else {
            output_result.status.to_string()
        };
        let _ = fs::remove_file(output);
        return Err(format!("convert-ruleset 执行失败: {detail}"));
    }

    let text = fs::read_to_string(&output).map_err(|e| e.to_string())?;
    let _ = fs::remove_file(output);
    Ok(text)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn write_mihomo_executable_enforces_empty_and_size_bounds() {
        let dir = tempfile::tempdir().unwrap();
        let target = dir.path().join("mihomo");

        let mut empty = Cursor::new(Vec::<u8>::new());
        let empty_err = write_mihomo_executable_with_limit(&target, &mut empty, 16).unwrap_err();
        assert!(empty_err.contains("为空"));
        assert!(!target.exists());

        let mut oversized = Cursor::new(vec![1u8; 17]);
        let size_err =
            write_mihomo_executable_with_limit(&target, &mut oversized, 16).unwrap_err();
        assert!(size_err.contains("上限"));
        assert!(!target.exists());

        let mut valid = Cursor::new(b"binary-bytes".to_vec());
        write_mihomo_executable_with_limit(&target, &mut valid, 16).unwrap();
        assert_eq!(fs::read(&target).unwrap(), b"binary-bytes");
    }
}
