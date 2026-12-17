use crate::desktop::resources::resolve_resource_binary;
use super::*;

use std::net::IpAddr;

pub(crate) fn get_interfaces_value() -> Value {
    let mut interfaces = serde_json::Map::new();

    let Ok(addrs) = get_if_addrs::get_if_addrs() else {
        return Value::Object(interfaces);
    };

    for iface in addrs {
        let name = iface.name;
        let (ip, family) = match iface.addr {
            get_if_addrs::IfAddr::V4(v4) => (IpAddr::V4(v4.ip), "IPv4"),
            get_if_addrs::IfAddr::V6(v6) => (IpAddr::V6(v6.ip), "IPv6"),
        };

        if ip.is_loopback() {
            continue;
        }

        // Filter out link-local and APIPA (169.254.* and fe80::*)
        match ip {
            IpAddr::V4(ipv4) => {
                if ipv4.is_link_local() {
                    continue;
                }
            }
            IpAddr::V6(ipv6) => {
                if (ipv6.segments()[0] & 0xffc0) == 0xfe80 {
                    continue;
                }
            }
        }

        let address = ip.to_string();

        let entry = interfaces
            .entry(name)
            .or_insert_with(|| Value::Array(Vec::new()));

        if let Some(items) = entry.as_array_mut() {
            items.push(json!({
                "address": address,
                "family": family,
                "internal": false,
                "cidr": Value::Null,
                "mac": Value::Null,
                "netmask": Value::Null,
            }));
        }
    }

    Value::Object(interfaces)
}

pub(crate) fn is_valid_windows_pe_file(path: &Path) -> bool {
    let Ok(mut file) = fs::File::open(path) else {
        return false;
    };
    let mut header = [0_u8; 64];
    if file.read_exact(&mut header).is_err() || &header[0..2] != b"MZ" {
        return false;
    }
    let e_lfanew = u32::from_le_bytes([header[60], header[61], header[62], header[63]]) as u64;
    if e_lfanew < 64 {
        return false;
    }
    if file.seek(SeekFrom::Start(e_lfanew)).is_err() {
        return false;
    }
    let mut pe_sig = [0_u8; 4];
    file.read_exact(&mut pe_sig).is_ok() && &pe_sig == b"PE\0\0"
}

pub(crate) fn ensure_enable_loopback_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    // 安全策略：仅使用随应用内置打包的可信 tools 资源，禁止运行时从互联网下载可执行文件
    let path = resolve_resource_binary(app, "tools", "enableLoopback.exe").map_err(|_| {
        "未在应用内置资源目录中找到 enableLoopback.exe（已禁用运行时在线下载）".to_string()
    })?;
    if !is_valid_windows_pe_file(&path) {
        return Err(format!(
            "内置 UWP 回环工具格式无效，拒绝执行: {}",
            path.display()
        ));
    }
    Ok(path)
}

pub(crate) fn open_uwp_tool(app: &tauri::AppHandle) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        let tool_path = ensure_enable_loopback_path(app)?;
        Command::new(tool_path).spawn().map_err(|e| e.to_string())?;
        Ok(())
    }

    #[cfg(not(target_os = "windows"))]
    {
        let _ = app;
        Err("当前平台不支持 UWP 工具".to_string())
    }
}
