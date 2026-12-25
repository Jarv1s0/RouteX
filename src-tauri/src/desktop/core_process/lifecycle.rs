use crate::desktop::common::apply_background_command;
use crate::desktop::config_store::{read_app_config_store, read_controlled_config_store};
use crate::desktop::constants::PROFILE_CHECK_CACHE;
use crate::desktop::core_process::{check_runtime_profile, core_request, normalize_runtime_config, refine_core_start_error, validate_runtime_start_log, wait_for_core_ready, wait_for_renderer_data_ready};
use crate::desktop::dns::{recover_dns, set_public_dns};
use crate::desktop::foundation::{apply_quick_rules_disabled_state, create_id, current_timestamp_ms, merge_json, runtime_config_modified_at_ms, runtime_tun_enabled};
use crate::desktop::fs_utils::{app_geodata_dir, atomic_write_file};
use crate::desktop::models::{CachedRuntimeConfig, CoreState};
use crate::desktop::monitors::{start_core_events_monitor, stop_core_events_monitor};
use crate::desktop::network_control::cleanup_stale_tun_artifacts;
use crate::desktop::profiles::current_profile_runtime_config;
use crate::desktop::resources::{allocate_controller_address, configured_external_controller_address, controller_connect_address, ensure_mihomo_core_available};
use crate::desktop::runtime_config::{current_runtime_profile_id, read_auto_set_dns_mode, read_control_flags, read_core_name, read_diff_work_dir, read_safe_paths, sanitize_runtime_profile_value};
use crate::desktop::runtime_dir::{ensure_runtime_dirs, prepare_runtime_check_dir_with_shared, prepare_runtime_data_dir, runtime_check_dir_for_work_dir, sync_runtime_data_dir_strict};
use crate::desktop::runtime_logs::prepare_runtime_log_file;
use crate::desktop::service::client::{build_service_core_restart_payload, read_core_permission_mode, service_core_control, service_core_status_info, service_http_request_json};
use crate::desktop::*;

pub(crate) fn runtime_profile_check_cache_key(
    binary_path: &Path,
    config_yaml: &str,
) -> Result<String, String> {
    let metadata = fs::metadata(binary_path).map_err(|e| e.to_string())?;
    let modified = metadata.modified().map_err(|e| e.to_string())?;
    let digest = ring::digest::digest(&ring::digest::SHA256, config_yaml.as_bytes());
    Ok(format!(
        "{}:{}:{modified:?}:{digest:?}",
        binary_path.display(),
        metadata.len()
    ))
}

pub(crate) fn validate_runtime_candidate(
    work_dir: &Path,
    config_yaml: &str,
    validate: impl FnOnce(&Path) -> Result<(), String>,
) -> Result<(), String> {
    let check_path = work_dir.join(format!("config-candidate-{}.yaml", create_id()));
    fs::write(&check_path, config_yaml).map_err(|e| e.to_string())?;
    let result = validate(&check_path);
    let cleanup = fs::remove_file(&check_path).map_err(|e| e.to_string());
    result.and(cleanup)
}

pub(crate) fn stop_core_process(
    app: &tauri::AppHandle,
    state: &State<'_, CoreState>,
) -> Result<(), String> {
    let _ = stop_core_events_monitor(state);
    let service_managed = {
        let runtime = state.runtime.lock().map_err(|e| e.to_string())?;
        runtime.service_managed
    };

    if service_managed {
        match service_core_control(app, "/core/stop") {
            Ok(()) => {}
            Err(error)
                if error.contains("进程未运行")
                    || error.to_ascii_lowercase().contains("not running") => {}
            Err(error) => return Err(error),
        }
    }

    let mut runtime = state.runtime.lock().map_err(|e| e.to_string())?;
    if let Some(child) = runtime.child.as_mut() {
        if child.try_wait().map_err(|e| e.to_string())?.is_none() {
            let _ = child.kill();
            let _ = child.wait();
        }
    }

    runtime.child = None;
    runtime.service_managed = false;
    runtime.controller_url = None;
    runtime.controller_secret.clear();
    runtime.config_path = None;
    runtime.cached_runtime_config = None;
    Ok(())
}

