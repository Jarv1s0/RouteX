use crate::desktop::foundation::default_pac_script;
use crate::desktop::models::{CoreState, PacServerHandle};
use crate::desktop::service::config::{read_mixed_port, read_sysproxy_value};
use crate::desktop::*;

fn pac_wake_addr(local_addr: std::net::SocketAddr) -> std::net::SocketAddr {
    match local_addr {
        std::net::SocketAddr::V4(addr) if addr.ip().is_unspecified() => {
            std::net::SocketAddr::from((std::net::Ipv4Addr::LOCALHOST, addr.port()))
        }
        std::net::SocketAddr::V6(addr) if addr.ip().is_unspecified() => {
            std::net::SocketAddr::from((std::net::Ipv6Addr::LOCALHOST, addr.port()))
        }
        other => other,
    }
}

fn spawn_pac_server_on_listener(
    listener: TcpListener,
    script: String,
) -> Result<PacServerHandle, String> {
    let local_addr = listener.local_addr().map_err(|e| e.to_string())?;
    let wake_addr = pac_wake_addr(local_addr);
    let shutdown = Arc::new(AtomicBool::new(false));
    let shutdown_flag = shutdown.clone();

    let thread = thread::spawn(move || loop {
        if shutdown_flag.load(AtomicOrdering::SeqCst) {
            break;
        }

        match listener.accept() {
            Ok((mut stream, _)) => {
                if shutdown_flag.load(AtomicOrdering::SeqCst) {
                    break;
                }
                let _ = serve_pac_connection(&mut stream, &script);
            }
            Err(error) if error.kind() == std::io::ErrorKind::Interrupted => continue,
            Err(_) => break,
        }
    });

    Ok(PacServerHandle {
        shutdown,
        wake_addr,
        thread: Some(thread),
    })
}

fn stop_pac_server_handle(mut handle: PacServerHandle) {
    handle.shutdown.store(true, AtomicOrdering::SeqCst);
    let _ = std::net::TcpStream::connect_timeout(&handle.wake_addr, Duration::from_millis(200));
    if let Some(thread) = handle.thread.take() {
        let _ = thread.join();
    }
}

pub(crate) fn stop_pac_server(state: &State<'_, CoreState>) -> Result<(), String> {
    let handle = state.pac_server.lock().map_err(|e| e.to_string())?.take();
    if let Some(handle) = handle {
        stop_pac_server_handle(handle);
    }
    Ok(())
}

pub(crate) fn serve_pac_connection(
    stream: &mut std::net::TcpStream,
    script: &str,
) -> Result<(), std::io::Error> {
    let _ = stream.set_read_timeout(Some(Duration::from_millis(300)));
    let _ = stream.set_write_timeout(Some(Duration::from_secs(1)));
    let mut buffer = [0_u8; 1024];
    let _ = stream.read(&mut buffer);

    let body = script.as_bytes();
    let response = format!(
        "HTTP/1.1 200 OK\r\nContent-Type: application/x-ns-proxy-autoconfig\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
        body.len()
    );
    stream.write_all(response.as_bytes())?;
    stream.write_all(body)?;
    stream.flush()?;
    Ok(())
}

pub(crate) fn start_pac_server(
    app: &tauri::AppHandle,
    state: &State<'_, CoreState>,
) -> Result<Option<(String, u16)>, String> {
    stop_pac_server(state)?;

    let sysproxy = read_sysproxy_value(app)?;
    let mode = sysproxy
        .get("mode")
        .and_then(Value::as_str)
        .unwrap_or("manual");
    if mode != "auto" {
        return Ok(None);
    }

    let host = sysproxy
        .get("host")
        .and_then(Value::as_str)
        .unwrap_or("127.0.0.1")
        .to_string();
    let mixed_port = read_mixed_port(app)?;
    let script = sysproxy
        .get("pacScript")
        .and_then(Value::as_str)
        .unwrap_or_else(|| default_pac_script())
        .replace("%mixed-port%", &mixed_port.to_string());

    let listener = TcpListener::bind(format!("{host}:0"))
        .map_err(|e| format!("PAC server bind failed: {e}"))?;
    let port = listener.local_addr().map_err(|e| e.to_string())?.port();
    let handle = spawn_pac_server_on_listener(listener, script)?;

    let mut pac_server = state.pac_server.lock().map_err(|e| e.to_string())?;
    *pac_server = Some(handle);
    Ok(Some((host, port)))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pac_wake_addr_maps_unspecified_addresses_to_loopback() {
        let v4 = pac_wake_addr("0.0.0.0:17890".parse().unwrap());
        assert_eq!(v4, "127.0.0.1:17890".parse().unwrap());

        let v6 = pac_wake_addr("[::]:17891".parse().unwrap());
        assert_eq!(v6, "[::1]:17891".parse().unwrap());

        let specific = pac_wake_addr("127.0.0.1:17892".parse().unwrap());
        assert_eq!(specific, "127.0.0.1:17892".parse().unwrap());
    }

    #[test]
    fn blocking_pac_server_serves_script_and_stops_promptly() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = listener.local_addr().unwrap();
        let script = "function FindProxyForURL() { return 'DIRECT'; }".to_string();
        let handle = spawn_pac_server_on_listener(listener, script.clone()).unwrap();

        let mut stream = std::net::TcpStream::connect(addr).unwrap();
        stream
            .write_all(b"GET /pac HTTP/1.1\r\nHost: localhost\r\n\r\n")
            .unwrap();
        let mut response = String::new();
        stream.read_to_string(&mut response).unwrap();
        assert!(response.starts_with("HTTP/1.1 200 OK\r\n"));
        assert!(response.ends_with(&script));

        let started = Instant::now();
        stop_pac_server_handle(handle);
        assert!(started.elapsed() < Duration::from_secs(1));
    }
}
