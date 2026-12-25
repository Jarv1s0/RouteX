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
