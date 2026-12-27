use crate::desktop::ipc::{arg_json, arg_str, ipc_handler, IpcHandler};
use crate::desktop::common::emit_ipc_event;
use crate::desktop::config_store::read_chains_config;
use crate::desktop::models::{ChainItemData, ChainItemInput};
use crate::desktop::profiles::{add_chain_item_store, remove_chain_item_store, update_chain_item_store};
use crate::desktop::webdav::notify_webdav_config_changed;
use crate::desktop::*;

pub(super) fn register_chains_config_handlers(map: &mut HashMap<&'static str, IpcHandler>) {
    map.insert("getAllChains", ipc_handler!(|app, _, _, _| {
        Ok(json!(read_chains_config(app)?.items))
    }));
    map.insert("addChainItem", ipc_handler!(|app, _, _, args| {
        let item = arg_json::<ChainItemInput>(args, 0, json!({}))?;
        let chain = add_chain_item_store(app, item)?;
        notify_webdav_config_changed(app);
        emit_ipc_event(app, "rulesUpdated", Value::Null);
        Ok(json!(chain))
    }));
    map.insert("updateChainItem", ipc_handler!(|app, _, _, args| {
        let item = arg_json::<ChainItemData>(args, 0, json!({}))?;
        update_chain_item_store(app, item)?;
        notify_webdav_config_changed(app);
        emit_ipc_event(app, "rulesUpdated", Value::Null);
        Ok(Value::Null)
    }));
    map.insert("removeChainItem", ipc_handler!(|app, _, _, args| {
        let id = arg_str(args, 0, "removeChainItem requires chain id")?;
        remove_chain_item_store(app, id)?;
        notify_webdav_config_changed(app);
        emit_ipc_event(app, "rulesUpdated", Value::Null);
        Ok(Value::Null)
    }));
}
