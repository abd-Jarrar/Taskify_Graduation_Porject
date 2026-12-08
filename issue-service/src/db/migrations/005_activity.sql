-- Activity log: who did what and when. One row per action, written in the same transaction as the action.
-- No foreign keys on purpose: the history of a deleted issue or sprint stays readable in the project feed.
CREATE TABLE activity (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id      UUID NOT NULL,
  issue_id        UUID,
  issue_key       VARCHAR(20),
  sprint_id       UUID,
  sprint_name     VARCHAR(100),
  actor_id        UUID NOT NULL,
  action          VARCHAR(40) NOT NULL,
  details         JSONB NOT NULL DEFAULT '{}',
  source_event_id UUID UNIQUE,            -- set for rows made from a broker event, so a redelivery adds nothing
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_activity_project ON activity (project_id, created_at DESC, id DESC);
CREATE INDEX idx_activity_issue ON activity (issue_id, created_at DESC, id DESC) WHERE issue_id IS NOT NULL;
-- The burndown replays the status moves of a project.
CREATE INDEX idx_activity_status ON activity (project_id, created_at) WHERE action = 'STATUS_CHANGED';
