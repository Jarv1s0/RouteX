use crate::desktop::diagnostics::export_ai_diagnostic_bundle_value;
use crate::desktop::ipc::{ipc_handler, IpcHandler};
use crate::desktop::*;

pub(super) fn register_network_handlers(map: &mut HashMap<&'static str, IpcHandler>) {
    map.insert("exportAiDiagnosticBundle", ipc_handler!(|app, _, state, _| {
        export_ai_diagnostic_bundle_value(app, state)
    }));
}
