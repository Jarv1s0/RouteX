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
        runtime_groups: Vec::new(),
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
        core_log_alerts: Vec::new(),
        view_logs: Vec::new(),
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

#[test]
fn ai_diagnostic_bundle_splits_recent_mixed_and_alert_core_logs() {
    let mut raw_lines = Vec::new();
    for idx in 0..40 {
        raw_lines.push(format!("WARN [Rule] alert-{idx} https://sub.example/path?token=sec{idx}"));
    }
    for idx in 0..85 {
        raw_lines.push(format!("INFO [TCP] match-{idx} --> Proxy"));
    }

    let (recent, alerts) = split_core_log_tail(raw_lines);
    assert_eq!(recent.len(), 80);
    assert_eq!(recent.first().map(String::as_str), Some("INFO [TCP] match-5 --> Proxy"));
    assert_eq!(recent.last().map(String::as_str), Some("INFO [TCP] match-84 --> Proxy"));

    assert_eq!(alerts.len(), 30);
    assert!(alerts.first().unwrap().contains("alert-10"));
    assert!(alerts.last().unwrap().contains("alert-39"));
    assert!(alerts.iter().all(|line| !line.contains("INFO")));

    let inputs = AiDiagnosticInputs {
        core_log_tail: recent,
        core_log_alerts: alerts,
        ..AiDiagnosticInputs::default()
    };
    let result = render_ai_diagnostic_bundle(&inputs);
    assert!(result.markdown.contains("内核告警与错误日志 (最近 30 条已脱敏)"));
    assert!(result.markdown.contains("内核最近日志 (最近 80 条，含 INFO，已脱敏)"));
    assert!(result.markdown.contains("alert-39"));
    assert!(result.markdown.contains("match-84"));
    assert!(!result.markdown.contains("sec39"));
}

#[test]
fn ai_diagnostic_bundle_override_log_keeps_up_to_30_lines_and_2000_chars() {
    let many_lines = (0..40)
        .map(|idx| format!("stack line {idx}"))
        .collect::<Vec<_>>()
        .join("\n");
    let trimmed_lines = truncate_override_log(&many_lines);
    let kept: Vec<&str> = trimmed_lines.lines().collect();
    assert_eq!(kept.len(), 30);
    assert_eq!(kept.first().copied(), Some("stack line 10"));
    assert_eq!(kept.last().copied(), Some("stack line 39"));

    let medium_stack = "a".repeat(1500);
    assert_eq!(truncate_override_log(&medium_stack), medium_stack);

    let oversized = "b".repeat(2500);
    let truncated = truncate_override_log(&oversized);
    assert!(truncated.ends_with("..."));
    assert_eq!(truncated.chars().count(), 2003);
}

#[test]
fn ai_diagnostic_bundle_includes_runtime_groups_summary_and_redacted_view_logs() {
    let groups_value = json!([
        {
            "name": "Proxy",
            "type": "Selector",
            "now": "HK-01",
            "all": [
                {
                    "name": "HK-01",
                    "server": "secret.airport.example",
                    "history": [{ "delay": 48 }]
                }
            ]
        },
        {
            "name": "Auto",
            "type": "URLTest",
            "now": "JP-01",
            "fixed": "JP-01",
            "all": [
                {
                    "name": "JP-01",
                    "history": [{ "delay": 0 }]
                }
            ]
        }
    ]);
    let summary = extract_runtime_groups_summary(&groups_value);
    assert_eq!(
        summary,
        vec![
            AiDiagnosticGroupStatus {
                name: "Proxy".to_string(),
                group_type: "Selector".to_string(),
                now: "HK-01".to_string(),
                fixed: None,
                delay_ms: Some(48),
            },
            AiDiagnosticGroupStatus {
                name: "Auto".to_string(),
                group_type: "URLTest".to_string(),
                now: "JP-01".to_string(),
                fixed: Some("JP-01".to_string()),
                delay_ms: Some(0),
            },
        ]
    );

    let view_args = vec![json!({
        "viewLogs": [
            "[10:00:00] [INFO] dial https://sub.example/path?token=view_secret_123",
            "   ",
            "[10:00:01] [WARN] failed for C:\\Users\\Jarvis\\config.yaml"
        ]
    })];
    let normalized_view_logs = normalize_view_logs(&view_args);
    assert_eq!(normalized_view_logs.len(), 2);

    let inputs = AiDiagnosticInputs {
        runtime_groups: summary,
        view_logs: normalized_view_logs,
        ..AiDiagnosticInputs::default()
    };
    let result = render_ai_diagnostic_bundle(&inputs);
    assert!(result.markdown.contains("## 4. 运行时策略组状态"));
    assert!(result.markdown.contains("Proxy (Selector) -> HK-01 (48ms)"));
    assert!(result.markdown.contains("Auto (URLTest) -> JP-01 (timeout, fixed=JP-01)"));
    assert!(result.markdown.contains("日志页当前视图日志 (共 2 条已脱敏)"));
    assert!(!result.markdown.contains("secret.airport.example"));
    assert!(!result.markdown.contains("view_secret_123"));
    assert!(!result.markdown.contains("C:\\Users\\Jarvis"));
}
