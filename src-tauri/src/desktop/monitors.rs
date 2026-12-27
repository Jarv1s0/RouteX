use crate::desktop::common::emit_ipc_event;
use crate::desktop::config_store::{flush_traffic_stats, read_connection_interval_ms};
use crate::desktop::constants::{APP_STARTED_AT, NETWORK_HEALTH_MAX_HISTORY, NETWORK_HEALTH_TEST_INTERVAL, NETWORK_HEALTH_TIMEOUT, TRAFFIC_STATS_FILE};
use crate::desktop::foundation::{current_timestamp_ms, default_delay_test_url, external_http_client, mihomo_http_client};
use crate::desktop::fs_utils::storage_file;
use crate::desktop::models::{CoreEventsMonitorHandle, CoreState, NetworkHealthMonitorHandle, NetworkHealthState};
use std::io::{BufRead, BufReader, Read, Write};
use std::net::TcpStream;
use super::*;

pub(crate) fn current_controller_url(
    state: &State<'_, CoreState>,
) -> Result<Option<String>, String> {
    let runtime = state.runtime.lock().map_err(|e| e.to_string())?;
    Ok(runtime.controller_url.clone())
}

pub(crate) fn json_u64(value: Option<&Value>) -> u64 {
    value
        .and_then(Value::as_u64)
        .or_else(|| value.and_then(Value::as_i64).map(|v| v.max(0) as u64))
        .unwrap_or(0)
}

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

pub(crate) fn test_network_latency() -> i64 {
    let client = match external_http_client() {
        Ok(client) => client,
        Err(_) => return 0,
    };
    let started_at = Instant::now();
    match client
        .head(default_delay_test_url())
        .timeout(NETWORK_HEALTH_TIMEOUT)
        .send()
    {
        Ok(response) if response.status().is_success() => started_at.elapsed().as_millis() as i64,
        Ok(_) | Err(_) => 0,
    }
}

pub(crate) fn test_dns_latency(domain: &str) -> i64 {
    let started_at = Instant::now();
    match (domain, 80).to_socket_addrs() {
        Ok(mut addrs) => {
            if addrs.next().is_some() {
                let elapsed = started_at.elapsed().as_millis() as i64;
                elapsed.max(1)
            } else {
                0
            }
        }
        Err(_) => 0,
    }
}

pub(crate) fn calculate_network_health_value(state: &NetworkHealthState) -> Value {
    let valid_latencies = state
        .latency_history
        .iter()
        .copied()
        .filter(|latency| *latency > 0)
        .collect::<Vec<_>>();
    let current_latency = state.latency_history.last().copied().unwrap_or(-1);
    let current_dns_latency = state.dns_latency_history.last().copied().unwrap_or(-1);
    let avg_latency = if valid_latencies.is_empty() {
        0
    } else {
        valid_latencies.iter().sum::<i64>() / valid_latencies.len() as i64
    };
    let max_latency = valid_latencies.iter().copied().max().unwrap_or(0);
    let min_latency = valid_latencies.iter().copied().min().unwrap_or(0);
    let jitter = if valid_latencies.len() < 2 {
        0
    } else {
        let sum = valid_latencies
            .windows(2)
            .map(|window| (window[1] - window[0]).abs())
            .sum::<i64>();
        sum / (valid_latencies.len() - 1) as i64
    };
    let packet_loss = if state.test_count == 0 {
        0
    } else {
        ((state.fail_count as f64 / state.test_count as f64) * 100.0).round() as i64
    };
    let uptime = if state.test_count == 0 {
        100.0
    } else {
        (((state.test_count - state.fail_count) as f64 / state.test_count as f64) * 1000.0).round()
            / 10.0
    };

    json!({
        "currentLatency": current_latency,
        "currentDnsLatency": current_dns_latency,
        "avgLatency": avg_latency,
        "maxLatency": max_latency,
        "minLatency": min_latency,
        "jitter": jitter,
        "packetLoss": packet_loss,
        "uptime": uptime,
        "testCount": state.test_count,
        "failCount": state.fail_count,
    })
}

pub(crate) fn run_network_health_test(app: &tauri::AppHandle) {
    let latency = test_network_latency();
    let dns_latency = test_dns_latency("www.bing.com");
    let payload = {
        let state = app.state::<CoreState>();
        let Ok(mut health_state) = state.network_health_state.lock() else {
            return;
        };
        health_state.test_count += 1;
        if latency <= 0 {
            health_state.fail_count += 1;
        }
        health_state.latency_history.push(latency);
        if health_state.latency_history.len() > NETWORK_HEALTH_MAX_HISTORY {
            let overflow = health_state.latency_history.len() - NETWORK_HEALTH_MAX_HISTORY;
            health_state.latency_history.drain(..overflow);
        }
        health_state.dns_latency_history.push(dns_latency);
        if health_state.dns_latency_history.len() > NETWORK_HEALTH_MAX_HISTORY {
            let overflow = health_state.dns_latency_history.len() - NETWORK_HEALTH_MAX_HISTORY;
            health_state.dns_latency_history.drain(..overflow);
        }
        calculate_network_health_value(&health_state)
    };

    emit_ipc_event(app, "networkHealth", payload);
}

