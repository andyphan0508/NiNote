use crate::db::SCHEMA_VERSION;
use crate::fsio::{self, BACKUPS_DIR, DB_FILE, TMP_DIR, app_path, now_ms, sha256_hex};
use crate::{BackupInfo, CoreError, RestoreReport, Result};
use serde::{Deserialize, Serialize};
use std::path::Path;

const PREFIX: &str = "ninote-backup-";

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Entry {
    path: String,
    size: i64,
    sha256: String,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Manifest {
    format: String,
    version: u32,
    created_ms: i64,
    schema_version: u32,
    app_version: String,
    db: Entry,
    files: Vec<Entry>,
}

impl Manifest {
    fn info(&self, dir: &Path) -> BackupInfo {
        BackupInfo {
            id: dir.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default(),
            path: dir.display().to_string(),
            created_ms: self.created_ms,
            file_count: self.files.len() as i64,
            total_bytes: self.db.size + self.files.iter().map(|f| f.size).sum::<i64>(),
            schema_version: self.schema_version,
        }
    }
}

fn corrupt(msg: impl Into<String>) -> CoreError {
    CoreError::BackupCorrupt(msg.into())
}

fn load_manifest(dir: &Path) -> Result<Manifest> {
    let bytes = std::fs::read(dir.join("manifest.json")).map_err(|e| corrupt(format!("manifest: {e}")))?;
    serde_json::from_slice(&bytes).map_err(|e| corrupt(format!("manifest: {e}")))
}

pub fn create(root: &Path, dest_parent: Option<&Path>) -> Result<BackupInfo> {
    let dest = match dest_parent {
        Some(p) => p.to_path_buf(),
        None => app_path(root, BACKUPS_DIR),
    };
    std::fs::create_dir_all(&dest)?;
    let dest = dest.canonicalize()?;
    let mut created_ms = now_ms();
    while dest.join(format!("{PREFIX}{created_ms}")).exists() || dest.join(format!("{PREFIX}{created_ms}.partial")).exists() {
        created_ms += 1;
    }
    let final_dir = dest.join(format!("{PREFIX}{created_ms}"));
    let part = dest.join(format!("{PREFIX}{created_ms}.partial"));
    std::fs::create_dir_all(part.join("files"))?;
    let res = (|| -> Result<Manifest> {
        // DB snapshot via a separate connection (consistent even if the workspace is open in WAL mode)
        let db_out = part.join(DB_FILE);
        let schema_version: u32 = {
            let conn = rusqlite::Connection::open(app_path(root, DB_FILE))?;
            conn.busy_timeout(std::time::Duration::from_millis(5000))?;
            let v = conn.query_row("PRAGMA user_version", [], |r| r.get(0))?;
            conn.execute("VACUUM INTO ?1", [db_out.to_string_lossy().as_ref()])?;
            v
        };
        let db_bytes = std::fs::read(&db_out)?;
        let db = Entry { path: DB_FILE.into(), size: db_bytes.len() as i64, sha256: sha256_hex(&db_bytes) };
        let mut files = Vec::new();
        for f in fsio::walk(root, false)? {
            if root.join(&f.rel).starts_with(&dest) {
                continue; // custom destination inside the workspace
            }
            let bytes = std::fs::read(root.join(&f.rel))?;
            let out = part.join("files").join(&f.rel);
            std::fs::create_dir_all(out.parent().expect("has parent"))?;
            std::fs::write(&out, &bytes)?;
            files.push(Entry { path: f.rel, size: bytes.len() as i64, sha256: sha256_hex(&bytes) });
        }
        let m = Manifest {
            format: "ninote-backup".into(),
            version: 1,
            created_ms,
            schema_version,
            app_version: env!("CARGO_PKG_VERSION").into(),
            db,
            files,
        };
        std::fs::write(part.join("manifest.json"), serde_json::to_vec_pretty(&m).map_err(|e| corrupt(e.to_string()))?)?;
        Ok(m)
    })();
    match res {
        Ok(m) => {
            std::fs::rename(&part, &final_dir)?;
            Ok(m.info(&final_dir))
        }
        Err(e) => {
            let _ = std::fs::remove_dir_all(&part);
            Err(e)
        }
    }
}

pub fn list(root: &Path) -> Result<Vec<BackupInfo>> {
    let dir = app_path(root, BACKUPS_DIR);
    let mut out = Vec::new();
    let Ok(rd) = std::fs::read_dir(&dir) else { return Ok(out) };
    for e in rd.flatten() {
        let name = e.file_name().to_string_lossy().into_owned();
        if !name.starts_with(PREFIX) || name.ends_with(".partial") {
            continue;
        }
        if let Ok(m) = load_manifest(&e.path()) {
            out.push(m.info(&e.path()));
        }
    }
    out.sort_by_key(|a| std::cmp::Reverse(a.created_ms));
    Ok(out)
}

/// Everything checked here happens before the workspace is touched.
fn verify(dir: &Path) -> Result<Manifest> {
    let m = load_manifest(dir)?;
    if m.format != "ninote-backup" {
        return Err(corrupt(format!("format {:?}", m.format)));
    }
    if m.version != 1 {
        return Err(CoreError::Incompatible(format!("backup version {}", m.version)));
    }
    if m.schema_version > SCHEMA_VERSION {
        return Err(CoreError::Incompatible(format!(
            "backup schema v{} mới hơn bản app này (v{SCHEMA_VERSION})",
            m.schema_version
        )));
    }
    if m.db.path != DB_FILE {
        return Err(corrupt("db path"));
    }
    for f in &m.files {
        fsio::validate_rel_any(&f.path)?;
    }
    let check = |p: &Path, e: &Entry| -> Result<()> {
        let b = std::fs::read(p).map_err(|err| corrupt(format!("{}: {err}", e.path)))?;
        if b.len() as i64 != e.size || sha256_hex(&b) != e.sha256 {
            return Err(corrupt(format!("{} không khớp manifest", e.path)));
        }
        Ok(())
    };
    check(&dir.join(&m.db.path), &m.db)?;
    for f in &m.files {
        check(&dir.join("files").join(&f.path), f)?;
    }
    Ok(m)
}

pub fn restore(root: &Path, backup_dir: &Path) -> Result<RestoreReport> {
    let m = verify(backup_dir)?;
    let safety = create(root, None)?;
    let tmp = app_path(root, TMP_DIR);
    let batch = format!("restore-{}", now_ms());
    let apply = || -> Result<(u32, u32)> {
        let keep: std::collections::HashSet<&str> = m.files.iter().map(|f| f.path.as_str()).collect();
        let mut displaced = 0;
        for f in fsio::walk(root, false)? {
            if !keep.contains(f.rel.as_str()) {
                fsio::move_to_trash(root, &f.rel, &batch)?;
                displaced += 1;
            }
        }
        for f in &m.files {
            fsio::atomic_write(&root.join(&f.path), &std::fs::read(backup_dir.join("files").join(&f.path))?, &tmp)?;
        }
        for ext in ["-wal", "-shm"] {
            let _ = std::fs::remove_file(app_path(root, &format!("{DB_FILE}{ext}")));
        }
        fsio::atomic_write(&app_path(root, DB_FILE), &std::fs::read(backup_dir.join(&m.db.path))?, &tmp)?;
        Ok((m.files.len() as u32, displaced))
    };
    match apply() {
        Ok((restored_files, displaced_files)) => Ok(RestoreReport { restored_files, displaced_files, safety_backup: safety }),
        // ponytail: error code collapses to "io"; safety backup id is in the message
        Err(e) => Err(CoreError::Io(std::io::Error::other(format!("{e} (safety backup: {})", safety.id)))),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::Workspace;
    use tempfile::TempDir;

    fn ws() -> (TempDir, Workspace) {
        let d = TempDir::new().unwrap();
        let w = Workspace::create(d.path()).unwrap();
        (d, w)
    }
    fn put(root: &Path, rel: &str, c: &[u8]) {
        let p = root.join(rel);
        std::fs::create_dir_all(p.parent().unwrap()).unwrap();
        std::fs::write(p, c).unwrap();
    }
    fn add_task(w: &Workspace, title: &str) {
        w.conn.execute("INSERT INTO tasks(title, created_at, updated_at) VALUES (?, 1, 1)", [title]).unwrap();
    }
    fn task_titles(root: &Path) -> Vec<String> {
        let w = Workspace::open(root).unwrap();
        let mut s = w.conn.prepare("SELECT title FROM tasks ORDER BY id").unwrap();
        s.query_map([], |r| r.get(0)).unwrap().map(|r| r.unwrap()).collect()
    }
    /// Hand-built backup: (rel, bytes) files + raw db bytes.
    fn forge(dir: &Path, files: &[(&str, &[u8])], db: &[u8], schema: u32) {
        std::fs::create_dir_all(dir.join("files")).unwrap();
        std::fs::write(dir.join(DB_FILE), db).unwrap();
        let e = |p: &str, b: &[u8]| Entry { path: p.into(), size: b.len() as i64, sha256: sha256_hex(b) };
        for (p, b) in files {
            if p.contains("..") {
                // traversal entry: put the payload where a naive join would find it
                std::fs::write(dir.join("evil.md"), b).unwrap();
            } else {
                let t = dir.join("files").join(p);
                std::fs::create_dir_all(t.parent().unwrap()).unwrap();
                std::fs::write(t, b).unwrap();
            }
        }
        let m = Manifest {
            format: "ninote-backup".into(),
            version: 1,
            created_ms: 1,
            schema_version: schema,
            app_version: "t".into(),
            db: e(DB_FILE, db),
            files: files.iter().map(|(p, b)| e(p, b)).collect(),
        };
        std::fs::write(dir.join("manifest.json"), serde_json::to_vec(&m).unwrap()).unwrap();
    }
    fn raw_db(user_version: u32) -> Vec<u8> {
        let d = TempDir::new().unwrap();
        let p = d.path().join("x.db");
        let c = rusqlite::Connection::open(&p).unwrap();
        // v1 = the real first schema, so later migrations (ALTER TABLE) have something to alter.
        let schema = if user_version == 1 { include_str!("../migrations/0001_init.sql") } else { "CREATE TABLE t(a);" };
        c.execute_batch(&format!("{schema} PRAGMA user_version={user_version};")).unwrap();
        drop(c);
        std::fs::read(p).unwrap()
    }

    #[test]
    fn roundtrip_files_and_db() {
        let (_d, w) = ws();
        let root = w.root().to_path_buf();
        put(&root, "a.md", b"one");
        put(&root, "sub/b.md", b"two");
        add_task(&w, "t1");
        let info = create(&root, None).unwrap();
        assert_eq!(info.file_count, 2);
        assert_eq!(info.schema_version, SCHEMA_VERSION);
        // mutate everything
        put(&root, "a.md", b"changed");
        std::fs::remove_file(root.join("sub/b.md")).unwrap();
        w.conn.execute("DELETE FROM tasks", []).unwrap();
        add_task(&w, "t2");
        drop(w);
        let rep = restore(&root, Path::new(&info.path)).unwrap();
        assert_eq!(rep.restored_files, 2);
        assert_eq!(std::fs::read(root.join("a.md")).unwrap(), b"one");
        assert_eq!(std::fs::read(root.join("sub/b.md")).unwrap(), b"two");
        assert_eq!(task_titles(&root), ["t1"]);
    }

    #[test]
    fn restore_rejects_corrupt_backup_untouched() {
        let (_d, w) = ws();
        let root = w.root().to_path_buf();
        put(&root, "a.md", b"one");
        let info = create(&root, None).unwrap();
        put(&root, "a.md", b"newer");
        drop(w);
        std::fs::write(Path::new(&info.path).join("files/a.md"), b"onX").unwrap();
        let before = list(&root).unwrap().len();
        assert!(matches!(restore(&root, Path::new(&info.path)), Err(CoreError::BackupCorrupt(_))));
        assert_eq!(std::fs::read(root.join("a.md")).unwrap(), b"newer");
        assert_eq!(list(&root).unwrap().len(), before); // no safety backup
    }

    #[test]
    fn restore_rejects_path_traversal_manifest() {
        let (_d, w) = ws();
        let root = w.root().to_path_buf();
        drop(w);
        let b = TempDir::new().unwrap();
        forge(b.path(), &[("../evil.md", b"x")], &raw_db(1), 1);
        let err = restore(&root, b.path()).unwrap_err();
        assert!(matches!(err, CoreError::InvalidPath(_)), "{err:?}");
        assert!(!root.parent().unwrap().join("evil.md").exists());
    }

    #[test]
    fn restore_moves_extra_files_to_trash() {
        let (_d, w) = ws();
        let root = w.root().to_path_buf();
        put(&root, "keep.md", b"k");
        let info = create(&root, None).unwrap();
        put(&root, "extra.md", b"e");
        put(&root, "d/extra.png", b"p");
        drop(w);
        let rep = restore(&root, Path::new(&info.path)).unwrap();
        assert_eq!(rep.displaced_files, 2);
        assert!(!root.join("extra.md").exists());
        let batch = std::fs::read_dir(root.join(".ninote/trash")).unwrap().next().unwrap().unwrap().path();
        assert!(batch.file_name().unwrap().to_string_lossy().starts_with("restore-"));
        assert_eq!(std::fs::read(batch.join("extra.md")).unwrap(), b"e");
        assert_eq!(std::fs::read(batch.join("d/extra.png")).unwrap(), b"p");
    }

    #[test]
    fn restore_creates_safety_backup() {
        let (_d, w) = ws();
        let root = w.root().to_path_buf();
        put(&root, "a.md", b"one");
        let info = create(&root, None).unwrap();
        put(&root, "a.md", b"current");
        drop(w);
        let rep = restore(&root, Path::new(&info.path)).unwrap();
        assert_ne!(rep.safety_backup.id, info.id);
        assert_eq!(std::fs::read(Path::new(&rep.safety_backup.path).join("files/a.md")).unwrap(), b"current");
        assert_eq!(list(&root).unwrap().len(), 2);
    }

    #[test]
    fn backup_excludes_app_dir() {
        let (_d, w) = ws();
        let root = w.root().to_path_buf();
        put(&root, "a.md", b"1");
        put(&root, ".git/x.md", b"1");
        put(&root, ".ninote/recovery/r.md", b"1");
        let info = create(&root, None).unwrap();
        let files = Path::new(&info.path).join("files");
        assert!(files.join("a.md").exists());
        assert!(!files.join(".git").exists() && !files.join(".ninote").exists());
        assert_eq!(info.file_count, 1);
    }

    #[test]
    fn backup_includes_non_md_files() {
        let (_d, w) = ws();
        let root = w.root().to_path_buf();
        put(&root, "img/a.png", &[0, 1, 2, 255]);
        let info = create(&root, None).unwrap();
        assert_eq!(std::fs::read(Path::new(&info.path).join("files/img/a.png")).unwrap(), [0, 1, 2, 255]);
    }

    #[test]
    fn restore_older_schema_migrates() {
        for v in [0, 1] {
            let (_d, w) = ws();
            let root = w.root().to_path_buf();
            drop(w);
            let b = TempDir::new().unwrap();
            forge(b.path(), &[("a.md", b"x")], &raw_db(v), v);
            restore(&root, b.path()).unwrap();
            let w = Workspace::open(&root).unwrap(); // migrates
            assert_eq!(crate::db::schema_version(&w.conn).unwrap(), SCHEMA_VERSION);
            assert_eq!(std::fs::read(root.join("a.md")).unwrap(), b"x");
        }
    }

    #[test]
    fn newer_schema_backup_is_incompatible() {
        let (_d, w) = ws();
        let root = w.root().to_path_buf();
        put(&root, "a.md", b"keep");
        drop(w);
        let b = TempDir::new().unwrap();
        forge(b.path(), &[("a.md", b"x")], &raw_db(SCHEMA_VERSION + 1), SCHEMA_VERSION + 1);
        assert!(matches!(restore(&root, b.path()), Err(CoreError::Incompatible(_))));
        assert_eq!(std::fs::read(root.join("a.md")).unwrap(), b"keep");
    }

    #[test]
    fn list_ignores_partial() {
        let (_d, w) = ws();
        let root = w.root().to_path_buf();
        let info = create(&root, None).unwrap();
        let bdir = root.join(".ninote/backups");
        std::fs::create_dir_all(bdir.join("ninote-backup-99.partial")).unwrap();
        std::fs::create_dir_all(bdir.join("ninote-backup-98")).unwrap(); // no manifest
        std::fs::write(bdir.join("ninote-backup-98/manifest.json"), "{not json").unwrap();
        let l = list(&root).unwrap();
        assert_eq!(l.len(), 1);
        assert_eq!(l[0].id, info.id);
    }

    #[test]
    fn create_to_custom_dest() {
        let (_d, w) = ws();
        let root = w.root().to_path_buf();
        put(&root, "a.md", b"1");
        let out = TempDir::new().unwrap();
        let info = create(&root, Some(&out.path().join("nested"))).unwrap();
        assert!(Path::new(&info.path).starts_with(out.path().canonicalize().unwrap()));
        assert!(Path::new(&info.path).join("manifest.json").exists());
        assert!(list(&root).unwrap().is_empty());
    }
}
