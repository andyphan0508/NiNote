
pub mod assets;
pub mod backup;
pub mod code;
pub mod db;
pub mod docs;
pub mod error;
pub mod folders;
pub mod fsio;
pub mod graph;
pub mod pm;
pub mod recovery;
pub mod search;
pub mod types;
pub mod watcher;
pub mod workspace;
#[cfg(test)]
pub(crate) mod testutil;

pub use error::{CoreError, Result};
pub use types::*;
pub use workspace::Workspace;
