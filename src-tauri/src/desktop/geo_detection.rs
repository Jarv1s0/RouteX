use super::*;
use crate::desktop::geodata::{geo_data_file_name, GEO_DATA_KEYS};

pub(crate) fn error_mentions_geo_data(message: &str) -> bool {
    let lower_msg = message.to_lowercase();
    lower_msg.contains("geoip")
        || lower_msg.contains("geosite")
        || lower_msg.contains("geoip.dat")
        || lower_msg.contains("geosite.dat")
        || lower_msg.contains("mmdb")
        || lower_msg.contains("metadb")
        || lower_msg.contains("asn")
}

pub(crate) fn rule_kind(rule: &str) -> String {
    rule.split(',')
        .next()
        .map(str::trim)
        .unwrap_or_default()
        .to_ascii_uppercase()
}

pub(crate) fn error_has_missing_file_signal(message: &str) -> bool {
    let lower_msg = message.to_lowercase();
    [
        "no such file",
        "cannot find",
        "file not found",
        "missing",
        "does not exist",
        "file doesn't exist",
        "the system cannot find",
        "can't download",
        "can't initial asn",
        "can't initial geoip",
        "can't initial geosite",
    ]
    .iter()
    .any(|marker| lower_msg.contains(marker))
}

#[derive(Default)]
struct GeoRequirementFlags {
    needs_geoip_lookup: bool,
    needs_geosite_lookup: bool,
    needs_asn_lookup: bool,
}

impl GeoRequirementFlags {
    fn inspect_rule(&mut self, rule: &str) {
        match rule_kind(rule).as_str() {
            "GEOIP" | "SRC-GEOIP" => self.needs_geoip_lookup = true,
            "GEOSITE" => self.needs_geosite_lookup = true,
            "IP-ASN" => self.needs_asn_lookup = true,
            _ => {}
        }
    }

    fn inspect_rule_array(&mut self, value: Option<&Value>) {
        if let Some(items) = value.and_then(Value::as_array) {
            for rule in items.iter().filter_map(Value::as_str) {
                self.inspect_rule(rule);
            }
        }
    }

    fn inspect_dns_string(&mut self, value: &str) {
        let normalized = value.trim().to_ascii_lowercase();
        if normalized.starts_with("geoip:") {
            self.needs_geoip_lookup = true;
        }
        if normalized.starts_with("geosite:") {
            self.needs_geosite_lookup = true;
        }
    }

    fn inspect_dns(&mut self, runtime_config: &Value) {
        let Some(dns) = runtime_config.get("dns").and_then(Value::as_object) else {
            return;
        };

        if let Some(fallback_filter) = dns.get("fallback-filter").and_then(Value::as_object) {
            if fallback_filter.get("geoip").and_then(Value::as_bool) == Some(true) {
                self.needs_geoip_lookup = true;
            }
            if fallback_filter
                .get("geosite")
                .and_then(Value::as_array)
                .map(|items| !items.is_empty())
                .unwrap_or(false)
            {
                self.needs_geosite_lookup = true;
            }
        }

        if let Some(policy) = dns.get("nameserver-policy").and_then(Value::as_object) {
            for key in policy.keys() {
                self.inspect_dns_string(key);
            }
        }

        if let Some(filter) = dns.get("fake-ip-filter").and_then(Value::as_array) {
            for item in filter.iter().filter_map(Value::as_str) {
                self.inspect_dns_string(item);
            }
        }
    }
}

pub(crate) fn detect_required_geo_keys(runtime_config: &Value) -> Vec<&'static str> {
    let mut flags = GeoRequirementFlags::default();
    flags.inspect_rule_array(runtime_config.get("rules"));
    if let Some(providers) = runtime_config
        .get("rule-providers")
        .and_then(Value::as_object)
    {
        for provider in providers.values() {
            flags.inspect_rule_array(provider.get("payload"));
        }
    }
    flags.inspect_dns(runtime_config);

    let geodata_mode = runtime_config
        .get("geodata-mode")
        .and_then(Value::as_bool)
        .unwrap_or(false);

    let mut keys = Vec::new();
    if flags.needs_geoip_lookup && geodata_mode {
        keys.push("geoip");
    }
    if flags.needs_geosite_lookup {
        keys.push("geosite");
    }
    if flags.needs_geoip_lookup && !geodata_mode {
        keys.push("mmdb");
    }
    if flags.needs_asn_lookup {
        keys.push("asn");
    }
    keys
}

pub(crate) fn detect_missing_geo_keys_from_error(
    message: &str,
    runtime_config: &Value,
) -> Vec<&'static str> {
    let lower = message.to_ascii_lowercase();
    let geodata_mode = runtime_config
        .get("geodata-mode")
        .and_then(Value::as_bool)
        .unwrap_or(false);
    let mut matched = Vec::new();

    if lower.contains("geoip.dat") || (geodata_mode && lower.contains("geoip")) {
        matched.push("geoip");
    }
    if lower.contains("geosite.dat") || lower.contains("geosite") {
        matched.push("geosite");
    }
    if lower.contains("geoip.metadb")
        || lower.contains("country.mmdb")
        || (lower.contains("mmdb") && !lower.contains("asn.mmdb"))
        || (!geodata_mode && lower.contains("geoip"))
    {
        matched.push("mmdb");
    }
    if lower.contains("asn.mmdb") || lower.contains("geolite2-asn") || lower.contains("ip-asn") {
        matched.push("asn");
    }

    if matched.is_empty() {
        return detect_required_geo_keys(runtime_config);
    }

    GEO_DATA_KEYS
        .into_iter()
        .filter(|key| matched.contains(key))
        .collect()
}

pub(crate) fn format_missing_geo_files_list(keys: &[&str]) -> String {
    keys.iter()
        .filter_map(|key| geo_data_file_name(key).ok())
        .collect::<Vec<_>>()
        .join("、")
}

pub(crate) fn runtime_config_uses_geo_data(runtime_config: &Value) -> bool {
    !detect_required_geo_keys(runtime_config).is_empty()
}

pub(crate) fn is_missing_geo_data_error(message: &str, runtime_config: &Value) -> bool {
    runtime_config_uses_geo_data(runtime_config)
        && error_mentions_geo_data(message)
        && error_has_missing_file_signal(message)
}
