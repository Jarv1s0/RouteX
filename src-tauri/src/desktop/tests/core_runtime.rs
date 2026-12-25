use super::*;

#[test]
fn mihomo_groups_expand_nested_group_children() {
    let proxies = json!({
        "proxies": {
            "ALL": {
                "name": "ALL",
                "type": "Selector",
                "now": "HK",
                "all": ["HK"],
                "history": [],
                "extra": {}
            },
            "HK": {
                "name": "HK",
                "type": "Selector",
                "now": "HK 01",
                "all": ["HK 01", "HK 02"],
                "history": [],
                "extra": {}
            },
            "HK 01": {
                "name": "HK 01",
                "type": "Shadowsocks",
                "history": [{ "time": "2026-05-12T07:00:00.000Z", "delay": 120 }]
            },
            "HK 02": {
                "name": "HK 02",
                "type": "Shadowsocks",
                "history": [{ "time": "2026-05-12T07:00:00.000Z", "delay": 180 }]
            }
        }
    });
    let runtime = json!({
        "mode": "rule",
        "proxy-groups": [
            { "name": "ALL", "type": "Selector", "proxies": ["HK"], "url": "http://all.test/generate_204" },
            { "name": "HK", "type": "Selector", "proxies": ["HK 01", "HK 02"], "url": "http://hk.test/generate_204", "icon": "hk-icon" }
        ]
    });

    let groups = build_mihomo_groups_value(&proxies, &runtime);
    let all_group = groups
        .as_array()
        .and_then(|items| {
            items
                .iter()
                .find(|group| group.get("name").and_then(Value::as_str) == Some("ALL"))
        })
        .expect("ALL group should exist");
    let hk_group = all_group
        .get("all")
        .and_then(Value::as_array)
        .and_then(|items| items.first())
        .expect("ALL should contain HK group");

    assert_eq!(hk_group.get("name").and_then(Value::as_str), Some("HK"));
    assert_eq!(
        hk_group.get("testUrl").and_then(Value::as_str),
        Some("http://hk.test/generate_204")
    );
    assert_eq!(
        hk_group.get("icon").and_then(Value::as_str),
        Some("hk-icon")
    );

    let nested_names = hk_group
        .get("all")
        .and_then(Value::as_array)
        .expect("HK children should be expanded")
        .iter()
        .filter_map(value_name)
        .collect::<Vec<_>>();

    assert_eq!(nested_names, vec!["HK 01".to_string(), "HK 02".to_string()]);
}

#[test]
fn mihomo_groups_expand_provider_children_from_providers_api() {
    let proxies = json!({
        "proxies": {
            "Proxy": {
                "name": "Proxy",
                "type": "Selector",
                "now": "Provider 01",
                "all": ["Provider 01", "Provider 02"],
                "history": [],
                "extra": {}
            }
        }
    });
    let proxy_providers = json!({
        "providers": {
            "subscription": {
                "name": "subscription",
                "type": "Proxy",
                "vehicleType": "HTTP",
                "proxies": [
                    {
                        "name": "Provider 01",
                        "type": "Shadowsocks",
                        "history": [{ "time": "2026-07-08T00:00:00.000Z", "delay": 80 }]
                    },
                    {
                        "name": "Provider 02",
                        "type": "Vmess",
                        "history": [{ "time": "2026-07-08T00:00:00.000Z", "delay": 120 }]
                    }
                ]
            }
        }
    });
    let runtime = json!({
        "mode": "rule",
        "proxy-groups": [
            { "name": "Proxy", "type": "Selector", "use": ["subscription"] }
        ],
        "proxy-providers": {
            "subscription": { "type": "http", "url": "https://example.com/sub.yaml" }
        }
    });

    let groups =
        build_mihomo_groups_value_with_providers(&proxies, Some(&proxy_providers), &runtime);
    let provider_children = groups
        .as_array()
        .and_then(|items| items.first())
        .and_then(|group| group.get("all"))
        .and_then(Value::as_array)
        .expect("provider children should be expanded from /providers/proxies");
    let names = provider_children
        .iter()
        .filter_map(value_name)
        .collect::<Vec<_>>();

    assert_eq!(
        names,
        vec!["Provider 01".to_string(), "Provider 02".to_string()]
    );
}

