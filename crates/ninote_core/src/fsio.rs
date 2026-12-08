use crate::{CoreError, Result};
use std::path::{Path, PathBuf};

pub const APP_DIR: &str = ".ninote";
pub const DB_FILE: &str = "ninote.db";
pub const TMP_DIR: &str = "tmp";
pub const RECOVERY_DIR: &str = "recovery";
pub const BACKUPS_DIR: &str = "backups";
pub const TRASH_DIR: &str = "trash";

pub fn app_path(root: &Path, sub: &str) -> PathBuf {
    root.join(APP_DIR).join(sub)
}
pub fn now_ms() -> i64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_millis() as i64)
}

pub fn sha256_hex(bytes: &[u8]) -> String {
    use sha2::{Digest, Sha256};
    use std::fmt::Write;
    Sha256::digest(bytes).iter().fold(String::with_capacity(64), |mut s, b| {
        let _ = write!(s, "{b:02x}");
        s
    })
}

pub fn atomic_write(target: &Path, bytes: &[u8], tmp_dir: &Path) -> Result<()> {
    use std::io::Write;
    use std::sync::atomic::{AtomicU64, Ordering};
    static SEQ: AtomicU64 = AtomicU64::new(0);
    std::fs::create_dir_all(tmp_dir)?;
    let tmp = tmp_dir.join(format!("{}-{}-{}.tmp", std::process::id(), now_ms(), SEQ.fetch_add(1, Ordering::Relaxed)));
    let res = (|| -> std::io::Result<()> {
        let mut f = std::fs::File::create(&tmp)?;
        f.write_all(bytes)?;
        f.sync_all()?;
        if let Some(parent) = target.parent() {
            std::fs::create_dir_all(parent)?;
        }
        std::fs::rename(&tmp, target)
    })();
    if let Err(e) = res {
        let _ = std::fs::remove_file(&tmp);
        return Err(e.into());
    }
    Ok(())
}

fn validate_rel(rel: &str) -> Result<String> {
    if rel.contains('\\') || rel.contains('\0') {
        return Err(CoreError::InvalidPath(rel.to_string()));
    }
    // empty component covers "", absolute, "a//b"; leading '.' covers ".", "..", dot-dirs
    if rel.split('/').any(|c| c.is_empty() || c.starts_with('.') || c.len() > 255) {
        return Err(CoreError::InvalidPath(rel.to_string()));
    }
    Ok(rel.to_string())
}

pub fn validate_rel_md(rel: &str) -> Result<String> {
    let mut r = validate_rel(rel)?;
    if !r.to_ascii_lowercase().ends_with(".md") {
        r.push_str(".md");
    }
    Ok(r)
}

pub fn validate_rel_any(rel: &str) -> Result<String> {
    validate_rel(rel)
}

pub struct DiskFile {
    pub rel: String,
    pub size: i64,
    pub mtime_ms: i64,
}

pub fn walk(root: &Path, md_only: bool) -> Result<Vec<DiskFile>> {
    fn rec(dir: &Path, prefix: &str, md_only: bool, out: &mut Vec<DiskFile>) -> Result<()> {
        for e in std::fs::read_dir(dir)? {
            let e = e?;
            let Ok(name) = e.file_name().into_string() else { continue };
            if name.starts_with('.') {
                continue;
            }
            let rel = if prefix.is_empty() { name } else { format!("{prefix}/{name}") };
            let ft = e.file_type()?; // does not follow symlinks
            if ft.is_dir() {
                rec(&e.path(), &rel, md_only, out)?;
            } else if ft.is_file() && (!md_only || rel.to_ascii_lowercase().ends_with(".md")) {
                let m = e.metadata()?;
                let mtime_ms = m
                    .modified()
                    .ok()
                    .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                    .map_or(0, |d| d.as_millis() as i64);
                out.push(DiskFile { rel, size: m.len() as i64, mtime_ms });
            }
        }
        Ok(())
    }
    let mut out = Vec::new();
    rec(root, "", md_only, &mut out)?;
    out.sort_by(|a, b| a.rel.cmp(&b.rel));
    Ok(out)
}

