-- Reminders already sent ("due tomorrow", "overdue"), so nobody gets the same one twice.
-- The due date is part of the key: moving the deadline, or giving the issue to someone else, allows a new reminder.
CREATE TABLE IF NOT EXISTS issue_reminders (
  issue_id UUID NOT NULL REFERENCES issues (id) ON DELETE CASCADE,
  user_id  UUID NOT NULL,                 -- the assignee who was reminded (Identity user id)
  kind     VARCHAR(20) NOT NULL CHECK (kind IN ('DUE_TOMORROW', 'OVERDUE')),
  due_date DATE NOT NULL,
  sent_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (issue_id, user_id, kind, due_date)
);

-- The reminder check looks at open issues of every project by date.
CREATE INDEX IF NOT EXISTS idx_issues_open_due ON issues (due_date) WHERE due_date IS NOT NULL AND status_category <> 'DONE';
