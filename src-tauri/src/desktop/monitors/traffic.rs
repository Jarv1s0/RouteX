use super::json_u64;
use crate::desktop::common::emit_ipc_event;
use crate::desktop::config_store::flush_traffic_stats;
use crate::desktop::constants::{
    FLOATING_WINDOW_LABEL, TRAFFIC_STATS_FILE, TRAYMENU_WINDOW_LABEL,
};
use crate::desktop::foundation::{
    current_timestamp_ms, mihomo_http_client, min_connection_interval_ms,
};
use crate::desktop::fs_utils::storage_file;
use crate::desktop::models::{CoreEventsMonitorHandle, CoreState};
use crate::desktop::*;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::TcpStream;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct TrafficTotalsSnapshot {
    #[serde(default)]
    upload_total: Option<Value>,
    #[serde(default)]
    download_total: Option<Value>,
}

#[derive(Deserialize)]
struct TrafficStreamTick {
    #[serde(default)]
    up: Option<Value>,
    #[serde(default)]
    down: Option<Value>,
}

const TRAFFIC_STREAM_READ_TIMEOUT: Duration = Duration::from_millis(500);
const TRAFFIC_STREAM_IDLE_RECONNECT: Duration = Duration::from_secs(10);
const MAX_TRAFFIC_STREAM_PENDING_LINE_BYTES: usize = 64 * 1024;

fn parse_http_controller_addr(controller_url: &str) -> Option<(String, String)> {
    let rest = controller_url.trim().strip_prefix("http://")?;
    let authority = rest.split('/').next()?.trim();
    if authority.is_empty() {
        return None;
    }
    let has_port = if let Some(after_bracket) = authority.strip_prefix('[') {
        after_bracket
            .split_once(']')
            .is_some_and(|(_, tail)| tail.starts_with(':'))
    } else {
        authority.contains(':')
    };
    let socket_addr = if has_port {
        authority.to_string()
    } else {
        format!("{authority}:80")
    };
    Some((socket_addr, authority.to_string()))
}

enum TrafficStreamRead {
    Tick(u64, u64),
    Timeout,
    Eof,
}

struct HttpTrafficStream {
    reader: BufReader<TcpStream>,
    chunked: bool,
    pending_line: String,
}

impl HttpTrafficStream {
    fn connect(controller_url: &str, secret: &str) -> Option<Self> {
        let (socket_addr, host_header) = parse_http_controller_addr(controller_url)?;
        let addr = socket_addr.to_socket_addrs().ok()?.next()?;
        let mut stream = TcpStream::connect_timeout(&addr, Duration::from_secs(2)).ok()?;
        stream.set_write_timeout(Some(Duration::from_secs(2))).ok()?;
        stream.set_read_timeout(Some(Duration::from_secs(2))).ok()?;

        let mut request = format!(
            "GET /traffic HTTP/1.1\r\nHost: {host_header}\r\nConnection: close\r\n"
        );
        if !secret.is_empty() {
            request.push_str(&format!("Authorization: Bearer {secret}\r\n"));
        }
        request.push_str("\r\n");
        stream.write_all(request.as_bytes()).ok()?;
        stream.flush().ok()?;

        let mut reader = BufReader::new(stream);
        let mut status_line = String::new();
        if reader.read_line(&mut status_line).ok()? == 0 {
            return None;
        }
        let status_code = status_line.split_whitespace().nth(1)?;
        if status_code != "200" {
            return None;
        }

        let mut chunked = false;
        loop {
            let mut header = String::new();
            if reader.read_line(&mut header).ok()? == 0 {
                return None;
            }
            if header == "\r\n" || header == "\n" {
                break;
            }
            if let Some((name, value)) = header.split_once(':') {
                if name.eq_ignore_ascii_case("transfer-encoding")
                    && value.to_ascii_lowercase().contains("chunked")
                {
                    chunked = true;
                }
            }
        }

        reader
            .get_ref()
            .set_read_timeout(Some(TRAFFIC_STREAM_READ_TIMEOUT))
            .ok()?;

        Some(Self {
            reader,
            chunked,
            pending_line: String::new(),
        })
    }

    fn read_next_tick(&mut self) -> TrafficStreamRead {
        if self.chunked {
            self.read_chunked_tick()
        } else {
            self.read_plain_tick()
        }
    }

