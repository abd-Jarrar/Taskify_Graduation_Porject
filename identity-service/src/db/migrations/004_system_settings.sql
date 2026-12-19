-- System-wide settings, edited by a global admin. Exactly one row: the primary key can only be TRUE.
CREATE TABLE IF NOT EXISTS system_settings (
  id                 BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (id),
  system_name        VARCHAR(40) NOT NULL DEFAULT 'Mini Jira',
  allow_registration BOOLEAN     NOT NULL DEFAULT TRUE,
  max_sprint_days    INT         NOT NULL DEFAULT 28 CHECK (max_sprint_days BETWEEN 1 AND 90),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO system_settings (id) VALUES (TRUE) ON CONFLICT DO NOTHING;
