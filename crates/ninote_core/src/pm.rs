use crate::fsio::now_ms;
use crate::{
    Collection, CoreError, DocId, DocMeta, Project, ProjectStatus, ProjectUpdate, Result, Task, TaskFilter,
    TaskInput, TaskStatus, TaskUpdate, Workspace,
};
use crate::folders::folder_name;
use rusqlite::{Connection, OptionalExtension, Row, params};

const PROJECT_COLS: &str = "id, name, description, status, created_at, updated_at, ifnull(folder, '')";
const TASK_COLS: &str =
    "id, project_id, doc_id, title, notes, status, priority, due_date, completed_at, created_at, updated_at";
const COLLECTION_SELECT: &str = "SELECT c.id, c.name, (SELECT count(*) FROM collection_items i WHERE i.collection_id = c.id), c.created_at, c.updated_at FROM collections c";
const SQLITE_CONSTRAINT_UNIQUE: i32 = 2067;

fn invalid(msg: &str) -> CoreError {
    CoreError::InvalidInput(msg.into())
}

fn require(conn: &Connection, table: &str, id: i64) -> Result<()> {
    let found = conn.query_row(&format!("SELECT 1 FROM {table} WHERE id = ?1"), [id], |_| Ok(())).optional()?;
    found.ok_or_else(|| CoreError::NotFound(format!("{table} {id}")))
}

fn valid_name(s: &str, what: &str) -> Result<()> {
    if s.trim().is_empty() { Err(invalid(&format!("{what} trống"))) } else { Ok(()) }
}

/// YYYY-MM-DD, month 01-12, day 01-31 (ponytail: no per-month day check, add if UI needs it)
fn valid_date(d: &str) -> bool {
    let b = d.as_bytes();
    b.len() == 10
        && b.iter().enumerate().all(|(i, c)| if i == 4 || i == 7 { *c == b'-' } else { c.is_ascii_digit() })
        && {
            let (y, m, day) = (d[..4].parse::<u32>().unwrap(), d[5..7].parse::<u32>().unwrap(), d[8..10].parse::<u32>().unwrap());
            let leap = y % 4 == 0 && (y % 100 != 0 || y % 400 == 0);
            let max = match m { 2 if leap => 29, 2 => 28, 4 | 6 | 9 | 11 => 30, 1..=12 => 31, _ => 0 };
            (1..=max).contains(&day)
        }
}

fn validate_task(
    conn: &Connection,
    title: &str,
    priority: u8,
    due: Option<&str>,
    project: Option<i64>,
    doc: Option<DocId>,
) -> Result<()> {
    valid_name(title, "tiêu đề")?;
    if priority > 3 {
        return Err(invalid("priority phải 0..=3"));
    }
    if due.is_some_and(|d| !valid_date(d)) {
        return Err(invalid("due_date phải là YYYY-MM-DD"));
    }
    if let Some(p) = project {
        require(conn, "projects", p)?;
    }
    if let Some(d) = doc {
        require(conn, "documents", d)?;
    }
    Ok(())
}

fn unique_to_exists(e: rusqlite::Error, name: &str) -> CoreError {
    match &e {
        rusqlite::Error::SqliteFailure(f, _) if f.extended_code == SQLITE_CONSTRAINT_UNIQUE => {
            CoreError::AlreadyExists(name.into())
        }
        _ => e.into(),
    }
}

fn project_row(r: &Row) -> rusqlite::Result<Project> {
    let status: String = r.get(3)?;
    Ok(Project {
        id: r.get(0)?,
        name: r.get(1)?,
        description: r.get(2)?,
        status: ProjectStatus::parse(&status).unwrap_or(ProjectStatus::Active),
        folder: r.get(6)?,
        created_at: r.get(4)?,
        updated_at: r.get(5)?,
    })
}

fn task_row(r: &Row) -> rusqlite::Result<Task> {
    let status: String = r.get(5)?;
    Ok(Task {
        id: r.get(0)?,
        project_id: r.get(1)?,
        doc_id: r.get(2)?,
        title: r.get(3)?,
        notes: r.get(4)?,
        status: TaskStatus::parse(&status).unwrap_or(TaskStatus::Todo),
        priority: r.get(6)?,
        due_date: r.get(7)?,
        completed_at: r.get(8)?,
        created_at: r.get(9)?,
        updated_at: r.get(10)?,
    })
}

