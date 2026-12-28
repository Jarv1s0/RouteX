use std::collections::BTreeMap;

use super::redact::{build_redacted_config_skeleton, redact_free_text};
use super::{AiDiagnosticBundleResult, AiDiagnosticInputs, AiDiagnosticRedactionStats};
use crate::desktop::constants::GLOBAL_QUICK_RULES_PROFILE_ID;
use crate::desktop::profiles::{
    active_profile_ids, effective_override_items, get_profile_item_from_config, primary_profile_id,
};

pub(crate) fn render_ai_diagnostic_bundle(inputs: &AiDiagnosticInputs) -> AiDiagnosticBundleResult {
    let mut stats = AiDiagnosticRedactionStats::default();
    let mut md = String::with_capacity(4096);

    md.push_str("# RouteX 脱敏诊断上下文\n\n");

    // 1. Environment & mode
    md.push_str("## 1. 运行环境与模式\n");
    md.push_str(&format!("- 应用版本: RouteX {}\n", inputs.env.app_version));
    md.push_str(&format!("- 操作系统: {} ({})\n", inputs.env.os, inputs.env.arch));
    md.push_str(&format!(
        "- 内核与模式: {} / 服务模式: {}\n",
        inputs.env.core_name, inputs.env.service_managed
    ));
    md.push_str(&format!(
        "- 接管开关: 系统代理={}, TUN={}, controlDns={}, controlSniff={}, autoSetDNSMode={}\n\n",
        inputs.env.sysproxy_enabled,
        inputs.env.tun_enabled,
        inputs.env.control_dns,
        inputs.env.control_sniff,
        inputs.env.auto_set_dns_mode
    ));

    // 2. Profiles & overrides topology
    let active_ids = active_profile_ids(&inputs.profiles);
    let primary_id = primary_profile_id(&inputs.profiles, &active_ids);
    let primary_item = get_profile_item_from_config(&inputs.profiles, primary_id.as_deref());

    md.push_str("## 2. 订阅与覆写拓扑\n");
    if let Some(primary) = primary_item.as_ref() {
        let bound_overrides = primary
            .override_ids
            .as_ref()
            .map(|ids| ids.join(", "))
            .unwrap_or_default();
        md.push_str(&format!(
            "- 主订阅: {} (id={}, type={}, 绑定覆写=[{}])\n",
            primary.name, primary.id, primary.item_type, bound_overrides
        ));
    } else {
        md.push_str("- 主订阅: 无\n");
    }
    md.push_str(&format!(
        "- 聚合订阅 ({}): [{}]\n",
        active_ids.len(),
        active_ids.join(", ")
    ));

    let effective_overrides = effective_override_items(&inputs.overrides, primary_item.as_ref());
    if effective_overrides.is_empty() {
        md.push_str("- 生效覆写: 无\n");
    } else {
        let ovr_list: Vec<String> = effective_overrides
            .iter()
            .map(|item| {
                let scope = if item.global.unwrap_or(false) {
                    "global"
                } else {
                    "profile"
                };
                format!("{} ({}, {})", item.name, item.ext, scope)
            })
            .collect();
        md.push_str(&format!("- 生效覆写顺序: [{}]\n", ovr_list.join(", ")));
    }

    let mut quick_rule_by_type: BTreeMap<String, usize> = BTreeMap::new();
    let mut enabled_quick_rules = 0usize;
    if let Some(global_qr) = inputs.quick_rules.profiles.get(GLOBAL_QUICK_RULES_PROFILE_ID) {
        if global_qr.enabled {
            for rule in &global_qr.rules {
                if rule.enabled {
                    enabled_quick_rules += 1;
                    *quick_rule_by_type.entry(rule.rule_type.clone()).or_insert(0) += 1;
                }
            }
        }
    }
    if enabled_quick_rules == 0 {
        md.push_str("- 快捷规则: 未启用或 0 条\n\n");
    } else {
        let breakdown: Vec<String> = quick_rule_by_type
            .iter()
            .map(|(k, v)| format!("{k}: {v}"))
            .collect();
        md.push_str(&format!(
            "- 快捷规则: 已启用 {} 条 ({})\n\n",
            enabled_quick_rules,
            breakdown.join(", ")
        ));
    }

    // 3. Profile merge report
    md.push_str("## 3. 多订阅聚合报告 (ProfileMergeReport)\n");
    if let Some(err) = inputs.merge_error.as_deref() {
        md.push_str(&format!(
            "- 生成聚合报告失败: {}\n\n",
            redact_free_text(err, &mut stats)
        ));
    } else if let Some(report) = inputs.merge_report.as_ref() {
        if report.members.is_empty() {
            md.push_str("- 成员统计: 无聚合记录\n");
        } else {
            md.push_str("- 成员统计:\n");
            for member in &report.members {
                let role = if member.primary { "主" } else { "副" };
                md.push_str(&format!(
                    "  - {} ({}, id={}): 节点 {} / Provider {} / 重命名 {} / 丢弃节点 {} / 丢弃 Provider {}\n",
                    member.name,
                    role,
                    member.id,
                    member.nodes.len(),
                    member.providers.len(),
                    member.renamed.len(),
                    member.discarded.len(),
                    member.discarded_providers.len()
                ));
            }
        }
        if !report.missing_targets.is_empty() {
            md.push_str(&format!(
                "- 缺失目标策略组: [{}]\n",
                report.missing_targets.join(", ")
            ));
        }
        if !report.targets.is_empty() {
            let target_summary: Vec<String> = report
                .targets
                .iter()
                .map(|t| {
                    format!(
                        "{} (+{} 节点, +{} Provider, 跳过 {})",
                        t.name,
                        t.added_nodes,
                        t.added_providers,
                        t.skipped_nodes.len() + t.skipped_providers.len()
                    )
                })
                .collect();
            md.push_str(&format!("- 注入结果: {}\n", target_summary.join("; ")));
        }
        md.push('\n');
    } else {
        md.push_str("- 无聚合报告\n\n");
    }

    // 4. Runtime proxy group selections & latency
    md.push_str("## 4. 运行时策略组状态\n");
    if inputs.runtime_groups.is_empty() {
        md.push_str("- 无可用运行时策略组状态（内核未运行或直连模式）\n\n");
    } else {
        for group in &inputs.runtime_groups {
            let delay_text = match group.delay_ms {
                Some(0) => "timeout".to_string(),
                Some(ms) if ms > 0 => format!("{ms}ms"),
                _ => "untested".to_string(),
            };
            let fixed_text = group
                .fixed
                .as_deref()
                .filter(|value| !value.is_empty())
                .map(|value| format!(", fixed={value}"))
                .unwrap_or_default();
            md.push_str(&format!(
                "- {} ({}) -> {} ({}{})\n",
                group.name, group.group_type, group.now, delay_text, fixed_text
            ));
        }
        md.push('\n');
    }

    // 5. Redacted config skeleton
    md.push_str("## 5. 脱敏配置骨架\n");
    if let Some(err) = inputs.runtime_error.as_deref() {
        md.push_str(&format!(
            "- 读取运行配置失败: {}\n\n",
            redact_free_text(err, &mut stats)
        ));
    } else if let Some(runtime) = inputs.runtime_config.as_ref() {
        let skeleton = build_redacted_config_skeleton(runtime, &mut stats);
        let yaml = crate::desktop::foundation::format_yaml_value(&skeleton)
            .unwrap_or_else(|_| "{}".to_string());
        md.push_str("```yaml\n");
        md.push_str(yaml.trim_end());
        md.push_str("\n```\n\n");
    } else {
        md.push_str("- 当前无生效运行配置\n\n");
    }

    // 6. Override & core logs
    md.push_str("## 6. 覆写与内核日志摘要\n");
    if inputs.override_logs.is_empty() {
        md.push_str("- 覆写执行日志: 无错误记录\n");
    } else {
        for log in &inputs.override_logs {
            md.push_str(&format!(
                "- 覆写日志 {} ({}, id={}):\n```text\n{}\n```\n",
                log.name,
                log.ext,
                log.id,
                redact_free_text(&log.log_tail, &mut stats)
            ));
        }
    }

    if inputs.core_log_alerts.is_empty() && inputs.core_log_tail.is_empty() {
        md.push_str("- 内核日志尾部: 无可用日志\n");
    } else {
        if !inputs.core_log_alerts.is_empty() {
            md.push_str(&format!(
                "- 内核告警与错误日志 (最近 {} 条已脱敏):\n```text\n",
                inputs.core_log_alerts.len()
            ));
            for line in &inputs.core_log_alerts {
                md.push_str(&redact_free_text(line, &mut stats));
                md.push('\n');
            }
            md.push_str("```\n");
        }
        if !inputs.core_log_tail.is_empty() {
            md.push_str(&format!(
                "- 内核最近日志 (最近 {} 条，含 INFO，已脱敏):\n```text\n",
                inputs.core_log_tail.len()
            ));
            for line in &inputs.core_log_tail {
                md.push_str(&redact_free_text(line, &mut stats));
                md.push('\n');
            }
            md.push_str("```\n");
        }
    }

    if !inputs.view_logs.is_empty() {
        md.push_str(&format!(
            "- 日志页当前视图日志 (共 {} 条已脱敏):\n```text\n",
            inputs.view_logs.len()
        ));
        for line in &inputs.view_logs {
            md.push_str(&redact_free_text(line, &mut stats));
            md.push('\n');
        }
        md.push_str("```\n");
    }

    stats.bytes = md.len();
    AiDiagnosticBundleResult {
        markdown: md,
        stats,
    }
}