pub(crate) fn reload_core_config_process(
    app: &tauri::AppHandle,
    state: &State<'_, CoreState>,
    close_connections: bool,
) -> Result<Value, String> {
    let _restart_guard = state.restart_lock.lock().map_err(|e| e.to_string())?;
    let (binary_path, work_dir, config_path, controller_address, controller_secret) = {
        let runtime = state.runtime.lock().map_err(|e| e.to_string())?;
        let binary_path = runtime
            .binary_path
            .clone()
            .ok_or_else(|| "Mihomo core is not running".to_string())?;
        let work_dir = runtime
            .work_dir
            .clone()
            .ok_or_else(|| "Mihomo work dir is not available".to_string())?;
        let config_path = runtime
            .config_path
            .clone()
            .ok_or_else(|| "Mihomo config path is not available".to_string())?;
        let controller_address = runtime
            .cached_runtime_config
            .as_ref()
            .and_then(|config| configured_external_controller_address(Some(&config.value)))
            .or_else(|| {
                runtime
                    .controller_url
                    .as_deref()
                    .map(controller_connect_address)
            })
            .filter(|value| !value.trim().is_empty())
            .ok_or_else(|| "Mihomo controller is not available".to_string())?;

        (
            binary_path,
            work_dir,
            config_path,
            controller_address,
            runtime.controller_secret.clone(),
        )
    };

    if let Some(configured_controller) =
        configured_external_controller_address(Some(&read_controlled_config_store(app)?))
    {
        if configured_controller != controller_address {
            return Err("外部控制器地址变更需要重启内核".to_string());
        }
    }

    let runtime_config = normalize_runtime_config(
        Some(&current_profile_runtime_config(app)?),
        &controller_address,
    );
    // Mihomo keeps its startup controller credentials during a hot reload.
    if runtime_config
        .get("secret")
        .and_then(Value::as_str)
        .unwrap_or_default()
        != controller_secret
    {
        return Err("外部控制器密钥变更需要重启内核".to_string());
    }
    let config_yaml = serde_yaml::to_string(&runtime_config).map_err(|e| e.to_string())?;
    let check_dir = runtime_check_dir_for_work_dir(&work_dir);

    let geodata_dir = app_geodata_dir(app)?;
    prepare_runtime_data_dir(app, &work_dir)?;
    prepare_runtime_check_dir_with_shared(Some(&geodata_dir), &work_dir, &check_dir)?;

    let safe_paths = read_safe_paths(app)?;
    let check_path = work_dir.join(format!("config-hot-reload-{}.yaml", current_timestamp_ms()));
    fs::write(&check_path, &config_yaml).map_err(|e| e.to_string())?;
    let check_result = check_runtime_profile(&binary_path, &check_path, &check_dir, &safe_paths);
    let _ = fs::remove_file(&check_path);
    check_result?;

    let previous_config = fs::read(&config_path).ok();
    atomic_write_file(&config_path, config_yaml.as_bytes())?;

    let query = [("force", "true".to_string())];
    let reload_result = core_request(
        state,
        reqwest::Method::PUT,
        "/configs",
        Some(&query),
        Some(json!({ "path": config_path.to_string_lossy() })),
    );

    if let Err(error) = reload_result {
        // A failed response can still mean the core accepted the new config.
        // Mark runtime state unknown so the outer transaction restores it.
        state
            .runtime
            .lock()
            .map_err(|e| e.to_string())?
            .cached_runtime_config = None;
        if let Some(previous_config) = previous_config {
            let _ = atomic_write_file(&config_path, &previous_config);
        }
        return Err(format!("Mihomo 热重载失败: {error}"));
    }

    {
        let mut runtime = state.runtime.lock().map_err(|e| e.to_string())?;
        if runtime.config_path.as_ref() == Some(&config_path) {
            runtime.cached_runtime_config = Some(CachedRuntimeConfig {
                path: config_path.clone(),
                modified_at_ms: runtime_config_modified_at_ms(&config_path),
                value: runtime_config.clone(),
            });
        }
    }

    if let Err(error) = wait_for_renderer_data_ready(state, &runtime_config) {
        eprintln!("[desktop.core_reload] renderer data not fully ready yet: {error}");
    }

    apply_quick_rules_disabled_state(app, state, &runtime_config)?;

    if close_connections {
        if let Err(error) = core_request(state, reqwest::Method::DELETE, "/connections", None, None)
        {
            eprintln!("[desktop.core_reload] failed to close connections: {error}");
        }
    }

    Ok(json!({
        "binaryPath": binary_path.to_string_lossy(),
        "workDir": work_dir.to_string_lossy(),
        "configPath": config_path.to_string_lossy(),
        "controller": controller_address,
        "secret": controller_secret,
    }))
}