pub fn move_to_trash(root: &Path, rel: &str, batch: &str) -> Result<()> {
    let rel = validate_rel_any(rel)?;
    let batch = validate_rel_any(batch)?;
    let src = root.join(&rel);
    if !src.exists() {
        return Err(CoreError::NotFound(rel));
    }
    let base = app_path(root, TRASH_DIR).join(&batch);
    let mut dest = base.join(&rel);
    if dest.exists() {
        // "a/b.md" -> "a/b (n).md"
        let (stem, ext) = match rel.rsplit_once('.') {
            Some((s, e)) if !s.is_empty() && !s.ends_with('/') => (s, format!(".{e}")),
            _ => (rel.as_str(), String::new()),
        };
        dest = (1..)
            .map(|n| base.join(format!("{stem} ({n}){ext}")))
            .find(|p| !p.exists())
            .expect("unbounded range");
    }
    if let Some(p) = dest.parent() {
        std::fs::create_dir_all(p)?;
    }
    std::fs::rename(src, dest)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::TempDir;

    fn root() -> (TempDir, PathBuf) {
        let d = TempDir::new().unwrap();
        let r = d.path().canonicalize().unwrap();
        (d, r)
    }
    fn put(root: &Path, rel: &str, c: &str) {
        let p = root.join(rel);
        std::fs::create_dir_all(p.parent().unwrap()).unwrap();
        std::fs::write(p, c).unwrap();
    }

    #[test]
    fn sha256_known_vector() {
        assert_eq!(sha256_hex(b"abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    }

    #[test]
    fn atomic_write_creates_parents_and_content() {
        let (_d, r) = root();
        let t = r.join("a/b/c.md");
        atomic_write(&t, b"hi", &r.join("tmp")).unwrap();
        assert_eq!(std::fs::read(&t).unwrap(), b"hi");
        assert_eq!(std::fs::read_dir(r.join("tmp")).unwrap().count(), 0);
    }

    #[test]
    fn atomic_write_replaces_existing() {
        let (_d, r) = root();
        put(&r, "a.md", "old");
        atomic_write(&r.join("a.md"), b"new", &r.join("tmp")).unwrap();
        assert_eq!(std::fs::read_to_string(r.join("a.md")).unwrap(), "new");
    }

    #[test]
    fn atomic_write_failure_leaves_target_intact() {
        let (_d, r) = root();
        put(&r, "d/keep.md", "old");
        // target is a non-empty directory: rename onto it fails
        assert!(atomic_write(&r.join("d"), b"new", &r.join("tmp")).is_err());
        assert_eq!(std::fs::read_to_string(r.join("d/keep.md")).unwrap(), "old");
        assert_eq!(std::fs::read_dir(r.join("tmp")).unwrap().count(), 0);
    }

    #[test]
    fn validate_rel_md_accepts() {
        assert_eq!(validate_rel_md("Ghi chú/Đề xuất").unwrap(), "Ghi chú/Đề xuất.md");
        assert_eq!(validate_rel_md("a.MD").unwrap(), "a.MD");
    }

    #[test]
    fn validate_rel_md_rejects() {
        for bad in ["", "/a.md", "../a.md", "a/../b.md", ".ninote/x.md", "a/.hidden/b.md", "a\\b.md", "a\0.md", "a//b.md"] {
            assert!(matches!(validate_rel_md(bad), Err(CoreError::InvalidPath(_))), "{bad:?}");
        }
        assert!(validate_rel_md(&"x".repeat(256)).is_err());
    }

    #[test]
    fn validate_rel_any_allows_non_md() {
        assert_eq!(validate_rel_any("img/a.png").unwrap(), "img/a.png");
        assert!(validate_rel_any("../a.png").is_err());
    }

    #[test]
    fn walk_skips_dot_entries_and_symlinks() {
        let (_d, r) = root();
        put(&r, "a.md", "1");
        put(&r, ".ninote/x.md", "1");
        put(&r, ".git/y.md", "1");
        put(&r, "d/.hid/z.md", "1");
        std::os::unix::fs::symlink(r.join("a.md"), r.join("link.md")).unwrap();
        std::os::unix::fs::symlink(&r, r.join("dirlink")).unwrap();
        let rels: Vec<_> = walk(&r, false).unwrap().into_iter().map(|f| f.rel).collect();
        assert_eq!(rels, ["a.md"]);
    }

    #[test]
    fn walk_md_only_filters() {
        let (_d, r) = root();
        put(&r, "a.md", "1");
        put(&r, "B.MD", "1");
        put(&r, "c.png", "1");
        assert_eq!(walk(&r, true).unwrap().len(), 2);
        assert_eq!(walk(&r, false).unwrap().len(), 3);
    }

    #[test]
    fn walk_reports_size_mtime_sorted() {
        let (_d, r) = root();
        put(&r, "z.md", "12345");
        put(&r, "a/b.md", "1");
        let w = walk(&r, true).unwrap();
        assert_eq!(w.iter().map(|f| f.rel.as_str()).collect::<Vec<_>>(), ["a/b.md", "z.md"]);
        assert_eq!(w[1].size, 5);
        assert!(w[1].mtime_ms > 1_600_000_000_000);
    }

    #[test]
    fn move_to_trash_nested_and_collision() {
        let (_d, r) = root();
        put(&r, "a/b.md", "1");
        move_to_trash(&r, "a/b.md", "delete-1").unwrap();
        assert!(!r.join("a/b.md").exists());
        assert_eq!(std::fs::read_to_string(r.join(".ninote/trash/delete-1/a/b.md")).unwrap(), "1");
        put(&r, "a/b.md", "2");
        move_to_trash(&r, "a/b.md", "delete-1").unwrap();
        assert_eq!(std::fs::read_to_string(r.join(".ninote/trash/delete-1/a/b (1).md")).unwrap(), "2");
        assert!(matches!(move_to_trash(&r, "nope.md", "delete-1"), Err(CoreError::NotFound(_))));
    }
}
