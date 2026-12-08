use crate::fsio::{self, TMP_DIR, app_path, now_ms, sha256_hex};
use crate::recovery;
use crate::search::fold;
use crate::{ChangeSet, CoreError, DocContent, DocId, DocMeta, RecoveryKind, Result, SaveResult, Workspace};
use rusqlite::{Connection, OptionalExtension, params};
use std::collections::HashMap;
use std::path::Path;

const META_COLS: &str = "id, path, title, icon, size, mtime_ms";

fn row_meta(r: &rusqlite::Row) -> rusqlite::Result<DocMeta> {
    Ok(DocMeta { id: r.get(0)?, path: r.get(1)?, title: r.get(2)?, icon: r.get(3)?, size: r.get(4)?, mtime_ms: r.get(5)? })
}

fn meta_by_id(conn: &Connection, id: DocId) -> Result<DocMeta> {
    conn.query_row(&format!("SELECT {META_COLS} FROM documents WHERE id = ?1"), [id], row_meta)
        .optional()?
        .ok_or_else(|| CoreError::NotFound(format!("doc {id}")))
}

fn stat(path: &Path) -> Result<(i64, i64)> {
    let m = std::fs::metadata(path)?;
    let mtime = m.modified().ok().and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map_or(0, |d| d.as_millis() as i64);
    Ok((m.len() as i64, mtime))
}

fn read_disk(path: &Path) -> Result<Option<Vec<u8>>> {
    match std::fs::read(path) {
        Ok(b) => Ok(Some(b)),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(e.into()),
    }
}

/// Title, icon + searchable body. Non-UTF-8 files: title = file stem, no icon, no body.
fn title_and_body<'a>(rel: &str, bytes: &'a [u8]) -> (String, Option<String>, Option<&'a str>) {
    match std::str::from_utf8(bytes) {
        Ok(s) => (extract_title(s, rel), extract_icon(s), Some(s)),
        Err(_) => (stem(rel), None, None),
    }
}

/// DATA_MODEL §6: DELETE + INSERT; title/body folded, body_raw = exact original content.
fn fts_write(conn: &Connection, id: DocId, title: &str, body: Option<&str>) -> Result<()> {
    let body = body.unwrap_or("");
    conn.execute("DELETE FROM doc_fts WHERE rowid = ?1", [id])?;
    conn.execute(
        "INSERT INTO doc_fts(rowid, title, body, body_raw) VALUES (?1, ?2, ?3, ?4)",
        params![id, fold(title), fold(body), body],
    )?;
    Ok(())
}

impl Workspace {
    pub fn doc_list(&self) -> Result<Vec<DocMeta>> {
        let mut st = self.conn.prepare(&format!("SELECT {META_COLS} FROM documents ORDER BY path"))?;
        Ok(st.query_map([], row_meta)?.collect::<std::result::Result<_, _>>()?)
    }

    pub fn doc_read(&self, id: DocId) -> Result<DocContent> {
        let meta = meta_by_id(&self.conn, id)?;
        let bytes = read_disk(&self.root.join(&meta.path))?.ok_or_else(|| CoreError::NotFound(meta.path.clone()))?;
        let hash = sha256_hex(&bytes);
        let content = String::from_utf8(bytes).map_err(|_| CoreError::NotUtf8)?;
        Ok(DocContent { meta, content, hash })
    }

