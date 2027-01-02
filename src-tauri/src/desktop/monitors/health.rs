use crate::desktop::common::emit_ipc_event;
use crate::desktop::constants::{
    NETWORK_HEALTH_MAX_HISTORY, NETWORK_HEALTH_TEST_INTERVAL, NETWORK_HEALTH_TIMEOUT,
};
use crate::desktop::foundation::{
    default_delay_test_url, external_http_client, mihomo_http_client,
};
use crate::desktop::models::{CoreState, NetworkHealthMonitorHandle, NetworkHealthState};
use crate::desktop::*;

const NETWORK_HEALTH_DNS_DOMAIN: &str = "www.bing.com";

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

fn is_successful_dns_query_response(value: &Value) -> bool {
    if let Some(status) = value.get("Status").and_then(Value::as_u64) {
        if status != 0 {
            return false;
        }
        return value
            .get("Answer")
            .and_then(Value::as_array)
            .is_none_or(|answers| !answers.is_empty());
    }
    value
        .get("Answer")
        .and_then(Value::as_array)
        .is_some_and(|answers| !answers.is_empty())
}

fn test_core_dns_latency(controller_url: &str, secret: &str, domain: &str) -> i64 {
    let client = match mihomo_http_client() {
        Ok(client) => client,
        Err(_) => return 0,
    };
    let url = format!("{controller_url}/dns/query");
    let mut request = client
        .get(&url)
        .query(&[("name", domain), ("type", "A")])
        .timeout(NETWORK_HEALTH_TIMEOUT);
    if !secret.is_empty() {
        request = request.bearer_auth(secret);
    }
    let started_at = Instant::now();
    match request.send() {
        Ok(response) if response.status().is_success() => match response.json::<Value>() {
            Ok(body) if is_successful_dns_query_response(&body) => {
                (started_at.elapsed().as_millis() as i64).max(1)
            }
            Ok(_) | Err(_) => 0,
        },
        Ok(_) | Err(_) => 0,
    }
}