fn collection_row(r: &Row) -> rusqlite::Result<Collection> {
    Ok(Collection { id: r.get(0)?, name: r.get(1)?, doc_count: r.get(2)?, created_at: r.get(3)?, updated_at: r.get(4)? })
}

fn get_project(conn: &Connection, id: i64) -> Result<Project> {
    conn.query_row(&format!("SELECT {PROJECT_COLS} FROM projects WHERE id = ?1"), [id], project_row)
        .optional()?
        .ok_or_else(|| CoreError::NotFound(format!("projects {id}")))
}

fn get_task(conn: &Connection, id: i64) -> Result<Task> {
    conn.query_row(&format!("SELECT {TASK_COLS} FROM tasks WHERE id = ?1"), [id], task_row)
        .optional()?
        .ok_or_else(|| CoreError::NotFound(format!("tasks {id}")))
}

fn get_collection(conn: &Connection, id: i64) -> Result<Collection> {
    conn.query_row(&format!("{COLLECTION_SELECT} WHERE c.id = ?1"), [id], collection_row)
        .optional()?
        .ok_or_else(|| CoreError::NotFound(format!("collections {id}")))
}

fn delete_by_id(conn: &Connection, table: &str, id: i64) -> Result<()> {
    if conn.execute(&format!("DELETE FROM {table} WHERE id = ?1"), [id])? == 0 {
        return Err(CoreError::NotFound(format!("{table} {id}")));
    }
    Ok(())
}

impl Workspace {
    pub fn project_list(&self) -> Result<Vec<Project>> {
        let mut st = self.conn.prepare(&format!(
            "SELECT {PROJECT_COLS} FROM projects ORDER BY status != 'active', name COLLATE NOCASE, id"
        ))?;
        let rows = st.query_map([], project_row)?.collect::<rusqlite::Result<_>>()?;
        Ok(rows)
    }

    /// Creates the project and its top-level folder (an existing folder of that name is adopted).
    pub fn project_create(&mut self, name: &str, description: &str) -> Result<Project> {
        valid_name(name, "tên project")?;
        let folder = folder_name(name)?;
        self.conn
            .execute(
                "INSERT INTO projects (name, description, folder, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?4)",
                params![name.trim(), description, folder, now_ms()],
            )
            .map_err(|e| unique_to_exists(e, &folder))?;
        let id = self.conn.last_insert_rowid();
        if let Err(e) = std::fs::create_dir_all(self.root.join(&folder)) {
            self.conn.execute("DELETE FROM projects WHERE id = ?1", [id])?;
            return Err(e.into());
        }
        get_project(&self.conn, id)
    }

    /// Renaming a project renames its folder (doc ids, task links and collections are kept).
    pub fn project_update(&mut self, id: i64, u: &ProjectUpdate) -> Result<Project> {
        valid_name(&u.name, "tên project")?;
        let cur = get_project(&self.conn, id)?;
        let folder = folder_name(&u.name)?;
        if folder != cur.folder {
            self.rename_dir(&cur.folder, &folder, Some(id))?;
        }
        let n = self.conn.execute(
            "UPDATE projects SET name = ?1, description = ?2, status = ?3, updated_at = ?4 WHERE id = ?5",
            params![u.name, u.description, u.status.as_str(), now_ms(), id],
        )?;
        if n == 0 {
            return Err(CoreError::NotFound(format!("projects {id}")));
        }
        get_project(&self.conn, id)
    }

    /// Refuses while the folder still holds notes; an otherwise-empty folder is moved to trash.
    pub fn project_delete(&mut self, id: i64) -> Result<()> {
        let p = get_project(&self.conn, id)?;
        if !p.folder.is_empty() {
            let n = self.docs_under(&p.folder)?;
            if n > 0 {
                return Err(invalid(&format!("dự án còn {n} note, hãy chuyển hoặc xoá trước")));
            }
        }
        delete_by_id(&self.conn, "projects", id)?;
        if !p.folder.is_empty() {
            self.trash_if_only_junk(&p.folder)?;
        }
        Ok(())
    }

