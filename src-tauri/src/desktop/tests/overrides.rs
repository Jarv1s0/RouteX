use super::*;

#[test]
fn effective_overrides_follow_list_order_including_global_items() {
    let config: OverrideConfigData = serde_json::from_value(json!({"items": [
        { "id": "B", "name": "B", "type": "local", "ext": "yaml", "updated": 0 },
        { "id": "G", "name": "G", "type": "local", "ext": "js", "updated": 0, "global": true },
        { "id": "unused", "name": "unused", "type": "local", "ext": "yaml", "updated": 0 },
        { "id": "A", "name": "A", "type": "local", "ext": "js", "updated": 0 }
    ]}))
    .unwrap();
    let mut profile = remote_profile(Some(60), None, Some(true));
    profile.override_ids = Some(vec![
        "A".into(),
        "G".into(),
        "B".into(),
        "A".into(),
        "missing".into(),
    ]);
    let ids = effective_override_items(&config, Some(&profile))
        .iter()
        .map(|item| item.id.as_str())
        .collect::<Vec<_>>();
    assert_eq!(ids, vec!["B", "G", "A"]);
    assert_eq!(
        effective_override_items(&config, None)
            .iter()
            .map(|item| item.id.as_str())
            .collect::<Vec<_>>(),
        vec!["G"]
    );
    let mut profile_without_global = profile.clone();
    profile_without_global.override_ids = Some(vec!["A".into(), "B".into()]);
    assert_eq!(
        effective_profile_only_override_items(&config, Some(&profile_without_global))
            .iter()
            .map(|item| item.id.as_str())
            .collect::<Vec<_>>(),
        vec!["B", "A"]
    );
    assert!(effective_profile_only_override_items(&config, None).is_empty());
}

#[test]
fn js_override_after_merge_sees_secondary_nodes_and_attach_skips_removed_nodes() {
    let mut primary = json!({
        "proxies": [{ "name": "HK-01", "type": "ss" }],
        "proxy-groups": [{ "name": "Proxy", "type": "select", "proxies": ["HK-01"] }]
    });
    let secondary = json!({
        "proxies": [
            { "name": "Self-01", "type": "ss" },
            { "name": "Drop-Me", "type": "ss" }
        ]
    });

    let mut report = ProfileMergeReport::default();
    report.members.push(ProfileMergeMember {
        id: "A".into(),
        name: "Primary".into(),
        primary: true,
        nodes: vec!["HK-01".into()],
        ..Default::default()
    });
    report.members.push(merge_profile_nodes(
        &mut primary,
        &secondary,
        "B",
        "Secondary",
    ));

    let script = r#"
        function main(config) {
            config.proxies = (config.proxies || []).filter((p) => p.name !== "Drop-Me");
            const names = config.proxies.map((p) => p.name);
            config["proxy-groups"] = [{ name: "Proxy", type: "select", proxies: names }];
            return config;
        }
    "#;
    let mut overridden = run_override_script(script, &primary).unwrap();
    let proxies_in_group = overridden["proxy-groups"][0]["proxies"]
        .as_array()
        .unwrap()
        .iter()
        .filter_map(Value::as_str)
        .collect::<Vec<_>>();
    assert_eq!(proxies_in_group, vec!["HK-01", "Self-01"]);

    attach_merged_profile_nodes(&mut overridden, &[String::from("Proxy")], &mut report);
    let proxies_after_attach = overridden["proxy-groups"][0]["proxies"]
        .as_array()
        .unwrap()
        .iter()
        .filter_map(Value::as_str)
        .collect::<Vec<_>>();
    assert_eq!(proxies_after_attach, vec!["HK-01", "Self-01"]);
    assert_eq!(report.targets.len(), 1);
    assert_eq!(report.targets[0].added_nodes, 0);
}

