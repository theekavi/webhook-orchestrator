-- Webhook events: source of truth for everything we receive.
-- The (source, external_id) pair gives idempotency: upstream retries don't double-store.
CREATE TABLE IF NOT EXISTS webhook_events (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    source          TEXT NOT NULL,
    external_id     TEXT NOT NULL,
    payload         JSONB NOT NULL,
    signature       TEXT NOT NULL,
    status          TEXT NOT NULL DEFAULT 'received'
                    CHECK (status IN ('received', 'processing', 'completed', 'failed')),
    received_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    completed_at    TIMESTAMPTZ,
    UNIQUE (source, external_id)
);

CREATE INDEX IF NOT EXISTS idx_webhook_events_status ON webhook_events (status);
CREATE INDEX IF NOT EXISTS idx_webhook_events_received_at ON webhook_events (received_at DESC);

-- Delivery attempts: per-downstream audit trail.
-- Each event fans out to N downstreams, each with its own retry timeline.
CREATE TABLE IF NOT EXISTS delivery_attempts (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id        UUID NOT NULL REFERENCES webhook_events(id) ON DELETE CASCADE,
    downstream      TEXT NOT NULL,
    attempt         INT NOT NULL DEFAULT 1,
    status          TEXT NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending', 'success', 'failed', 'dead_letter')),
    error_message   TEXT,
    attempted_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    completed_at    TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_delivery_attempts_event ON delivery_attempts (event_id);
CREATE INDEX IF NOT EXISTS idx_delivery_attempts_status ON delivery_attempts (status);
CREATE INDEX IF NOT EXISTS idx_delivery_attempts_dlq
    ON delivery_attempts (downstream, attempted_at DESC)
    WHERE status = 'dead_letter';
