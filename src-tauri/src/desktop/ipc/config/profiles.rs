use crate::desktop::ipc::{arg_json, arg_str, ipc_handler, IpcHandler};
use crate::desktop::common::emit_ipc_event;
use crate::desktop::config_store::{read_profile_config, write_profile_config};
use crate::desktop::foundation::{dedupe_ids, read_profile_text, write_profile_text};
use crate::desktop::models::{ProfileConfigData, ProfileItemData, ProfileItemInput};
use crate::desktop::geodata::preflight_geo_data_for_profile_submission;
use crate::desktop::profiles::{change_current_profile_store, commit_prepared_profile_submission, current_profile_item, current_profile_runtime_details, get_profile_item_from_config, prepare_profile_submission, profile_affects_runtime, remove_profile_item_store, restart_core_and_emit, set_active_profiles_store, update_profile_item_store, with_profile_mutation};
use crate::desktop::webdav::{notify_webdav_config_changed, profile_submission_triggers_webdav_backup};
use crate::desktop::*;

pub(super) fn register_profiles_config_handlers(map: &mut HashMap<&'static str, IpcHandler>) {
    map.insert("getProfileMergeReport", ipc_handler!(|app, _, state, _| {
        let _guard = state.profile_mutation_lock.lock().map_err(|e| e.to_string())?;
        Ok(json!(current_profile_runtime_details(app)?.1))
    }));
    map.insert("setProfileMergeTargets", ipc_handler!(|app, _, state, args| {
        let id = arg_str(args, 0, "setProfileMergeTargets requires profile id")?;
        let targets = arg_json::<Vec<String>>(args, 1, Value::Null)?;
        let mut config = read_profile_config(app)?;
        if config.current.as_deref() != Some(id) {
            return Err("主订阅已切换，请刷新后重新设置接入策略组".to_string());
        }
        config.merge_targets.insert(id.to_string(), dedupe_ids(targets));
        write_profile_config(app, &config)?;
        notify_webdav_config_changed(app);
        restart_core_and_emit(app, state)?;
        emit_ipc_event(app, "profileConfigUpdated", Value::Null);
        Ok(Value::Null)
    }));
    map.insert("getProfileConfig", ipc_handler!(|app, _, _, _| {
        Ok(json!(read_profile_config(app)?))
    }));
    map.insert("setProfileConfig", ipc_handler!(|app, _, _, args| {
        let config = arg_json::<ProfileConfigData>(args, 0, json!({ "items": [] }))?;
        write_profile_config(app, &config)?;
        notify_webdav_config_changed(app);
        emit_ipc_event(app, "profileConfigUpdated", Value::Null);
        emit_ipc_event(app, "rulesUpdated", Value::Null);
        Ok(Value::Null)
    }));
    map.insert("changeCurrentProfile", ipc_handler!(|app, _, state, args| {
        let id = arg_str(args, 0, "changeCurrentProfile requires profile id")?;
        change_current_profile_store(app, id)?;
        notify_webdav_config_changed(app);
        emit_ipc_event(app, "profileConfigUpdated", Value::Null);
        restart_core_and_emit(app, state)?;
        Ok(Value::Null)
    }));
    map.insert("setActiveProfiles", ipc_handler!(|app, _, state, args| {
        let ids = args
            .first()
            .and_then(Value::as_array)
            .map(|values| {
                values
                    .iter()
                    .filter_map(Value::as_str)
                    .map(str::to_string)
                    .collect::<Vec<_>>()
            })
            .unwrap_or_default();
        let current = args.get(1).and_then(Value::as_str);
        set_active_profiles_store(app, &ids, current)?;
        notify_webdav_config_changed(app);
        emit_ipc_event(app, "profileConfigUpdated", Value::Null);
        restart_core_and_emit(app, state)?;
        Ok(Value::Null)
    }));
    map.insert("addProfileItem", ipc_handler!(|app, _, state, args| {
        let item = arg_json::<ProfileItemInput>(args, 0, json!({}))?;
        let existing_profile = read_profile_config(app)
            .ok()
            .and_then(|config| get_profile_item_from_config(&config, item.id.as_deref()));
        let should_backup =
            profile_submission_triggers_webdav_backup(existing_profile.as_ref(), &item);
        let submission = prepare_profile_submission(app, item)?;
        preflight_geo_data_for_profile_submission(app, state, &submission)?;
        with_profile_mutation(app, state, || {
            let runtime_profile_affected = commit_prepared_profile_submission(app, submission)?;
            if should_backup {
                notify_webdav_config_changed(app);
            }
            emit_ipc_event(app, "profileConfigUpdated", Value::Null);
            emit_ipc_event(app, "rulesUpdated", Value::Null);
            if runtime_profile_affected {
                restart_core_and_emit(app, state)?;
            }
            Ok(Value::Null)
        })
    }));
    map.insert("updateProfileItem", ipc_handler!(|app, _, state, args| {
        let item = arg_json::<ProfileItemData>(args, 0, json!({}))?;
        let runtime_profile_affected = update_profile_item_store(app, item)?;
        notify_webdav_config_changed(app);
        emit_ipc_event(app, "profileConfigUpdated", Value::Null);
        emit_ipc_event(app, "rulesUpdated", Value::Null);
        if runtime_profile_affected {
            restart_core_and_emit(app, state)?;
        }
        Ok(Value::Null)
    }));
    map.insert("removeProfileItem", ipc_handler!(|app, _, state, args| {
        let id = arg_str(args, 0, "removeProfileItem requires profile id")?;
        let runtime_profile_affected = remove_profile_item_store(app, id)?;
        notify_webdav_config_changed(app);
        emit_ipc_event(app, "profileConfigUpdated", Value::Null);
        emit_ipc_event(app, "rulesUpdated", Value::Null);
        if runtime_profile_affected {
            restart_core_and_emit(app, state)?;
        }
        Ok(Value::Null)
    }));
    map.insert("getProfileStr", ipc_handler!(|app, _, _, args| {
        let id = arg_str(args, 0, "getProfileStr requires profile id")?;
        Ok(json!(read_profile_text(app, id)?))
    }));
    map.insert("setProfileStr", ipc_handler!(|app, _, state, args| {
        let id = arg_str(args, 0, "setProfileStr requires profile id")?;
        let content = arg_str(args, 1, "setProfileStr requires content")?;
        write_profile_text(app, id, content)?;
        notify_webdav_config_changed(app);
        if profile_affects_runtime(&read_profile_config(app)?, id) {
            restart_core_and_emit(app, state)?;
        }
        emit_ipc_event(app, "profileConfigUpdated", Value::Null);
        emit_ipc_event(app, "rulesUpdated", Value::Null);
        Ok(Value::Null)
    }));
    map.insert("getRawProfileStr", ipc_handler!(|app, _, _, _| {
        let current = current_profile_item(app)?;
        Ok(json!(read_profile_text(app, &current.id)?))
    }));
}
