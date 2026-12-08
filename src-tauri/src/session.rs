use ninote_core::watcher::{self, WatchHandle};
use ninote_core::workspace;
use ninote_core::{CoreError, Result, Workspace, WorkspaceInfo};
use std::path::PathBuf;
use std::sync::{Mutex, MutexGuard};
use tauri::{AppHandle, Emitter, Manager};

#[derive(Default)]
pub struct AppState {
    inner: Mutex<Option<Session>>,
}

struct Session {
    ws: Workspace,
    _watch: Option<WatchHandle>,
}

impl AppState {
    fn lock(&self) -> MutexGuard<'_, Option<Session>> {
        self.inner.lock().unwrap_or_else(|e| e.into_inner())
    }

    pub fn with_ws<T>(&self, f: impl FnOnce(&mut Workspace) -> Result<T>) -> Result<T> {
        match self.lock().as_mut() {
            Some(s) => f(&mut s.ws),
            None => Err(CoreError::NoWorkspace),
        }
    }

    pub fn root(&self) -> Result<PathBuf> {
        self.with_ws(|w| Ok(w.root().to_path_buf()))
    }

    pub fn current(&self) -> Option<WorkspaceInfo> {
        self.lock().as_ref().map(|s| s.ws.info())
    }

    pub fn open(&self, app: &AppHandle, mut ws: Workspace) -> Result<WorkspaceInfo> {
        self.close();
        let cs = ws.reconcile_all()?; // create/open do not index
        let root = ws.root().to_path_buf();
        // images in notes are shown through the asset protocol; only workspaces the user opened are readable
        let _ = app.asset_protocol_scope().allow_directory(&root, true);
        let cb_app = app.clone();
        let watch = watcher::watch(&root, move || {
            // debouncer thread; takes the session mutex, so the handle must never drop under it
            if let Ok(cs) = cb_app.state::<AppState>().with_ws(|w| w.reconcile_all())
                && !cs.is_empty()
            {
                let _ = cb_app.emit("ws-changed", cs);
            }
        })
        .map_err(|e| eprintln!("ninote: file watcher disabled: {e}"))
        .ok(); // ponytail: watcher failure degrades to manual doc_reindex
        let info = ws.info();
        *self.lock() = Some(Session { ws, _watch: watch });
        if !cs.is_empty() {
            let _ = app.emit("ws-changed", cs);
        }
        let _ = workspace::recent_touch(&registry_path(app), &root);
        Ok(info)
    }

    pub fn close(&self) {
        let old = self.lock().take(); // guard dropped at end of statement
        drop(old); // drop outside the lock: dropping a WatchHandle joins the debouncer thread
    }
}

pub fn registry_path(app: &AppHandle) -> PathBuf {
    app.path().app_data_dir().unwrap_or_else(|_| PathBuf::from(".")).join("recent.json")
}