    pub fn doc_create(&mut self, rel_path: &str, content: &str) -> Result<DocMeta> {
        let rel = fsio::validate_rel_md(rel_path)?;
        let target = self.root.join(&rel);
        let has_row = self.conn.query_row("SELECT 1 FROM documents WHERE path = ?1", [&rel], |_| Ok(())).optional()?.is_some();
        if has_row || target.exists() {
            return Err(CoreError::AlreadyExists(rel));
        }
        fsio::atomic_write(&target, content.as_bytes(), &app_path(&self.root, TMP_DIR))?;
        let (size, mtime) = stat(&target)?;
        let (now, title, icon) = (now_ms(), extract_title(content, &rel), extract_icon(content));
        let tx = self.conn.transaction()?;
        tx.execute(
            "INSERT INTO documents(path, title, icon, content_hash, size, mtime_ms, created_at, updated_at) VALUES (?1,?2,?7,?3,?4,?5,?6,?6)",
            params![rel, title, sha256_hex(content.as_bytes()), size, mtime, now, icon],
        )?;
        let id = tx.last_insert_rowid();
        fts_write(&tx, id, &title, Some(content))?;
        tx.commit()?;
        Ok(DocMeta { id, path: rel, title, icon, size, mtime_ms: mtime })
    }

    pub fn doc_save(&mut self, id: DocId, content: &str, base_hash: Option<&str>) -> Result<SaveResult> {
        let meta = meta_by_id(&self.conn, id)?;
        let target = self.root.join(&meta.path);
        let disk = read_disk(&target)?;
        let disk_hash = disk.as_deref().map(sha256_hex);
        let new_hash = sha256_hex(content.as_bytes());
        match base_hash {
            Some(b) if disk_hash.as_deref() != Some(b) => {
                recovery::stash(&self.root, Some(id), &meta.path, RecoveryKind::Unsaved, content.as_bytes())?;
                return Err(CoreError::Conflict { disk_hash });
            }
            None => {
                if let Some(bytes) = disk.as_deref()
                    && disk_hash.as_deref() != Some(&new_hash)
                {
                    recovery::stash(&self.root, Some(id), &meta.path, RecoveryKind::External, bytes)?;
                }
            }
            _ => {}
        }
        fsio::atomic_write(&target, content.as_bytes(), &app_path(&self.root, TMP_DIR))?;
        let (size, mtime) = stat(&target)?;
        let (title, icon) = (extract_title(content, &meta.path), extract_icon(content));
        let tx = self.conn.transaction()?;
        tx.execute(
            "UPDATE documents SET title=?2, icon=?7, content_hash=?3, size=?4, mtime_ms=?5, updated_at=?6 WHERE id=?1",
            params![id, title, new_hash, size, mtime, now_ms(), icon],
        )?;
        fts_write(&tx, id, &title, Some(content))?;
        tx.commit()?;
        Ok(SaveResult { meta: DocMeta { id, path: meta.path, title, icon, size, mtime_ms: mtime }, hash: new_hash })
    }

    pub fn doc_rename(&mut self, id: DocId, new_rel_path: &str) -> Result<DocMeta> {
        let new_rel = fsio::validate_rel_md(new_rel_path)?;
        let meta = meta_by_id(&self.conn, id)?;
        let (from, to) = (self.root.join(&meta.path), self.root.join(&new_rel));
        let bytes = read_disk(&from)?.ok_or_else(|| CoreError::NotFound(meta.path.clone()))?;
        if new_rel != meta.path {
            let case_only = new_rel.to_lowercase() == meta.path.to_lowercase();
            let taken_in_db =
                self.conn.query_row("SELECT 1 FROM documents WHERE path = ?1", [&new_rel], |_| Ok(())).optional()?.is_some();
            if taken_in_db || (!case_only && to.exists()) {
                return Err(CoreError::AlreadyExists(new_rel));
            }
        }
        let (title, icon, body) = title_and_body(&new_rel, &bytes);
        let tx = self.conn.transaction()?;
        tx.execute(
            "UPDATE documents SET path=?2, title=?3, icon=?5, updated_at=?4 WHERE id=?1",
            params![id, new_rel, title, now_ms(), icon],
        )?;
        fts_write(&tx, id, &title, body)?;
        // Tasks of a note follow it into another project (moving to the root leaves them as they are).
        if let Some((top, _)) = new_rel.split_once('/') {
            tx.execute(
                "UPDATE tasks SET project_id = (SELECT id FROM projects WHERE folder = ?2) WHERE doc_id = ?1
                 AND EXISTS (SELECT 1 FROM projects WHERE folder = ?2)",
                params![id, top],
            )?;
        }
        if let Some(p) = to.parent() {
            std::fs::create_dir_all(p)?;
        }
        std::fs::rename(&from, &to)?; // on failure tx rolls back on drop
        tx.commit()?;
        Ok(DocMeta { id, path: new_rel, title, icon, size: meta.size, mtime_ms: meta.mtime_ms })
    }

