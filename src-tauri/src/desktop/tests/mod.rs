use crate::desktop::config_store::{TrafficStatsBuffer, app_config_changes_runtime, read_traffic_stats_file};
use crate::desktop::constants::{APP_CONFIG_FILE, CHAINS_CONFIG_FILE, CONTROLLED_CONFIG_FILE, DEFAULT_THEME_FILE_NAME, OVERRIDE_CONFIG_FILE, OVERRIDE_DIR_NAME, PROFILE_CONFIG_FILE, PROFILE_DIR_NAME, QUICK_RULES_CONFIG_FILE};
use crate::desktop::core_process::{runtime_profile_check_cache_key, validate_runtime_candidate};
use crate::desktop::data_migration::{cleanup_legacy_runtime_tasks, migrate_app_data_layout};
use crate::desktop::diagnostics::{AiDiagnosticEnvSnapshot, AiDiagnosticGroupStatus, AiDiagnosticInputs, AiDiagnosticOverrideLog, build_mihomo_groups_value, build_mihomo_groups_value_with_providers, extract_runtime_groups_summary, is_authorized_read_path, normalize_view_logs, render_ai_diagnostic_bundle, split_core_log_tail, truncate_override_log};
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
use crate::desktop::models::{CoreState, GeoDownloadTaskState, OverrideConfigData, ProfileConfigData, ProfileItemData, ProfileItemInput, QuickRule, QuickRuleProfileConfig, QuickRulesConfigData, TrafficStatsStore, WebdavAutoBackupSignal, WebdavConfig};
use crate::desktop::monitors::{TrafficSampler, traffic_delta, traffic_rate};
use crate::desktop::network_control::{apply_sysproxy_signature, should_stop_network_detection};
use crate::desktop::profiles::{ProfileMergeMember, ProfileMergeReport, ProfileStorageSnapshot, active_profile_ids, attach_merged_profile_nodes, build_profile_item, default_remote_profile_name, effective_override_items, effective_profile_only_override_items, is_profile_auto_update_enabled, is_profile_mutation_channel, merge_profile_nodes, override_config_runtime_changed, parse_profile_yaml_value, profile_matches_update_attempt, profile_update_delay_ms, read_bounded_response_text, remove_profile_from_config, rewrite_provider_path, run_override_script, value_name};
use crate::desktop::resources::{fallback_mihomo_asset, format_proxy_env_command, mihomo_asset_matches, write_mihomo_zip_entry};
use crate::desktop::service::client::service_command_args;
use crate::desktop::service::lifecycle::{classify_service_status_text, generate_service_auth_key, parse_service_auth_key};
use crate::desktop::service::permissions::validate_core_permission_targets;
use crate::desktop::service::startup::{WindowsUnelevatedStartupAction, choose_windows_unelevated_startup_action};
use crate::desktop::service::tasks::{build_routex_autorun_task_xml_for_paths, build_routex_run_task_xml_for_paths, task_xml_matches_current_exec};
use crate::desktop::shell::icons::{embedded_app_icon_bytes, resolve_tray_icon_image};
use crate::desktop::updater::{default_update_manifest_url, normalize_update_channel};
use crate::desktop::webdav::{
    app_config_patch_triggers_webdav_backup, apply_auto_backup_signal,
    has_usable_webdav_auto_backup_config, next_auto_backup_wait,
    profile_submission_triggers_webdav_backup, restore_webdav_backup_reader_to_root,
    restore_webdav_backup_to_root, sanitize_webdav_backup_entry, select_webdav_backups_to_prune,
    should_include_in_webdav_backup, should_notify_webdav_auto_backup_failure,
};
#[cfg(target_os = "windows")]
use crate::desktop::constants::{LEGACY_WINDOWS_APP_DATA_DIR_NAME, ROUTEX_ADMIN_RELAUNCH_PARENT_ARG, TRAFFIC_STATS_FILE, WINDOWS_APP_DATA_DIR_NAME};
#[cfg(target_os = "windows")]
use crate::desktop::data_migration::migrate_windows_app_data_root;
#[cfg(target_os = "windows")]
use crate::desktop::icons::bgra_to_rgba_with_alpha_fallback;
#[cfg(target_os = "windows")]
use crate::desktop::service::startup::{admin_relaunch_args, shell_execute_parameters};
use super::*;

mod ai_bundle;
mod profiles;
mod profile_merge;
mod overrides;
mod geodata;
mod storage;
mod webdav;
mod service;
mod traffic;
mod core_runtime;
mod ipc_and_shell;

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
fn migration_test_dir(name: &str) -> PathBuf {
    std::env::temp_dir().join(format!(
        "routex-{name}-{}-{}",
        std::process::id(),
        current_timestamp_ms()
    ))
}
