//! Cross-module flows using only the public API (+ a raw rusqlite connection where noted).
use ninote_core::{RecoveryKind, TaskFilter, TaskInput, Workspace, backup, recovery, watcher};
use std::path::{Path, PathBuf};
use std::sync::mpsc;
use std::time::Duration;
use tempfile::TempDir;

fn new_ws() -> (TempDir, Workspace) {
    let d = TempDir::new().unwrap();
    let mut ws = Workspace::create(d.path()).unwrap();
    ws.reconcile_all().unwrap(); // create() does not index
    (d, ws)
}

fn put(root: &Path, rel: &str, c: &str) {
    let p = root.join(rel);
    std::fs::create_dir_all(p.parent().unwrap()).unwrap();
    std::fs::write(p, c).unwrap();
}

fn db(root: &Path) -> rusqlite::Connection {
    rusqlite::Connection::open(root.join(".ninote/ninote.db")).unwrap()
}

fn task(title: &str) -> TaskInput {
    TaskInput { title: title.into(), notes: String::new(), project_id: None, doc_id: None, priority: 0, due_date: None }
}

fn files_under(dir: &Path) -> Vec<PathBuf> {
    let mut out = vec![];
    if let Ok(rd) = std::fs::read_dir(dir) {
        for e in rd.flatten() {
            let p = e.path();
            if p.is_dir() {
                out.extend(files_under(&p))
            } else {
                out.push(p)
            }
        }
    }
    out
}

#[test]
fn e2e_switch_workspaces_isolated() {
    let (da, mut a) = new_ws();
    let (_db, mut b) = new_ws();
    a.doc_create("only-a.md", "# Alpha\nxylophone").unwrap();
    b.doc_create("only-b.md", "# Beta\nzeppelin").unwrap();
    a.task_create(&task("task a")).unwrap();
    assert_eq!(a.doc_list().unwrap().len(), 1);
    assert_eq!(b.doc_list().unwrap().len(), 1);
    assert!(a.search("zeppelin", 10).unwrap().is_empty());
    assert_eq!(b.search("zeppelin", 10).unwrap().len(), 1);
    assert!(b.task_list(&TaskFilter::default()).unwrap().is_empty());
    // switch away and back: A is intact
    drop(a);
    let a = Workspace::open(da.path()).unwrap();
    assert_eq!(a.doc_list().unwrap()[0].path, "only-a.md");
    assert_eq!(a.search("xylophone", 10).unwrap().len(), 1);
    assert_ne!(a.root(), b.root());
}

#[test]
fn e2e_external_edit_conflict_no_data_loss() {
    let (d, mut ws) = new_ws();
    let meta = ws.doc_create("n.md", "# T\noriginal").unwrap();
    let base = ws.doc_read(meta.id).unwrap().hash;
    put(d.path(), "n.md", "# T\nexternal edit");
    let cs = ws.reconcile_all().unwrap();
    assert_eq!(cs.changed, vec![meta.id]);
    // stale base => conflict, our text parked as `unsaved`
    let err = ws.doc_save(meta.id, "# T\nmy edit", Some(&base)).unwrap_err();
    assert!(matches!(err, ninote_core::CoreError::Conflict { disk_hash: Some(_) }));
    let rec = recovery::list(d.path()).unwrap();
    assert!(
        rec.iter().any(|r| r.kind == RecoveryKind::Unsaved && recovery::read(d.path(), &r.id).unwrap() == "# T\nmy edit")
    );
    // force save => disk bytes stashed as `external`
    ws.doc_save(meta.id, "# T\nmy edit", None).unwrap();
    assert_eq!(std::fs::read_to_string(d.path().join("n.md")).unwrap(), "# T\nmy edit");
    let rec = recovery::list(d.path()).unwrap();
    let ext = rec.iter().find(|r| r.kind == RecoveryKind::External).expect("external stash");
    assert_eq!(recovery::read(d.path(), &ext.id).unwrap(), "# T\nexternal edit");
}

