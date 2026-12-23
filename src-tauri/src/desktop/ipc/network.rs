use crate::desktop::ipc::{arg_json, arg_str, ipc_handler, IpcHandler};
use crate::desktop::diagnostics::{check_streaming_unlock, fetch_batch_ip_info, fetch_ip_info_current, fetch_ip_info_query, test_connectivity_value, test_rule_match_value};
use crate::desktop::models::IpInfoQueryInput;
use crate::desktop::*;

pub(super) fn register_network_handlers(map: &mut HashMap<&'static str, IpcHandler>) {
    map.insert("testConnectivity", ipc_handler!(|_, _, _, args| {
        let url = arg_str(args, 0, "testConnectivity requires url")?;
        let timeout = args.get(1).and_then(Value::as_u64).unwrap_or(5_000);
        Ok(test_connectivity_value(url, timeout))
    }));
    map.insert("testRuleMatch", ipc_handler!(|app, _, state, args| {
        let domain = arg_str(args, 0, "testRuleMatch requires domain")?;
        test_rule_match_value(app, state, domain)
    }));
    map.insert("fetchIpInfo", ipc_handler!(|| fetch_ip_info_current()));
    map.insert("fetchIpInfoQuery", ipc_handler!(|_, _, _, args| {
        let query = arg_str(args, 0, "fetchIpInfoQuery requires query")?;
        fetch_ip_info_query(query)
    }));
    map.insert("fetchBatchIpInfo", ipc_handler!(|_, _, _, args| {
        let queries = arg_json::<Vec<IpInfoQueryInput>>(args, 0, json!([]))?;
        fetch_batch_ip_info(&queries)
    }));
    map.insert("checkStreamingUnlock", ipc_handler!(|_, _, _, args| {
        let service = arg_str(args, 0, "checkStreamingUnlock requires service")?;
        check_streaming_unlock(service)
    }));
}