#[test]
fn mihomo_asset_matching_supports_v11931_release_names() {
    let prefixes = [
        "mihomo-windows-amd64-compatible",
        "mihomo-windows-amd64-v1",
        "mihomo-windows-amd64",
    ];

    assert!(mihomo_asset_matches(
        "mihomo-windows-amd64-compatible-v1.19.31.zip",
        "v1.19.31",
        false,
        ".zip",
        &prefixes,
    ));
    assert!(mihomo_asset_matches(
        "mihomo-windows-amd64-v1-go125-v1.19.31.zip",
        "v1.19.31",
        false,
        ".zip",
        &prefixes,
    ));
    assert!(!mihomo_asset_matches(
        "mihomo-windows-amd64-compatible-v1.19.31.gz",
        "v1.19.31",
        false,
        ".zip",
        &prefixes,
    ));

    let fallback = fallback_mihomo_asset("v1.19.31", "v1.19.31", &prefixes, ".zip");
    assert_eq!(
        fallback.name,
        "mihomo-windows-amd64-compatible-v1.19.31.zip"
    );
}

#[test]
fn runtime_profile_check_cache_tracks_core_and_config_changes() {
    let root = migration_test_dir("core-check-cache");
    fs::create_dir_all(&root).unwrap();
    let stable = root.join("mihomo.exe");
    let alpha = root.join("mihomo-alpha.exe");
    fs::write(&stable, b"stable").unwrap();
    fs::write(&alpha, b"alpha").unwrap();
    let config = "tun:\n  stack: mips\n";
    let stable_key = runtime_profile_check_cache_key(&stable, config).unwrap();
    assert_eq!(
        stable_key,
        runtime_profile_check_cache_key(&stable, config).unwrap()
    );
    // Identical YAML must be checked again with a different core.
    assert_ne!(
        stable_key,
        runtime_profile_check_cache_key(&alpha, config).unwrap()
    );
    assert_ne!(
        stable_key,
        runtime_profile_check_cache_key(&stable, "mode: direct").unwrap()
    );
    // Replacing the executable at the same path must invalidate its result too.
    fs::write(&stable, b"updated stable").unwrap();
    assert_ne!(
        stable_key,
        runtime_profile_check_cache_key(&stable, config).unwrap()
    );
    fs::remove_file(&alpha).unwrap();
    assert!(runtime_profile_check_cache_key(&alpha, config).is_err());
    fs::remove_dir_all(root).unwrap();
}

#[test]
fn failed_runtime_candidate_preserves_config_and_removes_temporary_file() {
    let root = migration_test_dir("runtime-candidate");
    fs::create_dir_all(&root).unwrap();
    let config_path = root.join("config.yaml");
    fs::write(&config_path, "mode: rule").unwrap();
    let error = validate_runtime_candidate(&root, "proxies: [", |candidate| {
        assert_ne!(candidate, config_path);
        assert_eq!(fs::read_to_string(&config_path).unwrap(), "mode: rule");
        parse_profile_yaml_value(&fs::read_to_string(candidate).unwrap()).map(|_| ())
    })
    .expect_err("invalid candidate must fail before replacing the runtime file");
    assert!(!error.is_empty());
    assert_eq!(fs::read_to_string(&config_path).unwrap(), "mode: rule");
    assert_eq!(fs::read_dir(&root).unwrap().count(), 1);
    validate_runtime_candidate(&root, "mode: global", |candidate| {
        parse_profile_yaml_value(&fs::read_to_string(candidate).unwrap()).map(|_| ())
    })
    .unwrap();
    assert_eq!(fs::read_to_string(&config_path).unwrap(), "mode: rule");
    assert_eq!(fs::read_dir(&root).unwrap().count(), 1);
    fs::remove_dir_all(&root).unwrap();
}

