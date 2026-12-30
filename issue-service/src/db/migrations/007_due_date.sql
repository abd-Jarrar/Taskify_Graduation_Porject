-- Deadlines: an issue (or subtask) may have a due date. A day, not a moment: 'YYYY-MM-DD', no time zone.
ALTER TABLE issues ADD COLUMN IF NOT EXISTS due_date DATE;

-- "Overdue" and "due soon" look up open issues by date inside one project.
CREATE INDEX IF NOT EXISTS idx_issues_due ON issues (project_id, due_date) WHERE due_date IS NOT NULL;
