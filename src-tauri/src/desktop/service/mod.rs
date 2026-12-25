#![allow(unused_imports)]
pub mod admin_relaunch;
pub mod autorun;
pub(crate) mod client;
pub(crate) mod config;
pub mod elevation;
pub(crate) mod lifecycle;
pub(crate) mod permissions;
pub mod schtasks;
pub(crate) mod startup;
pub mod startup_dialog;
pub mod startup_flow;
pub mod task_paths;
pub mod task_xml;
pub(crate) mod tasks;

pub use admin_relaunch::*;
pub use autorun::*;
pub use elevation::*;
pub use schtasks::*;
pub use startup_dialog::*;
pub use startup_flow::*;
pub use task_paths::*;
pub use task_xml::*;
