use crate::desktop::config_store::{TrafficStatsBuffer, app_config_changes_runtime, read_traffic_stats_file};
use crate::desktop::constants::{APP_CONFIG_FILE, CHAINS_CONFIG_FILE, CONTROLLED_CONFIG_FILE, DEFAULT_THEME_FILE_NAME, OVERRIDE_CONFIG_FILE, OVERRIDE_DIR_NAME, PROFILE_CONFIG_FILE, PROFILE_DIR_NAME, QUICK_RULES_CONFIG_FILE};
use crate::desktop::core_process::{runtime_profile_check_cache_key, validate_runtime_candidate};
use crate::desktop::data_migration::{cleanup_legacy_runtime_tasks, migrate_app_data_layout};
use crate::desktop::diagnostics::{build_mihomo_groups_value, build_mihomo_groups_value_with_providers, is_authorized_read_path};
use crate::desktop::dialogs::{ensure_save_path_extension, normalize_dialog_extensions, normalize_save_file_name};
use crate::desktop::foundation::{
    DEFAULT_THEME_CSS, current_profile_runtime_config_revision, current_timestamp_ms,
    default_app_config_json, default_auto_close_connection, default_auto_set_dns_mode,
    default_delay_test_url, default_mixed_port, default_pac_script, default_sysproxy_bypass,
    delay_test_timeout_limits, invalidate_profile_runtime_config_cache, min_connection_interval_ms,
    normalize_profile_config, normalize_quick_rules_config, read_cached_profile_runtime_config,
    theme_display_label, theme_sort_rank, validate_override_extension,
    write_cached_profile_runtime_config,
};
use crate::desktop::runtime_config::normalize_delay_test_timeout;
use crate::desktop::fs_utils::{CONFIG_DIRECTORY_SWAP_LOCK, atomic_write_file, canonicalize_path_with_tail, ensure_dir, read_json_file, replace_file_with_rollback, resolve_path_within_roots, validate_single_path_segment, write_json_file};
use crate::desktop::geo_detection::{detect_missing_geo_keys_from_error, detect_required_geo_keys, is_missing_geo_data_error};
use crate::desktop::geodata::{build_geo_download_candidates, compute_file_sha256_and_len, download_url_to_validated_part_with_clients, is_shared_geodata_valid, parse_content_range_header, record_manifest_entry, validate_geo_data_file};
use crate::desktop::runtime_dir::{RUNTIME_CHECK_DIR_NAME, link_or_copy_runtime_data_file_with, migrate_legacy_geodata_to_shared, migrate_legacy_runtime_check_dir, prepare_runtime_check_dir, prepare_runtime_check_dir_with_shared, runtime_check_dir_for_work_dir, sync_runtime_data_dir_with_shared};
use crate::desktop::models::{CoreState, GeoDownloadTaskState, OverrideConfigData, ProfileConfigData, ProfileItemData, ProfileItemInput, QuickRule, QuickRuleProfileConfig, QuickRulesConfigData, TrafficStatsStore};
use crate::desktop::monitors::{TrafficSampler, collect_process_memory_snapshot, traffic_delta, traffic_rate};
use crate::desktop::network_control::{apply_sysproxy_signature, should_stop_network_detection};
use crate::desktop::profiles::{ProfileMergeMember, ProfileMergeReport, ProfileStorageSnapshot, active_profile_ids, attach_merged_profile_nodes, build_profile_item, default_remote_profile_name, effective_override_items, effective_profile_only_override_items, is_profile_auto_update_enabled, is_profile_mutation_channel, merge_profile_nodes, override_config_runtime_changed, parse_profile_yaml_value, profile_matches_update_attempt, profile_update_delay_ms, read_bounded_response_text, remove_profile_from_config, rewrite_provider_path, run_override_script, value_name};
use crate::desktop::traffic_monitor::is_valid_windows_pe_file;
use crate::desktop::resources::{fallback_mihomo_asset, format_proxy_env_command, mihomo_asset_matches, write_mihomo_zip_entry};
use crate::desktop::service::client::service_command_args;
use crate::desktop::service::lifecycle::{classify_service_status_text, generate_service_auth_key, parse_service_auth_key};
use crate::desktop::service::permissions::validate_core_permission_targets;
use crate::desktop::service::startup::{WindowsUnelevatedStartupAction, choose_windows_unelevated_startup_action};
use crate::desktop::service::tasks::{build_routex_autorun_task_xml_for_paths, build_routex_run_task_xml_for_paths, task_xml_matches_current_exec};
use crate::desktop::shell::icons::embedded_app_icon_bytes;
use crate::desktop::updater::{default_update_manifest_url, normalize_update_channel};
use crate::desktop::webdav::{restore_webdav_backup_reader_to_root, restore_webdav_backup_to_root, sanitize_webdav_backup_entry};
#[cfg(target_os = "windows")]
use crate::desktop::constants::{LEGACY_WINDOWS_APP_DATA_DIR_NAME, ROUTEX_ADMIN_RELAUNCH_PARENT_ARG, TRAFFIC_STATS_FILE, WINDOWS_APP_DATA_DIR_NAME};
#[cfg(target_os = "windows")]
use crate::desktop::data_migration::migrate_windows_app_data_root;
#[cfg(target_os = "windows")]
use crate::desktop::icons::bgra_to_rgba_with_alpha_fallback;
#[cfg(target_os = "windows")]
use crate::desktop::service::startup::{admin_relaunch_args, shell_execute_parameters};
use super::*;

#[test]
fn atomic_config_write_replaces_complete_content_and_cleans_temporary_files() {
    let root = tempfile::tempdir().unwrap();
    let path = root.path().join("config.json");
    atomic_write_file(&path, b"old").unwrap();
    write_json_file(&path, &json!({"mode": "rule"})).unwrap();
    assert_eq!(
        read_json_file::<Value>(&path).unwrap(),
        Some(json!({"mode": "rule"}))
    );
    assert_eq!(fs::read_dir(root.path()).unwrap().count(), 1);
}

#[cfg(windows)]
#[test]
fn locked_config_write_preserves_original_and_removes_temporary_file() {
    use std::os::windows::fs::OpenOptionsExt;
    let root = tempfile::tempdir().unwrap();
    let path = root.path().join("config.json");
    fs::write(&path, b"original").unwrap();
    let locked = fs::OpenOptions::new()
        .read(true)
        .share_mode(0)
        .open(&path)
        .unwrap();
    assert!(atomic_write_file(&path, b"replacement").is_err());
    drop(locked);
    assert_eq!(fs::read(&path).unwrap(), b"original");
    assert_eq!(fs::read_dir(root.path()).unwrap().count(), 1);
}

#[test]
fn configuration_snapshot_restores_both_stores_without_touching_profiles() {
    let root = tempfile::tempdir().unwrap();
    fs::write(root.path().join(APP_CONFIG_FILE), b"old app").unwrap();
    fs::create_dir(root.path().join(PROFILE_DIR_NAME)).unwrap();
    let profile = root.path().join(PROFILE_DIR_NAME).join("A.yaml");
    fs::write(&profile, b"old profile").unwrap();
    let snapshot = ProfileStorageSnapshot::capture_scope(root.path(), false).unwrap();
    fs::write(root.path().join(APP_CONFIG_FILE), b"new app").unwrap();
    fs::write(root.path().join(CONTROLLED_CONFIG_FILE), b"new core").unwrap();
    fs::write(&profile, b"new profile").unwrap();
    snapshot.restore().unwrap();
    assert_eq!(
        fs::read(root.path().join(APP_CONFIG_FILE)).unwrap(),
        b"old app"
    );
    assert!(!root.path().join(CONTROLLED_CONFIG_FILE).exists());
    assert_eq!(fs::read(profile).unwrap(), b"new profile");
}

fn test_backup_archive(entries: &[(&str, &str)]) -> Vec<u8> {
    let mut writer = ZipWriter::new(Cursor::new(Vec::new()));
    for (name, content) in entries {
        writer
            .start_file(*name, SimpleFileOptions::default())
            .unwrap();
        writer.write_all(content.as_bytes()).unwrap();
    }
    writer.finish().unwrap().into_inner()
}

