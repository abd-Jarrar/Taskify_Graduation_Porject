-- When an issue was finished (entered a DONE-category status); empty while it is open. Reports are built on it.
ALTER TABLE issues ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ;

-- Issues finished before this column existed: the last logged move into a finished status, else the last update.
UPDATE issues i SET completed_at = COALESCE(
  (SELECT max(a.created_at) FROM activity a
    WHERE a.issue_id = i.id AND a.action = 'STATUS_CHANGED'
      AND COALESCE(a.details->>'toCategory', a.details->>'to') = 'DONE'
      AND COALESCE(a.details->>'fromCategory', a.details->>'from') <> 'DONE'),
  i.updated_at)
WHERE i.status_category = 'DONE' AND i.completed_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_issues_completed ON issues (project_id, completed_at) WHERE completed_at IS NOT NULL;