#[test]
fn e2e_backup_restore_after_edits() {
    let (d, mut ws) = new_ws();
    let a = ws.doc_create("a.md", "# A\nalpha").unwrap();
    let b = ws.doc_create("dir/b.md", "# B\nbeta").unwrap();
    ws.task_create(&task("keep me")).unwrap();
    let info = backup::create(d.path(), None).unwrap();
    // mutate: edit, delete, add doc, add task
    ws.doc_save(a.id, "# A\nchanged", None).unwrap();
    ws.doc_delete(b.id).unwrap();
    ws.doc_create("new.md", "# N\nnew").unwrap();
    ws.task_create(&task("added later")).unwrap();
    drop(ws);
    let report = backup::restore(d.path(), Path::new(&info.path)).unwrap();
    assert_eq!(report.displaced_files, 1); // new.md
    let mut ws = Workspace::open(d.path()).unwrap();
    ws.reconcile_all().unwrap();
    assert_eq!(std::fs::read_to_string(d.path().join("a.md")).unwrap(), "# A\nalpha");
    assert_eq!(std::fs::read_to_string(d.path().join("dir/b.md")).unwrap(), "# B\nbeta");
    assert!(!d.path().join("new.md").exists());
    let paths: Vec<_> = ws.doc_list().unwrap().into_iter().map(|m| m.path).collect();
    assert_eq!(paths, ["a.md", "dir/b.md"]);
    let tasks = ws.task_list(&TaskFilter::default()).unwrap();
    assert_eq!(tasks.len(), 1);
    assert_eq!(tasks[0].title, "keep me");
    assert!(files_under(&d.path().join(".ninote/trash")).iter().any(|p| p.ends_with("new.md")));
}

#[test]
fn e2e_crash_leftover_tmp_is_harmless() {
    let (d, mut ws) = new_ws();
    ws.doc_create("a.md", "# A\nbody").unwrap();
    drop(ws);
    let tmp = d.path().join(".ninote/tmp");
    std::fs::write(tmp.join("half-written.tmp"), "partial").unwrap();
    let mut ws = Workspace::open(d.path()).unwrap();
    assert!(files_under(&tmp).is_empty());
    assert!(ws.reconcile_all().unwrap().is_empty());
    assert_eq!(ws.doc_list().unwrap().len(), 1);
    assert_eq!(std::fs::read_to_string(d.path().join("a.md")).unwrap(), "# A\nbody");
}

#[test]
fn e2e_reindex_rebuilds_from_files() {
    let (d, mut ws) = new_ws();
    ws.doc_create("a.md", "# A\nquokka").unwrap();
    ws.doc_create("b.md", "# B\nwombat").unwrap();
    assert_eq!(ws.search("quokka", 10).unwrap().len(), 1);
    db(d.path()).execute("DELETE FROM documents", []).unwrap();
    assert!(ws.doc_list().unwrap().is_empty());
    let cs = ws.reconcile_all().unwrap();
    assert_eq!(cs.created.len(), 2);
    assert_eq!(ws.doc_list().unwrap().len(), 2);
    assert_eq!(ws.search("quokka", 10).unwrap().len(), 1);
    assert_eq!(ws.search("wombat", 10).unwrap().len(), 1);
}

#[test]
fn e2e_watcher_triggers_reconcile() {
    let (d, mut ws) = new_ws();
    let (tx, rx) = mpsc::channel();
    let _h = watcher::watch(d.path(), move || {
        let _ = tx.send(());
    })
    .unwrap();
    put(d.path(), "ext.md", "# Ext\nhello");
    rx.recv_timeout(Duration::from_secs(5)).expect("watcher callback");
    // a Rescan may fire first, so reconcile until the file shows up
    let mut created = ws.reconcile_all().unwrap().created;
    while created.is_empty() {
        rx.recv_timeout(Duration::from_secs(5)).expect("second callback");
        created = ws.reconcile_all().unwrap().created;
    }
    assert_eq!(ws.doc_list().unwrap()[0].path, "ext.md");
}

#[test]
fn e2e_search_after_external_edit() {
    let (d, mut ws) = new_ws();
    let m = ws.doc_create("n.md", "# Note\nlorem ipsum").unwrap();
    assert!(ws.search("pangolin", 10).unwrap().is_empty());
    put(d.path(), "n.md", "# Note\nlorem pangolin Việt Nam");
    ws.reconcile_all().unwrap();
    let hits = ws.search("pangolin", 10).unwrap();
    assert_eq!(hits.len(), 1);
    assert_eq!(hits[0].id, m.id);
    assert!(ws.search("ipsum", 10).unwrap().is_empty());
    assert_eq!(ws.search("viet", 10).unwrap().len(), 1); // diacritic-insensitive
}
