use crate::{CoreError, Result};
use rusqlite::{Connection, TransactionBehavior};
use std::path::Path;

const MIGRATIONS: &[&str] = &[
    include_str!("../migrations/0001_init.sql"),
    include_str!("../migrations/0002_project_folder.sql"),
    include_str!("../migrations/0003_doc_icon.sql"),
];
pub const SCHEMA_VERSION: u32 = MIGRATIONS.len() as u32;

fn setup(mut conn: Connection, wal: bool) -> Result<Connection> {
    conn.busy_timeout(std::time::Duration::from_millis(5000))?;
    conn.pragma_update(None, "foreign_keys", "ON")?;
    migrate(&mut conn)?; // refuses newer DBs before any further change
    if wal {
        conn.pragma_update(None, "journal_mode", "WAL")?;
    }
    conn.pragma_update(None, "synchronous", "NORMAL")?;
    Ok(conn)
}

pub fn open(path: &Path) -> Result<Connection> {
    setup(Connection::open(path)?, true)
}
pub fn open_in_memory() -> Result<Connection> {
    setup(Connection::open_in_memory()?, false)
}
pub fn migrate(conn: &mut Connection) -> Result<u32> {
    migrate_with(conn, MIGRATIONS)
}
pub(crate) fn migrate_with(conn: &mut Connection, migrations: &[&str]) -> Result<u32> {
    let v = schema_version(conn)?;
    if v as usize > migrations.len() {
        return Err(CoreError::Incompatible(format!(
            "DB schema v{v} mới hơn bản app này (v{})",
            migrations.len()
        )));
    }
    for (i, sql) in migrations.iter().enumerate().skip(v as usize) {
        let tx = conn.transaction_with_behavior(TransactionBehavior::Immediate)?;
        tx.execute_batch(sql)?;
        tx.execute_batch(&format!("PRAGMA user_version = {}", i + 1))?;
        tx.commit()?; // drop on error above = rollback
    }
    schema_version(conn)
}
pub fn schema_version(conn: &Connection) -> Result<u32> {
    Ok(conn.query_row("PRAGMA user_version", [], |r| r.get(0))?)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn has_table(c: &Connection, name: &str) -> bool {
        c.query_row("SELECT count(*) FROM sqlite_master WHERE name=?", [name], |r| r.get::<_, i64>(0)).unwrap() > 0
    }

    #[test]
    fn fresh_db_is_latest_version() {
        let c = open_in_memory().unwrap();
        assert_eq!(schema_version(&c).unwrap(), SCHEMA_VERSION);
        assert_eq!(SCHEMA_VERSION, 3);
        for t in ["documents", "projects", "tasks", "collections", "collection_items", "doc_fts", "task_fts"] {
            assert!(has_table(&c, t), "{t}");
        }
    }

    #[test]
    fn migrate_is_idempotent() {
        let mut c = open_in_memory().unwrap();
        assert_eq!(migrate(&mut c).unwrap(), SCHEMA_VERSION);
        assert_eq!(migrate(&mut c).unwrap(), SCHEMA_VERSION);
    }

    #[test]
    fn newer_db_is_incompatible() {
        let d = tempfile::TempDir::new().unwrap();
        let p = d.path().join("x.db");
        Connection::open(&p).unwrap().pragma_update(None, "user_version", 99).unwrap();
        assert!(matches!(open(&p), Err(CoreError::Incompatible(_))));
        assert_eq!(schema_version(&Connection::open(&p).unwrap()).unwrap(), 99);
    }

    #[test]
    fn pragmas_wal_fk() {
        let d = tempfile::TempDir::new().unwrap();
        let c = open(&d.path().join("x.db")).unwrap();
        let j: String = c.query_row("PRAGMA journal_mode", [], |r| r.get(0)).unwrap();
        let fk: i64 = c.query_row("PRAGMA foreign_keys", [], |r| r.get(0)).unwrap();
        assert_eq!((j.as_str(), fk), ("wal", 1));
    }

    #[test]
    fn failed_migration_rolls_back() {
        let mut c = Connection::open_in_memory().unwrap();
        let r = migrate_with(&mut c, &["CREATE TABLE a(x);", "CREATE TABLE b(y); NOT SQL"]);
        assert!(r.is_err());
        assert!(has_table(&c, "a"));
        assert!(!has_table(&c, "b"));
        assert_eq!(schema_version(&c).unwrap(), 1);
    }
}
