mod app;
mod chains;
mod overrides;
mod profiles;
mod quick_rules;

use crate::desktop::ipc::IpcHandler;
use std::collections::HashMap;

pub(super) fn register_config_handlers(map: &mut HashMap<&'static str, IpcHandler>) {
    app::register_app_config_handlers(map);
    chains::register_chains_config_handlers(map);
    profiles::register_profiles_config_handlers(map);
    overrides::register_overrides_config_handlers(map);
    quick_rules::register_quick_rules_config_handlers(map);
}
