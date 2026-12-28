use super::*;
use crate::desktop::foundation::reorder_quick_rules_in_place;

#[test]
fn profile_config_normalization_repairs_current_and_dedupes_actives() {
    let config = ProfileConfigData {
        merge_targets: HashMap::new(),
        current: Some("missing".to_string()),
        actives: Some(vec![
            "beta".to_string(),
            "beta".to_string(),
            "missing".to_string(),
            "alpha".to_string(),
        ]),
        items: vec![
            ProfileItemData {
                id: "alpha".to_string(),
                item_type: "local".to_string(),
                name: "Alpha".to_string(),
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
            },
            ProfileItemData {
                id: "beta".to_string(),
                item_type: "local".to_string(),
                name: "Beta".to_string(),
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
            },
        ],
    };

    let normalized = normalize_profile_config(config);

    assert_eq!(normalized.current.as_deref(), Some("beta"));
    assert_eq!(
        normalized.actives,
        Some(vec!["beta".to_string(), "alpha".to_string()])
    );
}

#[test]
fn profile_auto_update_delay_uses_saved_update_time() {
    let item = remote_profile(Some(60), Some(1_000), Some(true));
    assert_eq!(profile_update_delay_ms(&item, 1_000, None), Some(3_600_000));
    assert_eq!(profile_update_delay_ms(&item, 3_601_000, None), Some(0));
}

#[test]
fn profile_auto_update_delay_throttles_failed_attempts() {
    let item = remote_profile(Some(60), Some(1_000), Some(true));
    assert_eq!(
        profile_update_delay_ms(&item, 3_601_000, Some(3_600_000)),
        Some(3_599_000)
    );
}

#[test]
fn profile_auto_update_ignores_disabled_or_local_profiles() {
    let mut disabled = remote_profile(Some(60), Some(1_000), Some(false));
    assert_eq!(profile_update_delay_ms(&disabled, 3_601_000, None), None);

    disabled.auto_update = Some(true);
    disabled.item_type = "local".to_string();
    assert_eq!(profile_update_delay_ms(&disabled, 3_601_000, None), None);
}

#[test]
fn profile_auto_update_discards_download_when_settings_change() {
    let item = remote_profile(Some(60), Some(1_000), Some(true));
    let signature = serde_json::to_string(&item).unwrap();
    assert!(profile_matches_update_attempt(&item, &signature));

    let mut edited = item;
    edited.url = Some("https://example.com/edited.yaml".to_string());
    assert!(!profile_matches_update_attempt(&edited, &signature));
}

#[test]
fn newly_imported_remote_profile_gets_default_update_interval() {
    let item = build_profile_item(
        ProfileItemInput {
            item_type: Some("remote".to_string()),
            auto_update: Some(true),
            ..Default::default()
        },
        None,
        true,
    );
    assert_eq!(item.interval, Some(1440));
    assert!(is_profile_auto_update_enabled(&item));
    let legacy = remote_profile(None, Some(1000), Some(true));
    assert_eq!(
        profile_update_delay_ms(&legacy, 1000, None),
        Some(86_400_000)
    );
    let disabled = remote_profile(Some(0), Some(1000), Some(true));
    assert!(!is_profile_auto_update_enabled(&disabled));
}

#[test]
fn deleting_primary_prefers_remaining_merged_profile() {
    let mut config: ProfileConfigData = serde_json::from_value(json!({
        "current": "A", "actives": ["A", "B"],
        "items": [
            { "id": "C", "name": "C", "type": "local" },
            { "id": "A", "name": "A", "type": "local" },
            { "id": "B", "name": "B", "type": "local" }
        ]
    }))
    .unwrap();
    assert!(remove_profile_from_config(&mut config, "A"));
    assert_eq!(config.current.as_deref(), Some("B"));
    assert_eq!(active_profile_ids(&config), vec!["B"]);
    assert!(remove_profile_from_config(&mut config, "B"));
    assert_eq!(config.current.as_deref(), Some("C"));
    assert_eq!(active_profile_ids(&config), vec!["C"]);
}

