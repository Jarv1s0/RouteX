mod chains;
mod merge;
mod runtime;

#[cfg(test)]
pub(crate) use merge::{merge_profile_nodes, rewrite_provider_path};
pub(crate) use runtime::{
    current_profile_runtime_config, current_profile_runtime_details, current_runtime_value,
    current_runtime_value_for_renderer, preview_candidate_runtime_config,
};

use crate::desktop::foundation::parse_yaml_value;
use crate::desktop::*;

pub(crate) const JS_OVERRIDE_LOOP_ITERATION_LIMIT: u64 = 1_000_000;
pub(crate) const JS_OVERRIDE_RECURSION_LIMIT: usize = 128;

pub(crate) fn value_name(value: &Value) -> Option<String> {
    value
        .as_object()
        .and_then(|object| object.get("name"))
        .and_then(Value::as_str)
        .map(str::to_string)
}

pub(crate) fn array_string_values(value: Option<&Value>) -> Vec<String> {
    value
        .and_then(Value::as_array)
        .map(|items| {
            items
                .iter()
                .filter_map(Value::as_str)
                .filter(|item| !item.is_empty())
                .map(str::to_string)
                .collect::<Vec<_>>()
        })
        .unwrap_or_default()
}

pub(crate) fn can_reach(graph: &HashMap<String, HashSet<String>>, start: &str, end: &str) -> bool {
    if start == end {
        return true;
    }

    let mut queue = VecDeque::from([start.to_string()]);
    let mut visited = HashSet::from([start.to_string()]);

    while let Some(node) = queue.pop_front() {
        if node == end {
            return true;
        }

        if let Some(neighbors) = graph.get(&node) {
            for next in neighbors {
                if visited.insert(next.clone()) {
                    queue.push_back(next.clone());
                }
            }
        }
    }

    false
}

pub(crate) fn parse_profile_yaml_value(text: &str) -> Result<Value, String> {
    let trimmed = text.trim();
    if trimmed.is_empty() {
        return Ok(json!({}));
    }

    let value = parse_yaml_value(trimmed)?;
    if value.is_object() {
        Ok(value)
    } else {
        Err("配置内容必须是 Mihomo YAML 对象".to_string())
    }
}
