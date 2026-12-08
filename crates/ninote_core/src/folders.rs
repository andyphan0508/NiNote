//! Project = top-level folder; category = any sub-folder below it. Paths are workspace-relative, '/'-separated.
use crate::fsio::{self, now_ms};
use crate::{CoreError, Result, Workspace};
use rusqlite::{OptionalExtension, params};

/// Folder name for a project name: trimmed, `/ \ :` → `-`, no leading dot.
/// ponytail: no NFC normalization (names come from the webview, already NFC).
pub fn folder_name(name: &str) -> Result<String> {
    let s: String = name.trim().chars().map(|c| if matches!(c, '/' | '\\' | ':' | '\0') { '-' } else { c }).collect();
    let s = s.trim_start_matches('.').trim();
    if s.is_empty() || s.len() > 255 {
        return Err(CoreError::InvalidPath(name.to_string()));
    }
    Ok(s.to_string())
}

impl Workspace {
    /// Every non-hidden folder (any depth), sorted.
    pub fn folder_list(&self) -> Result<Vec<String>> {
        fn rec(dir: &std::path::Path, prefix: &str, out: &mut Vec<String>) -> Result<()> {
            for e in std::fs::read_dir(dir)? {
                let e = e?;
                let Ok(name) = e.file_name().into_string() else { continue };
                if name.starts_with('.') || !e.file_type()?.is_dir() {
                    continue; // file_type does not follow symlinks
                }
                let rel = if prefix.is_empty() { name } else { format!("{prefix}/{name}") };
                rec(&e.path(), &rel, out)?;
                out.push(rel);
            }
            Ok(())
        }
        let mut out = Vec::new();
        rec(&self.root, "", &mut out)?;
        out.sort();
        Ok(out)
    }

    pub fn folder_create(&mut self, rel: &str) -> Result<()> {
        let rel = fsio::validate_rel_any(rel)?;
        if self.root.join(&rel).exists() {
            return Err(CoreError::AlreadyExists(rel));
        }
        std::fs::create_dir_all(self.root.join(&rel))?;
        Ok(())
    }

    /// Category rename/move. Top-level folders are projects: rename those via `project_update`.
    pub fn folder_rename(&mut self, from: &str, to: &str) -> Result<()> {
        let project = self.project_of_folder(from)?;
        if !from.contains('/') && project.is_some() {
            return Err(CoreError::InvalidInput("đổi tên thư mục dự án bằng cách đổi tên dự án".into()));
        }
        self.rename_dir(from, to, None)
    }

    /// Only folders without notes; the folder (with any non-note files) goes to `.ninote/trash`.
    pub fn folder_delete(&mut self, rel: &str) -> Result<()> {
        let rel = fsio::validate_rel_any(rel)?;
        let n = self.docs_under(&rel)?;
        if n > 0 {
            return Err(CoreError::InvalidInput(format!("thư mục còn {n} note")));
        }
        if !rel.contains('/') && self.project_of_folder(&rel)?.is_some() {
            return Err(CoreError::InvalidInput("thư mục của dự án: xoá dự án thay vì xoá thư mục".into()));
        }
        fsio::move_to_trash(&self.root, &rel, &format!("folder-{}", now_ms()))
    }

    /// Registers every top-level folder that holds notes as a project, and gives legacy (v1) projects a folder.
    /// Returns how many projects were added.
    pub fn projects_scan(&mut self) -> Result<usize> {
        let legacy: Vec<(i64, String)> = {
            let mut st = self.conn.prepare("SELECT id, name FROM projects WHERE folder IS NULL ORDER BY id")?;
            st.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?.collect::<rusqlite::Result<_>>()?
        };
        for (id, name) in legacy {
            let base = folder_name(&name).unwrap_or_else(|_| format!("Dự án {id}"));
            let mut folder = base.clone();
            for n in 2.. {
                let taken = self.conn.query_row("SELECT 1 FROM projects WHERE folder = ?1", [&folder], |_| Ok(())).optional()?;
                if taken.is_none() {
                    break;
                }
                folder = format!("{base} {n}");
            }
            std::fs::create_dir_all(self.root.join(&folder))?;
            self.conn.execute("UPDATE projects SET folder = ?2 WHERE id = ?1", params![id, folder])?;
        }
        let added = self.conn.execute(
            "INSERT INTO projects (name, folder, created_at, updated_at)
             SELECT DISTINCT top, top, ?1, ?1 FROM
               (SELECT substr(path, 1, instr(path, '/') - 1) AS top FROM documents WHERE instr(path, '/') > 0)
             WHERE NOT EXISTS (SELECT 1 FROM projects p WHERE p.folder = top)",
            [now_ms()],
        )?;
        Ok(added)
    }