#[test]
fn deleting_secondary_or_inactive_preserves_primary_and_active_set() {
    let mut config: ProfileConfigData = serde_json::from_value(json!({
        "current": "A", "actives": ["A", "B"],
        "items": [
            { "id": "C", "name": "C", "type": "local" },
            { "id": "A", "name": "A", "type": "local" },
            { "id": "B", "name": "B", "type": "local" }
        ]
    }))
    .unwrap();
    assert!(!remove_profile_from_config(&mut config, "C"));
    assert_eq!(active_profile_ids(&config), vec!["A", "B"]);
    assert!(remove_profile_from_config(&mut config, "B"));
    assert_eq!(config.current.as_deref(), Some("A"));
    assert_eq!(active_profile_ids(&config), vec!["A"]);
}

#[test]
fn quick_rules_normalization_drops_invalid_rules_and_forces_version() {
    let valid_rule = QuickRule {
        id: "rule-1".to_string(),
        rule_type: "DOMAIN-SUFFIX".to_string(),
        value: "example.com".to_string(),
        target: "DIRECT".to_string(),
        no_resolve: Some(false),
        enabled: true,
        source: "external".to_string(),
        created_at: 1,
        updated_at: 2,
    };
    let invalid_rule = QuickRule {
        id: "rule-2".to_string(),
        rule_type: String::new(),
        value: "invalid.example".to_string(),
        target: "DIRECT".to_string(),
        no_resolve: None,
        enabled: true,
        source: "manual".to_string(),
        created_at: 1,
        updated_at: 2,
    };
    let mut profiles = HashMap::new();
    profiles.insert(
        "profile-a".to_string(),
        QuickRuleProfileConfig {
            enabled: true,
            rules: vec![valid_rule, invalid_rule],
        },
    );

    let normalized = normalize_quick_rules_config(QuickRulesConfigData {
        version: 9,
        migrated_profile_quick_rules_to_global: false,
        profiles,
    });
    let rules = &normalized.profiles["profile-a"].rules;

    assert_eq!(normalized.version, 1);
    assert_eq!(rules.len(), 1);
    assert_eq!(rules[0].id, "rule-1");
    assert_eq!(rules[0].source, "manual");
}

#[test]
fn quick_rules_reorder_preserves_unspecified_rules_and_ignores_unknown_ids() {
    let make_rule = |id: &str| QuickRule {
        id: id.to_string(),
        rule_type: "DOMAIN-SUFFIX".to_string(),
        value: format!("{id}.example.com"),
        target: "Proxy".to_string(),
        no_resolve: Some(false),
        enabled: true,
        source: "manual".to_string(),
        created_at: 1,
        updated_at: 1,
    };
    let mut rules = vec![make_rule("a"), make_rule("b"), make_rule("c")];

    assert!(!reorder_quick_rules_in_place(
        &mut rules,
        &["a".to_string(), "b".to_string(), "c".to_string()]
    ));

    assert!(reorder_quick_rules_in_place(
        &mut rules,
        &[
            "c".to_string(),
            "missing".to_string(),
            "a".to_string(),
            "c".to_string()
        ]
    ));
    let ids: Vec<&str> = rules.iter().map(|rule| rule.id.as_str()).collect();
    assert_eq!(ids, vec!["c", "a", "b"]);
}

#[test]
fn default_remote_profile_name_ignores_generic_subscribe_path() {
    assert_eq!(
        default_remote_profile_name(Some("https://example.com/api/Subscribe?token=abc")),
        "Subscribe"
    );
    assert_eq!(
        default_remote_profile_name(Some("https://example.com/subscription.yaml")),
        "Subscribe"
    );
    assert_eq!(
        default_remote_profile_name(Some("https://example.com/MyAirport.yaml")),
        "MyAirport.yaml"
    );
    assert_eq!(default_remote_profile_name(None), "Subscribe");
}