pub(crate) fn start_network_health_monitor(
    app: &tauri::AppHandle,
    state: &State<'_, CoreState>,
) -> Result<(), String> {
    let mut monitor_handle = state
        .network_health_monitor
        .lock()
        .map_err(|e| e.to_string())?;
    if monitor_handle.is_some() {
        return Ok(());
    }

    let (shutdown_tx, shutdown_rx) = mpsc::channel::<()>();
    let app_handle = app.clone();
    thread::spawn(move || {
        let app_handle = app_handle.clone();
        run_network_health_test(&app_handle);
        loop {
            match shutdown_rx.recv_timeout(NETWORK_HEALTH_TEST_INTERVAL) {
                Ok(_) | Err(mpsc::RecvTimeoutError::Disconnected) => break,
                Err(mpsc::RecvTimeoutError::Timeout) => {
                    run_network_health_test(&app_handle);
                }
            }
        }
    });

    *monitor_handle = Some(NetworkHealthMonitorHandle {
        shutdown: shutdown_tx,
    });
    Ok(())
}

pub(crate) fn stop_network_health_monitor(state: &State<'_, CoreState>) -> Result<(), String> {
    let mut monitor_handle = state
        .network_health_monitor
        .lock()
        .map_err(|e| e.to_string())?;
    if let Some(handle) = monitor_handle.take() {
        let _ = handle.shutdown.send(());
    }
    Ok(())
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
    let connection_interval = Duration::from_millis(read_connection_interval_ms(app));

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

        let record_and_emit = |app_handle: &tauri::AppHandle,
                               traffic_path: &Result<PathBuf, String>,
                               sampler: &mut TrafficSampler,
                               up: u64,
                               down: u64| {
            let (upload, download) = sampler.pending_delta();
            let totals = (|| -> Result<(u64, u64), String> {
                let path = traffic_path.as_ref().map_err(Clone::clone)?;
                let state = app_handle.state::<CoreState>();
                let mut buffer = state.traffic_stats.lock().map_err(|e| e.to_string())?;
                let local_now =
                    OffsetDateTime::now_local().unwrap_or_else(|_| OffsetDateTime::now_utc());
                let totals = buffer.record(path, upload, download, local_now)?;
                Ok(totals)
            })();
            let mut payload = json!({
                "up": up,
                "down": down,
                "timestamp": current_timestamp_ms(),
            });
            match totals {
                Ok((session_upload, session_download)) => {
                    sampler.commit_recording();
                    payload["sessionUpload"] = json!(session_upload);
                    payload["sessionDownload"] = json!(session_download);
                }
                Err(error) => eprintln!("[desktop.traffic] 统计失败: {error}"),
            }
            emit_ipc_event(app_handle, "mihomoTraffic", payload);
        };

        let flush_pending =
            |app_handle: &tauri::AppHandle, traffic_path: &Result<PathBuf, String>| {
                let persist = (|| -> Result<(), String> {
                    let path = traffic_path.as_ref().map_err(Clone::clone)?;
                    app_handle
                        .state::<CoreState>()
                        .traffic_stats
                        .lock()
                        .map_err(|e| e.to_string())?
                        .flush(path, false)
                })();
                if let Err(error) = persist {
                    eprintln!("[desktop.traffic] 保存统计失败，将重试: {error}");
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
                        record_and_emit(&app_handle, &cached_traffic_path, &mut sampler, up, down);
                        flush_pending(&app_handle, &cached_traffic_path);
                        continue;
                    }
                    TrafficStreamRead::Timeout => {
                        flush_pending(&app_handle, &cached_traffic_path);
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
                                up,
                                down,
                            );
                        }
                    }
                }
            }

            flush_pending(&app_handle, &cached_traffic_path);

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

pub(crate) fn get_network_health_stats_value(
    state: &State<'_, CoreState>,
) -> Result<Value, String> {
    let health_state = state
        .network_health_state
        .lock()
        .map_err(|e| e.to_string())?;
    Ok(calculate_network_health_value(&health_state))
}

pub(crate) fn get_app_uptime_seconds() -> u64 {
    APP_STARTED_AT.get_or_init(Instant::now).elapsed().as_secs()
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