    pub fn task_list(&self, f: &TaskFilter) -> Result<Vec<Task>> {
        let mut st = self.conn.prepare(&format!(
            "SELECT {TASK_COLS} FROM tasks
             WHERE (?1 IS NULL OR project_id = ?1) AND (?2 IS NULL OR status = ?2) AND (?3 IS NULL OR doc_id = ?3)
             ORDER BY CASE status WHEN 'todo' THEN 0 WHEN 'doing' THEN 1 ELSE 2 END,
                      due_date IS NULL, due_date, priority DESC, id"
        ))?;
        let rows = st
            .query_map(params![f.project_id, f.status.as_ref().map(TaskStatus::as_str), f.doc_id], task_row)?
            .collect::<rusqlite::Result<_>>()?;
        Ok(rows)
    }

    pub fn task_create(&mut self, input: &TaskInput) -> Result<Task> {
        validate_task(&self.conn, &input.title, input.priority, input.due_date.as_deref(), input.project_id, input.doc_id)?;
        self.conn.execute(
            "INSERT INTO tasks (project_id, doc_id, title, notes, priority, due_date, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7)",
            params![input.project_id, input.doc_id, input.title, input.notes, input.priority, input.due_date, now_ms()],
        )?;
        get_task(&self.conn, self.conn.last_insert_rowid())
    }

    pub fn task_update(&mut self, id: i64, u: &TaskUpdate) -> Result<Task> {
        let old = get_task(&self.conn, id)?;
        validate_task(&self.conn, &u.title, u.priority, u.due_date.as_deref(), u.project_id, u.doc_id)?;
        let now = now_ms();
        let completed_at = match (&u.status, old.completed_at) {
            (TaskStatus::Done, Some(t)) => Some(t),
            (TaskStatus::Done, None) => Some(now),
            _ => None,
        };
        self.conn.execute(
            "UPDATE tasks SET project_id = ?1, doc_id = ?2, title = ?3, notes = ?4, status = ?5, priority = ?6,
                              due_date = ?7, completed_at = ?8, updated_at = ?9 WHERE id = ?10",
            params![u.project_id, u.doc_id, u.title, u.notes, u.status.as_str(), u.priority, u.due_date, completed_at, now, id],
        )?;
        get_task(&self.conn, id)
    }

    pub fn task_delete(&mut self, id: i64) -> Result<()> {
        delete_by_id(&self.conn, "tasks", id)
    }

    pub fn collection_list(&self) -> Result<Vec<Collection>> {
        let mut st = self.conn.prepare(&format!("{COLLECTION_SELECT} ORDER BY c.name COLLATE NOCASE, c.id"))?;
        let rows = st.query_map([], collection_row)?.collect::<rusqlite::Result<_>>()?;
        Ok(rows)
    }

    pub fn collection_create(&mut self, name: &str) -> Result<Collection> {
        valid_name(name, "tên collection")?;
        self.conn
            .execute("INSERT INTO collections (name, created_at, updated_at) VALUES (?1, ?2, ?2)", params![name, now_ms()])
            .map_err(|e| unique_to_exists(e, name))?;
        get_collection(&self.conn, self.conn.last_insert_rowid())
    }

    pub fn collection_rename(&mut self, id: i64, name: &str) -> Result<Collection> {
        valid_name(name, "tên collection")?;
        let n = self
            .conn
            .execute("UPDATE collections SET name = ?1, updated_at = ?2 WHERE id = ?3", params![name, now_ms(), id])
            .map_err(|e| unique_to_exists(e, name))?;
        if n == 0 {
            return Err(CoreError::NotFound(format!("collections {id}")));
        }
        get_collection(&self.conn, id)
    }

    pub fn collection_delete(&mut self, id: i64) -> Result<()> {
        delete_by_id(&self.conn, "collections", id)
    }