#[test]
fn failed_profile_update_restores_files_metadata_and_rollback_but_keeps_log() {
    let root = migration_test_dir("profile-transaction");
    let profiles = root.join(PROFILE_DIR_NAME);
    let overrides = root.join(OVERRIDE_DIR_NAME);
    fs::create_dir_all(&profiles).unwrap();
    fs::create_dir_all(&overrides).unwrap();
    let original = [
        (
            root.join(PROFILE_CONFIG_FILE),
            "{\"current\":\"A\",\"items\":[]}",
        ),
        (root.join(OVERRIDE_CONFIG_FILE), "{\"items\":[]}"),
        (profiles.join("A.yaml"), "mode: rule"),
        (overrides.join("B.js"), "function main(c) { return c; }"),
        (overrides.join("B.js.rollback"), "previous rollback"),
    ];
    for (path, content) in &original {
        fs::write(path, content).unwrap();
    }
    let snapshot = ProfileStorageSnapshot::capture(&root).unwrap();
    fs::write(&original[0].0, "new metadata").unwrap();
    fs::remove_file(&original[2].0).unwrap();
    fs::write(
        &original[3].0,
        "function main(c) { throw new Error('bad update'); }",
    )
    .unwrap();
    fs::write(&original[4].0, "new rollback").unwrap();
    fs::write(profiles.join("new.yaml"), "mode: global").unwrap();
    fs::write(overrides.join("B.log"), "bad update").unwrap();
    run_override_script(&fs::read_to_string(&original[3].0).unwrap(), &json!({}))
        .expect_err("the downloaded script should fail");
    snapshot.restore().unwrap();
    snapshot.restore().unwrap();
    for (path, content) in original {
        assert_eq!(fs::read_to_string(path).unwrap(), content);
    }
    assert!(!profiles.join("new.yaml").exists());
    assert_eq!(
        fs::read_to_string(overrides.join("B.log")).unwrap(),
        "bad update"
    );
    fs::remove_dir_all(&root).unwrap();
}

#[test]
fn failed_first_import_restores_absent_config_files() {
    let root = migration_test_dir("first-profile-transaction");
    fs::create_dir_all(&root).unwrap();
    let snapshot = ProfileStorageSnapshot::capture(&root).unwrap();
    fs::create_dir_all(root.join(PROFILE_DIR_NAME)).unwrap();
    fs::write(root.join(PROFILE_CONFIG_FILE), "{}").unwrap();
    fs::write(root.join(PROFILE_DIR_NAME).join("new.yaml"), "proxies: [").unwrap();
    snapshot.restore().unwrap();
    assert!(!root.join(PROFILE_CONFIG_FILE).exists());
    assert!(!root.join(PROFILE_DIR_NAME).join("new.yaml").exists());
    fs::remove_dir_all(&root).unwrap();
}

#[test]
fn profile_snapshot_restores_quick_rules_and_chains_configs() {
    let root = tempfile::tempdir().unwrap();
    fs::write(root.path().join(APP_CONFIG_FILE), b"{}").unwrap();
    fs::write(
        root.path().join(QUICK_RULES_CONFIG_FILE),
        b"{\"version\":1,\"profiles\":{\"__global__\":{\"enabled\":true,\"rules\":[]}}}",
    )
    .unwrap();
    fs::write(root.path().join(CHAINS_CONFIG_FILE), b"{\"items\":[]}").unwrap();

    let snapshot = ProfileStorageSnapshot::capture(root.path()).unwrap();
    fs::write(
        root.path().join(QUICK_RULES_CONFIG_FILE),
        b"{\"broken\":true}",
    )
    .unwrap();
    fs::write(
        root.path().join(CHAINS_CONFIG_FILE),
        b"{\"items\":[{\"id\":\"c1\"}]}",
    )
    .unwrap();

    snapshot.restore().unwrap();
    assert_eq!(
        fs::read_to_string(root.path().join(QUICK_RULES_CONFIG_FILE)).unwrap(),
        "{\"version\":1,\"profiles\":{\"__global__\":{\"enabled\":true,\"rules\":[]}}}"
    );
    assert_eq!(
        fs::read_to_string(root.path().join(CHAINS_CONFIG_FILE)).unwrap(),
        "{\"items\":[]}"
    );

    assert!(is_profile_mutation_channel("addQuickRule"));
    assert!(is_profile_mutation_channel("updateQuickRule"));
    assert!(!is_profile_mutation_channel("setQuickRulesConfig"));
    assert!(is_profile_mutation_channel("addChainItem"));
}

#[test]
fn bounded_response_reader_enforces_size_and_utf8_limits() {
    let ok_text = read_bounded_response_text("mode: rule\n".as_bytes(), 64).unwrap();
    assert_eq!(ok_text, "mode: rule\n");

    let payload = vec![b'a'; 17];
    let oversized = read_bounded_response_text(payload.as_slice(), 16);
    assert!(oversized.is_err());

    let bad_utf8 = read_bounded_response_text(&[0xff_u8, 0xfe_u8][..], 64);
    assert!(bad_utf8.is_err());
}
