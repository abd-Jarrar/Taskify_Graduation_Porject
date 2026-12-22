-- Each project designs its own statuses and the arrows between them (src/domain/workflow.js).
-- Issues (in the Issue Service) store the status KEY, which never changes; the name can be renamed.
CREATE TABLE IF NOT EXISTS statuses (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID        NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
  key        VARCHAR(30) NOT NULL CHECK (key ~ '^[A-Z][A-Z0-9_]{0,29}$'),
  name       VARCHAR(30) NOT NULL,
  color      CHAR(7)     NOT NULL,
  category   VARCHAR(12) NOT NULL CHECK (category IN ('TODO', 'IN_PROGRESS', 'DONE')),
  position   INT         NOT NULL DEFAULT 0,
  x          INT         NOT NULL DEFAULT 0,   -- where the box sits on the workflow map
  y          INT         NOT NULL DEFAULT 0,
  is_start   BOOLEAN     NOT NULL DEFAULT FALSE,
  UNIQUE (project_id, key)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_statuses_project_name ON statuses (project_id, lower(name));
-- At most one start status per project (the code guarantees exactly one).
CREATE UNIQUE INDEX IF NOT EXISTS uq_statuses_project_start ON statuses (project_id) WHERE is_start;

-- An arrow: an issue in from_key may move to to_key.
CREATE TABLE IF NOT EXISTS status_transitions (
  project_id UUID        NOT NULL,
  from_key   VARCHAR(30) NOT NULL,
  to_key     VARCHAR(30) NOT NULL,
  PRIMARY KEY (project_id, from_key, to_key),
  FOREIGN KEY (project_id, from_key) REFERENCES statuses (project_id, key) ON DELETE CASCADE,
  FOREIGN KEY (project_id, to_key) REFERENCES statuses (project_id, key) ON DELETE CASCADE,
  CHECK (from_key <> to_key)
);

-- Projects created before workflows existed keep exactly what they had: three statuses, every move allowed.
INSERT INTO statuses (project_id, key, name, color, category, position, x, y, is_start)
SELECT p.id, s.key, s.name, s.color, s.key, s.position, s.x, 60, s.key = 'TODO'
FROM projects p
CROSS JOIN (VALUES
  ('TODO', 'To Do', '#6B7280', 0, 40),
  ('IN_PROGRESS', 'In Progress', '#2563EB', 1, 280),
  ('DONE', 'Done', '#16A34A', 2, 520)
) AS s (key, name, color, position, x)
ON CONFLICT (project_id, key) DO NOTHING;

INSERT INTO status_transitions (project_id, from_key, to_key)
SELECT a.project_id, a.key, b.key
FROM statuses a JOIN statuses b ON b.project_id = a.project_id AND b.key <> a.key
ON CONFLICT DO NOTHING;
