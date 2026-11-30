-- Who did what to whom, among admin actions.
-- No foreign keys on purpose: the log must survive the deletion of the users it mentions,
-- so it also keeps an email snapshot of the actor and the target.
CREATE TABLE IF NOT EXISTS admin_audit_log (
  id           BIGSERIAL PRIMARY KEY,
  actor_id     UUID         NOT NULL,
  actor_email  VARCHAR(254) NOT NULL,
  action       VARCHAR(40)  NOT NULL,
  target_id    UUID,
  target_email VARCHAR(254),
  details      JSONB        NOT NULL DEFAULT '{}'::jsonb,
  created_at   TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_created_at ON admin_audit_log (created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_audit_actor ON admin_audit_log (actor_id);
CREATE INDEX IF NOT EXISTS idx_audit_action ON admin_audit_log (action);
