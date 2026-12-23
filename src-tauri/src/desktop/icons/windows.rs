use super::current_exe_path_string;
use crate::desktop::common::to_data_url;
use crate::desktop::constants::{APP_BIN_DIR_NAME, LEGACY_APP_CORE_DIR_NAME};
use std::{
    collections::HashMap,
    ffi::OsStr,
    fs,
    os::windows::ffi::OsStrExt,
    path::Path,
    ptr,
};
use windows_sys::Win32::{
    Foundation::HANDLE,
    Graphics::Gdi::{
        CreateCompatibleDC, CreateDIBSection, DeleteDC, DeleteObject, SelectObject, BITMAPINFO,
        BITMAPINFOHEADER, BI_RGB, DIB_RGB_COLORS, HGDIOBJ,
    },
    UI::{
        Shell::ExtractAssociatedIconW,
        WindowsAndMessaging::{DestroyIcon, DrawIconEx, PrivateExtractIconsW, DI_NORMAL, HICON},
    },
};

const WINDOWS_ICON_SIZE: i32 = 64;

fn path_file_name_eq(path: &Path, expected: &str) -> bool {
    path.file_name()
        .and_then(|value| value.to_str())
        .is_some_and(|name| name.eq_ignore_ascii_case(expected))
}

fn path_has_component_eq(path: &Path, expected: &str) -> bool {
    path.components().any(|component| {
        component
            .as_os_str()
            .to_str()
            .is_some_and(|value| value.eq_ignore_ascii_case(expected))
    })
}

fn path_extension_eq(path: &Path, expected: &str) -> bool {
    path.extension()
        .and_then(|value| value.to_str())
        .is_some_and(|extension| extension.eq_ignore_ascii_case(expected))
}

fn windowsapps_parent_app_exe(path: &Path) -> Option<String> {
    if !path_has_component_eq(path, "WindowsApps") {
        return None;
    }

    let resources_dir = path.parent()?;
    if !path_file_name_eq(resources_dir, "resources") {
        return None;
    }

    let app_dir = resources_dir.parent()?;
    if !path_file_name_eq(app_dir, "app") {
        return None;
    }

    let mut app_exe = None;
    for entry in fs::read_dir(app_dir).ok()?.flatten() {
        let candidate = entry.path();
        if !candidate.is_file() || !path_extension_eq(&candidate, "exe") {
            continue;
        }

        if app_exe.replace(candidate).is_some() {
            return None;
        }
    }

    app_exe.and_then(|candidate| candidate.to_str().map(str::to_string))
}

pub(super) fn canonical_windows_icon_request_path(app_path: &str) -> Option<String> {
    let path = Path::new(app_path);

    if path_file_name_eq(path, "mihomo.exe")
        && path.parent().is_some_and(|parent| {
            path_file_name_eq(parent, APP_BIN_DIR_NAME)
                || path_file_name_eq(parent, LEGACY_APP_CORE_DIR_NAME)
        })
    {
        return current_exe_path_string();
    }

    windowsapps_parent_app_exe(path)
}

pub(super) fn is_windows_icon_extractable_path(path: &Path) -> bool {
    path.exists()
        && path.is_file()
        && matches!(
            path.extension()
                .and_then(|value| value.to_str())
                .unwrap_or_default()
                .to_ascii_lowercase()
                .as_str(),
            "exe" | "dll"
        )
}

fn wide_null(value: &str) -> Vec<u16> {
    OsStr::new(value).encode_wide().chain(Some(0)).collect()
}

fn extract_windows_icon_handle(app_path: &str, size: i32) -> Option<HICON> {
    let wide_path = wide_null(app_path);
    let mut handles = [ptr::null_mut(); 1];
    let mut icon_ids = [0u32; 1];

    let extracted = unsafe {
        PrivateExtractIconsW(
            wide_path.as_ptr(),
            0,
            size,
            size,
            handles.as_mut_ptr(),
            icon_ids.as_mut_ptr(),
            handles.len() as u32,
            0,
        )
    };

    if extracted > 0 && !handles[0].is_null() {
        return Some(handles[0]);
    }

    let mut fallback_path = wide_path;
    fallback_path.resize(260, 0);
    let mut icon_index = 0u16;
    let handle = unsafe {
        ExtractAssociatedIconW(ptr::null_mut(), fallback_path.as_mut_ptr(), &mut icon_index)
    };

    if handle.is_null() {
        None
    } else {
        Some(handle)
    }
}

