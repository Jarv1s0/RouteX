use crate::desktop::ipc::{ipc_handle, IpcHandler};
use crate::desktop::common::emit_ipc_event;
use crate::desktop::foundation::{add_quick_rule_store, clear_quick_rules_store, read_quick_rules, read_quick_rules_config, remove_quick_rule_store, reorder_quick_rules_store, set_quick_rules_enabled_store, update_quick_rule_store, write_quick_rules_config};
use crate::desktop::models::{QuickRuleInput, QuickRulesConfigData};
use crate::desktop::profiles::restart_core_and_emit;
use crate::desktop::*;

pub(super) fn register_quick_rules_config_handlers(map: &mut HashMap<&'static str, IpcHandler>) {
    map.insert("getQuickRulesConfig", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
         Ok(json!(read_quick_rules_config(app)?)) 
    }) });
    map.insert("setQuickRulesConfig", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
        
            let config = serde_json::from_value::<QuickRulesConfigData>(
                args.first()
                    .cloned()
                    .unwrap_or_else(|| json!({ "version": 1, "profiles": {} })),
            )
            .map_err(|e| e.to_string())?;
            write_quick_rules_config(app, &config)?;
            restart_core_and_emit(app, state)?;
            emit_ipc_event(app, "quickRulesConfigUpdated", Value::Null);
            Ok(Value::Null)
        
    }) });
    map.insert("getQuickRules", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
        
            let profile_id = args.first().and_then(Value::as_str).unwrap_or("default");
            Ok(json!(read_quick_rules(app, profile_id)?))
        
    }) });
    map.insert("addQuickRule", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
        
            let profile_id = args.first().and_then(Value::as_str).unwrap_or("default");
            let input = serde_json::from_value::<QuickRuleInput>(
                args.get(1).cloned().unwrap_or_else(|| json!({})),
            )
            .map_err(|e| e.to_string())?;
            let rule = add_quick_rule_store(app, profile_id, input)?;
            restart_core_and_emit(app, state)?;
            emit_ipc_event(app, "quickRulesConfigUpdated", Value::Null);
            Ok(json!(rule))
        
    }) });
    map.insert("updateQuickRule", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
        
            let profile_id = args.first().and_then(Value::as_str).unwrap_or("default");
            let rule_id = args
                .get(1)
                .and_then(Value::as_str)
                .ok_or_else(|| "updateQuickRule requires rule id".to_string())?;
            let patch = args.get(2).cloned().unwrap_or_else(|| json!({}));
            let enabled_only = patch
                .as_object()
                .is_some_and(|object| object.len() == 1 && object.contains_key("enabled"));
            update_quick_rule_store(
                app,
                profile_id,
                rule_id,
                patch,
            )?;
            if !enabled_only {
                restart_core_and_emit(app, state)?;
            } else {
                emit_ipc_event(app, "rulesUpdated", Value::Null);
            }
            emit_ipc_event(app, "quickRulesConfigUpdated", Value::Null);
            Ok(Value::Null)
        
    }) });
    map.insert("removeQuickRule", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
        
            let profile_id = args.first().and_then(Value::as_str).unwrap_or("default");
            let rule_id = args
                .get(1)
                .and_then(Value::as_str)
                .ok_or_else(|| "removeQuickRule requires rule id".to_string())?;
            remove_quick_rule_store(app, profile_id, rule_id)?;
            restart_core_and_emit(app, state)?;
            emit_ipc_event(app, "quickRulesConfigUpdated", Value::Null);
            Ok(Value::Null)
        
    }) });
    map.insert("setQuickRulesEnabled", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
        
            let profile_id = args.first().and_then(Value::as_str).unwrap_or("default");
            let enabled = args.get(1).and_then(Value::as_bool).unwrap_or(true);
            set_quick_rules_enabled_store(app, profile_id, enabled)?;
            restart_core_and_emit(app, state)?;
            emit_ipc_event(app, "quickRulesConfigUpdated", Value::Null);
            Ok(Value::Null)
        
    }) });
    map.insert("reorderQuickRules", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
        
            let profile_id = args.first().and_then(Value::as_str).unwrap_or("default");
            let rule_ids = args
                .get(1)
                .and_then(Value::as_array)
                .map(|values| {
                    values
                        .iter()
                        .filter_map(Value::as_str)
                        .map(str::to_string)
                        .collect::<Vec<_>>()
                })
                .unwrap_or_default();
            reorder_quick_rules_store(app, profile_id, &rule_ids)?;
            restart_core_and_emit(app, state)?;
            emit_ipc_event(app, "quickRulesConfigUpdated", Value::Null);
            Ok(Value::Null)
        
    }) });
    map.insert("clearQuickRules", |app, window, state, args| { ipc_handle(|| {
        let _app = app;
        let _window = window;
        let _state = state;
        let _args = args;
        
            let profile_id = args.first().and_then(Value::as_str).unwrap_or("default");
            clear_quick_rules_store(app, profile_id)?;
            restart_core_and_emit(app, state)?;
            emit_ipc_event(app, "quickRulesConfigUpdated", Value::Null);
            Ok(Value::Null)
        
    }) });
}
