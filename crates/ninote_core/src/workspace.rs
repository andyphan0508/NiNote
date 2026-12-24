use crate::fsio::{BACKUPS_DIR, DB_FILE, RECOVERY_DIR, TMP_DIR, TRASH_DIR, app_path, now_ms};
use crate::{CoreError, RecentWorkspace, Result, WorkspaceInfo, db};
use std::path::{Path, PathBuf};

pub struct Workspace {
    pub(crate) root: PathBuf,
    pub(crate) conn: rusqlite::Connection,
}

/// Inspect the selected local folder without initializing it.
pub fn markdown_count(root: &Path) -> Result<usize> {
    let root = root.canonicalize()?;
    Ok(crate::fsio::walk(&root, true)?.len())
}

fn ensure_dirs(root: &Path) -> Result<()> {
    for d in [TMP_DIR, RECOVERY_DIR, BACKUPS_DIR, TRASH_DIR] {
        std::fs::create_dir_all(app_path(root, d))?;
    }
    Ok(())
}

impl Workspace {
    pub fn create(root: &Path) -> Result<Workspace> {
        std::fs::create_dir_all(root)?;
        let root = root.canonicalize()?;
        let db_path = app_path(&root, DB_FILE);
        if db_path.exists() {
            return Err(CoreError::AlreadyExists(root.display().to_string()));
        }
        ensure_dirs(&root)?;
        Ok(Workspace { conn: db::open(&db_path)?, root })
    }
    pub fn open(root: &Path) -> Result<Workspace> {
        let not_found = || CoreError::NotFound(root.display().to_string());
        let root = root.canonicalize().map_err(|_| not_found())?;
        let db_path = app_path(&root, DB_FILE);
        if !db_path.is_file() {
            return Err(not_found());
        }
        let conn = db::open(&db_path)?;
        ensure_dirs(&root)?;
        // stale tmp from a crashed atomic write
        for e in std::fs::read_dir(app_path(&root, TMP_DIR))?.flatten() {
            let p = e.path();
            let _ = if p.is_dir() { std::fs::remove_dir_all(p) } else { std::fs::remove_file(p) };
        }
        Ok(Workspace { root, conn })
    }
    pub fn root(&self) -> &Path {
        &self.root
    }
    pub fn info(&self) -> WorkspaceInfo {
        WorkspaceInfo { root: self.root.to_string_lossy().into_owned(), name: dir_name(&self.root) }
    }
}

fn dir_name(root: &Path) -> String {
    root.file_name().map_or_else(|| root.to_string_lossy().into_owned(), |n| n.to_string_lossy().into_owned())
}

/// Registry file: JSON array of {"root","lastOpenedMs"}, newest first.
fn load_raw(registry: &Path) -> Vec<(String, i64)> {
    let Ok(bytes) = std::fs::read(registry) else { return vec![] };
    let Ok(serde_json::Value::Array(items)) = serde_json::from_slice(&bytes) else { return vec![] };
    items
        .iter()
        .filter_map(|v| Some((v.get("root")?.as_str()?.to_string(), v.get("lastOpenedMs")?.as_i64()?)))
        .collect()
}

pub fn recent_load(registry: &Path) -> Vec<RecentWorkspace> {
    load_raw(registry)
        .into_iter()
        .map(|(root, last_opened_ms)| {
            let p = Path::new(&root);
            RecentWorkspace { name: dir_name(p), exists: app_path(p, DB_FILE).exists(), root, last_opened_ms }
        })
        .collect()
}

