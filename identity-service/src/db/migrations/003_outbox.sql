-- Transactional outbox: events are written here in the same transaction as the data change,
-- then sent to RabbitMQ by the relay (src/events/publisher.js).
CREATE TABLE IF NOT EXISTS outbox (
  id           BIGSERIAL PRIMARY KEY,
  event_id     UUID NOT NULL DEFAULT gen_random_uuid(),
  event        TEXT NOT NULL,
  payload      JSONB NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  published_at TIMESTAMPTZ
);

-- The relay only looks at rows that are still unsent.
CREATE INDEX IF NOT EXISTS idx_outbox_unsent ON outbox (id) WHERE published_at IS NULL;
