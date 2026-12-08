use crate::fsio::{RECOVERY_DIR, TMP_DIR, app_path, atomic_write, now_ms};
use crate::{CoreError, DocId, RecoveryEntry, RecoveryKind, Result};
use std::path::Path;

/// Accepts `^[0-9]+-(unsaved|external)-[0-9]+$`; returns the trailing counter.
fn parse_id(id: &str) -> Result<u64> {
    let parts: Vec<&str> = id.split('-').collect();
    let digits = |s: &str| !s.is_empty() && s.bytes().all(|c| c.is_ascii_digit());
    if let [a, k, b] = parts[..]
        && digits(a)
        && digits(b)
        && RecoveryKind::parse(k).is_some()
        && let Ok(n) = b.parse()
    {
        return Ok(n);
    }
    Err(CoreError::InvalidInput(format!("recovery id: {id}")))
}

pub fn stash(root: &Path, doc_id: Option<DocId>, doc_path: &str, kind: RecoveryKind, content: &[u8]) -> Result<RecoveryEntry> {
    let dir = app_path(root, RECOVERY_DIR);
    let tmp = app_path(root, TMP_DIR);
    std::fs::create_dir_all(&dir)?;
    let created_ms = now_ms();
    let id = (0..)
        .map(|n| format!("{created_ms}-{}-{n}", kind.as_str()))
        .find(|id| !dir.join(format!("{id}.md")).exists() && !dir.join(format!("{id}.json")).exists())
        .expect("unbounded range");
    let entry = RecoveryEntry { id, doc_id, doc_path: doc_path.to_string(), kind, created_ms, size: content.len() as i64 };
    atomic_write(&dir.join(format!("{}.md", entry.id)), content, &tmp)?;
    // sidecar last: an entry without sidecar is invisible to list()
    let meta = serde_json::to_vec(&entry).map_err(|e| CoreError::InvalidInput(e.to_string()))?;
    atomic_write(&dir.join(format!("{}.json", entry.id)), &meta, &tmp)?;
    Ok(entry)
}

pub fn list(root: &Path) -> Result<Vec<RecoveryEntry>> {
    let Ok(rd) = std::fs::read_dir(app_path(root, RECOVERY_DIR)) else { return Ok(vec![]) };
    let mut out: Vec<(u64, RecoveryEntry)> = rd
        .filter_map(|e| e.ok())
        .filter(|e| e.path().extension().is_some_and(|x| x == "json"))
        .filter_map(|e| serde_json::from_slice::<RecoveryEntry>(&std::fs::read(e.path()).ok()?).ok())
        .filter_map(|e| Some((parse_id(&e.id).ok()?, e)))
        .collect();
    out.sort_by_key(|(n, e)| std::cmp::Reverse((e.created_ms, *n)));
    Ok(out.into_iter().map(|(_, e)| e).collect())
}

pub fn read(root: &Path, id: &str) -> Result<String> {
    parse_id(id)?;
    match std::fs::read(app_path(root, RECOVERY_DIR).join(format!("{id}.md"))) {
        Ok(b) => String::from_utf8(b).map_err(|_| CoreError::NotUtf8),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Err(CoreError::NotFound(id.to_string())),
        Err(e) => Err(e.into()),
    }
}