    fn read_plain_tick(&mut self) -> TrafficStreamRead {
        loop {
            let mut line = String::new();
            match self.reader.read_line(&mut line) {
                Ok(0) => return TrafficStreamRead::Eof,
                Ok(_) => {
                    if let Some(tick) = parse_traffic_tick_line(&line) {
                        return TrafficStreamRead::Tick(tick.0, tick.1);
                    }
                }
                Err(error)
                    if matches!(
                        error.kind(),
                        std::io::ErrorKind::WouldBlock | std::io::ErrorKind::TimedOut
                    ) =>
                {
                    return TrafficStreamRead::Timeout;
                }
                Err(_) => return TrafficStreamRead::Eof,
            }
        }
    }

    fn read_chunked_tick(&mut self) -> TrafficStreamRead {
        loop {
            if let Some(newline_pos) = self.pending_line.find('\n') {
                let line: String = self.pending_line.drain(..=newline_pos).collect();
                if let Some(tick) = parse_traffic_tick_line(&line) {
                    return TrafficStreamRead::Tick(tick.0, tick.1);
                }
                continue;
            }

            let mut size_line = String::new();
            match self.reader.read_line(&mut size_line) {
                Ok(0) => return TrafficStreamRead::Eof,
                Ok(_) => {}
                Err(error)
                    if matches!(
                        error.kind(),
                        std::io::ErrorKind::WouldBlock | std::io::ErrorKind::TimedOut
                    ) =>
                {
                    return TrafficStreamRead::Timeout;
                }
                Err(_) => return TrafficStreamRead::Eof,
            }

            let trimmed = size_line.trim();
            if trimmed.is_empty() {
                continue;
            }
            let size_hex = trimmed.split(';').next().unwrap_or(trimmed).trim();
            let Ok(chunk_size) = usize::from_str_radix(size_hex, 16) else {
                return TrafficStreamRead::Eof;
            };
            if chunk_size == 0 {
                return TrafficStreamRead::Eof;
            }
            if chunk_size > 1024 * 1024 {
                return TrafficStreamRead::Eof;
            }

            let mut chunk_buf = vec![0u8; chunk_size];
            if self.reader.read_exact(&mut chunk_buf).is_err() {
                return TrafficStreamRead::Eof;
            }
            let mut crlf = [0u8; 2];
            if self.reader.read_exact(&mut crlf).is_err() {
                return TrafficStreamRead::Eof;
            }

            if let Ok(text) = std::str::from_utf8(&chunk_buf) {
                if self.pending_line.len().saturating_add(text.len())
                    > MAX_TRAFFIC_STREAM_PENDING_LINE_BYTES
                {
                    self.pending_line.clear();
                    return TrafficStreamRead::Eof;
                }
                self.pending_line.push_str(text);
                if let Some(tick) = parse_traffic_tick_line(&self.pending_line) {
                    self.pending_line.clear();
                    return TrafficStreamRead::Tick(tick.0, tick.1);
                }
            }
        }
    }
}

fn parse_traffic_tick_line(line: &str) -> Option<(u64, u64)> {
    let trimmed = line.trim();
    if trimmed.is_empty() {
        return None;
    }
    let tick = serde_json::from_str::<TrafficStreamTick>(trimmed).ok()?;
    Some((json_u64(tick.up.as_ref()), json_u64(tick.down.as_ref())))
}

pub(crate) fn traffic_delta(current: u64, previous: u64) -> u64 {
    current.checked_sub(previous).unwrap_or(current)
}

pub(crate) fn traffic_rate(delta: u64, elapsed: Duration) -> u64 {
    (u128::from(delta) * 1000 / elapsed.as_millis().max(1)).min(u128::from(u64::MAX)) as u64
}

#[derive(Default)]
pub(crate) struct TrafficSampler {
    last_sample: Option<(u64, u64, Instant)>,
    pending: (u64, u64),
}

impl TrafficSampler {
    pub(crate) fn sample(&mut self, upload: u64, download: u64, now: Instant) -> (u64, u64) {
        let (previous_upload, previous_download, previous_at) =
            *self.last_sample.get_or_insert((upload, download, now));
        let upload_delta = traffic_delta(upload, previous_upload);
        let download_delta = traffic_delta(download, previous_download);
        // Realtime rates always use the last observed sample, independently of history I/O.
        self.last_sample = Some((upload, download, now));
        self.pending.0 = self.pending.0.saturating_add(upload_delta);
        self.pending.1 = self.pending.1.saturating_add(download_delta);
        let elapsed = now.duration_since(previous_at);
        (
            traffic_rate(upload_delta, elapsed),
            traffic_rate(download_delta, elapsed),
        )
    }