    pub(crate) fn project_of_folder(&self, folder: &str) -> Result<Option<i64>> {
        Ok(self.conn.query_row("SELECT id FROM projects WHERE folder = ?1", [folder], |r| r.get(0)).optional()?)
    }

    pub(crate) fn docs_under(&self, rel: &str) -> Result<i64> {
        Ok(self.conn.query_row(
            "SELECT count(*) FROM documents WHERE substr(path, 1, length(?1) + 1) = ?1 || '/'",
            [rel],
            |r| r.get(0),
        )?)
    }

    /// Moves a folder; document paths are rewritten in the same transaction so reconcile sees no change.
    pub(crate) fn rename_dir(&mut self, from: &str, to: &str, project: Option<i64>) -> Result<()> {
        let (from, to) = (fsio::validate_rel_any(from)?, fsio::validate_rel_any(to)?);
        if from == to {
            return Ok(());
        }
        if to.starts_with(&format!("{from}/")) {
            return Err(CoreError::InvalidPath(to));
        }
        let (src, dst) = (self.root.join(&from), self.root.join(&to));
        let case_only = from.to_lowercase() == to.to_lowercase();
        if !case_only && dst.exists() {
            return Err(CoreError::AlreadyExists(to));
        }
        let tx = self.conn.transaction()?;
        tx.execute(
            "UPDATE documents SET path = ?2 || substr(path, length(?1) + 1)
             WHERE substr(path, 1, length(?1) + 1) = ?1 || '/'",
            params![from, to],
        )?;
        if let Some(id) = project {
            tx.execute("UPDATE projects SET folder = ?2 WHERE id = ?1", params![id, to])?;
        }
        if src.exists() {
            if let Some(p) = dst.parent() {
                std::fs::create_dir_all(p)?;
            }
            std::fs::rename(&src, &dst)?; // on failure tx rolls back on drop
        } else {
            std::fs::create_dir_all(&dst)?;
        }
        tx.commit()?;
        Ok(())
    }

