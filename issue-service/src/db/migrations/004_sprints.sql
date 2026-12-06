-- Sprints: time boxes that group issues. project_id is a Project Service id (no foreign key).
CREATE TABLE sprints (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id       UUID NOT NULL,
  name             VARCHAR(100) NOT NULL,
  goal             TEXT NOT NULL DEFAULT '' CHECK (char_length(goal) <= 1000),
  start_date       DATE NOT NULL,
  end_date         DATE NOT NULL,
  status           VARCHAR(10) NOT NULL DEFAULT 'PLANNED' CHECK (status IN ('PLANNED', 'ACTIVE', 'COMPLETED')),
  extended_count   INT NOT NULL DEFAULT 0,
  completed_count  INT,            -- saved when the sprint is completed (top-level issues that were Done)
  unfinished_count INT,            -- ... and those that went back to the backlog
  started_at       TIMESTAMPTZ,
  completed_at     TIMESTAMPTZ,
  created_by       UUID NOT NULL,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (end_date >= start_date)
);

CREATE INDEX idx_sprints_project ON sprints (project_id, status);
-- The database itself guarantees "one active sprint per project", even under concurrent requests.
CREATE UNIQUE INDEX uniq_one_active_sprint ON sprints (project_id) WHERE status = 'ACTIVE';

CREATE TABLE sprint_extensions (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sprint_id  UUID NOT NULL REFERENCES sprints (id) ON DELETE CASCADE,
  from_date  DATE NOT NULL,
  to_date    DATE NOT NULL,
  reason     TEXT NOT NULL DEFAULT '',
  by_user_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- NULL = backlog. Deleting a sprint (only possible while Planned) returns its issues to the backlog.
ALTER TABLE issues ADD COLUMN sprint_id UUID REFERENCES sprints (id) ON DELETE SET NULL;
CREATE INDEX idx_issues_sprint ON issues (sprint_id) WHERE sprint_id IS NOT NULL;