    pub(crate) fn record_delta(&mut self, upload_delta: u64, download_delta: u64) {
        self.pending.0 = self.pending.0.saturating_add(upload_delta);
        self.pending.1 = self.pending.1.saturating_add(download_delta);
    }

    pub(crate) fn pending_delta(&self) -> (u64, u64) {
        self.pending
    }

    pub(crate) fn commit_recording(&mut self) {
        self.pending = (0, 0);
    }
}

fn has_visible_traffic_consumer_window(app: &tauri::AppHandle) -> bool {
    ["main", FLOATING_WINDOW_LABEL, TRAYMENU_WINDOW_LABEL]
        .into_iter()
        .any(|label| {
            app.get_webview_window(label)
                .map(|window| {
                    window.is_visible().unwrap_or(false) && !window.is_minimized().unwrap_or(false)
                })
                .unwrap_or(false)
        })
}

fn stop_core_events_handle(handle: CoreEventsMonitorHandle) -> Result<(), String> {
    let _ = handle.shutdown.send(());
    handle
        .thread
        .join()
        .map_err(|_| "流量监控线程退出失败".to_string())
}

pub(crate) fn start_core_events_monitor(
    app: &tauri::AppHandle,
    state: &State<'_, CoreState>,
) -> Result<(), String> {
    let (controller_url, secret) = {
        let runtime = state.runtime.lock().map_err(|e| e.to_string())?;
        let url = runtime
            .controller_url
            .clone()
            .ok_or_else(|| "Mihomo controller is not available".to_string())?;
        (url, runtime.controller_secret.clone())
    };
    let connection_interval = Duration::from_millis(min_connection_interval_ms());

    let mut monitor_handle = state
        .core_events_monitor
        .lock()
        .map_err(|e| e.to_string())?;
    if let Some(handle) = monitor_handle.take() {
        stop_core_events_handle(handle)?;
    }

    let (shutdown_tx, shutdown_rx) = mpsc::channel::<()>();
    let app_handle = app.clone();
    let monitor_thread = thread::spawn(move || {
        let connections_url = format!("{controller_url}/connections");
        let mut sampler = TrafficSampler::default();
        let mut cached_traffic_path = storage_file(&app_handle, TRAFFIC_STATS_FILE);
        let mut stream: Option<HttpTrafficStream> = None;
        let mut last_tick_at = Instant::now();
        let mut has_unflushed_stats = false;

        let record_and_emit = |app_handle: &tauri::AppHandle,
                               traffic_path: &Result<PathBuf, String>,
                               sampler: &mut TrafficSampler,
                               has_unflushed: &mut bool,
                               up: u64,
                               down: u64| {
            let (upload, download) = sampler.pending_delta();
            let has_delta = upload > 0 || download > 0;
            let has_visible_window = has_visible_traffic_consumer_window(app_handle);

            if !has_delta && !has_visible_window && !*has_unflushed {
                return;
            }

            let session_totals = match traffic_path {
                Ok(path) => {
                    let state = app_handle.state::<CoreState>();
                    let lock_result = state.traffic_stats.lock();
                    match lock_result {
                        Ok(mut buffer) => {
                            let totals_result = if has_delta {
                                let local_now = OffsetDateTime::now_local()
                                    .unwrap_or_else(|_| OffsetDateTime::now_utc());
                                buffer.record(path, upload, download, local_now)
                            } else if has_visible_window {
                                buffer.session_totals(path)
                            } else {
                                Ok((0, 0))
                            };

                            let session_totals = match totals_result {
                                Ok(totals) => {
                                    if has_delta {
                                        sampler.commit_recording();
                                    }
                                    has_visible_window.then_some(totals)
                                }
                                Err(error) => {
                                    eprintln!("[desktop.traffic] 统计失败: {error}");
                                    None
                                }
                            };

                            if let Err(error) = buffer.flush(path, false) {
                                eprintln!("[desktop.traffic] 保存统计失败，将重试: {error}");
                            }
                            *has_unflushed = buffer.is_dirty();
                            session_totals
                        }
                        Err(error) => {
                            eprintln!("[desktop.traffic] 统计失败: {error}");
                            None
                        }
                    }
                }
                Err(error) => {
                    eprintln!("[desktop.traffic] 统计失败: {error}");
                    None
                }
            };

            if !has_visible_window {
                return;
            }
            let mut payload = json!({
                "up": up,
                "down": down,
                "timestamp": current_timestamp_ms(),
            });
            if let Some((session_upload, session_download)) = session_totals {
                payload["sessionUpload"] = json!(session_upload);
                payload["sessionDownload"] = json!(session_download);
            }
            emit_ipc_event(app_handle, "mihomoTraffic", payload);
        };

        let flush_pending = |app_handle: &tauri::AppHandle,
                             traffic_path: &Result<PathBuf, String>,
                             has_unflushed: &mut bool| {
            if !*has_unflushed {
                return;
            }
            let persist = (|| -> Result<bool, String> {
                let path = traffic_path.as_ref().map_err(Clone::clone)?;
                let state = app_handle.state::<CoreState>();
                let mut buffer = state.traffic_stats.lock().map_err(|e| e.to_string())?;
                buffer.flush(path, false)?;
                Ok(buffer.is_dirty())
            })();
            match persist {
                Ok(still_dirty) => {
                    *has_unflushed = still_dirty;
                }
                Err(error) => {
                    eprintln!("[desktop.traffic] 保存统计失败，将重试: {error}");
                }
            }
        };

        loop {
            if !matches!(shutdown_rx.try_recv(), Err(mpsc::TryRecvError::Empty)) {
                break;
            }
            if cached_traffic_path.is_err() {
                cached_traffic_path = storage_file(&app_handle, TRAFFIC_STATS_FILE);
            }

            if stream.is_none() {
                stream = HttpTrafficStream::connect(&controller_url, &secret);
                if stream.is_some() {
                    last_tick_at = Instant::now();
                }
            }

            if let Some(active_stream) = stream.as_mut() {
                match active_stream.read_next_tick() {
                    TrafficStreamRead::Tick(up, down) => {
                        last_tick_at = Instant::now();
                        sampler.record_delta(up, down);
                        record_and_emit(
                            &app_handle,
                            &cached_traffic_path,
                            &mut sampler,
                            &mut has_unflushed_stats,
                            up,
                            down,
                        );
                        continue;
                    }
                    TrafficStreamRead::Timeout => {
                        flush_pending(
                            &app_handle,
                            &cached_traffic_path,
                            &mut has_unflushed_stats,
                        );
                        if last_tick_at.elapsed() >= TRAFFIC_STREAM_IDLE_RECONNECT {
                            stream = None;
                        }
                        continue;
                    }
                    TrafficStreamRead::Eof => {
                        stream = None;
                    }
                }
            }

            // Fallback when /traffic stream is temporarily unavailable or non-HTTP.
            let mut recorded_in_fallback = false;
            if let Ok(client) = mihomo_http_client() {
                let mut request = client
                    .get(&connections_url)
                    .timeout(Duration::from_secs(3));
                if !secret.is_empty() {
                    request = request.bearer_auth(&secret);
                }
                if let Ok(response) = request.send() {
                    if response.status().is_success() {
                        if let Ok(snapshot) = response.json::<TrafficTotalsSnapshot>() {
                            let now = Instant::now();
                            let upload_total = json_u64(snapshot.upload_total.as_ref());
                            let download_total = json_u64(snapshot.download_total.as_ref());
                            let (up, down) = sampler.sample(upload_total, download_total, now);
                            record_and_emit(
                                &app_handle,
                                &cached_traffic_path,
                                &mut sampler,
                                &mut has_unflushed_stats,
                                up,
                                down,
                            );
                            recorded_in_fallback = true;
                        }
                    }
                }
            }

            if !recorded_in_fallback {
                flush_pending(
                    &app_handle,
                    &cached_traffic_path,
                    &mut has_unflushed_stats,
                );
            }

            match shutdown_rx.recv_timeout(connection_interval) {
                Ok(_) | Err(mpsc::RecvTimeoutError::Disconnected) => break,
                Err(mpsc::RecvTimeoutError::Timeout) => {}
            }
        }
        if let Err(error) = flush_traffic_stats(&app_handle) {
            eprintln!("[desktop.traffic] 停止时保存统计失败: {error}");
        }
    });

    *monitor_handle = Some(CoreEventsMonitorHandle {
        shutdown: shutdown_tx,
        thread: monitor_thread,
    });
    Ok(())
}

