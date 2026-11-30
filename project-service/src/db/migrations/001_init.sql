CREATE TABLE IF NOT EXISTS projects (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  key         VARCHAR(10)  NOT NULL UNIQUE CHECK (key ~ '^[A-Z][A-Z0-9]{1,9}$'),   -- immutable after creation
  name        VARCHAR(100) NOT NULL,
  description TEXT         NOT NULL DEFAULT '',
  created_by  UUID         NOT NULL,            -- user id in the Identity Service (no foreign key across services)
  created_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_projects_created_at ON projects (created_at DESC);

CREATE TABLE IF NOT EXISTS project_members (
  project_id UUID        NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
  user_id    UUID        NOT NULL,              -- user id in the Identity Service
  role       VARCHAR(10) NOT NULL CHECK (role IN ('MANAGER', 'DEVELOPER', 'VIEWER')),
  added_by   UUID        NOT NULL,
  joined_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (project_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_project_members_user ON project_members (user_id);

CREATE TABLE IF NOT EXISTS issue_types (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID        NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
  name       VARCHAR(30) NOT NULL,
  icon       VARCHAR(30) NOT NULL DEFAULT 'task',
  color      CHAR(7)     NOT NULL DEFAULT '#4F7CAC',
  category   VARCHAR(10) NOT NULL CHECK (category IN ('STANDALONE', 'CHILD', 'CONTAINER')),
  is_system  BOOLEAN     NOT NULL DEFAULT FALSE,
  position   INT         NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Names are unique per project, case-insensitive.
CREATE UNIQUE INDEX IF NOT EXISTS uq_issue_types_project_name ON issue_types (project_id, lower(name));
