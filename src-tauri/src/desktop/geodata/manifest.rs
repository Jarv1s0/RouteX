use crate::desktop::foundation::current_timestamp_ms;
use crate::desktop::fs_utils::{read_json_file, write_json_file};
use crate::desktop::*;
use ring::digest::{Context as Sha256Context, SHA256};

const GEO_MANIFEST_FILE_NAME: &str = "manifest.json";

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub(super) struct GeoManifestFile {
    #[serde(default)]
    pub(super) entries: HashMap<String, GeoManifestEntry>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct GeoManifestEntry {
    pub(super) file_name: String,
    pub(super) size_bytes: u64,
    pub(super) updated_at: u64,
    pub(super) source: String,
    pub(super) sha256: String,
}

pub(crate) fn compute_file_sha256_and_len(path: &Path) -> Result<(String, u64), String> {
    let mut file = fs::File::open(path).map_err(|e| e.to_string())?;
    let mut context = Sha256Context::new(&SHA256);
    let mut buf = [0u8; 64 * 1024];
    let mut total = 0u64;
    loop {
        let read = file.read(&mut buf).map_err(|e| e.to_string())?;
        if read == 0 {
            break;
        }
        context.update(&buf[..read]);
        total += read as u64;
    }
    let digest = context.finish();
    let hex = digest
        .as_ref()
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect::<String>();
    Ok((hex, total))
}

pub(super) fn geodata_manifest_matches_file(entry: &GeoManifestEntry, path: &Path) -> bool {
    compute_file_sha256_and_len(path)
        .map(|(sha256, size)| size == entry.size_bytes && sha256 == entry.sha256)
        .unwrap_or(false)
}

pub(super) fn manifest_path(geodata_dir: &Path) -> PathBuf {
    geodata_dir.join(GEO_MANIFEST_FILE_NAME)
}

pub(super) fn read_manifest_resilient(path: &Path) -> GeoManifestFile {
    match read_json_file::<GeoManifestFile>(path) {
        Ok(Some(manifest)) => manifest,
        Ok(None) => GeoManifestFile::default(),
        Err(error) => {
            eprintln!(
                "[desktop.geodata] 读取 manifest.json 失败，将重置后继续 ({}): {error}",
                path.display()
            );
            GeoManifestFile::default()
        }
    }
}

pub(crate) fn record_manifest_entry(
    geodata_dir: &Path,
    key: &str,
    file_name: &str,
    size_bytes: u64,
    sha256: String,
    source: &str,
) -> Result<(), String> {
    let path = manifest_path(geodata_dir);
    let mut manifest = read_manifest_resilient(&path);
    manifest.entries.insert(
        key.to_string(),
        GeoManifestEntry {
            file_name: file_name.to_string(),
            size_bytes,
            updated_at: current_timestamp_ms(),
            source: source.to_string(),
            sha256,
        },
    );
    write_json_file(&path, &manifest)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn manifest_hash_rejects_same_size_file_corruption() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("geoip.dat");
        fs::write(&path, b"valid data").unwrap();
        let (sha256, size_bytes) = compute_file_sha256_and_len(&path).unwrap();
        let entry = GeoManifestEntry {
            file_name: "geoip.dat".to_string(),
            size_bytes,
            updated_at: 1,
            source: "test".to_string(),
            sha256,
        };

        assert!(geodata_manifest_matches_file(&entry, &path));
        fs::write(&path, b"other data").unwrap();
        assert!(!geodata_manifest_matches_file(&entry, &path));
    }
}
