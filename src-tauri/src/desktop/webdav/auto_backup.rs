use super::{
    WEBDAV_INTERNAL_METADATA_KEYS, delete_webdav_file, list_webdav_backup_names, webdav_backup,
};
use crate::desktop::common::{emit_ipc_event, read_webdav_config};
use crate::desktop::config_store::{patch_app_config_store, read_app_config_store};
use crate::desktop::foundation::current_timestamp_ms;
use crate::desktop::models::{
    CoreState, ProfileItemData, ProfileItemInput, WebdavAutoBackupHandle, WebdavAutoBackupSignal,
    WebdavConfig,
};
use crate::desktop::*;

const WEBDAV_AUTO_BACKUP_DEBOUNCE: Duration = Duration::from_secs(30);
const WEBDAV_AUTO_BACKUP_STARTUP_DELAY: Duration = Duration::from_secs(15);
const WEBDAV_AUTO_BACKUP_RETRY_BACKOFF: Duration = Duration::from_secs(30 * 60);

pub(crate) fn is_managed_webdav_backup_name(name: &str) -> bool {
    name.starts_with("routex-") && name.ends_with(".zip")
}

pub(crate) fn select_webdav_backups_to_prune(
    names: &[String],
    max_backups: usize,
) -> Vec<String> {
    if max_backups == 0 {
        return Vec::new();
    }

    let mut managed = names
        .iter()
        .filter(|name| is_managed_webdav_backup_name(name))
        .cloned()
        .collect::<Vec<_>>();
    managed.sort();
    managed.dedup();
    managed.reverse();
    managed.into_iter().skip(max_backups).collect()
}

pub(crate) fn app_config_patch_triggers_webdav_backup(patch: &Value) -> bool {
    let Some(object) = patch.as_object() else {
        return false;
    };
    object
        .keys()
        .any(|key| !WEBDAV_INTERNAL_METADATA_KEYS.contains(&key.as_str()))
}

pub(crate) fn profile_submission_triggers_webdav_backup(
    existing: Option<&ProfileItemData>,
    input: &ProfileItemInput,
) -> bool {
    let Some(existing) = existing else {
        return true;
    };
    if existing.item_type != "remote" {
        return true;
    }
    if input
        .name
        .as_deref()
        .is_some_and(|next| next != existing.name)
    {
        return true;
    }
    if input
        .url
        .as_deref()
        .is_some_and(|next| existing.url.as_deref() != Some(next))
    {
        return true;
    }
    if input
        .fingerprint
        .as_deref()
        .is_some_and(|next| existing.fingerprint.as_deref() != Some(next))
    {
        return true;
    }
    if input
        .ua
        .as_deref()
        .is_some_and(|next| existing.ua.as_deref() != Some(next))
    {
        return true;
    }
    if input.verify.is_some_and(|next| existing.verify != Some(next)) {
        return true;
    }
    if input
        .interval
        .is_some_and(|next| existing.interval != Some(next))
    {
        return true;
    }
    if input
        .home
        .as_deref()
        .is_some_and(|next| existing.home.as_deref() != Some(next))
    {
        return true;
    }
    if input
        .override_ids
        .as_ref()
        .is_some_and(|next| existing.override_ids.as_ref() != Some(next))
    {
        return true;
    }
    if input
        .use_proxy
        .is_some_and(|next| existing.use_proxy != Some(next))
    {
        return true;
    }
    if input
        .auto_update
        .is_some_and(|next| existing.auto_update != Some(next))
    {
        return true;
    }
    if input.locked.is_some_and(|next| existing.locked != Some(next)) {
        return true;
    }
    false
}

pub(crate) fn apply_auto_backup_signal(
    signal: WebdavAutoBackupSignal,
    pending_deadline: &mut Option<Instant>,
    retry_at: &mut Option<Instant>,
    now: Instant,
) -> bool {
    match signal {
        WebdavAutoBackupSignal::ConfigChanged => {
            *pending_deadline = Some(now + WEBDAV_AUTO_BACKUP_DEBOUNCE);
            *retry_at = None;
            true
        }
        WebdavAutoBackupSignal::Reset => {
            *pending_deadline = None;
            *retry_at = None;
            true
        }
        WebdavAutoBackupSignal::Shutdown => false,
    }
}

