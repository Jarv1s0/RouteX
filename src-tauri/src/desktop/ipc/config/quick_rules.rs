use crate::desktop::ipc::{arg_json, arg_str, ipc_handler, IpcHandler};
use crate::desktop::common::emit_ipc_event;
use crate::desktop::foundation::{add_quick_rule_store, read_quick_rules, remove_quick_rule_store, update_quick_rule_store};
use crate::desktop::models::QuickRuleInput;
use crate::desktop::profiles::restart_core_and_emit;
use crate::desktop::*;

pub(super) fn register_quick_rules_config_handlers(map: &mut HashMap<&'static str, IpcHandler>) {
    map.insert("getQuickRules", ipc_handler!(|app, _, _, args| {
        let profile_id = args.first().and_then(Value::as_str).unwrap_or("default");
        Ok(json!(read_quick_rules(app, profile_id)?))
    }));
    map.insert("addQuickRule", ipc_handler!(|app, _, state, args| {
        let profile_id = args.first().and_then(Value::as_str).unwrap_or("default");
        let input = arg_json::<QuickRuleInput>(args, 1, json!({}))?;
        let rule = add_quick_rule_store(app, profile_id, input)?;
        restart_core_and_emit(app, state)?;
        emit_ipc_event(app, "quickRulesConfigUpdated", Value::Null);
        Ok(json!(rule))
    }));
    map.insert("updateQuickRule", ipc_handler!(|app, _, state, args| {
        let profile_id = args.first().and_then(Value::as_str).unwrap_or("default");
        let rule_id = arg_str(args, 1, "updateQuickRule requires rule id")?;
        let patch = args.get(2).cloned().unwrap_or_else(|| json!({}));
        let enabled_only = patch
            .as_object()
            .is_some_and(|object| object.len() == 1 && object.contains_key("enabled"));
        update_quick_rule_store(app, profile_id, rule_id, patch)?;
        if !enabled_only {
            restart_core_and_emit(app, state)?;
        } else {
            emit_ipc_event(app, "rulesUpdated", Value::Null);
        }
        emit_ipc_event(app, "quickRulesConfigUpdated", Value::Null);
        Ok(Value::Null)
    }));
    map.insert("removeQuickRule", ipc_handler!(|app, _, state, args| {
        let profile_id = args.first().and_then(Value::as_str).unwrap_or("default");
        let rule_id = arg_str(args, 1, "removeQuickRule requires rule id")?;
        remove_quick_rule_store(app, profile_id, rule_id)?;
        restart_core_and_emit(app, state)?;
        emit_ipc_event(app, "quickRulesConfigUpdated", Value::Null);
        Ok(Value::Null)
    }));
}
