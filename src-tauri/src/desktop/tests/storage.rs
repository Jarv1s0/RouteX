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
