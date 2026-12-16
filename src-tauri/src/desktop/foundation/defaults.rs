use crate::desktop::models::ProfileItemData;
use serde::Deserialize;
use serde_json::Value;
use std::collections::HashMap;
use std::sync::OnceLock;

const APP_DEFAULTS_JSON: &str =
    include_str!("../../../../src/shared/defaults/app-defaults.json");
const RUNTIME_DEFAULTS_JSON: &str =
    include_str!("../../../../src/shared/defaults/runtime-defaults.json");
const SYSPROXY_DEFAULTS_JSON: &str =
    include_str!("../../../../src/shared/defaults/sysproxy-defaults.json");

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct AppDefaultsDocument {
    limits: AppDefaultLimits,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RangeLimits {
    default: i64,
    min: i64,
    max: i64,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct AppDefaultLimits {
    min_connection_interval_ms: u64,
    default_auto_set_dns_mode: String,
    default_delay_test_url: String,
    delay_test_timeout_ms: RangeLimits,
}

#[derive(Deserialize)]
struct RuntimeDefaultsDocument {
    controlled: RuntimeControlledDefaults,
}

#[derive(Deserialize)]
struct RuntimeControlledDefaults {
    #[serde(rename = "mixed-port")]
    mixed_port: u64,
    #[serde(rename = "geox-url", default)]
    geox_url: HashMap<String, String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct SysproxyDefaultsDocument {
    pac_script: String,
    bypass: HashMap<String, Vec<String>>,
}

fn app_defaults() -> &'static AppDefaultsDocument {
    static PARSED: OnceLock<AppDefaultsDocument> = OnceLock::new();
    PARSED.get_or_init(|| {
        serde_json::from_str(APP_DEFAULTS_JSON)
            .expect("app-defaults.json must match AppDefaultsDocument")
    })
}

fn runtime_defaults() -> &'static RuntimeDefaultsDocument {
    static PARSED: OnceLock<RuntimeDefaultsDocument> = OnceLock::new();
    PARSED.get_or_init(|| {
        serde_json::from_str(RUNTIME_DEFAULTS_JSON)
            .expect("runtime-defaults.json must match RuntimeDefaultsDocument")
    })
}

fn sysproxy_defaults() -> &'static SysproxyDefaultsDocument {
    static PARSED: OnceLock<SysproxyDefaultsDocument> = OnceLock::new();
    PARSED.get_or_init(|| {
        serde_json::from_str(SYSPROXY_DEFAULTS_JSON)
            .expect("sysproxy-defaults.json must match SysproxyDefaultsDocument")
    })
}

pub(crate) fn min_connection_interval_ms() -> u64 {
    app_defaults().limits.min_connection_interval_ms
}

#[cfg(test)]
pub(crate) fn default_auto_close_connection() -> bool {
    default_app_config_json()
        .get("autoCloseConnection")
        .and_then(Value::as_bool)
        .unwrap_or(false)
}

pub(crate) fn default_auto_set_dns_mode() -> &'static str {
    app_defaults().limits.default_auto_set_dns_mode.as_str()
}

pub(crate) fn default_delay_test_url() -> &'static str {
    app_defaults().limits.default_delay_test_url.as_str()
}

pub(crate) fn delay_test_timeout_limits() -> (i64, i64, i64) {
    let limits = &app_defaults().limits.delay_test_timeout_ms;
    (limits.default, limits.min, limits.max)
}

pub(crate) fn default_mixed_port() -> u64 {
    runtime_defaults().controlled.mixed_port
}

pub(crate) fn default_geox_url(key: &str) -> Option<&'static str> {
    runtime_defaults()
        .controlled
        .geox_url
        .get(key)
        .map(String::as_str)
        .filter(|value| !value.trim().is_empty())
}

pub(crate) fn default_pac_script() -> &'static str {
    sysproxy_defaults().pac_script.as_str()
}

pub(crate) fn default_app_config_json() -> &'static Value {
    static RAW: OnceLock<Value> = OnceLock::new();
    RAW.get_or_init(|| {
        let root: Value = serde_json::from_str(APP_DEFAULTS_JSON)
            .expect("app-defaults.json must be valid JSON");
        root.get("defaults")
            .cloned()
            .expect("app-defaults.json must contain defaults")
    })
}

pub(crate) fn default_sysproxy_bypass() -> Vec<String> {
    let key = if cfg!(target_os = "linux") {
        "linux"
    } else if cfg!(target_os = "macos") {
        "darwin"
    } else {
        "win32"
    };

    sysproxy_defaults()
        .bypass
        .get(key)
        .cloned()
        .unwrap_or_default()
}

pub(crate) fn default_empty_profile_item() -> ProfileItemData {
    ProfileItemData {
        id: "default".to_string(),
        item_type: "local".to_string(),
        name: "空白订阅".to_string(),
        url: None,
        fingerprint: None,
        ua: None,
        file: None,
        verify: None,
        interval: None,
        home: None,
        updated: None,
        override_ids: None,
        use_proxy: None,
        extra: None,
        locked: None,
        auto_update: Some(true),
    }
}