#[test]
fn invalid_webdav_backups_leave_the_entire_original_directory_intact() {
    let parent = tempfile::tempdir().unwrap();
    let root = parent.path().join("config");
    fs::create_dir(&root).unwrap();
    fs::write(root.join(APP_CONFIG_FILE), b"original app").unwrap();
    fs::write(root.join("keep.txt"), b"original extra").unwrap();
    let backups = [
        b"corrupt zip".to_vec(),
        test_backup_archive(&[("only.txt", "missing app")]),
        test_backup_archive(&[(APP_CONFIG_FILE, "[]")]),
        test_backup_archive(&[
            (APP_CONFIG_FILE, "{}"),
            (PROFILE_CONFIG_FILE, r#"{"items":1}"#),
        ]),
        test_backup_archive(&[
            (APP_CONFIG_FILE, "{}"),
            (OVERRIDE_CONFIG_FILE, r#"{"items":1}"#),
        ]),
        test_backup_archive(&[
            (APP_CONFIG_FILE, "{}"),
            (
                PROFILE_CONFIG_FILE,
                r#"{"items":[{"id":"missing","type":"local","name":"Missing"}]}"#,
            ),
        ]),
        test_backup_archive(&[(APP_CONFIG_FILE, "{}"), ("bad. /file", "invalid path")]),
        test_backup_archive(&[
            (APP_CONFIG_FILE, "{}"),
            (CONTROLLED_CONFIG_FILE, "bad json"),
        ]),
        test_backup_archive(&[(APP_CONFIG_FILE, "{}"), ("profiles/bad.yaml", "proxies: [")]),
        test_backup_archive(&[(APP_CONFIG_FILE, "{}"), ("../escaped.txt", "escape")]),
        test_backup_archive(&[(APP_CONFIG_FILE, "{}"), ("config:stream", "invalid")]),
    ];
    for bytes in backups {
        assert!(restore_webdav_backup_to_root(&root, &bytes).is_err());
        assert_eq!(
            fs::read(root.join(APP_CONFIG_FILE)).unwrap(),
            b"original app"
        );
        assert_eq!(fs::read(root.join("keep.txt")).unwrap(), b"original extra");
        assert_eq!(fs::read_dir(parent.path()).unwrap().count(), 1);
    }
}

#[test]
fn valid_webdav_backup_replaces_directory_after_validation_and_removes_secrets() {
    let parent = tempfile::tempdir().unwrap();
    let root = parent.path().join("config");
    fs::create_dir(&root).unwrap();
    fs::write(root.join("old.txt"), b"old").unwrap();
    let bytes = test_backup_archive(&[
        (
            APP_CONFIG_FILE,
            r#"{"language":"zh-CN","webdavPassword":"secret","serviceAuthKey":"secret","corePermissionMode":"service"}"#,
        ),
        (CONTROLLED_CONFIG_FILE, r#"{"ipv6":true}"#),
        ("profiles/A.yaml", "mode: rule"),
    ]);
    restore_webdav_backup_to_root(&root, &bytes).unwrap();
    assert!(!root.join("old.txt").exists());
    assert_eq!(
        read_json_file::<Value>(&root.join(APP_CONFIG_FILE)).unwrap(),
        Some(json!({"language":"zh-CN"}))
    );
    assert_eq!(
        fs::read_to_string(root.join("profiles/A.yaml")).unwrap(),
        "mode: rule"
    );
    assert_eq!(fs::read_dir(parent.path()).unwrap().count(), 1);
}

#[test]
fn directory_swap_blocks_background_root_creation_until_replacement_is_ready() {
    let parent = tempfile::tempdir().unwrap();
    let root = parent.path().join("config");
    let staging = parent.path().join("staging");
    let backup = parent.path().join("backup");
    fs::create_dir(&root).unwrap();
    fs::create_dir(&staging).unwrap();
    fs::write(staging.join(APP_CONFIG_FILE), b"{\"ready\":true}").unwrap();
    let guard = CONFIG_DIRECTORY_SWAP_LOCK.write().unwrap();
    fs::rename(&root, &backup).unwrap();
    let (started_tx, started_rx) = std::sync::mpsc::channel();
    let (finished_tx, finished_rx) = std::sync::mpsc::channel();
    let reader_root = root.clone();
    let reader = std::thread::spawn(move || {
        started_tx.send(()).unwrap();
        ensure_dir(reader_root).unwrap();
        finished_tx.send(()).unwrap();
    });
    started_rx.recv().unwrap();
    assert!(finished_rx.recv_timeout(Duration::from_millis(30)).is_err());
    assert!(!root.exists());
    fs::rename(staging, &root).unwrap();
    drop(guard);
    finished_rx.recv_timeout(Duration::from_secs(2)).unwrap();
    reader.join().unwrap();
    assert_eq!(
        read_json_file::<Value>(&root.join(APP_CONFIG_FILE)).unwrap(),
        Some(json!({"ready":true}))
    );
}
use std::collections::HashSet;
use std::path::Path;

const RUST_IPC_HANDLER_SOURCES: [&str; 9] = [
    include_str!("ipc/config/app.rs"),
    include_str!("ipc/config/chains.rs"),
    include_str!("ipc/config/profiles.rs"),
    include_str!("ipc/config/overrides.rs"),
    include_str!("ipc/config/quick_rules.rs"),
    include_str!("ipc/mihomo.rs"),
    include_str!("ipc/network.rs"),
    include_str!("ipc/shell.rs"),
    include_str!("ipc/system.rs"),
];

const TS_INVOKE_CHANNEL_SOURCES: [&str; 4] = [
    include_str!("../../../src/shared/ipc/invoke-config.ts"),
    include_str!("../../../src/shared/ipc/invoke-mihomo.ts"),
    include_str!("../../../src/shared/ipc/invoke-network.ts"),
    include_str!("../../../src/shared/ipc/invoke-system.ts"),
];

const TAURI_SEND_FORWARD_CHANNELS: [&str; 4] = [
    "closeTrayMenuWindow",
    "quitConfirmResult",
    "updateFloatingWindow",
    "updateTrayMenu",
];

fn collect_rust_ipc_channels() -> HashSet<String> {
    RUST_IPC_HANDLER_SOURCES
        .iter()
        .flat_map(|source| source.lines())
        .filter_map(|line| {
            line.trim_start()
                .strip_prefix("map.insert(\"")
                .and_then(|rest| rest.split('"').next())
                .map(str::to_string)
        })
        .collect()
}

fn collect_ts_invoke_channels() -> HashSet<String> {
    TS_INVOKE_CHANNEL_SOURCES
        .iter()
        .flat_map(|source| source.lines())
        .filter_map(|line| {
            let trimmed = line.trim();
            if !trimmed.contains(':') {
                return None;
            }
            trimmed.split('\'').nth(1).map(str::to_string)
        })
        .collect()
}

#[test]
fn desktop_invoke_channels_match_typescript_contract() {
    let rust_channels = collect_rust_ipc_channels();
    let ts_channels = collect_ts_invoke_channels();

    let missing_in_rust = ts_channels
        .difference(&rust_channels)
        .cloned()
        .collect::<Vec<_>>();
    assert!(
        missing_in_rust.is_empty(),
        "IPC invoke channels declared in TypeScript are missing Rust handlers: {missing_in_rust:?}"
    );
}

#[test]
fn desktop_invoke_handlers_match_typescript_contract() {
    let rust_channels = collect_rust_ipc_channels();
    let mut ts_channels = collect_ts_invoke_channels();
    ts_channels.extend(
        TAURI_SEND_FORWARD_CHANNELS
            .iter()
            .map(|value| value.to_string()),
    );

    let missing_in_typescript = rust_channels
        .difference(&ts_channels)
        .cloned()
        .collect::<Vec<_>>();
    assert!(
        missing_in_typescript.is_empty(),
        "Rust IPC handlers are missing TypeScript invoke declarations: {missing_in_typescript:?}"
    );
}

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

fn remote_profile(
    interval: Option<u64>,
    updated: Option<u64>,
    auto_update: Option<bool>,
) -> ProfileItemData {
    ProfileItemData {
        id: "remote-profile".to_string(),
        item_type: "remote".to_string(),
        name: "Remote".to_string(),
        url: Some("https://example.com/profile.yaml".to_string()),
        fingerprint: None,
        ua: None,
        file: None,
        verify: None,
        interval,
        home: None,
        updated,
        override_ids: None,
        use_proxy: None,
        extra: None,
        locked: None,
        auto_update,
    }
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
fn webdav_backup_sanitizes_local_machine_state_from_app_config() {
    let app_config = br#"{
  "webdavUrl": "https://example.com/dav",
  "webdavUsername": "alice",
  "webdavPassword": "secret",
  "webdavDir": "routex",
  "serviceAuthKey": "old-machine-key",
  "githubToken": "github-secret",
  "corePermissionMode": "service"
}"#;

    let sanitized = sanitize_webdav_backup_entry(Path::new(APP_CONFIG_FILE), app_config.to_vec())
        .expect("app config should sanitize");
    let value = serde_json::from_slice::<Value>(&sanitized).expect("sanitized JSON should parse");

    assert_eq!(
        value.get("webdavUrl").and_then(Value::as_str),
        Some("https://example.com/dav")
    );
    assert_eq!(
        value.get("webdavUsername").and_then(Value::as_str),
        Some("alice")
    );
    assert!(value.get("webdavPassword").is_none());
    assert!(value.get("serviceAuthKey").is_none());
    assert!(value.get("githubToken").is_none());
    assert!(value.get("corePermissionMode").is_none());
}

#[test]
fn webdav_backup_keeps_non_app_config_entries_unchanged() {
    let bytes = b"webdavPassword=not-an-app-config".to_vec();

    assert_eq!(
        sanitize_webdav_backup_entry(Path::new("profiles/default.yaml"), bytes.clone())
            .expect("non app config should pass through"),
        bytes
    );
}

#[test]
fn dialog_extensions_are_normalized_for_native_filters() {
    assert_eq!(
        normalize_dialog_extensions(&[
            " .YAML ".to_string(),
            ".json".to_string(),
            "  ".to_string()
        ]),
        vec!["yaml".to_string(), "json".to_string()]
    );
}

#[test]
fn save_file_name_appends_missing_extension_once() {
    assert_eq!(
        normalize_save_file_name("config", ".YAML"),
        ("config.yaml".to_string(), "yaml".to_string())
    );
    assert_eq!(
        normalize_save_file_name("config.YAML", "yaml"),
        ("config.YAML".to_string(), "yaml".to_string())
    );
}

#[test]
fn save_path_extension_is_enforced_after_dialog_selection() {
    assert_eq!(
        ensure_save_path_extension(PathBuf::from(r"C:\tmp\config"), "yaml"),
        PathBuf::from(r"C:\tmp\config.yaml")
    );
    assert_eq!(
        ensure_save_path_extension(PathBuf::from(r"C:\tmp\config.YAML"), "yaml"),
        PathBuf::from(r"C:\tmp\config.YAML")
    );
    assert_eq!(
        ensure_save_path_extension(PathBuf::from(r"C:\tmp\config"), ""),
        PathBuf::from(r"C:\tmp\config")
    );
}

#[cfg(target_os = "windows")]
#[test]
fn bgra_icon_pixels_fallback_to_opaque_when_alpha_is_empty() {
    let bgra = [10, 20, 30, 0, 40, 50, 60, 0];
    assert_eq!(
        bgra_to_rgba_with_alpha_fallback(&bgra),
        vec![30, 20, 10, 255, 60, 50, 40, 255]
    );
}

#[cfg(target_os = "windows")]
#[test]
fn bgra_icon_pixels_preserve_existing_alpha() {
    let bgra = [10, 20, 30, 0, 40, 50, 60, 128];
    assert_eq!(
        bgra_to_rgba_with_alpha_fallback(&bgra),
        vec![30, 20, 10, 0, 60, 50, 40, 128]
    );
}

#[test]
fn geo_dat_validation_rejects_common_text_downloads() {
    let html = b"<html><body>not found</body></html>";

    assert!(ipc::validate_geo_data_bytes("geoip", html).is_err());
    assert!(ipc::validate_geo_data_bytes("geosite", html).is_err());
}

#[test]
fn geo_data_validation_accepts_expected_binary_markers() {
    let dat_with_one_entry = [0x0a, 0x01, 0x00];
    let mut mmdb = b"metadata".to_vec();
    mmdb.extend_from_slice(b"\xAB\xCD\xEFMaxMind.com");

    assert!(ipc::validate_geo_data_bytes("geoip", &dat_with_one_entry).is_ok());
    assert!(ipc::validate_geo_data_bytes("mmdb", &mmdb).is_ok());
}

#[test]
fn mmdb_validation_rejects_missing_metadata_marker() {
    assert!(ipc::validate_geo_data_bytes("asn", b"not an mmdb").is_err());
}

#[test]
fn missing_geo_data_error_requires_missing_file_signal() {
    let no_geo_runtime = json!({
        "rules": ["MATCH,DIRECT"]
    });
    let geo_runtime = json!({
        "rules": ["GEOIP,CN,DIRECT", "MATCH,Proxy"]
    });
    let dns_geo_runtime = json!({
        "dns": {
            "fallback-filter": {
                "geoip": true,
                "geoip-code": "CN"
            }
        },
        "rules": ["MATCH,DIRECT"]
    });

    assert!(is_missing_geo_data_error(
        "can't initial GeoIP: open geoip.dat: no such file or directory",
        &geo_runtime
    ));
    assert!(is_missing_geo_data_error(
        "can't load geosite: The system cannot find the file specified",
        &json!({ "rules": ["GEOSITE,cn,DIRECT"] })
    ));
    assert!(is_missing_geo_data_error(
        "can't load geosite.dat: file not found",
        &json!({ "rules": ["GEOSITE,cn,DIRECT"] })
    ));
    assert!(is_missing_geo_data_error(
        "can't load GeoIP mmdb: no such file or directory",
        &dns_geo_runtime
    ));
    assert!(!is_missing_geo_data_error(
        "can't initial GeoIP: open geoip.dat: no such file or directory",
        &no_geo_runtime
    ));
    assert!(!is_missing_geo_data_error(
        "parse rule failed: unsupported geoip option in rule",
        &geo_runtime
    ));
    assert!(!is_missing_geo_data_error(
        "geosite category geolocation-unknown not found",
        &json!({ "rules": ["GEOSITE,geolocation-unknown,DIRECT"] })
    ));
    assert!(!is_missing_geo_data_error(
        "proxy group Selector is empty",
        &geo_runtime
    ));
}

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
fn sysproxy_service_commands_use_nested_command_group() {
    let args = service_command_args(false, "disable", Vec::new());
    let args = args.iter().map(String::as_str).collect::<Vec<_>>();
    let expected = if cfg!(target_os = "windows") {
        vec!["--use-registry", "sysproxy", "disable"]
    } else {
        vec!["sysproxy", "disable"]
    };
    assert_eq!(args, expected);
}

#[test]
fn service_status_parser_does_not_treat_not_running_as_running() {
    let output = r#"{"status":{"state":"not-running","success":false}}"#;
    assert_eq!(classify_service_status_text(output), Some("stopped"));

    let output = "service is not running";
    assert_eq!(classify_service_status_text(output), Some("stopped"));
}

#[test]
fn generated_service_auth_key_matches_service_parser_format() {
    let auth_key = generate_service_auth_key().expect("service auth key should be generated");
    let (public_key, private_key) =
        parse_service_auth_key(&auth_key).expect("generated key should parse");

    assert!(!public_key.trim().is_empty());
    assert!(private_key.starts_with("-----BEGIN PRIVATE KEY-----"));
    assert!(private_key.ends_with("-----END PRIVATE KEY-----\n"));
}

#[test]
fn windows_task_xml_uses_unquoted_command_path() {
    let runner = Path::new(r"C:\Users\RouteX Tasks\routex-run.exe");
    let app = Path::new(r"C:\Program Files\RouteX\routex.exe");

    let xml = build_routex_run_task_xml_for_paths(runner, app);

    assert!(xml.contains(r"<Command>C:\Users\RouteX Tasks\routex-run.exe</Command>"));
    assert!(xml.contains(r#"<Arguments>"C:\Program Files\RouteX\routex.exe"</Arguments>"#));
    assert!(
        !xml.contains(r#"<Command>"C:\Users\RouteX Tasks\routex-run.exe"</Command>"#),
        "Task Scheduler Exec.Command should not include shell quotes"
    );
}

#[test]
fn windows_autorun_task_xml_uses_unquoted_command_path() {
    let runner = Path::new(r"C:\Users\RouteX Tasks\routex-run.exe");
    let app = Path::new(r"C:\Program Files\RouteX\routex.exe");

    let xml = build_routex_autorun_task_xml_for_paths(runner, app);

    assert!(xml.contains(r"<Command>C:\Users\RouteX Tasks\routex-run.exe</Command>"));
    assert!(xml.contains(
        r#"<Arguments>"C:\Program Files\RouteX\routex.exe" --routex-startup</Arguments>"#
    ));
}

#[test]
fn windows_task_match_rejects_quoted_command_path() {
    let runner = Path::new(r"C:\Users\RouteX Tasks\routex-run.exe");
    let app = Path::new(r"C:\Program Files\RouteX\routex.exe");
    let stale_xml = r#"
<Task>
  <Actions>
    <Exec>
      <Command>"C:\Users\RouteX Tasks\routex-run.exe"</Command>
      <Arguments>"C:\Program Files\RouteX\routex.exe"</Arguments>
    </Exec>
  </Actions>
</Task>
"#;

    assert!(!task_xml_matches_current_exec(stale_xml, runner, app, None));
}

#[test]
fn windows_task_match_accepts_unquoted_command_path() {
    let runner = Path::new(r"C:\Users\RouteX Tasks\routex-run.exe");
    let app = Path::new(r"C:\Program Files\RouteX\routex.exe");
    let xml = build_routex_autorun_task_xml_for_paths(runner, app);

    assert!(task_xml_matches_current_exec(
        &xml,
        runner,
        app,
        Some("--routex-startup")
    ));
}

#[test]
fn elevated_startup_runs_task_when_unelevated_task_matches() {
    assert_eq!(
        choose_windows_unelevated_startup_action(true),
        WindowsUnelevatedStartupAction::RunElevateTask
    );
}

#[test]
fn runtime_tray_icons_are_embedded() {
    #[cfg(target_os = "windows")]
    let expected_files = [
        "icon_tun.ico",
        "icon_tun_tray.ico",
        "icon_proxy.ico",
        "icon_proxy_tray.ico",
        "icon.ico",
        "icon_tray.ico",
    ];
    #[cfg(target_os = "macos")]
    let expected_files = ["iconTemplate.png"];
    #[cfg(target_os = "linux")]
    let expected_files = ["icon.png"];
    #[cfg(not(any(target_os = "windows", target_os = "macos", target_os = "linux")))]
    let expected_files: [&str; 0] = [];

    for file_name in expected_files {
        let bytes = embedded_app_icon_bytes(file_name)
            .unwrap_or_else(|| panic!("expected embedded icon bytes for {file_name}"));
        assert!(
            !bytes.is_empty(),
            "embedded icon should not be empty: {file_name}"
        );
    }
}

#[test]
fn elevated_startup_requests_admin_when_unelevated_task_is_missing() {
    assert_eq!(
        choose_windows_unelevated_startup_action(false),
        WindowsUnelevatedStartupAction::RequestAdminRegistration
    );
}

#[cfg(target_os = "windows")]
#[test]
fn shell_execute_parameters_quote_only_when_needed() {
    assert_eq!(shell_execute_parameters(Vec::<String>::new()), "");
    assert_eq!(
        shell_execute_parameters(vec![
            "plain".to_string(),
            "has space".to_string(),
            "has\"quote".to_string(),
            String::new()
        ]),
        r#"plain "has space" "has\"quote" """#
    );
}

#[cfg(target_os = "windows")]
#[test]
fn admin_relaunch_args_replace_stale_parent_pid() {
    assert_eq!(
        admin_relaunch_args(
            vec![
                "first".to_string(),
                ROUTEX_ADMIN_RELAUNCH_PARENT_ARG.to_string(),
                "111".to_string(),
                "second".to_string()
            ],
            222
        ),
        vec![
            ROUTEX_ADMIN_RELAUNCH_PARENT_ARG.to_string(),
            "222".to_string(),
            "first".to_string(),
            "second".to_string()
        ]
    );
}

#[test]
fn merge_profile_nodes_keeps_secondary_groups_out_of_runtime_profile() {
    let mut target_profile = json!({
        "proxies": [
            { "name": "Primary Node" }
        ],
        "proxy-groups": [
            { "name": "ALL", "type": "Selector", "include-all": true },
            { "name": "Proxy", "type": "Selector", "proxies": ["Primary Node"] }
        ],
        "proxy-providers": {}
    });
    let source_profile = json!({
        "proxies": [
            { "name": "Merged Node" },
            { "name": "Relay By Shared Group", "dialer-proxy": "Proxy" },
            { "name": "Relay By Secondary Group", "dialer-proxy": "HK" }
        ],
        "proxy-groups": [
            { "name": "Proxy", "type": "Selector", "proxies": ["Merged Node"] },
            { "name": "HK", "type": "Selector", "proxies": ["Merged Node"] }
        ],
        "proxy-providers": {
            "subscription": { "path": "./providers/subscription.yaml" }
        }
    });

    merge_profile_nodes(
        &mut target_profile,
        &source_profile,
        "profile-secondary",
        "自建.yaml",
    );

    let merged_groups = target_profile
        .get("proxy-groups")
        .and_then(Value::as_array)
        .expect("proxy-groups should be present");
    let merged_group_names = merged_groups
        .iter()
        .filter_map(value_name)
        .collect::<Vec<_>>();
    assert_eq!(
        merged_group_names,
        vec!["ALL".to_string(), "Proxy".to_string()]
    );

    let merged_proxies = target_profile
        .get("proxies")
        .and_then(Value::as_array)
        .expect("proxies should be present");
    let merged_proxy_names = merged_proxies
        .iter()
        .filter_map(value_name)
        .collect::<Vec<_>>();
    assert_eq!(
        merged_proxy_names,
        vec![
            "Primary Node".to_string(),
            "Merged Node".to_string(),
            "Relay By Shared Group".to_string()
        ]
    );

    let relay_proxy = merged_proxies
        .iter()
        .find(|proxy| value_name(proxy).as_deref() == Some("Relay By Shared Group"))
        .and_then(Value::as_object)
        .expect("relay proxy should be merged");
    assert_eq!(
        relay_proxy.get("dialer-proxy").and_then(Value::as_str),
        Some("Proxy")
    );

    let merged_provider = target_profile
        .get("proxy-providers")
        .and_then(Value::as_object)
        .and_then(|providers| providers.get("subscription"))
        .and_then(Value::as_object)
        .expect("provider should be preserved");
    assert_eq!(
        merged_provider.get("path").and_then(Value::as_str),
        Some("merged-profiles/profile-secondary/providers/subscription.yaml")
    );
}

#[test]
fn merged_nodes_drop_transitive_missing_dialers_in_any_order() {
    for names in [["X", "Y", "Z"], ["Z", "Y", "X"]] {
        let proxies = names
            .iter()
            .map(|name| {
                json!({
                    "name": name,
                    "dialer-proxy": match *name { "X" => "HK", "Y" => "X", _ => "Y" }
                })
            })
            .collect::<Vec<_>>();
        let mut primary = json!({"proxies": [{"name": "Primary"}], "proxy-groups": []});
        merge_profile_nodes(
            &mut primary,
            &json!({
                "proxies": proxies,
                "proxy-groups": [{"name": "HK", "proxies": ["DIRECT"]}]
            }),
            "secondary",
            "Secondary",
        );
        assert_eq!(primary["proxies"], json!([{"name": "Primary"}]));
    }
}

#[test]
fn merged_nodes_avoid_group_builtin_and_node_names_and_rewrite_dialers() {
    let mut primary = json!({
        "proxies": [{"name": "Shared"}],
        "proxy-groups": [{"name": "Proxy", "type": "select", "proxies": ["Shared"]}]
    });
    merge_profile_nodes(
        &mut primary,
        &json!({"proxies": [
            {"name": "Proxy"}, {"name": "DIRECT"}, {"name": "Shared"},
            {"name": "Relay", "dialer-proxy": "Proxy"}
        ]}),
        "secondary",
        "Secondary",
    );
    let names = primary["proxies"]
        .as_array()
        .unwrap()
        .iter()
        .filter_map(value_name)
        .collect::<Vec<_>>();
    assert_eq!(
        names,
        vec![
            "Shared",
            "[Secondary] Proxy",
            "[Secondary] DIRECT",
            "[Secondary] Shared",
            "Relay"
        ]
    );
    assert_eq!(primary["proxies"][4]["dialer-proxy"], "[Secondary] Proxy");
    assert_eq!(primary["proxy-groups"][0]["proxies"], json!(["Shared"]));
}

#[test]
fn merged_nodes_keep_valid_forward_dialer_references() {
    let mut primary = json!({"proxies": [], "proxy-groups": []});
    merge_profile_nodes(
        &mut primary,
        &json!({"proxies": [
            {"name": "Relay", "dialer-proxy": "Exit"}, {"name": "Exit", "dialer-proxy": "DIRECT"}
        ]}),
        "secondary",
        "Secondary",
    );
    assert_eq!(primary["proxies"].as_array().unwrap().len(), 2);
    assert_eq!(primary["proxies"][0]["dialer-proxy"], "Exit");
}

#[test]
fn profile_merge_targets_preserve_primary_policies_and_route_renamed_nodes_and_providers() {
    let mut profile = json!({
        "proxies": [{"name": "Shared"}],
        "proxy-providers": {"sub": {"type": "inline", "payload": []}},
        "proxy-groups": [
            {"name": "Proxy", "type": "select", "proxies": ["Shared"], "use": ["sub"], "filter": "HK", "exclude-filter": "expired"},
            {"name": "Other", "type": "url-test", "proxies": ["Shared"], "url": "https://example.com", "interval": 300}
        ],
        "rules": ["MATCH,Proxy"], "dns": {"enable": true}, "hosts": {"primary": "1.1.1.1"}
    });
    let secondary = json!({
        "proxies": [{"name": "Shared"}, {"name": "Exit", "dialer-proxy": "Shared"}],
        "proxy-providers": {"sub": {"type": "inline", "path": "./providers/sub.yaml", "override": {"dialer-proxy": "Shared"}, "payload": [{"name": "Dynamic", "dialer-proxy": "Shared"}]}},
        "proxy-groups": [{"name": "Secondary", "type": "select", "proxies": ["Shared"]}],
        "rules": ["MATCH,Secondary"], "dns": {"enable": false}, "hosts": {"secondary": "2.2.2.2"}
    });
    let primary_policies = (
        profile["rules"].clone(),
        profile["dns"].clone(),
        profile["hosts"].clone(),
    );
    let member = merge_profile_nodes(&mut profile, &secondary, "B", "Backup");
    let mut report = ProfileMergeReport {
        members: vec![member],
        ..Default::default()
    };
    attach_merged_profile_nodes(&mut profile, &["Proxy".into(), "Proxy".into()], &mut report);
    assert_eq!(
        profile["proxy-groups"][0]["proxies"],
        json!(["Shared", "[Backup] Shared", "Exit"])
    );
    assert_eq!(
        profile["proxy-groups"][0]["use"],
        json!(["sub", "[Backup] sub"])
    );
    assert_eq!(profile["proxy-groups"][0]["filter"], "HK");
    assert_eq!(profile["proxy-groups"][0]["exclude-filter"], "expired");
    assert_eq!(profile["proxy-groups"][1]["proxies"], json!(["Shared"]));
    assert_eq!(
        profile["proxy-providers"]["[Backup] sub"]["override"]["dialer-proxy"],
        "[Backup] Shared"
    );
    assert_eq!(
        profile["proxy-providers"]["[Backup] sub"]["payload"][0]["dialer-proxy"],
        "[Backup] Shared"
    );
    assert_eq!(
        profile["proxy-providers"]["[Backup] sub"]["path"],
        "merged-profiles/B/providers/sub.yaml"
    );
    assert_eq!(
        (
            profile["rules"].clone(),
            profile["dns"].clone(),
            profile["hosts"].clone()
        ),
        primary_policies
    );
    assert_eq!(report.available_targets, vec!["Proxy", "Other"]);
    assert_eq!(report.targets.len(), 1);
    assert_eq!(report.targets[0].added_nodes, 2);
    assert_eq!(report.targets[0].added_providers, 1);
    assert_eq!(report.members[0].renamed.len(), 2);
    // Rebuilding references is idempotent and does not replace the group settings.
    let configured = profile.clone();
    let mut repeat = ProfileMergeReport {
        members: report.members.clone(),
        ..Default::default()
    };
    attach_merged_profile_nodes(&mut profile, &["Proxy".into()], &mut repeat);
    assert_eq!(profile, configured);
    assert_eq!(repeat.targets[0].added_nodes, 0);
    assert_eq!(repeat.targets[0].added_providers, 0);
}

#[test]
fn profile_merge_report_tracks_transitive_discarded_nodes_and_keeps_default_groups_unchanged() {
    let mut profile = json!({"proxies": [], "proxy-groups": [{"name": "Proxy", "type": "select", "proxies": ["DIRECT"]}]});
    let member = merge_profile_nodes(
        &mut profile,
        &json!({"proxies": [
            {"name": "Leaf", "dialer-proxy": "Relay"},
            {"name": "Relay", "dialer-proxy": "OnlySecondary"},
            {"name": "Working", "dialer-proxy": "DIRECT"}
        ]}),
        "B",
        "Backup",
    );
    assert_eq!(member.nodes, vec!["Working"]);
    assert_eq!(member.discarded.len(), 2);
    assert!(member
        .discarded
        .iter()
        .any(|node| node.name == "Relay" && node.dialer_proxy == "OnlySecondary"));
    assert!(member
        .discarded
        .iter()
        .any(|node| node.name == "Leaf" && node.dialer_proxy == "Relay"));
    let unchanged = profile.clone();
    let mut report = ProfileMergeReport {
        members: vec![member],
        ..Default::default()
    };
    attach_merged_profile_nodes(&mut profile, &[], &mut report);
    assert_eq!(profile, unchanged);
    assert!(report.targets.is_empty());
}

#[test]
fn profile_merge_targets_report_missing_groups_and_skip_direct_and_transitive_cycles() {
    let mut profile = json!({
        "proxies": [
            {"name": "Loop", "dialer-proxy": "Proxy"},
            {"name": "Transitive", "dialer-proxy": "Loop"},
            {"name": "Safe", "dialer-proxy": "DIRECT"}
        ],
        "proxy-providers": {
            "loop": {"override": {"dialer-proxy": "Proxy"}},
            "transitive": {"payload": [{"name": "Dynamic", "dialer-proxy": "Loop"}]},
            "safe": {"override": {"dialer-proxy": "DIRECT"}, "payload": [{"name": "Overridden", "dialer-proxy": "Proxy"}]}
        },
        "proxy-groups": [
            {"name": "Proxy", "type": "select", "proxies": ["DIRECT"]},
            {"name": "Relay", "type": "relay", "proxies": ["DIRECT"]}
        ]
    });
    let mut report = ProfileMergeReport {
        members: vec![ProfileMergeMember {
            nodes: vec!["Loop".into(), "Transitive".into(), "Safe".into()],
            providers: vec!["loop".into(), "transitive".into(), "safe".into()],
            ..Default::default()
        }],
        ..Default::default()
    };
    attach_merged_profile_nodes(
        &mut profile,
        &["Missing".into(), "Relay".into(), "Proxy".into()],
        &mut report,
    );
    assert_eq!(report.available_targets, vec!["Proxy"]);
    assert_eq!(report.missing_targets, vec!["Missing", "Relay"]);
    assert_eq!(report.targets[0].skipped_nodes, vec!["Loop", "Transitive"]);
    assert_eq!(
        report.targets[0].skipped_providers,
        vec!["loop", "transitive"]
    );
    assert_eq!(
        profile["proxy-groups"][0]["proxies"],
        json!(["DIRECT", "Safe"])
    );
    assert_eq!(profile["proxy-groups"][0]["use"], json!(["safe"]));
    assert_eq!(profile["proxy-groups"][1]["proxies"], json!(["DIRECT"]));
}

#[test]
fn profile_merge_discards_provider_dependencies_on_removed_secondary_nodes_and_groups() {
    let mut profile = json!({
        "proxies": [{"name": "Shared"}],
        "proxy-groups": [{"name": "Proxy", "type": "select", "proxies": ["Shared"], "include-all-providers": true}]
    });
    let member = merge_profile_nodes(
        &mut profile,
        &json!({
            "proxies": [{"name": "Shared", "dialer-proxy": "OnlySecondary"}],
            "proxy-groups": [{"name": "OnlySecondary", "type": "select", "proxies": ["DIRECT"]}],
            "proxy-providers": {
                "removed-node": {"override": {"dialer-proxy": "Shared"}},
                "removed-group": {"payload": [{"name": "Broken", "dialer-proxy": "OnlySecondary"}]},
                "primary": {"override": {"dialer-proxy": "Proxy"}},
                "dynamic": {"override": {"dialer-proxy": "UnknownDynamicNode"}},
                "safe": {"override": {"dialer-proxy": "DIRECT"}, "payload": [{"name": "Overridden", "dialer-proxy": "Shared"}]}
            }
        }),
        "B",
        "Backup",
    );
    assert_eq!(member.discarded.len(), 1);
    assert_eq!(member.discarded_providers.len(), 2);
    assert!(member
        .discarded_providers
        .iter()
        .any(|provider| provider.name == "removed-node"
            && provider.dialer_proxy == "[Backup] Shared"));
    assert!(member.discarded_providers.iter().any(
        |provider| provider.name == "removed-group" && provider.dialer_proxy == "OnlySecondary"
    ));
    assert!(profile["proxy-providers"].get("removed-node").is_none());
    assert!(profile["proxy-providers"].get("removed-group").is_none());
    assert!(profile["proxy-providers"].get("dynamic").is_some());
    assert!(profile["proxy-providers"].get("safe").is_some());
    let mut report = ProfileMergeReport {
        members: vec![member],
        ..Default::default()
    };
    attach_merged_profile_nodes(&mut profile, &["Proxy".into()], &mut report);
    assert_eq!(
        profile["proxy-groups"][0]["use"],
        json!(["dynamic", "safe"])
    );
    assert_eq!(report.targets[0].skipped_providers, vec!["primary"]);
    assert_eq!(report.targets[0].added_providers, 2);
}

#[test]
fn profile_merge_targets_detect_cycles_through_automatic_groups_and_existing_provider_edges() {
    for automatic_key in ["include-all", "include-all-proxies"] {
        let mut profile = json!({
            "proxies": [{"name": "Exit", "dialer-proxy": "Proxy"}, {"name": "Relay", "dialer-proxy": "Automatic"}],
            "proxy-groups": [{"name": "Proxy", "type": "select", "proxies": ["DIRECT"]}, {"name": "Automatic", "type": "url-test", automatic_key: true}]
        });
        let mut report = ProfileMergeReport {
            members: vec![ProfileMergeMember {
                nodes: vec!["Relay".into()],
                ..Default::default()
            }],
            ..Default::default()
        };
        attach_merged_profile_nodes(&mut profile, &["Proxy".into()], &mut report);
        assert_eq!(report.targets[0].skipped_nodes, vec!["Relay"]);
        assert_eq!(profile["proxy-groups"][0]["proxies"], json!(["DIRECT"]));
    }
    let mut profile = json!({
        "proxies": [{"name": "Relay", "dialer-proxy": "Automatic"}],
        "proxy-providers": {"primary": {"override": {"dialer-proxy": "Proxy"}}},
        "proxy-groups": [{"name": "Proxy", "type": "select", "proxies": ["DIRECT"]}, {"name": "Automatic", "type": "fallback", "use": ["primary"]}]
    });
    let mut report = ProfileMergeReport {
        members: vec![ProfileMergeMember {
            nodes: vec!["Relay".into()],
            ..Default::default()
        }],
        ..Default::default()
    };
    attach_merged_profile_nodes(&mut profile, &["Proxy".into()], &mut report);
    assert_eq!(report.targets[0].skipped_nodes, vec!["Relay"]);
}

#[test]
fn profile_merge_target_settings_migrate_old_configs_and_remain_scoped_to_primary_ids() {
    let old = normalize_profile_config(
        serde_json::from_value(
            json!({"current": "A", "items": [{"id": "A", "name": "A", "type": "local"}]}),
        )
        .unwrap(),
    );
    assert!(old.merge_targets.is_empty());
    let mut config = normalize_profile_config(serde_json::from_value(json!({
        "current": "A", "actives": ["A", "B"],
        "items": [{"id": "A", "name": "A", "type": "local"}, {"id": "B", "name": "B", "type": "local"}],
        "mergeTargets": {"A": ["Proxy", "Proxy", ""], "B": ["Backup"], "deleted": ["Ghost"]}
    })).unwrap());
    assert_eq!(config.merge_targets.len(), 2);
    assert_eq!(config.merge_targets["A"], vec!["Proxy"]);
    config.current = Some("B".into());
    config = normalize_profile_config(config);
    assert_eq!(config.merge_targets["B"], vec!["Backup"]);
    remove_profile_from_config(&mut config, "A");
    assert!(!config.merge_targets.contains_key("A"));
    assert_eq!(config.merge_targets["B"], vec!["Backup"]);
    assert!(is_profile_mutation_channel("setProfileMergeTargets"));
}

#[test]
#[ignore = "requires ROUTEX_MIHOMO_TEST_BINARY pointing to the packaged Mihomo executable"]
fn profile_merge_targets_generate_mihomo_valid_configuration() {
    let binary =
        std::env::var_os("ROUTEX_MIHOMO_TEST_BINARY").expect("Mihomo test binary is required");
    let mut profile = json!({
        "proxies": [{"name": "Shared", "type": "socks5", "server": "127.0.0.1", "port": 18001}],
        "proxy-providers": {"sub": {"type": "inline", "payload": [{"name": "Primary dynamic", "type": "socks5", "server": "127.0.0.1", "port": 18002}]}},
        "proxy-groups": [{"name": "Proxy", "type": "select", "proxies": ["Shared"], "use": ["sub"]}],
        "rules": ["MATCH,Proxy"]
    });
    let member = merge_profile_nodes(
        &mut profile,
        &json!({
        "proxies": [
            {"name": "Shared", "type": "socks5", "server": "127.0.0.1", "port": 18003},
            {"name": "Gone", "type": "socks5", "server": "127.0.0.1", "port": 18005, "dialer-proxy": "OnlySecondary"}
        ],
        "proxy-groups": [{"name": "OnlySecondary", "type": "select", "proxies": ["DIRECT"]}],
        "proxy-providers": {
            "sub": {"type": "inline", "override": {"dialer-proxy": "Shared"}, "payload": [{"name": "Secondary dynamic", "type": "socks5", "server": "127.0.0.1", "port": 18004}]},
            "broken": {"type": "inline", "override": {"dialer-proxy": "Gone"}, "payload": [{"name": "Broken dynamic", "type": "socks5", "server": "127.0.0.1", "port": 18006}]}
        }
        }),
        "B",
        "Backup",
    );
    let mut report = ProfileMergeReport {
        members: vec![member],
        ..Default::default()
    };
    attach_merged_profile_nodes(&mut profile, &["Proxy".into()], &mut report);
    let root = migration_test_dir("profile-merge-mihomo");
    assert_eq!(report.members[0].discarded_providers.len(), 1);
    assert!(profile["proxy-providers"].get("broken").is_none());
    fs::create_dir_all(&root).unwrap();
    let path = root.join("config.yaml");
    fs::write(&path, serde_yaml::to_string(&profile).unwrap()).unwrap();
    let output = Command::new(binary)
        .arg("-t")
        .arg("-d")
        .arg(&root)
        .arg("-f")
        .arg(&path)
        .output();
    fs::remove_dir_all(&root).unwrap();
    let output = output.expect("Mihomo configuration check should run");
    assert!(
        output.status.success(),
        "{}\n{}",
        String::from_utf8_lossy(&output.stdout),
        String::from_utf8_lossy(&output.stderr)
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
fn theme_display_label_reads_first_line_comment() {
    assert_eq!(
        theme_display_label("anime.css", "/* 二刺螈 */\n:root { --x: 1; }"),
        "二刺螈"
    );
    assert_eq!(
        theme_display_label("anime.css", "\u{feff}/* 二刺螈 */\n:root { --x: 1; }"),
        "二刺螈"
    );
    assert_eq!(
        theme_display_label("plain.css", ":root { --x: 1; }"),
        "plain.css"
    );
}

#[test]
fn default_theme_sorts_before_downloaded_themes() {
    assert!(theme_sort_rank(DEFAULT_THEME_FILE_NAME) < theme_sort_rank("anime.css"));
}

#[test]
fn embedded_default_theme_provides_main_window_styles() {
    assert!(!DEFAULT_THEME_CSS.trim().is_empty());
    assert_eq!(
        theme_display_label(DEFAULT_THEME_FILE_NAME, DEFAULT_THEME_CSS),
        DEFAULT_THEME_FILE_NAME
    );
    assert!(DEFAULT_THEME_CSS.contains(".light"));
    assert!(DEFAULT_THEME_CSS.contains("--heroui-background:"));
    assert!(DEFAULT_THEME_CSS.contains("body:has(.main)"));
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
fn update_channels_are_independent_and_legacy_beta_migrates_to_autobuild() {
    assert_eq!(normalize_update_channel("stable"), "stable");
    assert_eq!(normalize_update_channel("autobuild"), "autobuild");
    assert_eq!(normalize_update_channel("beta"), "autobuild");
    assert_eq!(normalize_update_channel("unexpected"), "stable");

    assert!(default_update_manifest_url("stable").contains("releases/latest/download"));
    assert!(default_update_manifest_url("autobuild")
        .contains("releases/download/autobuild-main/latest.json"));
}

fn migration_test_dir(name: &str) -> PathBuf {
    std::env::temp_dir().join(format!(
        "routex-{name}-{}-{}",
        std::process::id(),
        current_timestamp_ms()
    ))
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
fn runtime_check_dir_links_runtime_data_and_clears_cache() {
    let root = migration_test_dir("runtime-check-links");
    let runtime_dir = root.join("runtime");
    let check_dir = runtime_dir.join("check");
    fs::create_dir_all(&check_dir).expect("check directory should be created");

    let runtime_geoip = runtime_dir.join("geoip.dat");
    let check_geoip = check_dir.join("geoip.dat");
    fs::write(&runtime_geoip, b"initial").expect("runtime GeoData should be written");
    fs::write(&check_geoip, b"stale").expect("stale check GeoData should be written");
    fs::write(check_dir.join("cache.db"), b"cache").expect("check cache should be written");

    prepare_runtime_check_dir(&runtime_dir, &check_dir)
        .expect("runtime check directory should be prepared");

    assert!(!check_dir.join("cache.db").exists());
    assert_eq!(
        fs::read(&check_geoip).expect("linked GeoData should be readable"),
        b"initial"
    );

    fs::write(&runtime_geoip, b"updated").expect("runtime GeoData should be updated in place");
    assert_eq!(
        fs::read(&check_geoip).expect("linked GeoData should reflect updates"),
        b"updated"
    );

    fs::remove_dir_all(&root).expect("runtime check fixture should be removed");
}

#[test]
fn runtime_check_data_falls_back_to_copy_when_hard_link_fails() {
    let root = migration_test_dir("runtime-check-copy");
    fs::create_dir_all(&root).expect("runtime check fixture should be created");
    let source_path = root.join("source.dat");
    let target_path = root.join("target.dat");
    fs::write(&source_path, b"GeoData").expect("source GeoData should be written");

    link_or_copy_runtime_data_file_with(&source_path, &target_path, |_, _| {
        Err(std::io::Error::new(
            std::io::ErrorKind::PermissionDenied,
            "simulated hard-link failure",
        ))
    })
    .expect("copy fallback should succeed");

    assert_eq!(
        fs::read(&target_path).expect("copied GeoData should be readable"),
        b"GeoData"
    );
    fs::remove_dir_all(&root).expect("runtime check fixture should be removed");
}

#[test]
fn app_data_layout_migration_flattens_legacy_directories() {
    let root = migration_test_dir("layout-migration");
    let legacy_ui = root
        .join("runtime")
        .join("work")
        .join("ui")
        .join("zashboard")
        .join("zashboard");
    fs::create_dir_all(&legacy_ui).expect("legacy ui directory should be created");
    fs::create_dir_all(root.join("core")).expect("legacy core directory should be created");
    fs::create_dir_all(root.join("runtime").join("tasks"))
        .expect("legacy task directory should be created");
    fs::create_dir_all(root.join("runtime").join("tools"))
        .expect("legacy tool directory should be created");
    fs::create_dir_all(root.join("runtime").join("test"))
        .expect("legacy check directory should be created");
    fs::create_dir_all(root.join("config")).expect("config directory should be created");
    fs::write(root.join("core").join("mihomo.exe"), b"core").expect("core should be written");
    fs::write(
        root.join("runtime").join("tasks").join("routex-run.exe"),
        b"task",
    )
    .expect("task helper should be written");
    fs::write(
        root.join("runtime")
            .join("tools")
            .join("enableLoopback.exe"),
        b"tool",
    )
    .expect("runtime tool should be written");
    fs::write(
        root.join("runtime").join("work").join("config.yaml"),
        b"mode: rule",
    )
    .expect("runtime config should be written");
    fs::write(root.join("runtime").join("test").join("cache.db"), b"cache")
        .expect("legacy check cache should be written");
    fs::write(legacy_ui.join("index.html"), b"ui").expect("ui file should be written");
    write_json_file(
        &root.join("config").join(CONTROLLED_CONFIG_FILE),
        &json!({
            "external-ui": "ui/zashboard",
            "external-ui-name": "zashboard"
        }),
    )
    .expect("controlled config should be written");

    migrate_app_data_layout(&root).expect("layout migration should succeed");
    migrate_app_data_layout(&root).expect("layout migration should be idempotent");
    migrate_legacy_runtime_check_dir(&root.join("runtime"))
        .expect("legacy check directory should migrate");

    assert!(root.join("bin").join("mihomo.exe").is_file());
    assert!(root.join("bin").join("routex-run.exe").is_file());
    assert!(root.join("bin").join("enableLoopback.exe").is_file());
    assert!(!root.join("core").exists());
    assert!(root
        .join("runtime")
        .join("tasks")
        .join("routex-run.exe")
        .is_file());
    assert!(root.join("runtime").join("config.yaml").is_file());
    assert!(!root.join("runtime").join("work").exists());
    assert!(!root.join("runtime").join("tools").exists());
    assert!(root
        .join("runtime")
        .join("check")
        .join("cache.db")
        .is_file());
    assert!(!root.join("runtime").join("test").exists());
    assert!(root
        .join("runtime")
        .join("ui")
        .join("zashboard")
        .join("index.html")
        .is_file());
    assert!(!root
        .join("runtime")
        .join("ui")
        .join("zashboard")
        .join("zashboard")
        .exists());
    let controlled = read_json_file::<Value>(&root.join("config").join(CONTROLLED_CONFIG_FILE))
        .expect("controlled config should be readable")
        .expect("controlled config should exist");
    assert_eq!(
        controlled.get("external-ui").and_then(Value::as_str),
        Some("ui")
    );

    cleanup_legacy_runtime_tasks(&root).expect("legacy task compatibility files should be removed");
    assert!(!root.join("runtime").join("tasks").exists());

    fs::remove_dir_all(&root).expect("migration fixture should be removed");
}

#[cfg(target_os = "windows")]
#[test]
fn windows_app_data_root_migration_renames_legacy_root() {
    let base = migration_test_dir("root-migration");
    let legacy_root = base.join(LEGACY_WINDOWS_APP_DATA_DIR_NAME);
    fs::create_dir_all(legacy_root.join("config")).expect("legacy app data root should be created");
    fs::write(legacy_root.join("config").join(APP_CONFIG_FILE), b"{}")
        .expect("legacy app config should be written");

    let root = migrate_windows_app_data_root(&base).expect("root migration should succeed");

    assert_eq!(root, base.join(WINDOWS_APP_DATA_DIR_NAME));
    assert!(root.join("config").join(APP_CONFIG_FILE).is_file());
    assert!(!legacy_root.exists());

    fs::remove_dir_all(&base).expect("migration fixture should be removed");
}

#[cfg(target_os = "windows")]
#[test]
fn windows_app_data_root_migration_preserves_newer_conflicts() {
    let base = migration_test_dir("root-merge");
    let root = base.join(WINDOWS_APP_DATA_DIR_NAME);
    let legacy_root = base.join(LEGACY_WINDOWS_APP_DATA_DIR_NAME);
    fs::create_dir_all(root.join("config")).expect("new app data root should be created");
    fs::create_dir_all(legacy_root.join("config")).expect("legacy app data root should be created");
    fs::write(root.join("config").join(APP_CONFIG_FILE), b"new")
        .expect("new app config should be written");
    fs::write(legacy_root.join("config").join(APP_CONFIG_FILE), b"legacy")
        .expect("legacy app config should be written");
    fs::write(
        legacy_root.join("config").join(TRAFFIC_STATS_FILE),
        b"stats",
    )
    .expect("legacy traffic stats should be written");

    migrate_windows_app_data_root(&base).expect("root merge should succeed");

    assert_eq!(
        fs::read(root.join("config").join(APP_CONFIG_FILE))
            .expect("new app config should remain readable"),
        b"new"
    );
    assert!(root.join("config").join(TRAFFIC_STATS_FILE).is_file());
    assert!(!legacy_root.exists());

    fs::remove_dir_all(&base).expect("migration fixture should be removed");
}

#[test]
fn traffic_byte_totals_do_not_depend_on_sampling_interval() {
    let root = tempfile::tempdir().unwrap();
    let now = OffsetDateTime::from_unix_timestamp(1_800_000_000).unwrap();
    for (name, samples, interval_ms) in [("fast", 10, 500), ("slow", 5, 1000)] {
        let path = root.path().join(name);
        let mut buffer = TrafficStatsBuffer::default();
        let delta = 2000 * interval_ms / 1000;
        for _ in 0..samples {
            assert_eq!(
                traffic_rate(delta, Duration::from_millis(interval_ms)),
                2000
            );
            buffer.record(&path, delta, delta * 2, now).unwrap();
        }
        buffer.flush(&path, true).unwrap();
        let stats: TrafficStatsStore = read_json_file(&path).unwrap().unwrap();
        assert_eq!(
            (stats.session_upload, stats.session_download),
            (10_000, 20_000)
        );
        assert_eq!(stats.hourly[0].upload, 10_000);
        assert_eq!(stats.daily[0].download, 20_000);
    }
    assert_eq!(traffic_delta(120, 100), 20);
    assert_eq!(traffic_delta(8, 100), 8);
    assert_eq!(traffic_rate(u64::MAX, Duration::from_millis(1)), u64::MAX);
}

#[test]
fn traffic_buffer_keeps_hour_boundaries_and_retries_failed_writes() {
    let root = tempfile::tempdir().unwrap();
    let path = root.path().join("stats.json");
    let mut buffer = TrafficStatsBuffer::default();
    let first = time::macros::datetime!(2026-11-18 23:59:59 UTC);
    buffer.record(&path, 30, 60, first).unwrap();
    buffer.flush(&path, false).unwrap();
    buffer
        .record(&path, 70, 140, first + time::Duration::seconds(2))
        .unwrap();
    buffer.flush(&path, false).unwrap();
    let on_disk: TrafficStatsStore = read_json_file(&path).unwrap().unwrap();
    assert_eq!(on_disk.session_upload, 30);
    assert_eq!(buffer.load(&path).unwrap().session_upload, 100);
    let blocked = root.path().join("blocked");
    fs::create_dir(&blocked).unwrap();
    assert!(buffer.flush(&blocked, true).is_err());
    buffer.flush(&path, true).unwrap();
    let saved: TrafficStatsStore = read_json_file(&path).unwrap().unwrap();
    assert_eq!(saved.session_upload, 100);
    assert_eq!(saved.daily.len(), 2);
    assert_eq!(saved.hourly[0].hour, "2026-11-18-23");
    assert_eq!(saved.hourly[1].hour, "2026-11-19-00");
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

#[test]
fn file_replacement_rolls_back_failed_install_or_start_and_keeps_success() {
    let root = tempfile::tempdir().unwrap();
    let target = root.path().join("core");
    let candidate = root.path().join("new");
    fs::write(&target, b"old core").unwrap();
    assert!(replace_file_with_rollback(&candidate, &target, || Ok(())).is_err());
    assert_eq!(fs::read(&target).unwrap(), b"old core");
    fs::write(&candidate, b"new core").unwrap();
    let failed: Result<(), String> = replace_file_with_rollback(&candidate, &target, || {
        assert_eq!(fs::read(&target).unwrap(), b"new core");
        Err("start failed".to_string())
    });
    assert_eq!(failed.unwrap_err(), "start failed");
    assert_eq!(fs::read(&target).unwrap(), b"old core");
    fs::write(&candidate, b"new core").unwrap();
    replace_file_with_rollback(&candidate, &target, || Ok(())).unwrap();
    assert_eq!(fs::read(&target).unwrap(), b"new core");
    assert_eq!(fs::read_dir(root.path()).unwrap().count(), 1);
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
fn failed_sysproxy_change_invalidates_signature_so_compensation_runs() {
    let cache = Mutex::new(Some("pac-enabled".to_string()));
    let mut pac_running = true;
    let failed = apply_sysproxy_signature(&cache, "disabled".to_string(), || {
        pac_running = false;
        Err("service command failed".to_string())
    });
    assert!(failed.is_err());
    assert!(!pac_running);
    apply_sysproxy_signature(&cache, "pac-enabled".to_string(), || {
        pac_running = true;
        Ok(())
    })
    .unwrap();
    assert!(pac_running);
    apply_sysproxy_signature(&cache, "pac-enabled".to_string(), || {
        panic!("a successful unchanged state should still be deduplicated")
    })
    .unwrap();
}

#[test]
fn realtime_traffic_remains_instantaneous_when_history_cannot_load() {
    let root = tempfile::tempdir().unwrap();
    let path = root.path().join("traffic.json");
    fs::write(&path, b"{invalid history").unwrap();
    let mut history = TrafficStatsBuffer::default();
    let mut sampler = TrafficSampler::default();
    let start = Instant::now();
    let now = time::macros::datetime!(2026-11-18 16:00 UTC);
    assert_eq!(sampler.sample(100, 200, start), (0, 0));
    assert_eq!(
        sampler.sample(1100, 2200, start + Duration::from_millis(500)),
        (2000, 4000)
    );
    let (upload, download) = sampler.pending_delta();
    assert!(history.record(&path, upload, download, now).is_err());
    // Idle traffic must immediately become zero even while historical loading keeps failing.
    assert_eq!(
        sampler.sample(1100, 2200, start + Duration::from_secs(1)),
        (0, 0)
    );
    let (upload, download) = sampler.pending_delta();
    assert!(history.record(&path, upload, download, now).is_err());
    write_json_file(&path, &TrafficStatsStore::default()).unwrap();
    assert_eq!(
        history.record(&path, upload, download, now).unwrap(),
        (1000, 2000)
    );
    sampler.commit_recording();
    assert_eq!(
        sampler.sample(1600, 3200, start + Duration::from_millis(1500)),
        (1000, 2000)
    );
    let (upload, download) = sampler.pending_delta();
    assert_eq!(
        history.record(&path, upload, download, now).unwrap(),
        (1500, 3000)
    );
}

#[test]
fn trailing_brace_in_traffic_history_is_recovered_with_an_exact_backup() {
    let root = tempfile::tempdir().unwrap();
    let path = root.path().join("traffic-stats.json");
    let stats = TrafficStatsStore {
        session_upload: 1234,
        session_download: 5678,
        ..Default::default()
    };
    let mut bytes = serde_json::to_vec(&stats).unwrap();
    bytes.extend_from_slice(b"}\n");
    fs::write(&path, &bytes).unwrap();
    let restored = read_traffic_stats_file(&path).unwrap().unwrap();
    assert_eq!(
        (restored.session_upload, restored.session_download),
        (1234, 5678)
    );
    assert!(read_json_file::<TrafficStatsStore>(&path)
        .unwrap()
        .is_some());
    let backups = fs::read_dir(root.path())
        .unwrap()
        .map(|entry| entry.unwrap().path())
        .filter(|file| file.extension().is_some_and(|ext| ext == "bak"))
        .collect::<Vec<_>>();
    assert_eq!(backups.len(), 1);
    assert_eq!(fs::read(&backups[0]).unwrap(), bytes);
    read_traffic_stats_file(&path).unwrap();
    assert_eq!(fs::read_dir(root.path()).unwrap().count(), 2);
}

#[test]
fn unrelated_traffic_history_corruption_is_left_untouched() {
    let root = tempfile::tempdir().unwrap();
    let path = root.path().join("traffic-stats.json");
    for bytes in [
        b"{invalid".to_vec(),
        b"{}garbage".to_vec(),
        format!(
            "{}null",
            serde_json::to_string(&TrafficStatsStore::default()).unwrap()
        )
        .into_bytes(),
    ] {
        fs::write(&path, &bytes).unwrap();
        assert!(read_traffic_stats_file(&path).is_err());
        assert_eq!(fs::read(&path).unwrap(), bytes);
        assert_eq!(fs::read_dir(root.path()).unwrap().count(), 1);
    }
}

#[test]
fn runtime_check_dir_matches_work_dir_child() {
    let work_dir = PathBuf::from("runtime/profiles/p1");
    assert_eq!(
        runtime_check_dir_for_work_dir(&work_dir),
        work_dir.join(RUNTIME_CHECK_DIR_NAME)
    );
}

#[test]
fn single_path_segment_rejects_traversal_and_reserved_names() {
    assert_eq!(validate_single_path_segment("abc-123", "订阅 ID").unwrap(), "abc-123");
    assert_eq!(
        validate_single_path_segment("ocean.css", "主题文件名").unwrap(),
        "ocean.css"
    );

    for invalid in ["", "   ", ".", "..", "../app", "a/b", r"a\b", "C:a", "CON", "nul.css", "a."] {
        assert!(
            validate_single_path_segment(invalid, "测试名").is_err(),
            "expected {invalid:?} to be rejected"
        );
    }

    assert!(validate_override_extension("yaml").is_ok());
    assert!(validate_override_extension("js").is_ok());
    assert!(validate_override_extension("log").is_ok());
    assert!(validate_override_extension("exe").is_err());
    assert!(validate_override_extension("../yaml").is_err());
}

#[test]
fn path_root_guard_allows_children_and_blocks_traversal() {
    let root = tempfile::tempdir().unwrap();
    let work_dir = root.path().join("runtime");
    let safe_dir = root.path().join("safe");
    fs::create_dir_all(&work_dir).unwrap();
    fs::create_dir_all(&safe_dir).unwrap();

    let nested = work_dir.join("ruleset/new.yaml");
    assert!(resolve_path_within_roots(&nested, std::slice::from_ref(&work_dir)).is_ok());

    let escaped = work_dir.join("../safe/secret.yaml");
    assert!(resolve_path_within_roots(&escaped, std::slice::from_ref(&work_dir)).is_err());
    assert!(resolve_path_within_roots(&escaped, &[work_dir, safe_dir]).is_ok());
}

#[test]
fn authorized_read_path_requires_picker_grant_or_internal_root() {
    let root = tempfile::tempdir().unwrap();
    let internal = root.path().join("internal");
    let external = root.path().join("external");
    fs::create_dir_all(&internal).unwrap();
    fs::create_dir_all(&external).unwrap();

    let internal_file = internal.join("config.yaml");
    let external_file = external.join("secret.yaml");
    fs::write(&internal_file, "mode: rule").unwrap();
    fs::write(&external_file, "secret").unwrap();

    let empty = HashSet::new();
    assert!(is_authorized_read_path(
        &internal_file.to_string_lossy(),
        &empty,
        std::slice::from_ref(&internal)
    )
    .is_ok());
    assert!(is_authorized_read_path(
        &external_file.to_string_lossy(),
        &empty,
        std::slice::from_ref(&internal)
    )
    .is_err());

    let mut granted = HashSet::new();
    granted.insert(canonicalize_path_with_tail(&external_file).unwrap());
    assert!(
        is_authorized_read_path(&external_file.to_string_lossy(), &granted, &[internal]).is_ok()
    );
}

#[test]
fn core_permission_targets_allow_only_known_cores() {
    assert_eq!(
        validate_core_permission_targets(None).unwrap(),
        vec!["mihomo".to_string(), "mihomo-alpha".to_string()]
    );
    assert_eq!(
        validate_core_permission_targets(Some(vec!["mihomo".to_string()])).unwrap(),
        vec!["mihomo".to_string()]
    );
    assert!(validate_core_permission_targets(Some(vec!["bash".to_string()])).is_err());
    assert!(validate_core_permission_targets(Some(vec!["../mihomo".to_string()])).is_err());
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
fn process_memory_snapshot_collects_current_pid_without_panicking() {
    let snapshot = collect_process_memory_snapshot();
    assert_eq!(snapshot["pid"].as_u64(), Some(u64::from(std::process::id())));
    assert!(snapshot["residentSetKb"].as_u64().is_some());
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

#[test]
fn geo_detection_identifies_required_keys_across_modes_rules_and_dns() {
    let basic_mmdb = json!({
        "geodata-mode": false,
        "rules": ["GEOIP,CN,DIRECT", "GEOSITE,google,Proxy", "MATCH,DIRECT"]
    });
    assert_eq!(detect_required_geo_keys(&basic_mmdb), vec!["geosite", "mmdb"]);

    let dat_and_asn = json!({
        "geodata-mode": true,
        "rules": ["IP-ASN,13335,DIRECT", "SRC-GEOIP,CN,DIRECT", "MATCH,DIRECT"],
        "rule-providers": {
            "inline": { "type": "inline", "payload": ["GEOSITE,cn,DIRECT"] }
        }
    });
    assert_eq!(
        detect_required_geo_keys(&dat_and_asn),
        vec!["geoip", "geosite", "asn"]
    );

    let dns_only = json!({
        "geodata-mode": false,
        "dns": {
            "nameserver-policy": { "geosite:cn": "223.5.5.5" },
            "fake-ip-filter": ["geoip:private"]
        },
        "rules": ["MATCH,DIRECT"]
    });
    assert_eq!(detect_required_geo_keys(&dns_only), vec!["geosite", "mmdb"]);

    let empty = json!({ "rules": ["MATCH,DIRECT"] });
    assert!(detect_required_geo_keys(&empty).is_empty());

    assert_eq!(
        detect_missing_geo_keys_from_error(
            "can't initial ASN: can't download ASN.mmdb",
            &dat_and_asn
        ),
        vec!["asn"]
    );
    assert!(is_missing_geo_data_error(
        "can't initial ASN: open ASN.mmdb: no such file or directory",
        &json!({ "rules": ["IP-ASN,13335,DIRECT"] })
    ));
}

#[test]
fn geo_download_candidates_expand_mirrors_and_unwrap_github_prefixes() {
    let candidates = build_geo_download_candidates(
        "asn",
        Some("https://mirror.example.com/https://github.com/MetaCubeX/meta-rules-dat/releases/download/latest/GeoLite2-ASN.mmdb"),
        None,
    )
    .expect("valid candidates should build");

    assert_eq!(
        candidates[0],
        "https://mirror.example.com/https://github.com/MetaCubeX/meta-rules-dat/releases/download/latest/GeoLite2-ASN.mmdb"
    );
    assert!(candidates.contains(
        &"https://github.com/MetaCubeX/meta-rules-dat/releases/download/latest/GeoLite2-ASN.mmdb"
            .to_string()
    ));
    assert!(candidates.contains(
        &"https://ghfast.top/https://github.com/MetaCubeX/meta-rules-dat/releases/download/latest/GeoLite2-ASN.mmdb"
            .to_string()
    ));
    assert!(candidates.contains(
        &"https://gh-proxy.com/https://github.com/MetaCubeX/meta-rules-dat/releases/download/latest/GeoLite2-ASN.mmdb"
            .to_string()
    ));
}

#[test]
fn geo_streaming_validation_and_range_header_parser_handle_valid_and_invalid_inputs() {
    assert_eq!(
        parse_content_range_header("bytes 512-1023/2048"),
        Some((512, Some(2048)))
    );
    assert_eq!(
        parse_content_range_header("Bytes 0-99/*"),
        Some((0, None))
    );
    assert_eq!(parse_content_range_header("invalid"), None);

    let root = migration_test_dir("geo-file-validate");
    fs::create_dir_all(&root).unwrap();
    let dat_path = root.join("geoip.dat");
    fs::write(&dat_path, [0x0a, 0x03, b'a', b'b', b'c']).unwrap();
    assert!(validate_geo_data_file("geoip", &dat_path).is_ok());

    let truncated_dat = root.join("bad.dat");
    fs::write(&truncated_dat, [0x0a, 0x10, 0x01]).unwrap();
    assert!(validate_geo_data_file("geoip", &truncated_dat).is_err());

    let mut mmdb = vec![0u8; 64];
    mmdb.extend_from_slice(b"\xAB\xCD\xEFMaxMind.commeta");
    let mmdb_path = root.join("ASN.mmdb");
    fs::write(&mmdb_path, mmdb).unwrap();
    assert!(validate_geo_data_file("asn", &mmdb_path).is_ok());

    fs::remove_dir_all(&root).unwrap();
}

#[test]
fn geo_resumable_download_supports_206_range_and_if_range_version_reset() {
    let mut payload = vec![0x41u8; 512];
    payload.extend_from_slice(b"\xAB\xCD\xEFMaxMind.com");
    let split_point = 256usize;

    let listener = TcpListener::bind("127.0.0.1:0").expect("bind localhost mock server");
    let addr = listener.local_addr().unwrap();
    let expected = payload.clone();

    let server_thread = thread::spawn(move || {
        use std::io::BufRead;
        for step in 0..3 {
            let (mut stream, _) = listener.accept().expect("accept request");
            let mut reader = std::io::BufReader::new(stream.try_clone().unwrap());
            let mut headers = Vec::new();
            loop {
                let mut line = String::new();
                if reader.read_line(&mut line).unwrap() == 0 {
                    break;
                }
                let trimmed = line.trim_end_matches(['\r', '\n']).to_string();
                if trimmed.is_empty() {
                    break;
                }
                headers.push(trimmed.to_ascii_lowercase());
            }

            if step == 0 {
                // Attempt 1: send partial bytes then abruptly close socket
                let head = format!(
                    "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nETag: \"v1\"\r\nConnection: close\r\n\r\n",
                    expected.len()
                );
                let _ = stream.write_all(head.as_bytes());
                let _ = stream.write_all(&expected[..split_point]);
                let _ = stream.flush();
            } else if step == 1 {
                // Attempt 2: verify Range & If-Range headers, then respond with 206 remainder
                assert!(headers
                    .iter()
                    .any(|h| h == &format!("range: bytes={split_point}-")));
                assert!(headers.iter().any(|h| h == "if-range: \"v1\""));
                let remainder = &expected[split_point..];
                let head = format!(
                    "HTTP/1.1 206 Partial Content\r\nContent-Range: bytes {}-{}/{}\r\nContent-Length: {}\r\nETag: \"v1\"\r\nConnection: close\r\n\r\n",
                    split_point,
                    expected.len() - 1,
                    expected.len(),
                    remainder.len()
                );
                let _ = stream.write_all(head.as_bytes());
                let _ = stream.write_all(remainder);
                let _ = stream.flush();
            } else {
                // Step 3: new ETag -> server sends 200 OK resetting stale .part
                let head = format!(
                    "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nETag: \"v2\"\r\nConnection: close\r\n\r\n",
                    expected.len()
                );
                let _ = stream.write_all(head.as_bytes());
                let _ = stream.write_all(&expected);
                let _ = stream.flush();
            }
        }
    });

    let root = migration_test_dir("geo-resume");
    fs::create_dir_all(&root).unwrap();
    let part_path = root.join("ASN.mmdb.part");
    let meta_path = root.join("ASN.mmdb.part.json");
    let clients = vec![Client::builder().no_proxy().build().unwrap()];
    let cancel = AtomicBool::new(false);
    let shutdown = AtomicBool::new(false);
    let url = format!("http://{addr}/ASN.mmdb");

    download_url_to_validated_part_with_clients(
        "asn",
        &url,
        &part_path,
        &meta_path,
        &clients,
        &cancel,
        &shutdown,
        |_, _, _, _| {},
    )
    .expect("retry attempt should resume via 206 Partial Content");
    assert_eq!(fs::read(&part_path).unwrap(), payload);

    // Truncate part cleanly while keeping v1 meta to test 200 OK full reset on ETag bump
    fs::write(&part_path, &payload[..100]).unwrap();
    download_url_to_validated_part_with_clients(
        "asn",
        &url,
        &part_path,
        &meta_path,
        &clients,
        &cancel,
        &shutdown,
        |_, _, _, _| {},
    )
    .expect("If-Range mismatch 200 OK should replace cleanly");
    assert_eq!(fs::read(&part_path).unwrap(), payload);

    server_thread.join().unwrap();
    fs::remove_dir_all(&root).unwrap();
}

#[test]
fn shared_geodata_sync_and_legacy_migration_share_across_profiles() {
    let root = migration_test_dir("geo-shared-sync");
    let geodata_dir = root.join("geodata");
    let profile_a = root.join("runtime").join("profiles").join("a");
    let profile_b = root.join("runtime").join("profiles").join("b");
    let check_b = profile_b.join(RUNTIME_CHECK_DIR_NAME);
    let bundled_dir = root.join("tools");
    fs::create_dir_all(&profile_a).unwrap();
    fs::create_dir_all(&bundled_dir).unwrap();

    fs::write(bundled_dir.join("geoip.metadb"), b"bundled-mmdb").unwrap();
    fs::write(bundled_dir.join("geosite.dat"), b"bundled-geosite").unwrap();
    fs::write(bundled_dir.join("geoip.dat"), b"bundled-geoip").unwrap();
    fs::write(profile_a.join("ASN.mmdb"), b"legacy-asn-data").unwrap();

    migrate_legacy_geodata_to_shared(&geodata_dir, std::slice::from_ref(&profile_a)).unwrap();
    assert_eq!(fs::read(geodata_dir.join("ASN.mmdb")).unwrap(), b"legacy-asn-data");

    sync_runtime_data_dir_with_shared(
        &geodata_dir,
        &profile_b,
        |name| Some(bundled_dir.join(name)),
        false,
    )
    .unwrap();
    assert_eq!(fs::read(profile_b.join("ASN.mmdb")).unwrap(), b"legacy-asn-data");
    assert_eq!(fs::read(profile_b.join("geoip.metadb")).unwrap(), b"bundled-mmdb");

    prepare_runtime_check_dir_with_shared(Some(&geodata_dir), &profile_b, &check_b).unwrap();
    assert_eq!(fs::read(check_b.join("ASN.mmdb")).unwrap(), b"legacy-asn-data");

    fs::remove_dir_all(&root).unwrap();
}


#[test]
fn geo_download_task_state_propagates_result_and_cancel_state() {
    let task = Arc::new(GeoDownloadTaskState::new("https://example.com/geoip.dat"));
    let waiter_task = task.clone();
    let handle = thread::spawn(move || waiter_task.wait());

    assert!(!task.was_reloaded());
    task.mark_reloaded();
    assert!(task.was_reloaded());
    task.finish(Ok(()));
    assert_eq!(handle.join().unwrap(), Ok(()));

    let failed_task = Arc::new(GeoDownloadTaskState::new("https://example.com/geoip.dat"));
    let waiter_failed = failed_task.clone();
    let fail_handle = thread::spawn(move || waiter_failed.wait());
    failed_task.request_cancel();
    assert!(failed_task.cancel.load(AtomicOrdering::SeqCst));
    failed_task.finish(Err("mirror timeout".to_string()));
    assert_eq!(
        fail_handle.join().unwrap(),
        Err("mirror timeout".to_string())
    );
}

#[test]
fn geodata_manifest_recovers_from_corrupt_json_and_validates_shared_file() {
    let root = tempfile::tempdir().unwrap();
    let geodata_dir = root.path().join("geodata");
    fs::create_dir_all(&geodata_dir).unwrap();
    let dat_path = geodata_dir.join("geoip.dat");
    fs::write(&dat_path, b"not-a-valid-geodata-binary").unwrap();
    fs::write(geodata_dir.join("manifest.json"), b"{corrupt json").unwrap();

    assert!(!is_shared_geodata_valid(&geodata_dir, "geoip").unwrap());

    let (sha256, len) = compute_file_sha256_and_len(&dat_path).unwrap();
    record_manifest_entry(
        &geodata_dir,
        "geoip",
        "geoip.dat",
        len,
        sha256,
        "downloaded",
    )
    .unwrap();
    assert!(is_shared_geodata_valid(&geodata_dir, "geoip").unwrap());

    // 文件内容被篡改后，即使非空也应判为不可用
    fs::write(&dat_path, b"tampered-payload-diff-bytes!").unwrap();
    assert!(!is_shared_geodata_valid(&geodata_dir, "geoip").unwrap());
}

#[test]
fn network_detection_stop_check_detects_shutdown_and_channel_signals() {
    let state = CoreState::default();
    let (tx, rx) = mpsc::channel();
    assert!(!should_stop_network_detection(&state, &rx));

    tx.send(()).unwrap();
    assert!(should_stop_network_detection(&state, &rx));

    let (_tx2, rx2) = mpsc::channel::<()>();
    drop(_tx2);
    assert!(should_stop_network_detection(&state, &rx2));

    let (tx3, rx3) = mpsc::channel::<()>();
    state.shutdown_started.store(true, AtomicOrdering::SeqCst);
    assert!(should_stop_network_detection(&state, &rx3));
    drop(tx3);
}


#[test]
fn windows_pe_check_accepts_minimal_pe_header_and_rejects_html_or_truncated_files() {
    let dir = tempfile::tempdir().unwrap();
    let valid_pe = dir.path().join("enableLoopback.exe");
    let mut bytes = vec![0_u8; 128];
    bytes[0..2].copy_from_slice(b"MZ");
    bytes[60..64].copy_from_slice(&64_u32.to_le_bytes());
    bytes[64..68].copy_from_slice(b"PE\0\0");
    fs::write(&valid_pe, &bytes).unwrap();
    assert!(is_valid_windows_pe_file(&valid_pe));

    let html_fake = dir.path().join("bad.exe");
    fs::write(&html_fake, b"<html>404 Not Found</html>").unwrap();
    assert!(!is_valid_windows_pe_file(&html_fake));

    let truncated = dir.path().join("short.exe");
    fs::write(&truncated, b"MZ").unwrap();
    assert!(!is_valid_windows_pe_file(&truncated));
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

#[test]
fn merge_profile_nodes_blocks_provider_path_traversal_and_absolute_paths() {
    let mut primary = json!({
        "proxies": [],
        "proxy-groups": [],
        "proxy-providers": {}
    });
    let secondary = json!({
        "proxies": [],
        "proxy-groups": [],
        "proxy-providers": {
            "safe": { "type": "file", "path": "./providers/safe.yaml" },
            "dotdot": { "type": "file", "path": "../../secret.yaml" },
            "nested_escape": { "type": "file", "path": "a/../../secret.yaml" },
            "abs_unix": { "type": "file", "path": "/etc/passwd" },
            "abs_win": { "type": "file", "path": "C:\\Users\\secret.yaml" },
            "unc_win": { "type": "file", "path": "\\\\server\\share\\file.yaml" }
        }
    });

    let member = merge_profile_nodes(&mut primary, &secondary, "B", "Backup");
    assert_eq!(member.providers, vec!["safe"]);
    assert_eq!(member.discarded_providers.len(), 5);
    assert_eq!(
        primary["proxy-providers"]["safe"]["path"],
        "merged-profiles/B/providers/safe.yaml"
    );
    assert!(primary["proxy-providers"].get("dotdot").is_none());
    assert!(primary["proxy-providers"].get("nested_escape").is_none());
    assert!(primary["proxy-providers"].get("abs_unix").is_none());
    assert!(primary["proxy-providers"].get("abs_win").is_none());
    assert!(primary["proxy-providers"].get("unc_win").is_none());

    let mut invalid = json!({ "path": "./../escape.yaml" });
    assert!(rewrite_provider_path(&mut invalid, "B").is_err());
}

#[test]
fn webdav_streaming_reader_restores_from_temp_file_and_rejects_oversized_archive() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path().join("config");
    fs::create_dir_all(&root).unwrap();

    let mut buffer = Vec::new();
    {
        let cursor = std::io::Cursor::new(&mut buffer);
        let mut writer = zip::ZipWriter::new(cursor);
        let options: zip::write::FileOptions<'_, '_, ()> = zip::write::FileOptions::default();
        writer.start_file(APP_CONFIG_FILE, options).unwrap();
        std::io::Write::write_all(&mut writer, br#"{"language":"zh-CN"}"#).unwrap();
        writer.finish().unwrap();
    }

    let mut file = tempfile::tempfile().unwrap();
    std::io::Write::write_all(&mut file, &buffer).unwrap();
    std::io::Seek::seek(&mut file, std::io::SeekFrom::Start(0)).unwrap();
    let len = buffer.len() as u64;

    restore_webdav_backup_reader_to_root(&root, file, len).unwrap();
    assert!(root.join(APP_CONFIG_FILE).is_file());

    let oversized = restore_webdav_backup_reader_to_root(
        &root,
        std::io::Cursor::new(Vec::<u8>::new()),
        512 * 1024 * 1024 + 1,
    );
    assert!(oversized.is_err());
}
