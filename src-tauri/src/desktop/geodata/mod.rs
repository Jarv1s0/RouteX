use crate::desktop::*;

pub(crate) mod downloader;
pub(crate) mod manifest;
pub(crate) mod preflight;
pub(crate) mod validator;

pub(crate) use downloader::{
    cancel_geo_data_download, download_geo_data_file, import_geo_data_file,
};
pub(crate) use preflight::{
    get_geo_data_status, preflight_geo_data_for_active_profiles,
    preflight_geo_data_for_controlled_patch, preflight_geo_data_for_profile_change,
    preflight_geo_data_for_profile_submission, preflight_geo_data_for_profile_text,
    preflight_geo_data_for_quick_rule_type, preflight_geo_data_for_restart,
};

#[cfg(test)]
pub(crate) use downloader::{
    build_geo_download_candidates, download_url_to_validated_part_with_clients,
    parse_content_range_header,
};
#[cfg(test)]
pub(crate) use manifest::{compute_file_sha256_and_len, record_manifest_entry};
#[cfg(test)]
pub(crate) use preflight::is_shared_geodata_valid;
#[cfg(test)]
pub(crate) use validator::{validate_geo_data_bytes, validate_geo_data_file};

pub(crate) const GEO_DATA_KEYS: [&str; 4] = ["geoip", "geosite", "mmdb", "asn"];

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct GeoDataStatusItem {
    pub(crate) key: String,
    pub(crate) available: bool,
}

pub(crate) fn geo_data_file_name(key: &str) -> Result<&'static str, String> {
    match key {
        "geoip" => Ok("geoip.dat"),
        "geosite" => Ok("geosite.dat"),
        "mmdb" => Ok("geoip.metadb"),
        "asn" => Ok("ASN.mmdb"),
        other => Err(format!("不支持的 Geo 数据库类型: {other}")),
    }
}
