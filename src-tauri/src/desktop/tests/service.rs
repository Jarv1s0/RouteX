use super::*;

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
