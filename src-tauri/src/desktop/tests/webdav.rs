use super::*;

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
fn webdav_restore_preserves_local_credentials_and_permission_mode() {
    let parent = tempfile::tempdir().unwrap();
    let root = parent.path().join("config");
    fs::create_dir(&root).unwrap();
    fs::write(
        root.join(APP_CONFIG_FILE),
        br#"{
            "language": "en-US",
            "webdavPassword": "local-webdav-password",
            "githubToken": "local-github-token",
            "serviceAuthKey": "local-service-key",
            "corePermissionMode": "service"
        }"#,
    )
    .unwrap();

    let bytes = test_backup_archive(&[(
        APP_CONFIG_FILE,
        r#"{
            "language": "zh-CN",
            "webdavUrl": "https://dav.jianguoyun.com/dav/",
            "webdavUsername": "user@example.com",
            "webdavPassword": "remote-password-should-be-ignored",
            "serviceAuthKey": "remote-service-key-should-be-ignored",
            "corePermissionMode": "elevated"
        }"#,
    )]);

    restore_webdav_backup_to_root(&root, &bytes).unwrap();

    assert_eq!(
        read_json_file::<Value>(&root.join(APP_CONFIG_FILE)).unwrap(),
        Some(json!({
            "language": "zh-CN",
            "webdavUrl": "https://dav.jianguoyun.com/dav/",
            "webdavUsername": "user@example.com",
            "webdavPassword": "local-webdav-password",
            "githubToken": "local-github-token",
            "serviceAuthKey": "local-service-key",
            "corePermissionMode": "service"
        }))
    );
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
fn webdav_backup_sanitizes_auto_backup_runtime_metadata() {
    let app_config = br#"{
  "webdavAutoBackup": true,
  "webdavMaxBackups": 10,
  "webdavLastBackupAt": 1735100000000,
  "webdavLastBackupError": "network timeout",
  "webdavBackupPending": true
}"#;

    let sanitized = sanitize_webdav_backup_entry(Path::new(APP_CONFIG_FILE), app_config.to_vec())
        .expect("app config should sanitize");
    let value = serde_json::from_slice::<Value>(&sanitized).expect("sanitized JSON should parse");

    assert_eq!(value.get("webdavAutoBackup").and_then(Value::as_bool), Some(true));
    assert_eq!(value.get("webdavMaxBackups").and_then(Value::as_u64), Some(10));
    assert!(value.get("webdavLastBackupAt").is_none());
    assert!(value.get("webdavLastBackupError").is_none());
    assert!(value.get("webdavBackupPending").is_none());
}

#[test]
fn select_webdav_backups_to_prune_keeps_newest_managed_archives() {
    let names = vec![
        "routex-2026-12-20_10-00-00.zip".to_string(),
        "routex-2026-12-23_10-00-00.zip".to_string(),
        "routex-2026-12-22_10-00-00.zip".to_string(),
        "routex-2026-12-21_10-00-00.zip".to_string(),
        "manual-export.zip".to_string(),
        "notes.txt".to_string(),
        "routex-2026-12-23_10-00-00.zip".to_string(),
    ];

    assert_eq!(
        select_webdav_backups_to_prune(&names, 2),
        vec![
            "routex-2026-12-21_10-00-00.zip".to_string(),
            "routex-2026-12-20_10-00-00.zip".to_string(),
        ]
    );
    assert!(select_webdav_backups_to_prune(&names, 0).is_empty());
    assert!(select_webdav_backups_to_prune(&names, 10).is_empty());
}

#[test]
fn webdav_auto_backup_trigger_filters_internal_metadata_and_same_url_profile_refresh() {
    assert!(!app_config_patch_triggers_webdav_backup(&json!({
        "webdavLastBackupAt": 12345,
        "webdavLastBackupError": Value::Null,
        "webdavBackupPending": false,
    })));
    assert!(app_config_patch_triggers_webdav_backup(&json!({
        "webdavLastBackupAt": 12345,
        "language": "en-US",
    })));

    let existing_remote = ProfileItemData {
        id: "p1".to_string(),
        item_type: "remote".to_string(),
        name: "Sub".to_string(),
        url: Some("https://example.com/sub.yaml".to_string()),
        fingerprint: None,
        ua: None,
        file: None,
        verify: None,
        interval: Some(1440),
        home: None,
        updated: Some(100),
        extra: None,
        override_ids: None,
        use_proxy: Some(false),
        auto_update: Some(true),
        locked: None,
    };

    let same_url_refresh = ProfileItemInput {
        id: Some("p1".to_string()),
        item_type: Some("remote".to_string()),
        url: Some("https://example.com/sub.yaml".to_string()),
        ..Default::default()
    };
    assert!(!profile_submission_triggers_webdav_backup(
        Some(&existing_remote),
        &same_url_refresh
    ));

    let changed_url = ProfileItemInput {
        id: Some("p1".to_string()),
        item_type: Some("remote".to_string()),
        url: Some("https://example.com/new-sub.yaml".to_string()),
        ..Default::default()
    };
    assert!(profile_submission_triggers_webdav_backup(
        Some(&existing_remote),
        &changed_url
    ));

    let changed_metadata = ProfileItemInput {
        id: Some("p1".to_string()),
        item_type: Some("remote".to_string()),
        url: Some("https://example.com/sub.yaml".to_string()),
        interval: Some(720),
        ..Default::default()
    };
    assert!(profile_submission_triggers_webdav_backup(
        Some(&existing_remote),
        &changed_metadata
    ));
    assert!(profile_submission_triggers_webdav_backup(None, &same_url_refresh));
}