    pub fn doc_delete(&mut self, id: DocId) -> Result<()> {
        let meta = meta_by_id(&self.conn, id)?;
        match fsio::move_to_trash(&self.root, &meta.path, &format!("delete-{}", now_ms())) {
            Ok(()) | Err(CoreError::NotFound(_)) => {} // already gone from disk: just drop the row
            Err(e) => return Err(e),
        }
        self.conn.execute("DELETE FROM documents WHERE id = ?1", [id])?; // trigger drops doc_fts row
        Ok(())
    }

    pub fn reconcile_all(&mut self) -> Result<ChangeSet> {
        struct Row {
            id: DocId,
            hash: String,
            size: i64,
            mtime: i64,
        }
        let files = fsio::walk(&self.root, true)?;
        let root = self.root.clone();
        let tx = self.conn.transaction()?;
        let mut rows: HashMap<String, Row> = {
            let mut st = tx.prepare("SELECT path, id, content_hash, size, mtime_ms FROM documents")?;
            st.query_map([], |r| Ok((r.get(0)?, Row { id: r.get(1)?, hash: r.get(2)?, size: r.get(3)?, mtime: r.get(4)? })))?
                .collect::<std::result::Result<_, _>>()?
        };
        let mut cs = ChangeSet::default();
        let mut new: Vec<(fsio::DiskFile, Vec<u8>, String)> = Vec::new();
        for f in files {
            let Some(r) = rows.remove(&f.rel) else {
                if let Ok(b) = std::fs::read(root.join(&f.rel)) {
                    let h = sha256_hex(&b);
                    new.push((f, b, h));
                }
                continue;
            };
            if r.size == f.size && r.mtime == f.mtime_ms {
                continue;
            }
            let Ok(bytes) = std::fs::read(root.join(&f.rel)) else { continue };
            let hash = sha256_hex(&bytes);
            let (title, icon, body) = title_and_body(&f.rel, &bytes);
            if hash == r.hash {
                // icon too: migration v3 backfills it this way (size = -1)
                tx.execute("UPDATE documents SET size=?2, mtime_ms=?3, icon=?4 WHERE id=?1", params![r.id, f.size, f.mtime_ms, icon])?;
            } else {
                tx.execute(
                    "UPDATE documents SET title=?2, icon=?7, content_hash=?3, size=?4, mtime_ms=?5, updated_at=?6 WHERE id=?1",
                    params![r.id, title, hash, f.size, f.mtime_ms, now_ms(), icon],
                )?;
                fts_write(&tx, r.id, &title, body)?;
                cs.changed.push(r.id);
            }
        }
        // rows left = vanished paths; pair with new files of identical hash, in path order
        let mut vanished: Vec<(String, Row)> = rows.into_iter().collect();
        vanished.sort_by(|a, b| a.0.cmp(&b.0));
        let now = now_ms();
        for (f, bytes, hash) in new {
            let (title, icon, body) = title_and_body(&f.rel, &bytes);
            if let Some(i) = vanished.iter().position(|(_, r)| r.hash == hash) {
                let (_, r) = vanished.remove(i);
                tx.execute(
                    "UPDATE documents SET path=?2, title=?3, icon=?7, size=?4, mtime_ms=?5, updated_at=?6 WHERE id=?1",
                    params![r.id, f.rel, title, f.size, f.mtime_ms, now, icon],
                )?;
                fts_write(&tx, r.id, &title, body)?;
                cs.renamed.push(r.id);
            } else {
                tx.execute(
                    "INSERT INTO documents(path, title, icon, content_hash, size, mtime_ms, created_at, updated_at) VALUES (?1,?2,?7,?3,?4,?5,?6,?6)",
                    params![f.rel, title, hash, f.size, f.mtime_ms, now, icon],
                )?;
                let id = tx.last_insert_rowid();
                fts_write(&tx, id, &title, body)?;
                cs.created.push(id);
            }
        }
        for (_, r) in vanished {
            tx.execute("DELETE FROM documents WHERE id = ?1", [r.id])?;
            cs.removed.push(r.id);
        }
        tx.commit()?;
        self.projects_scan()?;
        Ok(cs)
    }
}