pub(crate) fn stop_core_events_monitor(state: &State<'_, CoreState>) -> Result<(), String> {
    let mut monitor_handle = state
        .core_events_monitor
        .lock()
        .map_err(|e| e.to_string())?;
    if let Some(handle) = monitor_handle.take() {
        stop_core_events_handle(handle)?;
    }
    Ok(())
}

#[cfg(test)]
mod traffic_totals_tests {
    use super::{
        HttpTrafficStream, TrafficStreamRead, TrafficTotalsSnapshot, json_u64,
        parse_http_controller_addr,
    };
    use std::io::{Read, Write};
    use std::net::TcpListener;

    #[test]
    fn compact_snapshot_preserves_traffic_total_defaults() {
        for (json, expected_upload, expected_download) in [
            (r#"{}"#, 0, 0),
            (r#"{"uploadTotal":null,"downloadTotal":null}"#, 0, 0),
            (r#"{"uploadTotal":-1,"downloadTotal":-9}"#, 0, 0),
            (r#"{"uploadTotal":1.5,"downloadTotal":"4"}"#, 0, 0),
            (r#"{"uploadTotal":12,"downloadTotal":34}"#, 12, 34),
        ] {
            let snapshot: TrafficTotalsSnapshot = serde_json::from_str(json).unwrap();
            assert_eq!(json_u64(snapshot.upload_total.as_ref()), expected_upload);
            assert_eq!(
                json_u64(snapshot.download_total.as_ref()),
                expected_download
            );
        }
    }

    #[test]
    fn parses_http_controller_addresses() {
        assert_eq!(
            parse_http_controller_addr("http://127.0.0.1:9090"),
            Some(("127.0.0.1:9090".to_string(), "127.0.0.1:9090".to_string()))
        );
        assert_eq!(
            parse_http_controller_addr("http://[::1]:9090/path"),
            Some(("[::1]:9090".to_string(), "[::1]:9090".to_string()))
        );
        assert_eq!(
            parse_http_controller_addr("http://127.0.0.1"),
            Some(("127.0.0.1:80".to_string(), "127.0.0.1".to_string()))
        );
        assert_eq!(parse_http_controller_addr("https://127.0.0.1:9090"), None);
    }

    #[test]
    fn http_traffic_stream_reads_chunked_ticks_with_auth() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = listener.local_addr().unwrap();
        let server = std::thread::spawn(move || {
            let (mut socket, _) = listener.accept().unwrap();
            let mut req_buf = [0u8; 512];
            let n = socket.read(&mut req_buf).unwrap();
            let req = String::from_utf8_lossy(&req_buf[..n]);
            assert!(req.contains("GET /traffic HTTP/1.1"));
            assert!(req.contains("Authorization: Bearer topsecret"));

            let chunk1 = "{\"up\":128,\"down\":512}\n";
            let chunk2 = "{\"up\":0,\"down\":2048}\n";
            let response = format!(
                "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nTransfer-Encoding: chunked\r\n\r\n{:x}\r\n{}\r\n{:x}\r\n{}\r\n0\r\n\r\n",
                chunk1.len(),
                chunk1,
                chunk2.len(),
                chunk2
            );
            socket.write_all(response.as_bytes()).unwrap();
            socket.flush().unwrap();
        });

        let url = format!("http://{addr}");
        let mut stream = HttpTrafficStream::connect(&url, "topsecret").unwrap();
        assert!(matches!(
            stream.read_next_tick(),
            TrafficStreamRead::Tick(128, 512)
        ));
        assert!(matches!(
            stream.read_next_tick(),
            TrafficStreamRead::Tick(0, 2048)
        ));
        assert!(matches!(stream.read_next_tick(), TrafficStreamRead::Eof));
        server.join().unwrap();
    }

    #[test]
    fn http_traffic_stream_drops_oversized_unterminated_chunked_line() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = listener.local_addr().unwrap();
        let server = std::thread::spawn(move || {
            let (mut socket, _) = listener.accept().unwrap();
            let mut req_buf = [0u8; 512];
            let _ = socket.read(&mut req_buf);

            let chunk = "x".repeat(40 * 1024);
            let header =
                "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nTransfer-Encoding: chunked\r\n\r\n";
            let _ = socket.write_all(header.as_bytes());
            for _ in 0..2 {
                let frame = format!("{:x}\r\n{}\r\n", chunk.len(), chunk);
                if socket.write_all(frame.as_bytes()).is_err() {
                    break;
                }
            }
            let _ = socket.flush();
        });

        let url = format!("http://{addr}");
        let mut stream = HttpTrafficStream::connect(&url, "").unwrap();
        assert!(matches!(stream.read_next_tick(), TrafficStreamRead::Eof));
        server.join().unwrap();
    }
}
