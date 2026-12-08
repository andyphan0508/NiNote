use crate::Result;
use notify_debouncer_mini::notify::{RecommendedWatcher, RecursiveMode};
use notify_debouncer_mini::{DebounceEventResult, DebouncedEventBatch, Debouncer, new_debouncer};
use std::path::{Component, Path};
use std::time::Duration;

pub const DEBOUNCE: Duration = Duration::from_millis(300);

/// Holds the Debouncer; drop = stop.
pub struct WatchHandle(#[allow(dead_code)] Debouncer<RecommendedWatcher>);

fn io_err(e: notify_debouncer_mini::notify::Error) -> crate::CoreError {
    std::io::Error::other(e).into()
}

/// Calls `on_change` at most once per debounced batch that has a relevant path (or is a rescan/error).
pub fn watch(root: &Path, on_change: impl Fn() + Send + 'static) -> Result<WatchHandle> {
    let root = root.canonicalize()?; // FSEvents reports /private/var/... paths
    let r = root.clone();
    let mut deb = new_debouncer(DEBOUNCE, move |res: DebounceEventResult| {
        let fire = match res {
            Ok(DebouncedEventBatch::Events(evs)) => evs.iter().any(|e| is_relevant(&r, &e.path)),
            _ => true, // Rescan, error or future variant: state unknown, reconcile
        };
        if fire {
            on_change();
        }
    })
    .map_err(io_err)?;
    deb.watcher().watch(&root, RecursiveMode::Recursive).map_err(io_err)?;
    Ok(WatchHandle(deb))
}

/// False if any component under `root` starts with '.' (covers `.ninote`, `.git`, ...).
pub fn is_relevant(root: &Path, path: &Path) -> bool {
    // ponytail: path outside root counts as relevant (extra harmless reconcile), no symlink resolution
    let rel = path.strip_prefix(root).unwrap_or(path);
    !rel.components().any(|c| matches!(c, Component::Normal(n) if n.to_string_lossy().starts_with('.')))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::path::PathBuf;
    use std::sync::mpsc;
    use tempfile::TempDir;

    fn setup() -> (TempDir, PathBuf, mpsc::Receiver<()>, WatchHandle) {
        let td = TempDir::new().unwrap();
        let root = td.path().canonicalize().unwrap();
        fs::create_dir_all(root.join(".ninote/tmp")).unwrap();
        fs::create_dir_all(root.join("sub")).unwrap();
        let (tx, rx) = mpsc::channel();
        let h = watch(&root, move || {
            let _ = tx.send(());
        })
        .unwrap();
        (td, root, rx, h)
    }

    fn drain(rx: &mpsc::Receiver<()>) {
        while rx.recv_timeout(Duration::from_millis(800)).is_ok() {}
    }

    #[test]
    fn is_relevant_table() {
        let root = Path::new("/ws");
        for (p, want) in [
            ("a.md", true),
            ("sub/b.md", true),
            ("sub/", true),
            (".ninote/ninote.db-wal", false),
            (".ninote/tmp/x", false),
            (".git/HEAD", false),
            ("sub/.obsidian/x", false),
        ] {
            assert_eq!(is_relevant(root, &root.join(p)), want, "{p}");
        }
    }

    #[test]
    fn fires_on_md_write() {
        let (_td, root, rx, _h) = setup();
        fs::write(root.join("a.md"), "hi").unwrap();
        rx.recv_timeout(Duration::from_secs(3)).expect("no callback");
    }

    #[test]
    fn fires_on_dir_rename() {
        let (_td, root, rx, _h) = setup();
        fs::write(root.join("sub/b.md"), "x").unwrap();
        rx.recv_timeout(Duration::from_secs(3)).unwrap();
        drain(&rx);
        fs::rename(root.join("sub"), root.join("sub2")).unwrap();
        rx.recv_timeout(Duration::from_secs(3)).expect("no callback");
    }

    #[test]
    fn ignores_app_dir() {
        let (_td, root, rx, _h) = setup();
        drain(&rx); // setup dir creation may still be in flight
        fs::write(root.join(".ninote/tmp/x"), "x").unwrap();
        assert!(rx.recv_timeout(Duration::from_millis(1500)).is_err());
    }

    #[test]
    fn drop_stops() {
        let (_td, root, rx, h) = setup();
        fs::write(root.join("a.md"), "1").unwrap();
        rx.recv_timeout(Duration::from_secs(3)).unwrap();
        drop(h);
        while rx.try_recv().is_ok() {}
        fs::write(root.join("b.md"), "2").unwrap();
        assert!(rx.recv_timeout(Duration::from_millis(1000)).is_err());
    }
}
