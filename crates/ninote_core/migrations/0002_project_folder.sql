-- v2: project = top-level folder. NULL until Workspace::projects_scan backfills (SQL cannot create directories).
ALTER TABLE projects ADD COLUMN folder TEXT COLLATE NOCASE;
CREATE UNIQUE INDEX projects_folder ON projects(folder) WHERE folder IS NOT NULL;
