use crate::desktop::config_store::read_app_config_store;
use crate::desktop::foundation::json_array_strings;
use crate::desktop::service::config::read_mixed_port;
use crate::desktop::*;

fn quote_posix_single(value: &str) -> String {
    format!("'{}'", value.replace('\'', "'\"'\"'"))
}

fn quote_powershell_double(value: &str) -> String {
    let escaped = value
        .replace('`', "``")
        .replace('"', "`\"")
        .replace('$', "`$");
    format!("\"{escaped}\"")
}

fn quote_nushell_double(value: &str) -> String {
    let escaped = value.replace('\\', "\\\\").replace('"', "\\\"");
    format!("\"{escaped}\"")
}

fn validate_cmd_set_value(value: &str) -> Result<(), String> {
    if value
        .chars()
        .any(|character| character.is_control() || matches!(character, '"' | '%' | '!' | '^'))
    {
        return Err("CMD 环境变量值包含不支持的特殊字符".to_string());
    }

    Ok(())
}

pub(crate) fn format_proxy_env_command(
    shell_type: &str,
    proxy_url: &str,
    bypass: &str,
) -> Result<String, String> {
    match shell_type {
        "bash" => {
            let quoted_proxy = quote_posix_single(proxy_url);
            let quoted_bypass = quote_posix_single(bypass);
            Ok(format!(
                "export https_proxy={quoted_proxy} http_proxy={quoted_proxy} all_proxy={quoted_proxy} no_proxy={quoted_bypass}"
            ))
        }
        "cmd" => {
            validate_cmd_set_value(proxy_url)?;
            validate_cmd_set_value(bypass)?;
            Ok(format!(
                "set \"http_proxy={proxy_url}\"\r\nset \"https_proxy={proxy_url}\"\r\nset \"no_proxy={bypass}\""
            ))
        }
        "powershell" => {
            let quoted_proxy = quote_powershell_double(proxy_url);
            let quoted_bypass = quote_powershell_double(bypass);
            Ok(format!(
                "$env:HTTP_PROXY={quoted_proxy}; $env:HTTPS_PROXY={quoted_proxy}; $env:no_proxy={quoted_bypass}"
            ))
        }
        "nushell" => {
            let quoted_proxy = quote_nushell_double(proxy_url);
            let quoted_bypass = quote_nushell_double(bypass);
            Ok(format!(
                "load-env {{http_proxy:{quoted_proxy}, https_proxy:{quoted_proxy}, no_proxy:{quoted_bypass}}}"
            ))
        }
        other => Err(format!("不支持的终端类型: {other}")),
    }
}

pub(crate) fn build_proxy_env_command(
    app: &tauri::AppHandle,
    shell_type: &str,
) -> Result<String, String> {
    let app_config = read_app_config_store(app)?;
    let sys_proxy = app_config.get("sysProxy").and_then(Value::as_object);
    let host = sys_proxy
        .and_then(|value| value.get("host"))
        .and_then(Value::as_str)
        .filter(|value| !value.trim().is_empty())
        .unwrap_or("127.0.0.1");
    let bypass = json_array_strings(sys_proxy.and_then(|value| value.get("bypass"))).join(",");
    let mixed_port = read_mixed_port(app)?;
    let proxy_url = format!("http://{host}:{mixed_port}");

    format_proxy_env_command(shell_type, &proxy_url, &bypass)
}

pub(crate) fn copy_text_to_clipboard(text: &str) -> Result<(), String> {
    let mut clipboard = arboard::Clipboard::new().map_err(|e| e.to_string())?;
    clipboard.set_text(text).map_err(|e| e.to_string())
}

pub(crate) fn allocate_controller_address() -> Result<String, String> {
    let listener = std::net::TcpListener::bind("127.0.0.1:0").map_err(|e| e.to_string())?;
    let address = listener.local_addr().map_err(|e| e.to_string())?;
    drop(listener);
    Ok(format!("127.0.0.1:{}", address.port()))
}

pub(crate) fn configured_external_controller_address(input: Option<&Value>) -> Option<String> {
    input
        .and_then(Value::as_object)
        .and_then(|config| config.get("external-controller"))
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(str::to_string)
}

pub(crate) fn controller_connect_address(listen_address: &str) -> String {
    let trimmed = listen_address.trim();
    if trimmed.is_empty() {
        return String::new();
    }

    let value = trimmed
        .strip_prefix("http://")
        .or_else(|| trimmed.strip_prefix("https://"))
        .unwrap_or(trimmed);

    if let Some(port) = value.strip_prefix(':') {
        return format!("127.0.0.1:{port}");
    }

    if value.starts_with('[') {
        if let Some((host, port)) = value.split_once("]:") {
            let normalized_host = match host {
                "[::" | "[::0" | "[::0.0.0.0" => "127.0.0.1".to_string(),
                _ => format!("{host}]"),
            };
            return format!("{normalized_host}:{port}");
        }
        return value.to_string();
    }

    let Some((host, port)) = value.rsplit_once(':') else {
        return value.to_string();
    };

    let normalized_host = match host.trim() {
        "" | "*" | "0.0.0.0" | "::" => "127.0.0.1",
        other => other,
    };

    format!("{normalized_host}:{port}")
}
