use crate::desktop::config_store::{read_override_config, read_profile_config};
use crate::desktop::foundation::{merge_config_value, override_file_path, read_override_text};
use crate::desktop::fs_utils::ensure_parent;
use crate::desktop::models::{OverrideConfigData, OverrideItemData, ProfileConfigData, ProfileItemData};
use crate::desktop::profiles::{JS_OVERRIDE_LOOP_ITERATION_LIMIT, JS_OVERRIDE_RECURSION_LIMIT, active_profile_ids, get_profile_item_from_config, parse_profile_yaml_value, primary_profile_id};
use super::super::*;

fn effective_override_items_with_global<'a>(
    config: &'a OverrideConfigData,
    profile: Option<&ProfileItemData>,
    include_global: bool,
) -> Vec<&'a OverrideItemData> {
    let selected = profile.and_then(|item| item.override_ids.as_ref());
    let mut seen = HashSet::new();
    config
        .items
        .iter()
        .filter(|item| {
            ((include_global && item.global.unwrap_or(false))
                || selected.is_some_and(|ids| ids.contains(&item.id)))
                && seen.insert(item.id.as_str())
        })
        .collect()
}

pub(crate) fn effective_override_items<'a>(
    config: &'a OverrideConfigData,
    profile: Option<&ProfileItemData>,
) -> Vec<&'a OverrideItemData> {
    effective_override_items_with_global(config, profile, true)
}

pub(crate) fn effective_profile_only_override_items<'a>(
    config: &'a OverrideConfigData,
    profile: Option<&ProfileItemData>,
) -> Vec<&'a OverrideItemData> {
    effective_override_items_with_global(config, profile, false)
}

pub(crate) fn override_config_runtime_changed(
    profiles: &ProfileConfigData,
    previous: &OverrideConfigData,
    next: &OverrideConfigData,
) -> bool {
    let active_ids = active_profile_ids(profiles);
    let primary_id = primary_profile_id(profiles, &active_ids);
    let mut profile_ids = active_ids.into_iter().map(Some).collect::<Vec<_>>();
    if profile_ids.is_empty() {
        profile_ids.push(None);
    }
    profile_ids.iter().any(|id| {
        let profile = get_profile_item_from_config(profiles, id.as_deref());
        let include_global = id.is_none() || id.as_deref() == primary_id.as_deref();
        serde_json::to_value(effective_override_items_with_global(
            previous,
            profile.as_ref(),
            include_global,
        ))
        .ok()
            != serde_json::to_value(effective_override_items_with_global(
                next,
                profile.as_ref(),
                include_global,
            ))
            .ok()
    })
}

pub(crate) fn current_override_profile_text(app: &tauri::AppHandle) -> Result<String, String> {
    let profile_config = read_profile_config(app)?;
    let override_config = read_override_config(app)?;
    let current_profile =
        get_profile_item_from_config(&profile_config, profile_config.current.as_deref());

    let mut blocks = Vec::new();
    for item in effective_override_items(&override_config, current_profile.as_ref()) {
        let text = read_override_text(app, &item.id, &item.ext)?;
        if !text.trim().is_empty() {
            blocks.push(text);
        }
    }

    Ok(blocks.join("\n\n"))
}

pub(crate) fn write_override_exec_log(
    app: &tauri::AppHandle,
    id: &str,
    message: &str,
) -> Result<(), String> {
    let path = override_file_path(app, id, "log")?;
    ensure_parent(&path)?;
    fs::write(path, message).map_err(|e| e.to_string())
}

