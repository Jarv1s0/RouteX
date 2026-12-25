use super::*;

#[test]
fn ai_diagnostic_bundle_collapses_proxies_and_redacts_secrets_urls_and_paths() {
    let runtime = json!({
        "mode": "rule",
        "mixed-port": 7890,
        "external-controller": "0.0.0.0:9090",
        "secret": "super-secret-controller-key",
        "dns": {
            "enable": true,
            "enhanced-mode": "fake-ip",
            "nameserver": [
                "https://doh.pub/dns-query",
                "https://dns.example.org/private-token-abc123?auth=xyz"
            ]
        },
        "proxies": [
            {
                "name": "HK-VLESS",
                "type": "vless",
                "server": "hk.secret-airport.net",
                "port": 443,
                "uuid": "11111111-2222-3333-4444-555555555555"
            },
            {
                "name": "JP-Snell",
                "type": "snell",
                "server": "jp.secret-airport.net",
                "port": 8443,
                "psk": "snell-secret-psk",
                "userkey": "snell-v6-userkey-secret"
            },
            {
                "name": "US-HY2",
                "type": "hysteria2",
                "server": "us.secret-airport.net",
                "port": 443,
                "password": "hy2-secret-password"
            }
        ],
        "proxy-providers": {
            "sub1": {
                "type": "http",
                "url": "https://sub.airport.example/api/v1/subscribe?token=secret_sub_token",
                "interval": 3600,
                "header": {
                    "Authorization": ["Bearer top_secret_bearer"]
                }
            }
        },
        "proxy-groups": [
            {
                "name": "Proxy",
                "type": "select",
                "proxies": ["HK-VLESS", "JP-Snell", "US-HY2"],
                "use": ["sub1"]
            }
        ],
        "rule-providers": {
            "reject": {
                "type": "http",
                "behavior": "domain",
                "format": "mrs",
                "url": "https://raw.githubusercontent.com/org/repo/main/reject.mrs?token=ghp_12345"
            }
        },
        "rules": [
            "DOMAIN-SUFFIX,openai.com,Proxy",
            "MATCH,Proxy"
        ]
    });

    let inputs = AiDiagnosticInputs {
        env: AiDiagnosticEnvSnapshot {
            app_version: "4.7.0".to_string(),
            os: "windows".to_string(),
            arch: "x86_64".to_string(),
            core_name: "mihomo".to_string(),
            service_managed: true,
            diff_work_dir: false,
            sysproxy_enabled: true,
            tun_enabled: false,
            control_dns: true,
            control_sniff: true,
            auto_set_dns_mode: "auto".to_string(),
        },
        profiles: ProfileConfigData {
            current: Some("p1".to_string()),
            actives: Some(vec!["p1".to_string()]),
            merge_targets: HashMap::new(),
            items: vec![ProfileItemData {
                id: "p1".to_string(),
                item_type: "remote".to_string(),
                name: "MainSub".to_string(),
                url: Some("https://airport.example/sub?token=never_leak_this".to_string()),
                fingerprint: None,
                ua: Some("secret-ua".to_string()),
                file: Some("C:\\Users\\Jarvis\\AppData\\Local\\routex\\p1.yaml".to_string()),
                verify: None,
                interval: None,
                home: Some("https://airport.example/panel".to_string()),
                updated: None,
                override_ids: Some(vec!["ovr1".to_string()]),
                use_proxy: None,
                extra: None,
                locked: None,
                auto_update: None,
            }],
        },
        overrides: OverrideConfigData::default(),
        quick_rules: QuickRulesConfigData {
            version: 1,
            migrated_profile_quick_rules_to_global: false,
            profiles: HashMap::new(),
        },
        merge_report: Some(ProfileMergeReport::default()),
        merge_error: None,
        runtime_config: Some(runtime),
        runtime_error: None,
        override_logs: vec![AiDiagnosticOverrideLog {
            id: "ovr1".to_string(),
            name: "CustomJS".to_string(),
            ext: "js".to_string(),
            log_tail: "Error at C:\\Users\\Jarvis\\routex\\ovr1.js: Bearer secret_jwt_val"
                .to_string(),
        }],
        core_log_tail: vec![
            "WARN [DNS] failed for /Users/alice/config.yaml https://sub.example/path?token=abc"
                .to_string(),
            "ERRO [Auth] password=my_plain_pwd userkey=my_snell_key".to_string(),
        ],
    };

    let result = render_ai_diagnostic_bundle(&inputs);
    let md = &result.markdown;

    // Sensitive values must never appear
    for forbidden in [
        "super-secret-controller-key",
        "11111111-2222-3333-4444-555555555555",
        "snell-secret-psk",
        "snell-v6-userkey-secret",
        "hy2-secret-password",
        "hk.secret-airport.net",
        "secret_sub_token",
        "top_secret_bearer",
        "ghp_12345",
        "never_leak_this",
        "private-token-abc123",
        "C:\\Users\\Jarvis",
        "/Users/alice",
        "secret_jwt_val",
        "my_plain_pwd",
        "my_snell_key",
    ] {
        assert!(
            !md.contains(forbidden),
            "diagnostic bundle leaked forbidden secret: {forbidden}\n{md}"
        );
    }

    // Essential diagnostic context must be preserved
    assert!(md.contains("RouteX 4.7.0"));
    assert!(md.contains("proxies-summary"));
    assert!(md.contains("total: 3"));
    assert!(md.contains("https://doh.pub/dns-query"));
    assert!(md.contains("<REDACTED_CONTROLLER_ADDR>"));
    assert!(md.contains("<HOME_DIR>"));
    assert_eq!(result.stats.redacted_proxies, 3);
    assert!(result.stats.redacted_urls >= 3);
    assert!(result.stats.redacted_secrets >= 4);
    assert!(result.stats.redacted_paths >= 2);
}

#[test]
fn ai_diagnostic_bundle_caps_large_rules_list() {
    let rules: Vec<Value> = (0..100)
        .map(|idx| Value::String(format!("DOMAIN,host-{idx}.example.com,Proxy")))
        .collect();
    let inputs = AiDiagnosticInputs {
        runtime_config: Some(json!({
            "mode": "rule",
            "rules": rules
        })),
        ..AiDiagnosticInputs::default()
    };

    let result = render_ai_diagnostic_bundle(&inputs);
    assert!(result.markdown.contains("total: 100"));
    assert!(result.markdown.contains("host-0.example.com"));
    assert!(result.markdown.contains("host-19.example.com"));
    assert!(!result.markdown.contains("host-50.example.com"));
    assert!(result.markdown.contains("host-99.example.com"));
}