#[allow(clippy::too_many_arguments)]
pub(crate) fn update_runtime_state(
    state: &State<'_, CoreState>,
    binary_path: PathBuf,
    work_dir: PathBuf,
    log_path: PathBuf,
    controller_client_address: String,
    config_path: PathBuf,
    runtime_config: Value,
    child: Option<Child>,
    service_managed: bool,
) -> Result<(), String> {
    let mut runtime = state.runtime.lock().map_err(|e| e.to_string())?;
    runtime.binary_path = Some(binary_path);
    runtime.work_dir = Some(work_dir);
    runtime.log_path = Some(log_path);
    runtime.controller_url = Some(format!("http://{controller_client_address}"));
    runtime.controller_secret = runtime_config
        .get("secret")
        .and_then(Value::as_str)
        .unwrap_or_default()
        .to_string();
    runtime.cached_runtime_config = Some(CachedRuntimeConfig {
        path: config_path.clone(),
        modified_at_ms: runtime_config_modified_at_ms(&config_path),
        value: runtime_config,
    });
    runtime.config_path = Some(config_path);
    runtime.child = child;
    runtime.service_managed = service_managed;
    Ok(())
}

pub(crate) fn restart_core_process(
    app: &tauri::AppHandle,
    state: &State<'_, CoreState>,
    config: Option<&Value>,
) -> Result<Value, String> {
    let _restart_guard = state.restart_lock.lock().map_err(|e| e.to_string())?;
    let core = read_core_name(app)?;
    let binary_path = ensure_mihomo_core_available(app, &core)?;
    let use_service_mode = read_core_permission_mode(app)? == "service";
    let current_profile_id = current_runtime_profile_id(app)?;
    let diff_work_dir = read_diff_work_dir(app)?;
    let safe_paths = read_safe_paths(app)?;
    let (control_dns, control_sniff) = read_control_flags(app)?;
    let (_, work_dir, log_path, test_dir) =
        ensure_runtime_dirs(app, current_profile_id.as_deref(), diff_work_dir)?;
    let mut merged_runtime_config = current_profile_runtime_config(app)?;
    if let Some(config_patch) = config {
        merge_json(&mut merged_runtime_config, config_patch);
    }
    let external_controller_address =
        configured_external_controller_address(Some(&merged_runtime_config));
    sanitize_runtime_profile_value(&mut merged_runtime_config, control_dns, control_sniff);
    let runtime_controller_address = if let Some(address) = external_controller_address.clone() {
        address
    } else {
        allocate_controller_address()?
    };
    let controller_client_address = controller_connect_address(&runtime_controller_address);
    let runtime_config =
        normalize_runtime_config(Some(&merged_runtime_config), &runtime_controller_address);
    let controller_secret = runtime_config
        .get("secret")
        .and_then(Value::as_str)
        .unwrap_or_default()
        .to_string();
    let config_path = work_dir.join("config.yaml");
    let config_yaml = serde_yaml::to_string(&runtime_config).map_err(|e| e.to_string())?;
    let check_cache_key = runtime_profile_check_cache_key(&binary_path, &config_yaml)?;
    let geodata_dir = app_geodata_dir(app)?;
    prepare_runtime_data_dir(app, &work_dir)?;
    prepare_runtime_check_dir_with_shared(Some(&geodata_dir), &work_dir, &test_dir)?;
    let should_check_profile = PROFILE_CHECK_CACHE
        .get_or_init(|| Mutex::new(None))
        .lock()
        .map(|cache| cache.as_ref() != Some(&check_cache_key))
        .unwrap_or(true);
    if should_check_profile {
        // Validate a separate candidate while the previous core and config stay intact.
        validate_runtime_candidate(&work_dir, &config_yaml, |check_path| {
            check_runtime_profile(&binary_path, check_path, &test_dir, &safe_paths)
        })?;
        if let Ok(mut cache) = PROFILE_CHECK_CACHE.get_or_init(|| Mutex::new(None)).lock() {
            *cache = Some(check_cache_key);
        }
    } else {
        eprintln!("[desktop.core_ready] skip profile check: core and config unchanged");
    }
    let _ = recover_dns(app);
    stop_core_process(app, state)?;
    sync_runtime_data_dir_strict(app, &work_dir)?;
    atomic_write_file(&config_path, config_yaml.as_bytes())?;
    let tun_enabled = runtime_tun_enabled(&runtime_config);
    prepare_runtime_log_file(app, &log_path);
    let log_start_offset = fs::metadata(&log_path).map(|m| m.len()).unwrap_or(0);
    let auto_set_dns_mode = read_auto_set_dns_mode(app)?;
    if tun_enabled && auto_set_dns_mode != "none" {
        set_public_dns(app)?;
    }

    if let Err(error) = cleanup_stale_tun_artifacts(app, &merged_runtime_config) {
        eprintln!("[desktop.tun_cleanup] {error}");
    }

    if use_service_mode {
        let app_config = read_app_config_store(app)?;
        let payload = build_service_core_restart_payload(
            &binary_path,
            &work_dir,
            &log_path,
            &safe_paths,
            &app_config,
        );
        service_http_request_json(app, "POST", "/core/restart", Some(&payload))?;

        let pid = service_core_status_info(app)?
            .and_then(|value| value.get("pid").cloned())
            .unwrap_or(Value::Null);

        update_runtime_state(
            state,
            binary_path.clone(),
            work_dir.clone(),
            log_path.clone(),
            controller_client_address.clone(),
            config_path.clone(),
            runtime_config.clone(),
            None,
            true,
        )?;

        if let Err(error) = wait_for_core_ready(state, &runtime_config) {
            let error =
                refine_core_start_error(error, &log_path, log_start_offset, &runtime_config);
            let _ = recover_dns(app);
            let _ = stop_core_process(app, state);
            return Err(error);
        }

        apply_quick_rules_disabled_state(app, state, &runtime_config)?;

        let _ = start_core_events_monitor(app, state);

        return Ok(json!({
            "pid": pid,
            "binaryPath": binary_path.to_string_lossy(),
            "workDir": work_dir.to_string_lossy(),
            "logPath": log_path.to_string_lossy(),
            "controller": controller_client_address,
            "secret": controller_secret,
        }));
    }

    let stdout = OpenOptions::new()
        .create(true)
        .append(true)
        .open(&log_path)
        .map_err(|e| e.to_string())?;
    let stderr = stdout.try_clone().map_err(|e| e.to_string())?;

    let mut command = Command::new(&binary_path);
    apply_background_command(&mut command);
    command
        .arg("-d")
        .arg(&work_dir)
        .stdin(Stdio::null())
        .stdout(Stdio::from(stdout))
        .stderr(Stdio::from(stderr));

    let mut child = command.spawn().map_err(|e| e.to_string())?;
    let mut exited_early = None;
    for _ in 0..5 {
        if let Some(status) = child.try_wait().map_err(|e| e.to_string())? {
            exited_early = Some(status);
            break;
        }
        std::thread::sleep(Duration::from_millis(50));
    }
    if let Some(status) = exited_early {
        return Err(format!("Mihomo exited early with status: {status}"));
    }

    let pid = child.id();
    update_runtime_state(
        state,
        binary_path.clone(),
        work_dir.clone(),
        log_path.clone(),
        controller_client_address.clone(),
        config_path.clone(),
        runtime_config.clone(),
        Some(child),
        false,
    )?;

    if let Err(error) = wait_for_core_ready(state, &runtime_config) {
        let error = refine_core_start_error(error, &log_path, log_start_offset, &runtime_config);
        let _ = recover_dns(app);
        let _ = stop_core_process(app, state);
        return Err(error);
    }

    apply_quick_rules_disabled_state(app, state, &runtime_config)?;

    if let Err(error) = validate_runtime_start_log(&log_path, log_start_offset, &runtime_config) {
        let _ = recover_dns(app);
        let _ = stop_core_process(app, state);
        return Err(error);
    }

    let _ = start_core_events_monitor(app, state);

    Ok(json!({
        "pid": pid,
        "binaryPath": binary_path.to_string_lossy(),
        "workDir": work_dir.to_string_lossy(),
        "logPath": log_path.to_string_lossy(),
        "controller": controller_client_address,
        "secret": controller_secret,
    }))
}
