use super::geo_data_file_name;
use crate::desktop::*;
use std::io::BufReader;

fn read_protobuf_varint_reader<R: Read>(
    reader: &mut R,
    offset: &mut u64,
) -> Result<Option<u64>, String> {
    let mut first = [0u8; 1];
    match reader.read(&mut first).map_err(|e| e.to_string())? {
        0 => return Ok(None),
        1 => *offset += 1,
        _ => unreachable!(),
    }

    let mut value = u64::from(first[0] & 0x7f);
    if first[0] & 0x80 == 0 {
        return Ok(Some(value));
    }

    for shift in (7..64).step_by(7) {
        let mut next = [0u8; 1];
        if reader.read(&mut next).map_err(|e| e.to_string())? == 0 {
            return Err("Geo dat 文件 protobuf 数据不完整".to_string());
        }
        *offset += 1;
        value |= u64::from(next[0] & 0x7f) << shift;
        if next[0] & 0x80 == 0 {
            return Ok(Some(value));
        }
    }

    Err("Geo dat 文件 protobuf varint 无效".to_string())
}

fn skip_exact_bytes<R: Read>(reader: &mut R, len: u64, offset: &mut u64) -> Result<(), String> {
    let mut limited = reader.by_ref().take(len);
    let skipped = std::io::copy(&mut limited, &mut std::io::sink()).map_err(|e| e.to_string())?;
    if skipped != len {
        return Err("Geo dat 文件 protobuf 数据长度无效".to_string());
    }
    *offset = offset
        .checked_add(len)
        .ok_or_else(|| "Geo dat 文件长度溢出".to_string())?;
    Ok(())
}

pub(crate) fn validate_geo_dat_reader<R: Read>(mut reader: R) -> Result<(), String> {
    let mut offset = 0u64;
    let mut entry_count = 0usize;

    while let Some(tag) = read_protobuf_varint_reader(&mut reader, &mut offset)? {
        let field_number = tag >> 3;
        let wire_type = tag & 0x07;
        if field_number == 0 {
            return Err("Geo dat 文件 protobuf 字段编号无效".to_string());
        }

        match wire_type {
            0 => {
                if read_protobuf_varint_reader(&mut reader, &mut offset)?.is_none() {
                    return Err("Geo dat 文件 protobuf 数据不完整".to_string());
                }
            }
            1 => skip_exact_bytes(&mut reader, 8, &mut offset)?,
            2 => {
                let len = read_protobuf_varint_reader(&mut reader, &mut offset)?
                    .ok_or_else(|| "Geo dat 文件 protobuf 数据不完整".to_string())?;
                if field_number == 1 && len > 0 {
                    entry_count += 1;
                }
                skip_exact_bytes(&mut reader, len, &mut offset)?;
            }
            5 => skip_exact_bytes(&mut reader, 4, &mut offset)?,
            _ => return Err("Geo dat 文件 protobuf wire type 无效".to_string()),
        }
    }

    if entry_count == 0 {
        return Err("Geo dat 文件未包含有效条目".to_string());
    }

    Ok(())
}

pub(crate) fn validate_mmdb_reader<R: Read + Seek>(mut reader: R) -> Result<(), String> {
    const MMDB_METADATA_MARKER: &[u8] = b"\xAB\xCD\xEFMaxMind.com";
    let total_len = reader.seek(SeekFrom::End(0)).map_err(|e| e.to_string())?;
    if total_len < MMDB_METADATA_MARKER.len() as u64 {
        return Err("MMDB 文件过小或为空".to_string());
    }

    let tail_len = total_len.min(128 * 1024) as usize;
    reader
        .seek(SeekFrom::Start(total_len - tail_len as u64))
        .map_err(|e| e.to_string())?;
    let mut tail = vec![0u8; tail_len];
    reader.read_exact(&mut tail).map_err(|e| e.to_string())?;
    if tail
        .windows(MMDB_METADATA_MARKER.len())
        .any(|window| window == MMDB_METADATA_MARKER)
    {
        Ok(())
    } else {
        Err("MMDB 文件缺少 MaxMind metadata marker".to_string())
    }
}

#[cfg(test)]
pub(crate) fn validate_geo_data_bytes(key: &str, bytes: &[u8]) -> Result<(), String> {
    if bytes.is_empty() {
        return Err("Geo 数据库下载结果为空".to_string());
    }

    match key {
        "geoip" | "geosite" => validate_geo_dat_reader(bytes),
        "mmdb" | "asn" => validate_mmdb_reader(Cursor::new(bytes)),
        _ => geo_data_file_name(key).map(|_| ()),
    }
}

pub(crate) fn validate_geo_data_file(key: &str, path: &Path) -> Result<(), String> {
    let metadata = fs::metadata(path).map_err(|e| e.to_string())?;
    if !metadata.is_file() || metadata.len() == 0 {
        return Err("Geo 数据库文件为空或不存在".to_string());
    }

    let file = fs::File::open(path).map_err(|e| e.to_string())?;
    match key {
        "geoip" | "geosite" => validate_geo_dat_reader(BufReader::new(file)),
        "mmdb" | "asn" => validate_mmdb_reader(file),
        _ => geo_data_file_name(key).map(|_| ()),
    }
}
