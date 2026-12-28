mod collect;
mod redact;
mod render;

use crate::desktop::models::{OverrideConfigData, ProfileConfigData, QuickRulesConfigData};
use crate::desktop::profiles::ProfileMergeReport;
use crate::desktop::*;

pub(crate) use collect::export_ai_diagnostic_bundle_value;
#[cfg(test)]
pub(crate) use collect::{
    extract_runtime_groups_summary, normalize_view_logs, split_core_log_tail, truncate_override_log,
};
#[cfg(test)]
pub(crate) use render::render_ai_diagnostic_bundle;

pub(super) const MAX_RULES_HEAD: usize = 20;
pub(super) const MAX_RULES_TAIL: usize = 5;
pub(super) const MAX_CORE_LOG_TAIL_BYTES: u64 = 256 * 1024;
pub(super) const MAX_CORE_LOG_RECENT_LINES: usize = 80;
pub(super) const MAX_CORE_LOG_ALERT_LINES: usize = 30;
pub(super) const MAX_VIEW_LOG_LINES: usize = 120;
pub(super) const MAX_VIEW_LOG_LINE_CHARS: usize = 512;
pub(super) const MAX_OVERRIDE_LOG_LINES: usize = 30;
pub(super) const MAX_OVERRIDE_LOG_CHARS: usize = 2000;

pub(super) const WHITELISTED_GENERAL_KEYS: &[&str] = &[
    "mode",
    "mixed-port",
    "port",
    "socks-port",
    "redir-port",
    "tproxy-port",
    "ipv6",
    "allow-lan",
    "log-level",
    "unified-delay",
    "tcp-concurrent",
    "find-process-mode",
    "geodata-mode",
    "geodata-loader",
    "geo-auto-update",
    "keep-alive-interval",
    "global-client-fingerprint",
];

pub(super) const SENSITIVE_KEY_TOKENS: &[&str] = &[
    "secret",
    "token",
    "pass",
    "pwd",
    "auth",
    "cookie",
    "key",
    "uuid",
    "credential",
    "bearer",
    "signature",
    "psk",
];

#[derive(Debug, Clone, Default, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub(crate) struct AiDiagnosticRedactionStats {
    pub(crate) redacted_proxies: usize,
    pub(crate) redacted_urls: usize,
    pub(crate) redacted_secrets: usize,
    pub(crate) redacted_paths: usize,
    pub(crate) bytes: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct AiDiagnosticBundleResult {
    pub(crate) markdown: String,
    pub(crate) stats: AiDiagnosticRedactionStats,
}

#[derive(Debug, Clone, Default)]
pub(crate) struct AiDiagnosticEnvSnapshot {
    pub(crate) app_version: String,
    pub(crate) os: String,
    pub(crate) arch: String,
    pub(crate) core_name: String,
    pub(crate) service_managed: bool,
    pub(crate) sysproxy_enabled: bool,
    pub(crate) tun_enabled: bool,
    pub(crate) control_dns: bool,
    pub(crate) control_sniff: bool,
    pub(crate) auto_set_dns_mode: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct AiDiagnosticGroupStatus {
    pub(crate) name: String,
    pub(crate) group_type: String,
    pub(crate) now: String,
    pub(crate) fixed: Option<String>,
    pub(crate) delay_ms: Option<i64>,
}

#[derive(Debug, Clone)]
pub(crate) struct AiDiagnosticOverrideLog {
    pub(crate) id: String,
    pub(crate) name: String,
    pub(crate) ext: String,
    pub(crate) log_tail: String,
}

#[derive(Debug, Clone, Default)]
pub(crate) struct AiDiagnosticInputs {
    pub(crate) env: AiDiagnosticEnvSnapshot,
    pub(crate) profiles: ProfileConfigData,
    pub(crate) overrides: OverrideConfigData,
    pub(crate) quick_rules: QuickRulesConfigData,
    pub(crate) merge_report: Option<ProfileMergeReport>,
    pub(crate) merge_error: Option<String>,
    pub(crate) runtime_groups: Vec<AiDiagnosticGroupStatus>,
    pub(crate) runtime_config: Option<Value>,
    pub(crate) runtime_error: Option<String>,
    pub(crate) override_logs: Vec<AiDiagnosticOverrideLog>,
    pub(crate) core_log_tail: Vec<String>,
    pub(crate) core_log_alerts: Vec<String>,
    pub(crate) view_logs: Vec<String>,
}
