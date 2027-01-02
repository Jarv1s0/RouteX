use super::*;

const RUST_IPC_HANDLER_SOURCES: [&str; 9] = [
    include_str!("../ipc/config/app.rs"),
    include_str!("../ipc/config/chains.rs"),
    include_str!("../ipc/config/profiles.rs"),
    include_str!("../ipc/config/overrides.rs"),
    include_str!("../ipc/config/quick_rules.rs"),
    include_str!("../ipc/mihomo.rs"),
    include_str!("../ipc/network.rs"),
    include_str!("../ipc/shell.rs"),
    include_str!("../ipc/system.rs"),
];

const TS_INVOKE_CHANNEL_SOURCES: [&str; 4] = [
    include_str!("../../../../src/shared/ipc/invoke-config.ts"),
    include_str!("../../../../src/shared/ipc/invoke-mihomo.ts"),
    include_str!("../../../../src/shared/ipc/invoke-network.ts"),
    include_str!("../../../../src/shared/ipc/invoke-system.ts"),
];

const TAURI_SEND_FORWARD_CHANNELS: [&str; 4] = [
    "closeTrayMenuWindow",
    "quitConfirmResult",
    "updateFloatingWindow",
    "updateTrayMenu",
];

fn collect_rust_ipc_channels() -> HashSet<String> {
    RUST_IPC_HANDLER_SOURCES
        .iter()
        .flat_map(|source| source.lines())
        .filter_map(|line| {
            line.trim_start()
                .strip_prefix("map.insert(\"")
                .and_then(|rest| rest.split('"').next())
                .map(str::to_string)
        })
        .collect()
}

fn collect_ts_invoke_channels() -> HashSet<String> {
    TS_INVOKE_CHANNEL_SOURCES
        .iter()
        .flat_map(|source| source.lines())
        .filter_map(|line| {
            let trimmed = line.trim();
            if !trimmed.contains(':') {
                return None;
            }
            trimmed.split('\'').nth(1).map(str::to_string)
        })
        .collect()
}

#[test]
fn desktop_invoke_channels_match_typescript_contract() {
    let rust_channels = collect_rust_ipc_channels();
    let ts_channels = collect_ts_invoke_channels();

    let missing_in_rust = ts_channels
        .difference(&rust_channels)
        .cloned()
        .collect::<Vec<_>>();
    assert!(
        missing_in_rust.is_empty(),
        "IPC invoke channels declared in TypeScript are missing Rust handlers: {missing_in_rust:?}"
    );
}

#[test]
fn desktop_invoke_handlers_match_typescript_contract() {
    let rust_channels = collect_rust_ipc_channels();
    let mut ts_channels = collect_ts_invoke_channels();
    ts_channels.extend(
        TAURI_SEND_FORWARD_CHANNELS
            .iter()
            .map(|value| value.to_string()),
    );

    let missing_in_typescript = rust_channels
        .difference(&ts_channels)
        .cloned()
        .collect::<Vec<_>>();
    assert!(
        missing_in_typescript.is_empty(),
        "Rust IPC handlers are missing TypeScript invoke declarations: {missing_in_typescript:?}"
    );
}

#[cfg(target_os = "windows")]
#[test]
fn bgra_icon_pixels_fallback_to_opaque_when_alpha_is_empty() {
    let bgra = [10, 20, 30, 0, 40, 50, 60, 0];
    assert_eq!(
        bgra_to_rgba_with_alpha_fallback(&bgra),
        vec![30, 20, 10, 255, 60, 50, 40, 255]
    );
}

#[cfg(target_os = "windows")]
#[test]
fn bgra_icon_pixels_preserve_existing_alpha() {
    let bgra = [10, 20, 30, 0, 40, 50, 60, 128];
    assert_eq!(
        bgra_to_rgba_with_alpha_fallback(&bgra),
        vec![30, 20, 10, 0, 60, 50, 40, 128]
    );
}

#[test]
fn runtime_tray_icons_are_embedded() {
    #[cfg(target_os = "windows")]
    let expected_files = [
        "icon_tun.ico",
        "icon_tun_tray.ico",
        "icon_proxy.ico",
        "icon_proxy_tray.ico",
        "icon.ico",
        "icon_tray.ico",
    ];
    #[cfg(target_os = "macos")]
    let expected_files = ["iconTemplate.png"];
    #[cfg(target_os = "linux")]
    let expected_files = ["icon.png"];
    #[cfg(not(any(target_os = "windows", target_os = "macos", target_os = "linux")))]
    let expected_files: [&str; 0] = [];

    for file_name in expected_files {
        let bytes = embedded_app_icon_bytes(file_name)
            .unwrap_or_else(|| panic!("expected embedded icon bytes for {file_name}"));
        assert!(
            !bytes.is_empty(),
            "embedded icon should not be empty: {file_name}"
        );
        let image = resolve_tray_icon_image(file_name)
            .unwrap_or_else(|error| panic!("expected decodable embedded icon {file_name}: {error}"));
        assert!(
            image.width() > 0 && image.height() > 0,
            "decoded icon should have non-zero dimensions: {file_name}"
        );
    }
}

#[test]
fn theme_display_label_reads_first_line_comment() {
    assert_eq!(
        theme_display_label("anime.css", "/* 二刺螈 */\n:root { --x: 1; }"),
        "二刺螈"
    );
    assert_eq!(
        theme_display_label("anime.css", "\u{feff}/* 二刺螈 */\n:root { --x: 1; }"),
        "二刺螈"
    );
    assert_eq!(
        theme_display_label("plain.css", ":root { --x: 1; }"),
        "plain.css"
    );
}

#[test]
fn default_theme_sorts_before_downloaded_themes() {
    assert!(theme_sort_rank(DEFAULT_THEME_FILE_NAME) < theme_sort_rank("anime.css"));
}

#[test]
fn embedded_default_theme_provides_main_window_styles() {
    assert!(!DEFAULT_THEME_CSS.trim().is_empty());
    assert_eq!(
        theme_display_label(DEFAULT_THEME_FILE_NAME, DEFAULT_THEME_CSS),
        DEFAULT_THEME_FILE_NAME
    );
    assert!(DEFAULT_THEME_CSS.contains(".light"));
    assert!(DEFAULT_THEME_CSS.contains("--heroui-background:"));
    assert!(DEFAULT_THEME_CSS.contains("body:has(.main)"));
}