#[test]
fn override_sort_detects_changes_for_secondary_active_profile() {
    let mut secondary = remote_profile(Some(60), None, Some(true));
    secondary.id = "secondary".into();
    secondary.override_ids = Some(vec!["B".into(), "A".into()]);
    let mut primary = secondary.clone();
    primary.id = "primary".into();
    primary.override_ids = None;
    let profiles = ProfileConfigData {
        merge_targets: HashMap::new(),
        current: Some("primary".into()),
        actives: Some(vec!["primary".into(), "secondary".into()]),
        items: vec![primary, secondary],
    };
    let previous: OverrideConfigData = serde_json::from_value(json!({"items": [
        { "id": "A", "name": "A", "type": "local", "ext": "yaml", "updated": 0 },
        { "id": "B", "name": "B", "type": "local", "ext": "js", "updated": 0 },
        { "id": "unused", "name": "unused", "type": "local", "ext": "yaml", "updated": 0 }
    ]}))
    .unwrap();
    let mut next = previous.clone();
    next.items.swap(0, 1);
    assert!(override_config_runtime_changed(&profiles, &previous, &next));
    let mut unused_reorder = previous.clone();
    unused_reorder.items.rotate_right(1);
    assert!(!override_config_runtime_changed(
        &profiles,
        &previous,
        &unused_reorder
    ));
    let globals_only = ProfileConfigData::default();
    next.items[0].global = Some(true);
    assert!(override_config_runtime_changed(
        &globals_only,
        &previous,
        &next
    ));
}

#[test]
fn run_override_script_returns_modified_profile() {
    let profile = json!({
        "mode": "rule",
        "proxies": [
            { "name": "Node A" }
        ]
    });
    let script = r#"
function main(config) {
  config.mode = "global";
  config["proxy-groups"] = [{ name: "Auto", proxies: config.proxies.map((proxy) => proxy.name) }];
  return config;
}
"#;

    let result = run_override_script(script, &profile).expect("script should run");

    assert_eq!(result.get("mode").and_then(Value::as_str), Some("global"));
    assert_eq!(
        result
            .get("proxy-groups")
            .and_then(Value::as_array)
            .and_then(|groups| groups.first())
            .and_then(|group| group.get("name"))
            .and_then(Value::as_str),
        Some("Auto")
    );
}

#[test]
fn run_override_script_requires_main_to_return_object() {
    let profile = json!({ "mode": "rule" });
    let script = r#"
function main(config) {
  return "invalid";
}
"#;

    let error = run_override_script(script, &profile).expect_err("script should fail");

    assert!(error.contains("必须返回对象"), "unexpected error: {error}");
}

#[test]
fn run_override_script_rejects_unbounded_loop() {
    let profile = json!({ "mode": "rule" });
    let script = r#"
function main(config) {
  while (true) {}
  return config;
}
"#;

    let error = run_override_script(script, &profile).expect_err("script should fail");

    assert!(
        error.contains("Maximum loop iteration limit") || error.contains("执行失败"),
        "unexpected error: {error}"
    );
}

#[test]
fn stale_profile_runtime_config_cache_write_is_ignored() {
    invalidate_profile_runtime_config_cache();
    let stale_revision = current_profile_runtime_config_revision();
    let stale_value = json!({ "mode": "rule" });
    let fresh_value = json!({ "mode": "global" });

    invalidate_profile_runtime_config_cache();
    let fresh_revision = current_profile_runtime_config_revision();
    write_cached_profile_runtime_config(
        fresh_revision,
        &fresh_value,
        &ProfileMergeReport::default(),
    );
    write_cached_profile_runtime_config(
        stale_revision,
        &stale_value,
        &ProfileMergeReport::default(),
    );

    let cached = read_cached_profile_runtime_config(fresh_revision)
        .expect("fresh cache entry should remain available");
    assert_eq!(cached.0.get("mode").and_then(Value::as_str), Some("global"));
    assert!(read_cached_profile_runtime_config(stale_revision).is_none());
}

#[test]
fn only_changed_runtime_preferences_invalidate_profile_cache() {
    assert!(!app_config_changes_runtime(
        &json!({}),
        &json!({"appTheme":"dark", "controlDns":true})
    ));
    assert!(!app_config_changes_runtime(
        &json!({"controlDns":false}),
        &json!({"controlDns":false, "siderWidth":300})
    ));
    assert!(app_config_changes_runtime(
        &json!({}),
        &json!({"controlDns":false})
    ));
    assert!(app_config_changes_runtime(
        &json!({"controlSniff":false}),
        &json!({"controlSniff":true})
    ));
}