fn test_system_dns_latency(domain: &str) -> i64 {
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

pub(crate) fn test_dns_latency(state: &CoreState, domain: &str) -> i64 {
    let controller = state.runtime.lock().ok().and_then(|runtime| {
        runtime
            .controller_url
            .clone()
            .map(|url| (url, runtime.controller_secret.clone()))
    });
    match controller {
        Some((controller_url, secret)) => test_core_dns_latency(&controller_url, &secret, domain),
        None => test_system_dns_latency(domain),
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

fn is_main_window_visible(app: &tauri::AppHandle) -> bool {
    app.get_webview_window("main")
        .map(|window| {
            window.is_visible().unwrap_or(false) && !window.is_minimized().unwrap_or(false)
        })
        .unwrap_or(false)
}

fn measure_probes_in_parallel<A, B>(probe_a: A, probe_b: B) -> (i64, i64)
where
    A: FnOnce() -> i64 + Send,
    B: FnOnce() -> i64,
{
    std::thread::scope(|scope| {
        let handle_a = scope.spawn(probe_a);
        let result_b = probe_b();
        let result_a = handle_a.join().unwrap_or(0);
        (result_a, result_b)
    })
}

pub(crate) fn run_network_health_test(app: &tauri::AppHandle) {
    let state = app.state::<CoreState>();
    let (latency, dns_latency) = measure_probes_in_parallel(test_network_latency, || {
        test_dns_latency(&state, NETWORK_HEALTH_DNS_DOMAIN)
    });
    let payload = {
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
        if is_main_window_visible(&app_handle) {
            run_network_health_test(&app_handle);
        }
        loop {
            match shutdown_rx.recv_timeout(NETWORK_HEALTH_TEST_INTERVAL) {
                Ok(_) | Err(mpsc::RecvTimeoutError::Disconnected) => break,
                Err(mpsc::RecvTimeoutError::Timeout) => {
                    if is_main_window_visible(&app_handle) {
                        run_network_health_test(&app_handle);
                    }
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

pub(crate) fn get_network_health_stats_value(
    state: &State<'_, CoreState>,
) -> Result<Value, String> {
    let health_state = state
        .network_health_state
        .lock()
        .map_err(|e| e.to_string())?;
    Ok(calculate_network_health_value(&health_state))
}

#[cfg(test)]
mod tests {
    use super::{
        calculate_network_health_value, is_successful_dns_query_response,
        measure_probes_in_parallel, test_dns_latency,
    };
    use crate::desktop::models::{CoreState, NetworkHealthState};
    use serde_json::json;
    use std::io::{BufRead, BufReader, Write};
    use std::net::TcpListener;
    use std::time::Duration;

    #[test]
    fn core_dns_latency_uses_mihomo_dns_query_with_auth_and_validates_status() {
        for (body, expected_positive) in [
            (r#"{"Status":0,"Answer":[{"data":"204.79.197.200"}]}"#, true),
            (r#"{"Status":2,"Answer":[]}"#, false),
            (r#"{"Status":0,"Answer":[]}"#, false),
        ] {
            let listener = TcpListener::bind("127.0.0.1:0").unwrap();
            let state = CoreState::default();
            {
                let mut runtime = state.runtime.lock().unwrap();
                runtime.controller_url = Some(format!("http://{}", listener.local_addr().unwrap()));
                runtime.controller_secret = "dns-secret".to_string();
            }

            let elapsed = std::thread::scope(|scope| {
                let server = scope.spawn(move || {
                    let (mut stream, _) = listener.accept().unwrap();
                    stream
                        .set_read_timeout(Some(Duration::from_secs(3)))
                        .unwrap();
                    let lines = BufReader::new(&stream)
                        .lines()
                        .map_while(Result::ok)
                        .take_while(|line| !line.is_empty())
                        .collect::<Vec<_>>();
                    let request_line = lines.first().cloned().unwrap_or_default();
                    let auth = lines.iter().find_map(|line| {
                        let (name, value) = line.split_once(':')?;
                        name.eq_ignore_ascii_case("authorization")
                            .then(|| value.trim().to_string())
                    });
                    assert!(
                        request_line.starts_with("GET /dns/query?name=www.bing.com&type=A "),
                        "unexpected request line: {request_line}"
                    );
                    assert_eq!(auth.as_deref(), Some("Bearer dns-secret"));
                    let response = format!(
                        "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                        body.len(),
                        body
                    );
                    stream.write_all(response.as_bytes()).unwrap();
                });
                let latency = test_dns_latency(&state, "www.bing.com");
                server.join().unwrap();
                latency
            });

            if expected_positive {
                assert!(elapsed >= 1, "expected positive dns latency, got {elapsed}");
            } else {
                assert_eq!(elapsed, 0);
            }
        }
    }

    #[test]
    fn calculate_network_health_value_computes_avg_jitter_packet_loss_and_uptime() {
        let state = NetworkHealthState {
            latency_history: vec![40, 0, 60, 50],
            dns_latency_history: vec![12, 18, 15, 14],
            test_count: 4,
            fail_count: 1,
        };
        let value = calculate_network_health_value(&state);
        assert_eq!(value["currentLatency"], json!(50));
        assert_eq!(value["currentDnsLatency"], json!(14));
        assert_eq!(value["avgLatency"], json!(50));
        assert_eq!(value["minLatency"], json!(40));
        assert_eq!(value["maxLatency"], json!(60));
        assert_eq!(value["jitter"], json!(15));
        assert_eq!(value["packetLoss"], json!(25));
        assert_eq!(value["uptime"], json!(75.0));
        assert!(is_successful_dns_query_response(&json!({ "Status": 0 })));
        assert!(!is_successful_dns_query_response(&json!({ "Status": 3 })));
    }

    #[test]
    fn measure_probes_in_parallel_runs_both_probes_concurrently() {
        let barrier = std::sync::Barrier::new(2);
        let (http_latency, dns_latency) = measure_probes_in_parallel(
            || {
                barrier.wait();
                42
            },
            || {
                barrier.wait();
                17
            },
        );
        assert_eq!((http_latency, dns_latency), (42, 17));
    }
}