pub fn discard(root: &Path, id: &str) -> Result<()> {
    parse_id(id)?;
    let dir = app_path(root, RECOVERY_DIR);
    let mut found = false;
    // sidecar first so a half-discard never leaves a listed entry
    for ext in ["json", "md"] {
        match std::fs::remove_file(dir.join(format!("{id}.{ext}"))) {
            Ok(()) => found = true,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
            Err(e) => return Err(e.into()),
        }
    }
    if found { Ok(()) } else { Err(CoreError::NotFound(id.to_string())) }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::TempDir;

    fn root() -> (TempDir, std::path::PathBuf) {
        let d = TempDir::new().unwrap();
        let r = d.path().canonicalize().unwrap();
        (d, r)
    }

    #[test]
    fn stash_then_list_read() {
        let (_d, r) = root();
        let e = stash(&r, Some(7), "a.md", RecoveryKind::Unsaved, "xin chào".as_bytes()).unwrap();
        assert_eq!(e.size, "xin chào".len() as i64);
        assert!(e.id.ends_with("-unsaved-0"));
        assert_eq!(list(&r).unwrap(), vec![e.clone()]);
        assert_eq!(read(&r, &e.id).unwrap(), "xin chào");
        assert_eq!(std::fs::read_dir(r.join(".ninote/tmp")).unwrap().count(), 0);
    }

    #[test]
    fn list_newest_first() {
        let (_d, r) = root();
        let a = stash(&r, None, "a.md", RecoveryKind::Unsaved, b"1").unwrap();
        std::thread::sleep(std::time::Duration::from_millis(3));
        let b = stash(&r, None, "b.md", RecoveryKind::External, b"2").unwrap();
        let ids: Vec<_> = list(&r).unwrap().into_iter().map(|e| e.id).collect();
        assert_eq!(ids, [b.id, a.id]);
    }

    #[test]
    fn ids_unique_same_ms() {
        let (_d, r) = root();
        let ids: std::collections::HashSet<_> =
            (0..20).map(|_| stash(&r, None, "a.md", RecoveryKind::Unsaved, b"x").unwrap().id).collect();
        assert_eq!(ids.len(), 20);
        assert_eq!(list(&r).unwrap().len(), 20);
    }

    #[test]
    fn read_rejects_bad_id() {
        let (_d, r) = root();
        for bad in ["../x", "a/b", "1-other-0", "", "1-unsaved-", "1-unsaved-0-1"] {
            assert!(matches!(read(&r, bad), Err(CoreError::InvalidInput(_))), "{bad:?}");
            assert!(matches!(discard(&r, bad), Err(CoreError::InvalidInput(_))), "{bad:?}");
        }
        assert!(matches!(read(&r, "1-unsaved-0"), Err(CoreError::NotFound(_))));
    }

    #[test]
    fn discard_removes_both_files() {
        let (_d, r) = root();
        let e = stash(&r, None, "a.md", RecoveryKind::Unsaved, b"x").unwrap();
        discard(&r, &e.id).unwrap();
        assert!(list(&r).unwrap().is_empty());
        assert_eq!(std::fs::read_dir(r.join(".ninote/recovery")).unwrap().count(), 0);
        assert!(matches!(discard(&r, &e.id), Err(CoreError::NotFound(_))));
    }

    #[test]
    fn corrupt_sidecar_skipped() {
        let (_d, r) = root();
        let e = stash(&r, None, "a.md", RecoveryKind::Unsaved, b"x").unwrap();
        std::fs::write(r.join(format!(".ninote/recovery/{}.json", e.id)), "{nope").unwrap();
        let ok = stash(&r, None, "b.md", RecoveryKind::Unsaved, b"y").unwrap();
        assert_eq!(list(&r).unwrap(), vec![ok]);
    }

    #[test]
    fn kinds_roundtrip() {
        let (_d, r) = root();
        let u = stash(&r, Some(1), "a.md", RecoveryKind::Unsaved, b"u").unwrap();
        let x = stash(&r, None, "b.md", RecoveryKind::External, b"x").unwrap();
        assert!(x.id.contains("-external-"));
        let l = list(&r).unwrap();
        assert!(l.contains(&u) && l.contains(&x));
        assert_eq!(l.iter().find(|e| e.id == x.id).unwrap().kind, RecoveryKind::External);
        let raw = std::fs::read(r.join(format!(".ninote/recovery/{}.json", u.id))).unwrap();
        let j: serde_json::Value = serde_json::from_slice(&raw).unwrap();
        assert_eq!(j["docId"], 1);
        assert_eq!(j["kind"], "unsaved");
    }
}