    pub fn collection_add_doc(&mut self, collection_id: i64, doc_id: DocId) -> Result<()> {
        require(&self.conn, "collections", collection_id)?;
        require(&self.conn, "documents", doc_id)?;
        self.conn.execute(
            "INSERT OR IGNORE INTO collection_items (collection_id, doc_id, added_at) VALUES (?1, ?2, ?3)",
            params![collection_id, doc_id, now_ms()],
        )?;
        Ok(())
    }

    pub fn collection_remove_doc(&mut self, collection_id: i64, doc_id: DocId) -> Result<()> {
        self.conn.execute(
            "DELETE FROM collection_items WHERE collection_id = ?1 AND doc_id = ?2",
            params![collection_id, doc_id],
        )?;
        Ok(())
    }

    pub fn collection_docs(&self, collection_id: i64) -> Result<Vec<DocMeta>> {
        require(&self.conn, "collections", collection_id)?;
        let mut st = self.conn.prepare(
            "SELECT d.id, d.path, d.title, d.icon, d.size, d.mtime_ms FROM collection_items i
             JOIN documents d ON d.id = i.doc_id WHERE i.collection_id = ?1 ORDER BY i.added_at, d.id",
        )?;
        let rows = st
            .query_map([collection_id], |r| {
                Ok(DocMeta { id: r.get(0)?, path: r.get(1)?, title: r.get(2)?, icon: r.get(3)?, size: r.get(4)?, mtime_ms: r.get(5)? })
            })?
            .collect::<rusqlite::Result<_>>()?;
        Ok(rows)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testutil::temp_ws;

    fn doc(ws: &Workspace, path: &str) -> DocId {
        ws.conn
            .execute(
                "INSERT INTO documents (path, title, content_hash, size, mtime_ms, created_at, updated_at) VALUES (?1, ?1, 'h', 1, 1, 1, 1)",
                [path],
            )
            .unwrap();
        ws.conn.last_insert_rowid()
    }

    fn input(title: &str) -> TaskInput {
        TaskInput { title: title.into(), notes: String::new(), project_id: None, doc_id: None, priority: 0, due_date: None }
    }

    fn upd(t: &Task, status: TaskStatus) -> TaskUpdate {
        TaskUpdate {
            title: t.title.clone(),
            notes: t.notes.clone(),
            status,
            priority: t.priority,
            project_id: t.project_id,
            doc_id: t.doc_id,
            due_date: t.due_date.clone(),
        }
    }

    fn code<T: std::fmt::Debug>(r: Result<T>) -> &'static str {
        r.unwrap_err().code()
    }

    #[test]
    fn project_crud() {
        let (_d, mut ws) = temp_ws();
        let b = ws.project_create("Beta", "d").unwrap();
        let a = ws.project_create("Alpha", "").unwrap();
        assert_eq!(a.status, ProjectStatus::Active);
        let u = ProjectUpdate { name: "Beta2".into(), description: "x".into(), status: ProjectStatus::Archived };
        let b2 = ws.project_update(b.id, &u).unwrap();
        assert_eq!((b2.name.as_str(), b2.status.clone()), ("Beta2", ProjectStatus::Archived));
        let names: Vec<_> = ws.project_list().unwrap().into_iter().map(|p| p.name).collect();
        assert_eq!(names, ["Alpha", "Beta2"]);
        assert_eq!(code(ws.project_update(999, &u)), "not_found");
        assert_eq!(code(ws.project_create("  ", "")), "invalid_input");
        ws.project_delete(a.id).unwrap();
        assert_eq!(code(ws.project_delete(a.id)), "not_found");
        assert_eq!(ws.project_list().unwrap().len(), 1);
    }