/// Index of the line closing a leading `---` frontmatter block.
fn fm_end(lines: &[&str]) -> Option<usize> {
    if lines.first()?.trim_end() != "---" {
        return None;
    }
    Some(lines[1..].iter().position(|l| matches!(l.trim_end(), "---" | "..."))? + 1)
}

/// Non-empty scalar `key: value` of frontmatter lines, outer quotes removed.
fn fm_value(fm: &[&str], key: &str) -> Option<String> {
    fm.iter().find_map(|l| {
        let v = l.strip_prefix(key)?.strip_prefix(':')?.trim();
        let v = ['"', '\''].iter().find_map(|q| v.strip_prefix(*q)?.strip_suffix(*q)).unwrap_or(v).trim();
        (!v.is_empty()).then(|| v.to_string())
    })
}

/// The leading frontmatter block (delimiters included, no trailing EOL; BOM dropped), or '' when there is none.
pub(crate) fn front_head(content: &str) -> &str {
    let content = content.strip_prefix('\u{feff}').unwrap_or(content);
    let Some(end) = fm_end(&content.lines().collect::<Vec<_>>()) else { return "" };
    let mut off = 0;
    for (i, line) in content.split_inclusive('\n').enumerate() {
        if i == end {
            return &content[..off + line.trim_end_matches(['\r', '\n']).len()];
        }
        off += line.len();
    }
    ""
}

/// Page icon: frontmatter `icon:`, at most a short emoji sequence.
pub fn extract_icon(content: &str) -> Option<String> {
    let content = content.strip_prefix('\u{feff}').unwrap_or(content);
    let lines: Vec<&str> = content.lines().collect();
    fm_value(&lines[1..fm_end(&lines)?], "icon").filter(|v| v.chars().count() <= 12)
}

fn stem(rel_path: &str) -> String {
    let name = rel_path.rsplit('/').next().unwrap_or(rel_path);
    if name.to_ascii_lowercase().ends_with(".md") { name[..name.len() - 3].to_string() } else { name.to_string() }
}

