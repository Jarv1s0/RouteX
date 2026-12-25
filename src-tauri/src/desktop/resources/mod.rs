mod env;
mod mihomo;
mod paths;

pub(crate) use env::{
    allocate_controller_address, build_proxy_env_command, configured_external_controller_address,
    controller_connect_address, copy_text_to_clipboard,
};
#[cfg(test)]
pub(crate) use env::format_proxy_env_command;

pub(crate) use mihomo::{
    convert_mrs_ruleset, download_mihomo_alpha_core, ensure_mihomo_core_available,
    fetch_mihomo_core_archive, fetch_text_with_update_client, latest_mihomo_version,
    mihomo_core_target_path, write_mihomo_core_archive,
};
#[cfg(test)]
pub(crate) use mihomo::{fallback_mihomo_asset, mihomo_asset_matches, write_mihomo_zip_entry};

#[cfg(target_os = "windows")]
pub(crate) use paths::{current_exe_dir, push_resource_candidate};
pub(crate) use paths::{
    dev_root, resolve_core_binary, resolve_resource_binary, resolve_service_binary,
};
