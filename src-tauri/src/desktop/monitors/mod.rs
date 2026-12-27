mod health;
mod traffic;

use crate::desktop::constants::APP_STARTED_AT;
use crate::desktop::models::CoreState;
use super::*;

pub(crate) use health::{
    get_network_health_stats_value, start_network_health_monitor, stop_network_health_monitor,
};
pub(crate) use traffic::{
    start_core_events_monitor, stop_core_events_monitor,
};
#[cfg(test)]
pub(crate) use traffic::{TrafficSampler, traffic_delta, traffic_rate};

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

pub(crate) fn get_app_uptime_seconds() -> u64 {
    APP_STARTED_AT.get_or_init(Instant::now).elapsed().as_secs()
}
