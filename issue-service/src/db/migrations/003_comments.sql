-- Comments on issues. author_id and mentions hold user ids owned by the Identity Service (no foreign key).
-- A comment is deleted together with its issue.
CREATE TABLE comments (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  issue_id   UUID NOT NULL REFERENCES issues (id) ON DELETE CASCADE,
  author_id  UUID NOT NULL,
  body       TEXT NOT NULL CHECK (char_length(body) BETWEEN 1 AND 5000),
  mentions   UUID[] NOT NULL DEFAULT '{}',   -- user ids found as @[id] tokens in the body
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  edited_at  TIMESTAMPTZ
);

CREATE INDEX idx_comments_issue ON comments (issue_id, created_at, id);