pub fn recent_touch(registry: &Path, root: &Path) -> Result<()> {
    let root = root.to_string_lossy().into_owned();
    let mut items = load_raw(registry);
    items.retain(|(r, _)| *r != root);
    items.insert(0, (root, now_ms()));
    items.truncate(10);
    let json: Vec<_> = items.iter().map(|(r, t)| serde_json::json!({"root": r, "lastOpenedMs": t})).collect();
    if let Some(dir) = registry.parent() {
        std::fs::create_dir_all(dir)?;
    }
    // atomic via tmp + rename (fsio::atomic_write is C2's, not callable yet).
    // ponytail: no fsync, a crash may lose the recent list; fine for a convenience list
    let tmp = registry.with_extension("json.tmp");
    std::fs::write(&tmp, serde_json::to_vec(&json).map_err(|e| CoreError::InvalidInput(e.to_string()))?)?;
    std::fs::rename(&tmp, registry)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::fsio::APP_DIR;
    use tempfile::TempDir;

    #[test]
    fn preview_counts_notes_without_initializing_folder() {
        let d = TempDir::new().unwrap();
        std::fs::create_dir(d.path().join("nested")).unwrap();
        std::fs::write(d.path().join("nested/note.MD"), "# Existing note").unwrap();
        std::fs::write(d.path().join("readme.txt"), "not a note").unwrap();
        assert_eq!(markdown_count(d.path()).unwrap(), 1);
        assert!(!d.path().join(APP_DIR).exists());
    }

    #[test]
    fn create_then_open() {
        let d = TempDir::new().unwrap();
        let ws = Workspace::create(d.path()).unwrap();
        for s in [TMP_DIR, RECOVERY_DIR, BACKUPS_DIR, TRASH_DIR] {
            assert!(app_path(ws.root(), s).is_dir());
        }
        assert_eq!(ws.root(), d.path().canonicalize().unwrap());
        drop(ws);
        let ws = Workspace::open(d.path()).unwrap();
        assert_eq!(ws.root(), d.path().canonicalize().unwrap());
    }

    #[test]
    fn create_twice_is_already_exists() {
        let d = TempDir::new().unwrap();
        Workspace::create(d.path()).unwrap();
        assert!(matches!(Workspace::create(d.path()), Err(CoreError::AlreadyExists(_))));
    }

    #[test]
    fn create_preserves_existing_md() {
        let d = TempDir::new().unwrap();
        let bytes = b"# hi\r\n\xc4\x91 no newline";
        std::fs::write(d.path().join("a.md"), bytes).unwrap();
        let ws = Workspace::create(d.path()).unwrap();
        assert_eq!(std::fs::read(d.path().join("a.md")).unwrap(), bytes);
        let n: i64 = ws.conn.query_row("SELECT count(*) FROM documents", [], |r| r.get(0)).unwrap();
        assert_eq!(n, 0);
    }

    #[test]
    fn open_plain_folder_is_not_found() {
        let d = TempDir::new().unwrap();
        assert!(matches!(Workspace::open(d.path()), Err(CoreError::NotFound(_))));
        assert!(!d.path().join(APP_DIR).exists());
    }

    #[test]
    fn open_cleans_stale_tmp() {
        let d = TempDir::new().unwrap();
        let ws = Workspace::create(d.path()).unwrap();
        let tmp = app_path(ws.root(), TMP_DIR);
        std::fs::write(tmp.join("x.tmp"), b"x").unwrap();
        std::fs::create_dir(tmp.join("sub")).unwrap();
        drop(ws);
        Workspace::open(d.path()).unwrap();
        assert_eq!(std::fs::read_dir(&tmp).unwrap().count(), 0);
    }

    #[test]
    fn recent_touch_dedups_orders_caps_10() {
        let d = TempDir::new().unwrap();
        let reg = d.path().join("app/recent.json");
        for i in 0..12 {
            recent_touch(&reg, &d.path().join(format!("w{i}"))).unwrap();
        }
        recent_touch(&reg, &d.path().join("w5")).unwrap();
        let r = recent_load(&reg);
        assert_eq!(r.len(), 10);
        assert!(r[0].root.ends_with("w5"));
        let mut roots: Vec<_> = r.iter().map(|x| x.root.clone()).collect();
        roots.sort();
        roots.dedup();
        assert_eq!(roots.len(), 10);
        assert!(!r[0].exists);
    }

    #[test]
    fn recent_load_corrupt_is_empty() {
        let d = TempDir::new().unwrap();
        let reg = d.path().join("recent.json");
        assert!(recent_load(&reg).is_empty());
        std::fs::write(&reg, b"{not json").unwrap();
        assert!(recent_load(&reg).is_empty());
    }

    #[test]
    fn info_name_is_dir_name() {
        let d = TempDir::new().unwrap();
        let sub = d.path().join("Sổ tay");
        let ws = Workspace::create(&sub).unwrap();
        assert_eq!(ws.info().name, "Sổ tay");
        let reg = d.path().join("r.json");
        recent_touch(&reg, ws.root()).unwrap();
        let r = recent_load(&reg);
        assert!(r[0].exists);
        assert_eq!(r[0].name, "Sổ tay");
    }
}