    /// Removes a folder that holds nothing but empty dirs / `.DS_Store`; anything else stays on disk.
    pub(crate) fn trash_if_only_junk(&self, rel: &str) -> Result<()> {
        fn junk(dir: &std::path::Path) -> bool {
            std::fs::read_dir(dir).is_ok_and(|it| {
                it.flatten().all(|e| {
                    let n = e.file_name();
                    n == ".DS_Store" || e.file_type().is_ok_and(|t| t.is_dir()) && junk(&e.path())
                })
            })
        }
        let p = self.root.join(rel);
        if p.is_dir() && junk(&p) {
            std::fs::remove_dir_all(&p)?;
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use crate::testutil::temp_ws;
    use crate::{ProjectStatus, ProjectUpdate, TaskInput};
    use std::fs;

    fn ti(title: &str) -> TaskInput {
        TaskInput { title: title.into(), notes: String::new(), project_id: None, doc_id: None, priority: 0, due_date: None }
    }

    fn code<T>(r: crate::Result<T>) -> &'static str {
        r.err().map_or("ok", |e| e.code())
    }

    #[test]
    fn folder_name_sanitizes() {
        assert_eq!(super::folder_name("  Dự án A/B: x ").unwrap(), "Dự án A-B- x");
        assert_eq!(super::folder_name("..hidden").unwrap(), "hidden");
        assert!(super::folder_name(" . ").is_err());
    }

    #[test]
    fn project_create_makes_folder_and_rejects_duplicate() {
        let (_d, mut ws) = temp_ws();
        let p = ws.project_create("Alpha", "").unwrap();
        assert_eq!(p.folder, "Alpha");
        assert!(ws.root().join("Alpha").is_dir());
        assert_eq!(code(ws.project_create("alpha", "")), "already_exists");
        assert!(ws.folder_list().unwrap().contains(&"Alpha".to_string()));
    }

    #[test]
    fn project_rename_moves_folder_keeps_ids_and_links() {
        let (_d, mut ws) = temp_ws();
        let p = ws.project_create("Alpha", "").unwrap();
        let doc = ws.doc_create("Alpha/Thiết kế/a.md", "# A").unwrap();
        let t = ws.task_create(&TaskInput { doc_id: Some(doc.id), project_id: Some(p.id), ..ti("t") }).unwrap();
        let c = ws.collection_create("C").unwrap();
        ws.collection_add_doc(c.id, doc.id).unwrap();
        let u = ProjectUpdate { name: "Beta".into(), description: String::new(), status: ProjectStatus::Active };
        assert_eq!(ws.project_update(p.id, &u).unwrap().folder, "Beta");
        assert!(ws.root().join("Beta/Thiết kế/a.md").is_file() && !ws.root().join("Alpha").exists());
        let list = ws.doc_list().unwrap();
        assert_eq!((list[0].id, list[0].path.as_str()), (doc.id, "Beta/Thiết kế/a.md"));
        assert!(ws.reconcile_all().unwrap().is_empty());
        assert_eq!(ws.collection_docs(c.id).unwrap()[0].id, doc.id);
        assert_eq!(ws.task_list(&Default::default()).unwrap()[0].id, t.id);
        // case-only rename works on case-insensitive file systems too
        let u = ProjectUpdate { name: "beta".into(), ..u };
        assert_eq!(ws.project_update(p.id, &u).unwrap().folder, "beta");
    }

    #[test]
    fn moving_note_reassigns_its_tasks() {
        let (_d, mut ws) = temp_ws();
        let a = ws.project_create("A", "").unwrap();
        let b = ws.project_create("B", "").unwrap();
        let doc = ws.doc_create("A/n.md", "x").unwrap();
        ws.task_create(&TaskInput { doc_id: Some(doc.id), project_id: Some(a.id), ..ti("t") }).unwrap();
        ws.doc_rename(doc.id, "B/Cat/n.md").unwrap();
        assert_eq!(ws.task_list(&Default::default()).unwrap()[0].project_id, Some(b.id));
        ws.doc_rename(doc.id, "n.md").unwrap(); // to root: unchanged
        assert_eq!(ws.task_list(&Default::default()).unwrap()[0].project_id, Some(b.id));
    }

    #[test]
    fn scan_registers_existing_folders_and_backfills_legacy() {
        let (_d, mut ws) = temp_ws();
        fs::create_dir_all(ws.root().join("Cũ/Họp")).unwrap();
        fs::write(ws.root().join("Cũ/Họp/n.md"), "x").unwrap();
        fs::create_dir_all(ws.root().join("assets")).unwrap(); // no notes: not a project
        fs::write(ws.root().join("root.md"), "x").unwrap();
        ws.conn.execute("INSERT INTO projects (name, created_at, updated_at) VALUES ('Legacy', 0, 0)", []).unwrap();
        ws.reconcile_all().unwrap();
        let ps = ws.project_list().unwrap();
        let folders: Vec<_> = ps.iter().map(|p| p.folder.as_str()).collect();
        assert_eq!(folders, ["Cũ", "Legacy"]);
        assert!(ws.root().join("Legacy").is_dir());
        assert_eq!(ws.projects_scan().unwrap(), 0);
    }

    #[test]
    fn delete_rules() {
        let (_d, mut ws) = temp_ws();
        let p = ws.project_create("P", "").unwrap();
        let doc = ws.doc_create("P/c/n.md", "x").unwrap();
        assert_eq!(code(ws.project_delete(p.id)), "invalid_input");
        assert_eq!(code(ws.folder_delete("P/c")), "invalid_input");
        assert_eq!(code(ws.folder_delete("P")), "invalid_input");
        ws.doc_delete(doc.id).unwrap();
        fs::write(ws.root().join("P/c/.DS_Store"), "").unwrap();
        ws.folder_create("P/empty").unwrap();
        assert_eq!(code(ws.folder_create("P/empty")), "already_exists");
        ws.folder_delete("P/empty").unwrap();
        ws.project_delete(p.id).unwrap();
        assert!(!ws.root().join("P").exists());
        // a project folder with other files is left on disk
        let q = ws.project_create("Q", "").unwrap();
        fs::write(ws.root().join("Q/img.png"), "x").unwrap();
        ws.project_delete(q.id).unwrap();
        assert!(ws.root().join("Q/img.png").is_file());
    }

    #[test]
    fn category_rename_rewrites_paths() {
        let (_d, mut ws) = temp_ws();
        ws.project_create("P", "").unwrap();
        let doc = ws.doc_create("P/c/n.md", "x").unwrap();
        ws.folder_rename("P/c", "P/d").unwrap();
        assert_eq!(ws.doc_read(doc.id).unwrap().meta.path, "P/d/n.md");
        assert_eq!(code(ws.folder_rename("P", "Z")), "invalid_input");
        assert_eq!(code(ws.folder_rename("P/d", "P/d/x")), "invalid_path");
        assert_eq!(code(ws.folder_create("../x")), "invalid_path");
    }
}