pub(crate) fn run_override_script(script: &str, profile: &Value) -> Result<Value, String> {
    let wrapped_script = format!(
        r#"
(function() {{
  {script}
  if (typeof main !== "function") {{
    throw new Error("必须定义 main 函数。例如: `function main(config) {{ return config; }}`");
  }}
  const __ROUTEX_RESULT__ = main(__ROUTEX_CONFIG__);
  if (__ROUTEX_RESULT__ === null || typeof __ROUTEX_RESULT__ !== "object" || Array.isArray(__ROUTEX_RESULT__)) {{
    throw new Error("JS 覆写 main(config) 必须返回对象");
  }}
  return __ROUTEX_RESULT__;
}})()
"#
    );

    let mut context = JsContext::default();
    context
        .runtime_limits_mut()
        .set_loop_iteration_limit(JS_OVERRIDE_LOOP_ITERATION_LIMIT);
    context
        .runtime_limits_mut()
        .set_recursion_limit(JS_OVERRIDE_RECURSION_LIMIT);
    let config_value = boa_engine::JsValue::from_json(profile, &mut context)
        .map_err(|e| format!("JS 覆写配置注入失败: {e}"))?;
    context
        .register_global_property(
            boa_engine::js_string!("__ROUTEX_CONFIG__"),
            config_value,
            boa_engine::property::Attribute::all(),
        )
        .map_err(|e| format!("JS 覆写全局配置注册失败: {e}"))?;

    let result = context
        .eval(JsSource::from_bytes(&wrapped_script))
        .map_err(|e| format!("JS 覆写执行失败: {e}"))?;
    let value = result
        .to_json(&mut context)
        .map_err(|e| format!("JS 覆写返回值转换失败: {e}"))?
        .ok_or_else(|| "JS 覆写 main(config) 必须返回对象".to_string())?;
    if !value.is_object() {
        return Err("JS 覆写 main(config) 必须返回对象".to_string());
    }
    Ok(value)
}

pub(crate) fn apply_js_override(
    app: &tauri::AppHandle,
    item: &OverrideItemData,
    text: &str,
    profile: &mut Value,
    write_logs: bool,
) -> Result<(), String> {
    match run_override_script(text, profile) {
        Ok(next_profile) => {
            *profile = next_profile;
            if write_logs {
                let _ = write_override_exec_log(app, &item.id, "JS 覆写执行成功");
            }
            Ok(())
        }
        Err(error) => {
            let message = format!("{}: {}", item.name, error);
            if write_logs {
                let _ = write_override_exec_log(app, &item.id, &message);
            }
            Err(message)
        }
    }
}

fn apply_override_items(
    app: &tauri::AppHandle,
    items: &[&OverrideItemData],
    profile: &mut Value,
    write_logs: bool,
) -> Result<(), String> {
    for item in items {
        let text = read_override_text(app, &item.id, &item.ext)?;
        if text.trim().is_empty() {
            continue;
        }

        match item.ext.as_str() {
            "yaml" => {
                let patch = parse_profile_yaml_value(&text)?;
                merge_config_value(profile, &patch, true);
            }
            "js" => apply_js_override(app, item, &text, profile, write_logs)?,
            _ => return Err(format!("不支持的覆写文件类型: {}", item.ext)),
        }
    }

    Ok(())
}

pub(crate) fn apply_overrides_to_profile(
    app: &tauri::AppHandle,
    profile_id: Option<&str>,
    profile: &mut Value,
    write_logs: bool,
) -> Result<(), String> {
    let override_config = read_override_config(app)?;
    let current_profile = get_profile_item_from_config(&read_profile_config(app)?, profile_id);
    let items = effective_override_items(&override_config, current_profile.as_ref());
    apply_override_items(app, &items, profile, write_logs)
}

pub(crate) fn apply_profile_only_overrides(
    app: &tauri::AppHandle,
    profile_id: Option<&str>,
    profile: &mut Value,
    write_logs: bool,
) -> Result<(), String> {
    let override_config = read_override_config(app)?;
    let current_profile = get_profile_item_from_config(&read_profile_config(app)?, profile_id);
    let items = effective_profile_only_override_items(&override_config, current_profile.as_ref());
    apply_override_items(app, &items, profile, write_logs)
}