#[test]
fn webdav_auto_backup_signal_reset_clears_pending_and_retry_deadlines() {
    let now = Instant::now();
    let mut pending_deadline = None;
    let mut retry_at = Some(now + Duration::from_secs(60));

    assert!(apply_auto_backup_signal(
        WebdavAutoBackupSignal::ConfigChanged,
        &mut pending_deadline,
        &mut retry_at,
        now
    ));
    assert_eq!(pending_deadline, Some(now + Duration::from_secs(30)));
    assert_eq!(retry_at, None);

    retry_at = Some(now + Duration::from_secs(120));
    assert!(apply_auto_backup_signal(
        WebdavAutoBackupSignal::Reset,
        &mut pending_deadline,
        &mut retry_at,
        now
    ));
    assert_eq!(pending_deadline, None);
    assert_eq!(retry_at, None);

    assert!(!apply_auto_backup_signal(
        WebdavAutoBackupSignal::Shutdown,
        &mut pending_deadline,
        &mut retry_at,
        now
    ));
}

#[test]
fn webdav_next_auto_backup_wait_picks_earliest_deadline() {
    let now = Instant::now();
    assert_eq!(next_auto_backup_wait(None, None, now), None);
    assert_eq!(
        next_auto_backup_wait(Some(now + Duration::from_secs(30)), None, now),
        Some(Duration::from_secs(30))
    );
    assert_eq!(
        next_auto_backup_wait(
            Some(now + Duration::from_secs(30)),
            Some(now + Duration::from_secs(10)),
            now
        ),
        Some(Duration::from_secs(10))
    );
    assert_eq!(
        next_auto_backup_wait(Some(now - Duration::from_secs(5)), None, now),
        Some(Duration::ZERO)
    );
}

#[test]
fn webdav_auto_backup_failure_notifies_only_on_first_transition_from_clean_state() {
    assert!(should_notify_webdav_auto_backup_failure(None));
    assert!(should_notify_webdav_auto_backup_failure(Some("")));
    assert!(should_notify_webdav_auto_backup_failure(Some("   ")));
    assert!(!should_notify_webdav_auto_backup_failure(Some(
        "503 Service Unavailable"
    )));
}

#[test]
fn webdav_backup_excludes_local_traffic_stats_and_corrupt_backups() {
    assert!(!should_include_in_webdav_backup(Path::new(
        "traffic-stats.json"
    )));
    assert!(!should_include_in_webdav_backup(Path::new(
        "traffic-stats-corrupt-abc123.bak"
    )));
    assert!(should_include_in_webdav_backup(Path::new(APP_CONFIG_FILE)));
    assert!(should_include_in_webdav_backup(Path::new(
        "profiles/p1.yaml"
    )));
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

#[test]
fn webdav_auto_backup_config_requires_password_when_username_is_present() {
    let base = WebdavConfig {
        url: "https://dav.jianguoyun.com/dav/".to_string(),
        username: "alice@example.com".to_string(),
        password: "app-password".to_string(),
        dir: "routex".to_string(),
        auto_backup: true,
        max_backups: 10,
        backup_pending: true,
    };

    assert!(has_usable_webdav_auto_backup_config(&base));
    assert!(!has_usable_webdav_auto_backup_config(&WebdavConfig {
        auto_backup: false,
        ..base.clone()
    }));
    assert!(!has_usable_webdav_auto_backup_config(&WebdavConfig {
        url: "   ".to_string(),
        ..base.clone()
    }));
    assert!(!has_usable_webdav_auto_backup_config(&WebdavConfig {
        password: String::new(),
        ..base.clone()
    }));
    assert!(!has_usable_webdav_auto_backup_config(&WebdavConfig {
        password: "   ".to_string(),
        ..base.clone()
    }));
    assert!(has_usable_webdav_auto_backup_config(&WebdavConfig {
        username: String::new(),
        password: String::new(),
        ..base
    }));
}
