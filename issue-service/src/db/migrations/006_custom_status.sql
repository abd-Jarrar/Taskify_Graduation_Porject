-- Projects design their own statuses (Project Service, table "statuses").
-- issues.status now holds the status KEY (e.g. WAITING); status_category tells what it means
-- (TODO, IN_PROGRESS or DONE), so "is it finished?" never depends on a status name.
ALTER TABLE issues DROP CONSTRAINT IF EXISTS issues_status_check;
ALTER TABLE issues ALTER COLUMN status TYPE VARCHAR(30);
ALTER TABLE issues ALTER COLUMN status DROP DEFAULT;

ALTER TABLE issues ADD COLUMN IF NOT EXISTS status_category VARCHAR(12) NOT NULL DEFAULT 'TODO'
  CHECK (status_category IN ('TODO', 'IN_PROGRESS', 'DONE'));
-- Until now the key and the category were the same three words.
UPDATE issues SET status_category = status WHERE status IN ('TODO', 'IN_PROGRESS', 'DONE');

CREATE INDEX IF NOT EXISTS idx_issues_status_category ON issues (project_id, status_category);
