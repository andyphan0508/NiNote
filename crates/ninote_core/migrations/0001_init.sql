-- NiNote schema v1. Applied by db::migrate inside one transaction; migrate sets PRAGMA user_version = 1.
-- Timestamps: INTEGER unix epoch milliseconds (UTC). Paths: workspace-relative, '/'-separated, exactly as read_dir returns them.

CREATE TABLE documents (
  id           INTEGER PRIMARY KEY,
  path         TEXT    NOT NULL UNIQUE,
  title        TEXT    NOT NULL,
  content_hash TEXT    NOT NULL,              -- sha256 hex of file bytes on disk
  size         INTEGER NOT NULL,
  mtime_ms     INTEGER NOT NULL,
  created_at   INTEGER NOT NULL,
  updated_at   INTEGER NOT NULL
);

CREATE TABLE projects (
  id          INTEGER PRIMARY KEY,
  name        TEXT    NOT NULL CHECK (length(trim(name)) > 0),
  description TEXT    NOT NULL DEFAULT '',
  status      TEXT    NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);

CREATE TABLE tasks (
  id           INTEGER PRIMARY KEY,
  project_id   INTEGER REFERENCES projects(id)  ON DELETE SET NULL,
  doc_id       INTEGER REFERENCES documents(id) ON DELETE SET NULL,
  title        TEXT    NOT NULL CHECK (length(trim(title)) > 0),
  notes        TEXT    NOT NULL DEFAULT '',
  status       TEXT    NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'doing', 'done')),
  priority     INTEGER NOT NULL DEFAULT 0 CHECK (priority BETWEEN 0 AND 3),
  due_date     TEXT    CHECK (due_date IS NULL OR due_date GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
  completed_at INTEGER,
  created_at   INTEGER NOT NULL,
  updated_at   INTEGER NOT NULL
);
CREATE INDEX tasks_by_project ON tasks(project_id, status);
CREATE INDEX tasks_by_doc     ON tasks(doc_id);

CREATE TABLE collections (
  id         INTEGER PRIMARY KEY,
  name       TEXT    NOT NULL UNIQUE CHECK (length(trim(name)) > 0),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE collection_items (
  collection_id INTEGER NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
  doc_id        INTEGER NOT NULL REFERENCES documents(id)   ON DELETE CASCADE,
  added_at      INTEGER NOT NULL,
  PRIMARY KEY (collection_id, doc_id)
) WITHOUT ROWID;
CREATE INDEX collection_items_by_doc ON collection_items(doc_id);

-- Full-text search. 'đ'/'Đ' are NOT folded by unicode61 remove_diacritics (verified), so indexed
-- columns hold fold(text) = text with đ→d, Đ→D. rowid = documents.id / tasks.id.
CREATE VIRTUAL TABLE doc_fts USING fts5(
  title, body, body_raw UNINDEXED,
  tokenize = 'unicode61 remove_diacritics 2'
);
CREATE VIRTUAL TABLE task_fts USING fts5(
  title, notes,
  tokenize = 'unicode61 remove_diacritics 2'
);

-- doc_fts rows are written by docs.rs (body lives on disk, not in documents); only deletion is a trigger.
CREATE TRIGGER documents_fts_ad AFTER DELETE ON documents BEGIN
  DELETE FROM doc_fts WHERE rowid = old.id;
END;

CREATE TRIGGER tasks_fts_ai AFTER INSERT ON tasks BEGIN
  INSERT INTO task_fts(rowid, title, notes) VALUES (new.id,
    replace(replace(new.title, 'đ', 'd'), 'Đ', 'D'),
    replace(replace(new.notes, 'đ', 'd'), 'Đ', 'D'));
END;
CREATE TRIGGER tasks_fts_au AFTER UPDATE OF title, notes ON tasks BEGIN
  DELETE FROM task_fts WHERE rowid = old.id;
  INSERT INTO task_fts(rowid, title, notes) VALUES (new.id,
    replace(replace(new.title, 'đ', 'd'), 'Đ', 'D'),
    replace(replace(new.notes, 'đ', 'd'), 'Đ', 'D'));
END;
CREATE TRIGGER tasks_fts_ad AFTER DELETE ON tasks BEGIN
  DELETE FROM task_fts WHERE rowid = old.id;
END;
