-- Which token replaced a refreshed one. Two tabs may refresh with the same token at the same moment; the second
-- request is accepted for a few seconds instead of being treated as theft (services/authService.js).
ALTER TABLE refresh_tokens ADD COLUMN IF NOT EXISTS rotated_at TIMESTAMPTZ;
ALTER TABLE refresh_tokens ADD COLUMN IF NOT EXISTS replaced_by UUID REFERENCES refresh_tokens (id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_replaced_by ON refresh_tokens (replaced_by);
