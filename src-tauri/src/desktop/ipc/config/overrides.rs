use crate::desktop::ipc::{arg_json, arg_str, ipc_handler, IpcHandler};
use crate::desktop::common::emit_ipc_event;
use crate::desktop::config_store::{read_override_config, read_profile_config, write_override_config};
use crate::desktop::foundation::{override_rollback_path, read_override_text, rollback_override_text, write_override_text};
use crate::desktop::models::{OverrideConfigData, OverrideItemData, OverrideItemInput};
use crate::desktop::profiles::{add_or_replace_override_item, current_override_profile_text, override_config_runtime_changed, override_file_affects_runtime, remove_override_item_store, remove_override_reference_store, restart_core_and_emit, update_override_item_store};
use crate::desktop::webdav::notify_webdav_config_changed;
use crate::desktop::*;

pub(super) fn register_overrides_config_handlers(map: &mut HashMap<&'static str, IpcHandler>) {
    map.insert("getOverrideConfig", ipc_handler!(|app, _, _, _| {
        Ok(json!(read_override_config(app)?))
    }));
    map.insert("setOverrideConfig", ipc_handler!(|app, _, state, args| {
        let config = arg_json::<OverrideConfigData>(args, 0, json!({ "items": [] }))?;
        let runtime_override_affected = override_config_runtime_changed(
            &read_profile_config(app)?,
            &read_override_config(app)?,
            &config,
        );
        write_override_config(app, &config)?;
        notify_webdav_config_changed(app);
        if runtime_override_affected {
            restart_core_and_emit(app, state)?;
        }
        emit_ipc_event(app, "overrideConfigUpdated", Value::Null);
        emit_ipc_event(app, "rulesUpdated", Value::Null);
        Ok(Value::Null)
    }));
    map.insert("addOverrideItem", ipc_handler!(|app, _, state, args| {
        let item = arg_json::<OverrideItemInput>(args, 0, json!({}))?;
        let runtime_override_affected = add_or_replace_override_item(app, item)?;
        notify_webdav_config_changed(app);
        if runtime_override_affected {
            restart_core_and_emit(app, state)?;
        }
        emit_ipc_event(app, "overrideConfigUpdated", Value::Null);
        emit_ipc_event(app, "rulesUpdated", Value::Null);
        Ok(Value::Null)
    }));
    map.insert("updateOverrideItem", ipc_handler!(|app, _, state, args| {
        let item = arg_json::<OverrideItemData>(args, 0, json!({}))?;
        let runtime_override_affected = update_override_item_store(app, item)?;
        notify_webdav_config_changed(app);
        if runtime_override_affected {
            restart_core_and_emit(app, state)?;
        }
        emit_ipc_event(app, "overrideConfigUpdated", Value::Null);
        emit_ipc_event(app, "rulesUpdated", Value::Null);
        Ok(Value::Null)
    }));
    map.insert("removeOverrideItem", ipc_handler!(|app, _, state, args| {
        let id = arg_str(args, 0, "removeOverrideItem requires override id")?;
        let runtime_override_affected = remove_override_item_store(app, id)?;
        let runtime_reference_affected = remove_override_reference_store(app, id)?;
        notify_webdav_config_changed(app);
        if runtime_override_affected || runtime_reference_affected {
            restart_core_and_emit(app, state)?;
        }
        emit_ipc_event(app, "overrideConfigUpdated", Value::Null);
        emit_ipc_event(app, "rulesUpdated", Value::Null);
        Ok(Value::Null)
    }));
    map.insert("getOverride", ipc_handler!(|app, _, _, args| {
        let id = arg_str(args, 0, "getOverride requires override id")?;
        let ext = args.get(1).and_then(Value::as_str).unwrap_or("yaml");
        Ok(json!(read_override_text(app, id, ext)?))
    }));
    map.insert("canRollbackOverride", ipc_handler!(|app, _, _, args| {
        let id = arg_str(args, 0, "canRollbackOverride requires override id")?;
        let ext = args.get(1).and_then(Value::as_str).unwrap_or("yaml");
        let path = override_rollback_path(app, id, ext)?;
        Ok(json!(path.exists()))
    }));
    map.insert("rollbackOverride", ipc_handler!(|app, _, state, args| {
        let id = arg_str(args, 0, "rollbackOverride requires override id")?;
        let ext = args.get(1).and_then(Value::as_str).unwrap_or("yaml");
        rollback_override_text(app, id, ext)?;
        notify_webdav_config_changed(app);
        restart_core_and_emit(app, state)?;
        emit_ipc_event(app, "overrideConfigUpdated", Value::Null);
        emit_ipc_event(app, "rulesUpdated", Value::Null);
        Ok(Value::Null)
    }));
    map.insert("setOverride", ipc_handler!(|app, _, state, args| {
        let id = arg_str(args, 0, "setOverride requires override id")?;
        let ext = args.get(1).and_then(Value::as_str).unwrap_or("yaml");
        let content = arg_str(args, 2, "setOverride requires content")?;
        let runtime_override_affected = override_file_affects_runtime(app, id)?;
        write_override_text(app, id, ext, content)?;
        notify_webdav_config_changed(app);
        if runtime_override_affected {
            restart_core_and_emit(app, state)?;
        }
        emit_ipc_event(app, "overrideConfigUpdated", Value::Null);
        emit_ipc_event(app, "rulesUpdated", Value::Null);
        Ok(Value::Null)
    }));
    map.insert("getOverrideProfileStr", ipc_handler!(|app, _, _, _| {
        Ok(json!(current_override_profile_text(app)?))
    }));
}