/// DATA_MODEL §3: frontmatter `title:` > first ATX H1 outside code fences > file stem.
pub fn extract_title(content: &str, rel_path: &str) -> String {
    let content = content.strip_prefix('\u{feff}').unwrap_or(content);
    let lines: Vec<&str> = content.lines().collect();
    let mut start = 0;
    if let Some(end) = fm_end(&lines) {
        if let Some(v) = fm_value(&lines[1..end], "title") {
            return v;
        }
        start = end + 1;
    }
    let mut fence: Option<char> = None;
    for l in &lines[start.min(lines.len())..] {
        let t = l.trim_start();
        let marker = if t.starts_with("```") { Some('`') } else if t.starts_with("~~~") { Some('~') } else { None };
        if let Some(m) = marker {
            match fence {
                None => fence = Some(m),
                Some(f) if f == m => fence = None,
                _ => {}
            }
        } else if fence.is_none()
            && let Some(h) = l.strip_prefix("# ")
            && !h.trim().is_empty()
        {
            return h.trim().to_string();
        }
    }
    stem(rel_path)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testutil::{hostile_fixture, temp_ws};

    fn sha(s: &str) -> String {
        sha256_hex(s.as_bytes())
    }
    fn write(ws: &Workspace, rel: &str, c: &[u8]) {
        let p = ws.root().join(rel);
        std::fs::create_dir_all(p.parent().unwrap()).unwrap();
        std::fs::write(p, c).unwrap();
    }

    #[test]
    fn crud_cycle() {
        let (_d, mut ws) = temp_ws();
        let m = ws.doc_create("n/a", "# Hi\nbody").unwrap();
        assert_eq!((m.path.as_str(), m.title.as_str()), ("n/a.md", "Hi"));
        assert_eq!(ws.doc_list().unwrap(), vec![m.clone()]);
        let r = ws.doc_read(m.id).unwrap();
        assert_eq!((r.content.as_str(), r.hash.as_str()), ("# Hi\nbody", sha("# Hi\nbody").as_str()));
        let s = ws.doc_save(m.id, "# Yo\nmore", Some(&r.hash)).unwrap();
        assert_eq!((s.meta.title.as_str(), s.hash.as_str()), ("Yo", sha("# Yo\nmore").as_str()));
        let m2 = ws.doc_rename(m.id, "b/c").unwrap();
        assert_eq!(m2.path, "b/c.md");
        assert!(!ws.root().join("n/a.md").exists());
        assert_eq!(std::fs::read_to_string(ws.root().join("b/c.md")).unwrap(), "# Yo\nmore");
        ws.doc_delete(m.id).unwrap();
        assert!(ws.doc_list().unwrap().is_empty());
        assert!(!ws.root().join("b/c.md").exists());
        let n: i64 = ws.conn.query_row("SELECT count(*) FROM doc_fts", [], |r| r.get(0)).unwrap();
        assert_eq!(n, 0);
        assert!(matches!(ws.doc_read(m.id), Err(CoreError::NotFound(_))));
    }

    #[test]
    fn save_bytes_exact_hostile_fixture() {
        let (_d, mut ws) = temp_ws();
        let lf = String::from_utf8(hostile_fixture().to_vec()).unwrap();
        let crlf = lf.replace('\n', "\r\n");
        let mixed: String = lf
            .split_inclusive('\n')
            .enumerate()
            .map(|(i, l)| if i % 2 == 0 { l.replace('\n', "\r\n") } else { l.to_string() })
            .collect();
        let bom = format!("\u{feff}{lf}");
        let m = ws.doc_create("h", "").unwrap();
        let mut base = sha("");
        for (i, v) in [lf, crlf, mixed, bom].iter().enumerate() {
            let created = ws.doc_create(&format!("v{i}"), v).unwrap();
            assert_eq!(std::fs::read(ws.root().join(&created.path)).unwrap(), v.as_bytes());
            let s = ws.doc_save(m.id, v, Some(&base)).unwrap();
            assert_eq!(std::fs::read(ws.root().join("h.md")).unwrap(), v.as_bytes());
            assert_eq!(s.hash, sha(v));
            assert_eq!(ws.doc_read(m.id).unwrap().content, *v);
            base = s.hash;
        }
    }

    #[test]
    fn create_rejects_bad_paths() {
        let (_d, mut ws) = temp_ws();
        for p in ["", "/a.md", "../a.md", "a/../b.md", ".ninote/x.md", "a/.h/b.md", "a\\b.md", "a//b.md"] {
            assert!(matches!(ws.doc_create(p, "x"), Err(CoreError::InvalidPath(_))), "{p}");
        }
        assert!(ws.doc_list().unwrap().is_empty());
    }

    #[test]
    fn create_existing_is_already_exists() {
        let (_d, mut ws) = temp_ws();
        ws.doc_create("a", "one").unwrap();
        assert!(matches!(ws.doc_create("a.md", "two"), Err(CoreError::AlreadyExists(_))));
        assert_eq!(std::fs::read_to_string(ws.root().join("a.md")).unwrap(), "one");
        write(&ws, "ext.md", b"x");
        assert!(matches!(ws.doc_create("ext", "y"), Err(CoreError::AlreadyExists(_))));
    }

    #[test]
    fn rename_keeps_id_and_task_link() {
        let (_d, mut ws) = temp_ws();
        let m = ws.doc_create("a", "x").unwrap();
        ws.conn.execute("INSERT INTO tasks(doc_id, title, created_at, updated_at) VALUES (?1,'t',0,0)", [m.id]).unwrap();
        let m2 = ws.doc_rename(m.id, "z/b").unwrap();
        assert_eq!(m2.id, m.id);
        let d: i64 = ws.conn.query_row("SELECT doc_id FROM tasks", [], |r| r.get(0)).unwrap();
        assert_eq!(d, m.id);
        assert_eq!(ws.doc_list().unwrap()[0].path, "z/b.md");
        ws.doc_create("c", "y").unwrap();
        assert!(matches!(ws.doc_rename(m.id, "c.md"), Err(CoreError::AlreadyExists(_))));
    }

    #[test]
    fn delete_moves_to_trash() {
        let (_d, mut ws) = temp_ws();
        let m = ws.doc_create("s/a", "keep me").unwrap();
        ws.doc_delete(m.id).unwrap();
        let trash = ws.root().join(".ninote/trash");
        let batch = std::fs::read_dir(&trash).unwrap().next().unwrap().unwrap().path();
        assert!(batch.file_name().unwrap().to_str().unwrap().starts_with("delete-"));
        assert_eq!(std::fs::read_to_string(batch.join("s/a.md")).unwrap(), "keep me");
    }

    #[test]
    fn read_non_utf8_is_not_utf8() {
        let (_d, mut ws) = temp_ws();
        write(&ws, "bin.md", &[0xff, 0xfe, 0x41]);
        let id = ws.reconcile_all().unwrap().created[0];
        assert!(matches!(ws.doc_read(id), Err(CoreError::NotUtf8)));
    }

    #[test]
    fn title_frontmatter_h1_stem() {
        assert_eq!(extract_title("---\ntitle: \"Hello: x\"\n---\n# H1", "a.md"), "Hello: x");
        assert_eq!(extract_title("---\ntitle: 'Q'\n...\n# H1", "a.md"), "Q");
        assert_eq!(extract_title("---\ntags: [a]\n---\n# H1\n", "a.md"), "H1");
        assert_eq!(extract_title("\u{feff}# Bom", "a.md"), "Bom");
        assert_eq!(extract_title("```\n# no\n```\n~~~\n# no2\n~~~\ntext\n# Yes\n", "d/a.md"), "Yes");
        assert_eq!(extract_title("#nospace\n## h2\n", "d/Ghi chú.MD"), "Ghi chú");
        assert_eq!(extract_title("---\ntitle:\n---\nx", "n.md"), "n");
        assert_eq!(extract_title("---\ntitle: unterminated\n# H", "n.md"), "H");
        let hostile = String::from_utf8(hostile_fixture().to_vec()).unwrap();
        assert_eq!(extract_title(&hostile, "x.md"), "Ghi chú: hostile fixture");
    }

    #[test]
    fn front_head_cases() {
        assert_eq!(front_head("---\r\na: 1\r\n---\r\nbody"), "---\r\na: 1\r\n---");
        assert_eq!(front_head("\u{feff}---\nicon: x\n...\n"), "---\nicon: x\n...");
        assert_eq!(front_head("---\na: 1\n---"), "---\na: 1\n---");
        assert_eq!(front_head("# no\n"), "");
        assert_eq!(front_head("---\nunterminated\n"), "");
    }

    #[test]
    fn icon_from_frontmatter() {
        assert_eq!(extract_icon("---\nicon: 🪆\nStatus: Doing\n---\n# T").as_deref(), Some("🪆"));
        assert_eq!(extract_icon("\u{feff}---\nicon: \"📋\"\n...\n").as_deref(), Some("📋"));
        assert_eq!(extract_icon("---\nicons: x\n---\n"), None);
        assert_eq!(extract_icon("---\nicon:\n---\n"), None);
        assert_eq!(extract_icon("icon: 🪆\n"), None);
        assert_eq!(extract_icon("---\nicon: 🪆\n"), None); // unterminated
        assert_eq!(extract_icon("---\nicon: a very long sentence\n---\n"), None);
        let (_d, mut ws) = temp_ws();
        let m = ws.doc_create("a", "---\nicon: 🪆\n---\n# A\n").unwrap();
        assert_eq!(m.icon.as_deref(), Some("🪆"));
        let s = ws.doc_save(m.id, "# A\n", None).unwrap();
        assert_eq!(s.meta.icon, None);
        // migration v3 backfill: size -1 makes reconcile re-read an unchanged file
        write(&ws, "a.md", b"---\nicon: \xE2\x9C\x85\n---\n# A\n");
        ws.reconcile_all().unwrap();
        ws.conn.execute("UPDATE documents SET icon = NULL, size = -1", []).unwrap();
        assert!(ws.reconcile_all().unwrap().is_empty());
        assert_eq!(ws.doc_list().unwrap()[0].icon.as_deref(), Some("✅"));
    }

    #[test]
    fn save_conflict_stashes_unsaved() {
        let (_d, mut ws) = temp_ws();
        let m = ws.doc_create("a", "base").unwrap();
        write(&ws, "a.md", b"external");
        let e = ws.doc_save(m.id, "mine", Some(&sha("base"))).unwrap_err();
        assert!(matches!(e, CoreError::Conflict { disk_hash: Some(ref h) } if *h == sha("external")));
        assert_eq!(std::fs::read(ws.root().join("a.md")).unwrap(), b"external");
        let l = recovery::list(ws.root()).unwrap();
        assert_eq!(l.len(), 1);
        assert_eq!((l[0].kind.clone(), l[0].doc_id), (RecoveryKind::Unsaved, Some(m.id)));
        assert_eq!(recovery::read(ws.root(), &l[0].id).unwrap(), "mine");
    }

    #[test]
    fn force_save_stashes_external() {
        let (_d, mut ws) = temp_ws();
        let m = ws.doc_create("a", "base").unwrap();
        write(&ws, "a.md", b"external");
        ws.doc_save(m.id, "mine", None).unwrap();
        assert_eq!(std::fs::read(ws.root().join("a.md")).unwrap(), b"mine");
        let l = recovery::list(ws.root()).unwrap();
        assert_eq!(l.len(), 1);
        assert_eq!(l[0].kind, RecoveryKind::External);
        assert_eq!(recovery::read(ws.root(), &l[0].id).unwrap(), "external");
        // identical content: nothing to stash
        ws.doc_save(m.id, "mine", None).unwrap();
        assert_eq!(recovery::list(ws.root()).unwrap().len(), 1);
    }

    #[test]
    fn save_missing_file_with_base_is_conflict_none() {
        let (_d, mut ws) = temp_ws();
        let m = ws.doc_create("a", "base").unwrap();
        std::fs::remove_file(ws.root().join("a.md")).unwrap();
        let e = ws.doc_save(m.id, "mine", Some(&sha("base"))).unwrap_err();
        assert!(matches!(e, CoreError::Conflict { disk_hash: None }));
        assert!(!ws.root().join("a.md").exists());
        assert_eq!(recovery::list(ws.root()).unwrap().len(), 1);
    }

    #[test]
    fn reconcile_detects_edit_create_delete() {
        let (_d, mut ws) = temp_ws();
        for (n, c) in [("a", "aa"), ("b", "bb"), ("c", "cc")] {
            write(&ws, &format!("{n}.md"), c.as_bytes());
        }
        let cs = ws.reconcile_all().unwrap();
        assert_eq!(cs.created.len(), 3);
        assert_eq!(ws.doc_list().unwrap().len(), 3);
        let ids: HashMap<String, DocId> = ws.doc_list().unwrap().into_iter().map(|m| (m.path, m.id)).collect();
        write(&ws, "a.md", b"aaaaaa");
        write(&ws, "d.md", b"dd");
        std::fs::remove_file(ws.root().join("b.md")).unwrap();
        let cs = ws.reconcile_all().unwrap();
        assert_eq!(cs.changed, vec![ids["a.md"]]);
        assert_eq!(cs.removed, vec![ids["b.md"]]);
        assert_eq!(cs.created.len(), 1);
        assert!(cs.renamed.is_empty());
        assert!(ws.reconcile_all().unwrap().is_empty());
    }

    #[test]
    fn reconcile_detects_rename_by_hash() {
        let (_d, mut ws) = temp_ws();
        let m = ws.doc_create("a", "unique content").unwrap();
        std::fs::create_dir_all(ws.root().join("sub")).unwrap();
        std::fs::rename(ws.root().join("a.md"), ws.root().join("sub/b.md")).unwrap();
        let cs = ws.reconcile_all().unwrap();
        assert_eq!(cs, ChangeSet { renamed: vec![m.id], ..Default::default() });
        let l = ws.doc_list().unwrap();
        assert_eq!((l[0].id, l[0].path.as_str(), l[0].title.as_str()), (m.id, "sub/b.md", "b"));
    }

    #[test]
    fn reconcile_self_write_is_noop() {
        let (_d, mut ws) = temp_ws();
        let m = ws.doc_create("a", "x").unwrap();
        assert!(ws.reconcile_all().unwrap().is_empty());
        ws.doc_save(m.id, "y longer", Some(&sha("x"))).unwrap();
        assert!(ws.reconcile_all().unwrap().is_empty());
        ws.doc_rename(m.id, "d/z").unwrap();
        assert!(ws.reconcile_all().unwrap().is_empty());
        ws.doc_delete(m.id).unwrap();
        assert!(ws.reconcile_all().unwrap().is_empty());
    }

    #[test]
    fn reconcile_nfd_nfc_no_duplicate() {
        let (_d, mut ws) = temp_ws();
        write(&ws, "Ghi chu\u{301}.md", b"x"); // NFD name as Finder writes it
        assert_eq!(ws.reconcile_all().unwrap().created.len(), 1);
        assert!(ws.reconcile_all().unwrap().is_empty());
        assert_eq!(ws.doc_list().unwrap().len(), 1);
    }

    #[test]
    fn reconcile_indexes_fts_folded() {
        let (_d, mut ws) = temp_ws();
        write(&ws, "a.md", "# Đường đi\nĐường về".as_bytes());
        ws.reconcile_all().unwrap();
        let (title, body, raw): (String, String, String) =
            ws.conn.query_row("SELECT title, body, body_raw FROM doc_fts", [], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?))).unwrap();
        assert!(!title.contains('đ') && !title.contains('Đ') && !body.contains('đ') && !body.contains('Đ'));
        assert_eq!(raw, "# Đường đi\nĐường về");
        assert_eq!(body, "# Dường di\nDường về");
        // edit re-indexes (DELETE + INSERT, one row)
        write(&ws, "a.md", "# Đổi mới lớn hơn".as_bytes());
        ws.reconcile_all().unwrap();
        let n: i64 = ws.conn.query_row("SELECT count(*) FROM doc_fts", [], |r| r.get(0)).unwrap();
        assert_eq!(n, 1);
    }

    #[test]
    fn reconcile_non_utf8_listed() {
        let (_d, mut ws) = temp_ws();
        write(&ws, "bin.md", &[0xff, 0xfe, 0x00]);
        let cs = ws.reconcile_all().unwrap();
        assert_eq!(cs.created.len(), 1);
        let l = ws.doc_list().unwrap();
        assert_eq!((l[0].path.as_str(), l[0].title.as_str()), ("bin.md", "bin"));
        let body: String = ws.conn.query_row("SELECT body_raw FROM doc_fts", [], |r| r.get(0)).unwrap();
        assert!(body.is_empty());
        assert!(ws.reconcile_all().unwrap().is_empty());
    }
}