pub(crate) fn next_auto_backup_wait(
    pending_deadline: Option<Instant>,
    retry_at: Option<Instant>,
    now: Instant,
) -> Option<Duration> {
    let earliest = match (pending_deadline, retry_at) {
        (Some(a), Some(b)) => Some(a.min(b)),
        (Some(a), None) => Some(a),
        (None, Some(b)) => Some(b),
        (None, None) => None,
    }?;
    Some(earliest.saturating_duration_since(now))
}

pub(crate) fn should_notify_webdav_auto_backup_failure(previous_error: Option<&str>) -> bool {
    previous_error.is_none_or(|value| value.trim().is_empty())
}

pub(crate) fn prune_old_webdav_backups(config: &WebdavConfig) {
    if config.max_backups == 0 {
        return;
    }
    match list_webdav_backup_names(config) {
        Ok(names) => {
            for filename in select_webdav_backups_to_prune(&names, config.max_backups) {
                if let Err(error) = delete_webdav_file(config, &filename) {
                    eprintln!("prune old WebDAV backup {filename} failed: {error}");
                }
            }
        }
        Err(error) => {
            eprintln!("list WebDAV backups for pruning failed: {error}");
        }
    }
}

pub(crate) fn record_webdav_backup_success(app: &tauri::AppHandle) {
    if let Err(error) = patch_app_config_store(
        app,
        &json!({
            "webdavLastBackupAt": current_timestamp_ms(),
            "webdavLastBackupError": Value::Null,
            "webdavBackupPending": false,
        }),
    ) {
        eprintln!("failed to record WebDAV backup success: {error}");
        return;
    }
    emit_ipc_event(app, "appConfigUpdated", Value::Null);
}

fn record_webdav_backup_failure(app: &tauri::AppHandle, error_message: &str) {
    let previous_error = read_app_config_store(app).ok().and_then(|config| {
        config
            .get("webdavLastBackupError")
            .and_then(Value::as_str)
            .map(str::to_string)
    });
    let notify_user = should_notify_webdav_auto_backup_failure(previous_error.as_deref());

    if let Err(error) = patch_app_config_store(
        app,
        &json!({
            "webdavLastBackupError": error_message,
            "webdavBackupPending": true,
        }),
    ) {
        eprintln!("failed to record WebDAV backup failure: {error}");
        return;
    }
    emit_ipc_event(app, "appConfigUpdated", Value::Null);
    if notify_user {
        emit_ipc_event(
            app,
            "webdavAutoBackupFailed",
            json!({ "error": error_message }),
        );
    }
}

pub(crate) fn has_usable_webdav_auto_backup_config(config: &WebdavConfig) -> bool {
    config.auto_backup
        && !config.url.trim().is_empty()
        && (config.username.trim().is_empty() || !config.password.trim().is_empty())
}

fn run_webdav_auto_backup_attempt(app: &tauri::AppHandle) -> Result<bool, String> {
    let config = read_webdav_config(app)?;
    if !has_usable_webdav_auto_backup_config(&config) || !config.backup_pending {
        return Ok(false);
    }
    webdav_backup(app)
}