fn png_data_url_from_rgba(width: u32, height: u32, rgba: &[u8]) -> Option<String> {
    let mut png_bytes = Vec::new();
    {
        let mut encoder = png::Encoder::new(&mut png_bytes, width, height);
        encoder.set_color(png::ColorType::Rgba);
        encoder.set_depth(png::BitDepth::Eight);
        let mut writer = encoder.write_header().ok()?;
        writer.write_image_data(rgba).ok()?;
    }

    Some(to_data_url("image/png", &png_bytes))
}

pub(crate) fn bgra_to_rgba_with_alpha_fallback(bgra: &[u8]) -> Vec<u8> {
    let (pixels, _) = bgra.as_chunks::<4>();
    let has_alpha = pixels.iter().any(|pixel| pixel[3] != 0);
    let mut rgba = Vec::with_capacity(bgra.len());

    for pixel in pixels {
        let alpha = if has_alpha { pixel[3] } else { u8::MAX };
        rgba.extend_from_slice(&[pixel[2], pixel[1], pixel[0], alpha]);
    }

    rgba
}

fn icon_handle_to_png_data_url(icon: HICON, size: i32) -> Option<String> {
    if icon.is_null() || size <= 0 {
        return None;
    }

    let width = size as u32;
    let height = size as u32;
    let pixel_count = (width * height) as usize;
    let mut bits = ptr::null_mut();

    let mut bitmap_info: BITMAPINFO = unsafe { std::mem::zeroed() };
    bitmap_info.bmiHeader = BITMAPINFOHEADER {
        biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
        biWidth: size,
        biHeight: -size,
        biPlanes: 1,
        biBitCount: 32,
        biCompression: BI_RGB,
        biSizeImage: (pixel_count * 4) as u32,
        biXPelsPerMeter: 0,
        biYPelsPerMeter: 0,
        biClrUsed: 0,
        biClrImportant: 0,
    };

    let hdc = unsafe { CreateCompatibleDC(ptr::null_mut()) };
    if hdc.is_null() {
        return None;
    }

    let hbitmap = unsafe {
        CreateDIBSection(
            hdc,
            &bitmap_info,
            DIB_RGB_COLORS,
            &mut bits,
            ptr::null_mut::<std::ffi::c_void>() as HANDLE,
            0,
        )
    };

    if hbitmap.is_null() || bits.is_null() {
        unsafe {
            DeleteDC(hdc);
        }
        return None;
    }

    unsafe {
        ptr::write_bytes(bits, 0, pixel_count * 4);
    }

    let old_bitmap = unsafe { SelectObject(hdc, hbitmap as HGDIOBJ) };
    let draw_ok =
        unsafe { DrawIconEx(hdc, 0, 0, icon, size, size, 0, ptr::null_mut(), DI_NORMAL) } != 0;

    let mut rgba = Vec::new();
    if draw_ok {
        let bgra = unsafe { std::slice::from_raw_parts(bits as *const u8, pixel_count * 4) };
        rgba = bgra_to_rgba_with_alpha_fallback(bgra);
    }

    unsafe {
        if !old_bitmap.is_null() {
            SelectObject(hdc, old_bitmap);
        }
        DeleteObject(hbitmap as HGDIOBJ);
        DeleteDC(hdc);
    }

    if !draw_ok {
        return None;
    }

    png_data_url_from_rgba(width, height, &rgba)
}

pub(super) fn extract_windows_icon_data_url(app_path: &str) -> Option<String> {
    let path = Path::new(app_path);
    if !is_windows_icon_extractable_path(path) {
        return None;
    }

    let icon = extract_windows_icon_handle(app_path, WINDOWS_ICON_SIZE)?;
    let data_url = icon_handle_to_png_data_url(icon, WINDOWS_ICON_SIZE);
    unsafe {
        DestroyIcon(icon);
    }
    data_url
}

pub(super) fn extract_windows_icon_data_urls_batch(
    app_paths: &[String],
) -> HashMap<String, String> {
    app_paths
        .iter()
        .filter_map(|app_path| {
            extract_windows_icon_data_url(app_path).map(|data_url| (app_path.clone(), data_url))
        })
        .collect()
}