    #[test]
    fn task_crud_and_filter() {
        let (_d, mut ws) = temp_ws();
        let p = ws.project_create("P", "").unwrap();
        let d = doc(&ws, "a.md");
        let t1 = ws.task_create(&TaskInput { project_id: Some(p.id), ..input("one") }).unwrap();
        let t2 = ws.task_create(&TaskInput { doc_id: Some(d), ..input("two") }).unwrap();
        ws.task_create(&input("three")).unwrap();
        assert_eq!(t1.status, TaskStatus::Todo);
        let ids = |ws: &Workspace, f: TaskFilter| ws.task_list(&f).unwrap().into_iter().map(|t| t.id).collect::<Vec<_>>();
        assert_eq!(ids(&ws, TaskFilter::default()).len(), 3);
        assert_eq!(ids(&ws, TaskFilter { project_id: Some(p.id), ..Default::default() }), [t1.id]);
        assert_eq!(ids(&ws, TaskFilter { doc_id: Some(d), ..Default::default() }), [t2.id]);
        ws.task_update(t1.id, &upd(&t1, TaskStatus::Doing)).unwrap();
        assert_eq!(ids(&ws, TaskFilter { status: Some(TaskStatus::Doing), ..Default::default() }), [t1.id]);
        ws.task_delete(t2.id).unwrap();
        assert_eq!(code(ws.task_delete(t2.id)), "not_found");
        assert_eq!(code(ws.task_update(t2.id, &upd(&t1, TaskStatus::Todo))), "not_found");
    }

    #[test]
    fn task_list_order() {
        let (_d, mut ws) = temp_ws();
        let mk = |ws: &mut Workspace, title: &str, due: Option<&str>, pri: u8| {
            ws.task_create(&TaskInput { due_date: due.map(Into::into), priority: pri, ..input(title) }).unwrap()
        };
        let done = mk(&mut ws, "done", None, 3);
        ws.task_update(done.id, &upd(&done, TaskStatus::Done)).unwrap();
        let doing = mk(&mut ws, "doing", None, 0);
        ws.task_update(doing.id, &upd(&doing, TaskStatus::Doing)).unwrap();
        mk(&mut ws, "nodue-p0", None, 0);
        mk(&mut ws, "due-late", Some("2026-12-01"), 0);
        mk(&mut ws, "nodue-p3", None, 3);
        mk(&mut ws, "due-early", Some("2026-01-01"), 0);
        mk(&mut ws, "due-early-p2", Some("2026-01-01"), 2);
        let titles: Vec<_> = ws.task_list(&TaskFilter::default()).unwrap().into_iter().map(|t| t.title).collect();
        assert_eq!(titles, ["due-early-p2", "due-early", "due-late", "nodue-p3", "nodue-p0", "doing", "done"]);
    }

    #[test]
    fn task_done_sets_completed_at() {
        let (_d, mut ws) = temp_ws();
        let t = ws.task_create(&input("t")).unwrap();
        assert_eq!(t.completed_at, None);
        let d = ws.task_update(t.id, &upd(&t, TaskStatus::Done)).unwrap();
        let at = d.completed_at.expect("set");
        assert_eq!(ws.task_update(t.id, &upd(&d, TaskStatus::Done)).unwrap().completed_at, Some(at));
        let back = ws.task_update(t.id, &upd(&d, TaskStatus::Doing)).unwrap();
        assert_eq!(back.completed_at, None);
    }

    #[test]
    fn delete_project_nulls_task_project() {
        let (_d, mut ws) = temp_ws();
        let p = ws.project_create("P", "").unwrap();
        let t = ws.task_create(&TaskInput { project_id: Some(p.id), ..input("t") }).unwrap();
        ws.project_delete(p.id).unwrap();
        assert_eq!(get_task(&ws.conn, t.id).unwrap().project_id, None);
    }

    #[test]
    fn delete_doc_nulls_task_doc() {
        let (_d, mut ws) = temp_ws();
        let d = doc(&ws, "a.md");
        let t = ws.task_create(&TaskInput { doc_id: Some(d), ..input("t") }).unwrap();
        ws.conn.execute("DELETE FROM documents WHERE id = ?1", [d]).unwrap();
        assert_eq!(get_task(&ws.conn, t.id).unwrap().doc_id, None);
    }

