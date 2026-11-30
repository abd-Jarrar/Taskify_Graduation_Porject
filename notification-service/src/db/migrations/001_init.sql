-- Notification Service database (notification_db). No foreign keys to other services' tables:
-- user_id and project_id are plain ids owned by the Identity and Project services.

CREATE TABLE notifications (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID NOT NULL,                 -- the recipient
  type       TEXT NOT NULL CHECK (type IN ('MEMBER_ADDED', 'ISSUE_ASSIGNED', 'ISSUE_STATUS_CHANGED')),
  project_id UUID,
  message    TEXT NOT NULL,
  data       JSONB NOT NULL DEFAULT '{}'::jsonb,   -- ids for the client to build links (issueKey, projectId, ...)
  read_at    TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_notifications_user_created ON notifications (user_id, created_at DESC);
CREATE INDEX idx_notifications_unread ON notifications (user_id) WHERE read_at IS NULL;
CREATE INDEX idx_notifications_project ON notifications (project_id);

-- Event ids already handled, so a message delivered twice creates its notifications once.
CREATE TABLE processed_events (
  event_id     UUID PRIMARY KEY,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
