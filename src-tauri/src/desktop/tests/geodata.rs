use super::*;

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
