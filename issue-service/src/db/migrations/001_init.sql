-- One counter row per project: the next issue number is taken with a row lock inside the
-- creating transaction, so PRJ-1, PRJ-2, ... are unique and gap-free even under concurrency.
CREATE TABLE IF NOT EXISTS issue_counters (
  project_id  UUID PRIMARY KEY,           -- project id in the Project Service (no foreign key across services)
  last_number INT  NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS issues (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id  UUID         NOT NULL,      -- Project Service id (no foreign key)
  project_key VARCHAR(10)  NOT NULL,      -- copy of the project key; the key is immutable there
  number      INT          NOT NULL,
  key         VARCHAR(21)  NOT NULL UNIQUE,   -- e.g. PRJ-12 (project keys are globally unique)
  type_id     UUID         NOT NULL,      -- issue type in the Project Service (not an enum: custom types exist)
  title       VARCHAR(200) NOT NULL,
  description TEXT         NOT NULL DEFAULT '',
  priority    VARCHAR(6)   NOT NULL DEFAULT 'MEDIUM' CHECK (priority IN ('LOW', 'MEDIUM', 'HIGH')),
  status      VARCHAR(12)  NOT NULL DEFAULT 'TODO'   CHECK (status IN ('TODO', 'IN_PROGRESS', 'DONE')),
  assignee_id UUID,                       -- Identity user id, must be a project member when set
  reporter_id UUID         NOT NULL,      -- Identity user id, never changes
  parent_id   UUID REFERENCES issues (id) ON DELETE CASCADE,   -- subtasks die with their parent
  created_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
  UNIQUE (project_id, number),
  CHECK (parent_id IS NULL OR parent_id <> id)
);

CREATE INDEX IF NOT EXISTS idx_issues_project_created ON issues (project_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_issues_assignee ON issues (assignee_id) WHERE assignee_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_issues_status ON issues (project_id, status);
CREATE INDEX IF NOT EXISTS idx_issues_parent ON issues (parent_id) WHERE parent_id IS NOT NULL;