pub(crate) fn start_webdav_auto_backup(app: &tauri::AppHandle) -> Result<(), String> {
    let state = app.state::<CoreState>();
    let mut handle = state
        .webdav_auto_backup
        .lock()
        .map_err(|e| e.to_string())?;
    if handle.is_some() {
        return Ok(());
    }

    let (tx, rx) = mpsc::channel::<WebdavAutoBackupSignal>();
    let app_handle = app.clone();
    thread::spawn(move || {
        let mut pending_deadline: Option<Instant> = None;
        let mut retry_at: Option<Instant> = None;

        // Startup check: flush any pending backup left over from a prior offline session.
        let startup_deadline = Instant::now() + WEBDAV_AUTO_BACKUP_STARTUP_DELAY;
        while let Some(remaining) = startup_deadline.checked_duration_since(Instant::now()) {
            match rx.recv_timeout(remaining) {
                Ok(sig) => {
                    if !apply_auto_backup_signal(
                        sig,
                        &mut pending_deadline,
                        &mut retry_at,
                        Instant::now(),
                    ) {
                        return;
                    }
                }
                Err(mpsc::RecvTimeoutError::Disconnected) => return,
                Err(mpsc::RecvTimeoutError::Timeout) => break,
            }
        }

        if pending_deadline.is_none() {
            if let Ok(config) = read_webdav_config(&app_handle) {
                if has_usable_webdav_auto_backup_config(&config) && config.backup_pending {
                    pending_deadline = Some(Instant::now());
                }
            }
        }

        loop {
            let wait = next_auto_backup_wait(pending_deadline, retry_at, Instant::now());
            let signal = match wait {
                Some(Duration::ZERO) => None,
                Some(duration) => match rx.recv_timeout(duration) {
                    Ok(sig) => Some(sig),
                    Err(mpsc::RecvTimeoutError::Timeout) => None,
                    Err(mpsc::RecvTimeoutError::Disconnected) => break,
                },
                None => match rx.recv() {
                    Ok(sig) => Some(sig),
                    Err(_) => break,
                },
            };

            if let Some(sig) = signal {
                if !apply_auto_backup_signal(
                    sig,
                    &mut pending_deadline,
                    &mut retry_at,
                    Instant::now(),
                ) {
                    break;
                }
                continue;
            }

            let state = app_handle.state::<CoreState>();
            if state.shutdown_started.load(AtomicOrdering::SeqCst) {
                break;
            }

            pending_deadline = None;
            retry_at = None;
            match run_webdav_auto_backup_attempt(&app_handle) {
                Ok(_) => {}
                Err(error) => {
                    eprintln!("WebDAV auto backup failed: {error}");
                    record_webdav_backup_failure(&app_handle, &error);
                    retry_at = Some(Instant::now() + WEBDAV_AUTO_BACKUP_RETRY_BACKOFF);
                }
            }
        }
    });

    *handle = Some(WebdavAutoBackupHandle { sender: tx });
    Ok(())
}

pub(crate) fn stop_webdav_auto_backup(state: &State<'_, CoreState>) -> Result<(), String> {
    let mut handle = state
        .webdav_auto_backup
        .lock()
        .map_err(|e| e.to_string())?;
    if let Some(handle) = handle.take() {
        let _ = handle.sender.send(WebdavAutoBackupSignal::Shutdown);
    }
    Ok(())
}

pub(crate) fn cancel_webdav_auto_backup_timer(app: &tauri::AppHandle) {
    let state = app.state::<CoreState>();
    let sender = state
        .webdav_auto_backup
        .lock()
        .ok()
        .and_then(|guard| guard.as_ref().map(|handle| handle.sender.clone()));
    if let Some(sender) = sender {
        let _ = sender.send(WebdavAutoBackupSignal::Reset);
    }
}

pub(crate) fn sync_webdav_auto_backup_on_app_patch(
    app: &tauri::AppHandle,
    app_patch: &Value,
    core_has_changes: bool,
) {
    if app_patch.get("webdavAutoBackup").and_then(Value::as_bool) == Some(false) {
        cancel_webdav_auto_backup_timer(app);
        let should_clear = read_app_config_store(app).ok().is_some_and(|config| {
            config
                .get("webdavBackupPending")
                .and_then(Value::as_bool)
                .unwrap_or(false)
                || config
                    .get("webdavLastBackupError")
                    .is_some_and(|value| !value.is_null())
        });
        if should_clear
            && patch_app_config_store(
                app,
                &json!({
                    "webdavBackupPending": false,
                    "webdavLastBackupError": Value::Null,
                }),
            )
            .is_ok()
        {
            emit_ipc_event(app, "appConfigUpdated", Value::Null);
        }
        return;
    }

    if core_has_changes || app_config_patch_triggers_webdav_backup(app_patch) {
        notify_webdav_config_changed(app);
    }
}

pub(crate) fn notify_webdav_config_changed(app: &tauri::AppHandle) {
    let Ok(config) = read_webdav_config(app) else {
        return;
    };
    if !has_usable_webdav_auto_backup_config(&config) {
        return;
    }

    if !config.backup_pending
        && patch_app_config_store(app, &json!({ "webdavBackupPending": true })).is_ok()
    {
        emit_ipc_event(app, "appConfigUpdated", Value::Null);
    }

    let state = app.state::<CoreState>();
    let sender = state
        .webdav_auto_backup
        .lock()
        .ok()
        .and_then(|guard| guard.as_ref().map(|handle| handle.sender.clone()));
    if let Some(sender) = sender {
        let _ = sender.send(WebdavAutoBackupSignal::ConfigChanged);
    }
}
