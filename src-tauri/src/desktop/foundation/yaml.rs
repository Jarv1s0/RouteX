use crate::desktop::profiles::network::MAX_REMOTE_PROFILE_BYTES;
use serde_json::Value;
use serde_saphyr::{Budget, DuplicateKeyPolicy, MergeKeyPolicy, Options};

fn yaml_parse_options() -> Options {
    let mut budget = Budget::default();
    // Clash/Mihomo 订阅常见少量锚点被上百个节点通过 `<<: *base` 复用；
    // 关闭粗粒度 alias/anchor 比例阈值，保留精确的事件、重放、深度与字节上限防御 CVE-2026-155448 类炸弹。
    budget.enforce_alias_anchor_ratio = false;

    let mut options = Options::default();
    options.budget = Some(budget);
    // 对齐原 serde_yaml -> serde_json::Value 的重复键后写覆盖语义。
    options.duplicate_keys = DuplicateKeyPolicy::LastWins;
    options.merge_keys = MergeKeyPolicy::Merge;
    options
}

pub(crate) fn parse_yaml_value(text: &str) -> Result<Value, String> {
    if text.len() as u64 > MAX_REMOTE_PROFILE_BYTES {
        return Err(format!(
            "YAML 内容超过大小限制 ({MAX_REMOTE_PROFILE_BYTES} 字节)"
        ));
    }

    serde_saphyr::from_str_with_options(text, yaml_parse_options()).map_err(|e| e.to_string())
}

pub(crate) fn format_yaml_value(value: &Value) -> Result<String, String> {
    serde_saphyr::to_string(value).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::desktop::profiles::parser::parse_profile_yaml_value;
    use serde_json::json;

    #[test]
    fn parses_clash_style_single_anchor_reused_across_many_nodes() {
        let mut yaml = String::from(
            "base: &base\n  type: vless\n  tls: true\n  udp: true\nproxies:\n",
        );
        for index in 0..150 {
            yaml.push_str(&format!(
                "  - {{ name: \"节点-{index}\", server: \"n{index}.example.com\", port: 443, <<: *base }}\n"
            ));
        }

        let value = parse_profile_yaml_value(&yaml).expect("single reused anchor should pass");
        let proxies = value["proxies"].as_array().expect("proxies array");
        assert_eq!(proxies.len(), 150);
        assert_eq!(proxies[149]["type"], "vless");
        assert_eq!(proxies[149]["name"], "节点-149");
    }

    #[test]
    fn duplicate_keys_use_last_wins() {
        let yaml = "mixed-port: 7890\nmixed-port: 7891\nmode: rule\nmode: global\n";
        let value = parse_yaml_value(yaml).expect("duplicate keys should resolve last-wins");
        assert_eq!(value["mixed-port"], 7891);
        assert_eq!(value["mode"], "global");
    }

    #[test]
    fn round_trips_special_characters_and_unicode() {
        let original = json!({
            "proxies": [{
                "name": "香港: 高速 #1 \"VIP\" 'A'",
                "server": "example.com",
                "port": 443,
                "password": "p@ss:word#with'quotes\"and\\slash"
            }]
        });

        let yaml = format_yaml_value(&original).expect("serialize yaml");
        let parsed = parse_yaml_value(&yaml).expect("parse serialized yaml");
        assert_eq!(parsed, original);
    }

    #[test]
    fn rejects_non_object_profile_yaml() {
        let err = parse_profile_yaml_value("- a\n- b\n").unwrap_err();
        assert_eq!(err, "配置内容必须是 Mihomo YAML 对象");
    }

    #[test]
    fn parses_thousand_node_profile_within_budget() {
        let mut yaml = String::from("proxies:\n");
        for index in 0..1000 {
            yaml.push_str(&format!(
                "  - name: \"HK-{index}\"\n    type: ss\n    server: \"s{index}.example.com\"\n    port: 8388\n    cipher: aes-256-gcm\n    password: \"pw-{index}\"\n"
            ));
        }

        let value = parse_profile_yaml_value(&yaml).expect("1000 nodes should parse cleanly");
        assert_eq!(value["proxies"].as_array().unwrap().len(), 1000);
    }

    #[test]
    fn rejects_flat_alias_fan_out_payload() {
        let mut yaml = String::from("seed: &seed\n");
        for index in 0..1000 {
            yaml.push_str(&format!("  - \"x{index}\"\n"));
        }
        yaml.push_str("bomb:\n");
        for _ in 0..1500 {
            yaml.push_str("  - *seed\n");
        }

        assert!(
            parse_yaml_value(&yaml).is_err(),
            "flat alias fan-out exceeding replay budget must be rejected"
        );
    }

    #[test]
    fn rejects_deeply_nested_yaml() {
        let yaml = format!("{}a: 1{}", "{a: ".repeat(100), "}".repeat(100));
        assert!(
            parse_yaml_value(&yaml).is_err(),
            "deeply nested YAML exceeding depth budget must be rejected"
        );
    }
}