    #[test]
    fn collection_membership() {
        let (_d, mut ws) = temp_ws();
        let c = ws.collection_create("C").unwrap();
        let (d1, d2) = (doc(&ws, "a.md"), doc(&ws, "b.md"));
        ws.collection_add_doc(c.id, d2).unwrap();
        ws.collection_add_doc(c.id, d1).unwrap();
        ws.collection_add_doc(c.id, d1).unwrap(); // idempotent
        assert_eq!(ws.collection_list().unwrap()[0].doc_count, 2);
        let ids: Vec<_> = ws.collection_docs(c.id).unwrap().into_iter().map(|d| d.id).collect();
        assert_eq!(ids.len(), 2);
        assert!(ids.contains(&d1) && ids.contains(&d2));
        ws.collection_remove_doc(c.id, d1).unwrap();
        assert_eq!(ws.collection_list().unwrap()[0].doc_count, 1);
        assert_eq!(code(ws.collection_add_doc(c.id, 999)), "not_found");
        assert_eq!(code(ws.collection_add_doc(999, d1)), "not_found");
        ws.conn.execute("DELETE FROM documents WHERE id = ?1", [d2]).unwrap();
        assert_eq!(ws.collection_list().unwrap()[0].doc_count, 0);
        ws.collection_add_doc(c.id, d1).unwrap();
        ws.collection_delete(c.id).unwrap();
        let n: i64 = ws.conn.query_row("SELECT count(*) FROM collection_items", [], |r| r.get(0)).unwrap();
        assert_eq!(n, 0);
        assert_eq!(code(ws.collection_docs(c.id)), "not_found");
    }

    #[test]
    fn collection_name_unique() {
        let (_d, mut ws) = temp_ws();
        ws.collection_create("A").unwrap();
        let b = ws.collection_create("B").unwrap();
        assert_eq!(code(ws.collection_create("A")), "already_exists");
        assert_eq!(code(ws.collection_rename(b.id, "A")), "already_exists");
        assert_eq!(ws.collection_rename(b.id, "B2").unwrap().name, "B2");
        assert_eq!(code(ws.collection_rename(999, "Z")), "not_found");
    }

    #[test]
    fn invalid_task_rejected() {
        let (_d, mut ws) = temp_ws();
        assert_eq!(code(ws.task_create(&input("   "))), "invalid_input");
        assert_eq!(code(ws.task_create(&TaskInput { priority: 4, ..input("t") })), "invalid_input");
        for bad in ["2026-1-1", "2026-13-01", "2026-01-32", "2026-02-29", "2026-04-31", "2100-02-29", "20260101", "2026-01-0x", "đ026-01-01"] {
            let r = ws.task_create(&TaskInput { due_date: Some(bad.into()), ..input("t") });
            assert_eq!(code(r), "invalid_input", "{bad}");
        }
        assert_eq!(code(ws.task_create(&TaskInput { project_id: Some(42), ..input("t") })), "not_found");
        assert_eq!(code(ws.task_create(&TaskInput { doc_id: Some(42), ..input("t") })), "not_found");
        let t = ws.task_create(&TaskInput { due_date: Some("2028-02-29".into()), priority: 3, ..input("ok") }).unwrap();
        let mut u = upd(&t, TaskStatus::Todo);
        u.title = " ".into();
        assert_eq!(code(ws.task_update(t.id, &u)), "invalid_input");
    }

    #[test]
    fn task_fts_follows_updates() {
        let (_d, mut ws) = temp_ws();
        let t = ws.task_create(&TaskInput { notes: "ghi chú".into(), ..input("Đường đi") }).unwrap();
        let hits = |ws: &Workspace, q: &str| -> Vec<i64> {
            let mut st = ws.conn.prepare("SELECT rowid FROM task_fts WHERE task_fts MATCH ?1").unwrap();
            st.query_map([q], |r| r.get(0)).unwrap().map(|r| r.unwrap()).collect()
        };
        assert_eq!(hits(&ws, "duong"), [t.id]);
        assert_eq!(hits(&ws, "ghi"), [t.id]);
        let mut u = upd(&t, TaskStatus::Todo);
        u.title = "Khác".into();
        u.notes = String::new();
        ws.task_update(t.id, &u).unwrap();
        assert!(hits(&ws, "duong").is_empty() && hits(&ws, "ghi").is_empty());
        assert_eq!(hits(&ws, "khac"), [t.id]);
        ws.task_delete(t.id).unwrap();
        assert!(hits(&ws, "khac").is_empty());
    }
}