#[test]
fn invalid_core_archives_preserve_existing_binary_and_cleanup_temporary_files() {
    let root = tempfile::tempdir().unwrap();
    let target = root.path().join("mihomo.exe");
    fs::write(&target, b"old core").unwrap();
    assert!(write_mihomo_zip_entry(b"invalid zip".to_vec(), &target).is_err());
    let empty = test_backup_archive(&[("mihomo.exe", "")]);
    assert!(write_mihomo_zip_entry(empty, &target).is_err());
    assert_eq!(fs::read(&target).unwrap(), b"old core");
    assert_eq!(fs::read_dir(root.path()).unwrap().count(), 1);
    let valid = test_backup_archive(&[("mihomo.exe", "new core")]);
    write_mihomo_zip_entry(valid, &target).unwrap();
    assert_eq!(fs::read(&target).unwrap(), b"new core");
}

#[test]
fn proxy_env_command_quotes_special_bypass_characters() {
    let bash = format_proxy_env_command("bash", "http://127.0.0.1:7890", "localhost,<local>,a'b")
        .unwrap();
    assert_eq!(
        bash,
        "export https_proxy='http://127.0.0.1:7890' http_proxy='http://127.0.0.1:7890' all_proxy='http://127.0.0.1:7890' no_proxy='localhost,<local>,a'\"'\"'b'"
    );

    let ps = format_proxy_env_command("powershell", "http://127.0.0.1:7890", "localhost,$x\"y")
        .unwrap();
    assert!(ps.contains("$env:no_proxy=\"localhost,`$x`\"y\""));

    let nu = format_proxy_env_command("nushell", "http://127.0.0.1:7890", "localhost,\"x\"")
        .unwrap();
    assert!(nu.contains("no_proxy:\"localhost,\\\"x\\\"\""));

    let cmd = format_proxy_env_command("cmd", "http://127.0.0.1:7890", "localhost,<local>").unwrap();
    assert!(cmd.contains("set \"no_proxy=localhost,<local>\""));
    let cmd_ampersand =
        format_proxy_env_command("cmd", "http://127.0.0.1:7890", "localhost&remote").unwrap();
    assert!(cmd_ampersand.contains("set \"no_proxy=localhost&remote\""));
    for unsupported in [
        "localhost\" & whoami & rem \"",
        "%PATH%",
        "!COMSPEC!",
        "caret^value",
        "line\r\nwhoami",
    ] {
        assert!(
            format_proxy_env_command("cmd", "http://127.0.0.1:7890", unsupported).is_err(),
            "CMD must reject unsafe value {unsupported:?}"
        );
    }
    assert!(format_proxy_env_command(
        "cmd",
        r#"http://proxy" & whoami & rem ""#,
        "localhost"
    )
    .is_err());

    assert!(format_proxy_env_command("fish", "http://127.0.0.1:7890", "localhost").is_err());
}

#[test]
fn update_channels_are_independent_and_legacy_beta_migrates_to_autobuild() {
    assert_eq!(normalize_update_channel("stable"), "stable");
    assert_eq!(normalize_update_channel("autobuild"), "autobuild");
    assert_eq!(normalize_update_channel("beta"), "autobuild");
    assert_eq!(normalize_update_channel("unexpected"), "stable");

    assert!(default_update_manifest_url("stable").contains("releases/latest/download"));
    assert!(default_update_manifest_url("autobuild")
        .contains("releases/download/autobuild-main/latest.json"));
}

#[test]
fn shared_json_defaults_ssot_matches_aligned_backend_fallbacks() {
    assert_eq!(min_connection_interval_ms(), 500);
    assert!(default_auto_close_connection());
    assert_eq!(default_auto_set_dns_mode(), "exec");
    assert_eq!(
        default_delay_test_url(),
        "http://cp.cloudflare.com/generate_204"
    );
    assert_eq!(delay_test_timeout_limits(), (5000, 1000, 15000));
    assert_eq!(normalize_delay_test_timeout(None), 5000);
    assert_eq!(normalize_delay_test_timeout(Some(200)), 1000);
    assert_eq!(normalize_delay_test_timeout(Some(30000)), 15000);
    assert_eq!(default_mixed_port(), 7890);
    assert!(default_pac_script().contains("%mixed-port%"));

    let bypass = default_sysproxy_bypass();
    assert!(!bypass.is_empty());

    let app_defaults = default_app_config_json();
    assert_eq!(
        app_defaults.get("connectionInterval").and_then(Value::as_u64),
        Some(500)
    );
    assert_eq!(
        app_defaults
            .get("autoCloseConnection")
            .and_then(Value::as_bool),
        Some(true)
    );
}
