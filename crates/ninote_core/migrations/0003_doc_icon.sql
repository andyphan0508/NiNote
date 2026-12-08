-- v3: page icon (frontmatter `icon:`). NULL until reconcile_all re-reads each note: size -1 forces that read.
ALTER TABLE documents ADD COLUMN icon TEXT;
UPDATE documents SET size = -1;
