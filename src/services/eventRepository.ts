import { query, withTransaction } from '../db/pool';
import type { WebhookEvent, DeliveryAttempt, EventStatus, DeliveryStatus } from '../types';

interface PersistEventInput {
  source: string;
  externalId: string;
  payload: unknown;
  signature: string;
}

interface PersistResult {
  event: WebhookEvent;
  isDuplicate: boolean;
}

/**
 * Persist a webhook event. If (source, external_id) already exists, returns
 * the existing event with isDuplicate=true — this is our idempotency guarantee.
 */
export async function persistEvent(input: PersistEventInput): Promise<PersistResult> {
  return withTransaction(async (client) => {
    // Try to insert; on conflict, return existing row.
    const result = await client.query<WebhookEventRow>(
      `INSERT INTO webhook_events (source, external_id, payload, signature)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (source, external_id) DO NOTHING
       RETURNING *`,
      [input.source, input.externalId, input.payload, input.signature],
    );

    if (result.rowCount && result.rowCount > 0) {
      return { event: rowToEvent(result.rows[0]), isDuplicate: false };
    }

    // Conflict — fetch existing
    const existing = await client.query<WebhookEventRow>(
      `SELECT * FROM webhook_events WHERE source = $1 AND external_id = $2`,
      [input.source, input.externalId],
    );

    return { event: rowToEvent(existing.rows[0]), isDuplicate: true };
  });
}

export async function getEvent(eventId: string): Promise<WebhookEvent | null> {
  const result = await query<WebhookEventRow>(
    `SELECT * FROM webhook_events WHERE id = $1`,
    [eventId],
  );
  return result.rows[0] ? rowToEvent(result.rows[0]) : null;
}

export async function listRecentEvents(limit = 50): Promise<WebhookEvent[]> {
  const result = await query<WebhookEventRow>(
    `SELECT * FROM webhook_events ORDER BY received_at DESC LIMIT $1`,
    [limit],
  );
  return result.rows.map(rowToEvent);
}

export async function updateEventStatus(
  eventId: string,
  status: EventStatus,
): Promise<void> {
  const completedAt = status === 'completed' || status === 'failed' ? 'NOW()' : 'NULL';
  await query(
    `UPDATE webhook_events SET status = $1, completed_at = ${completedAt} WHERE id = $2`,
    [status, eventId],
  );
}

export async function recordDeliveryAttempt(input: {
  eventId: string;
  downstream: string;
  attempt: number;
  status: DeliveryStatus;
  errorMessage?: string;
}): Promise<DeliveryAttempt> {
  const completedAt =
    input.status === 'success' || input.status === 'dead_letter' ? 'NOW()' : 'NULL';

  const result = await query<DeliveryAttemptRow>(
    `INSERT INTO delivery_attempts
       (event_id, downstream, attempt, status, error_message, completed_at)
     VALUES ($1, $2, $3, $4, $5, ${completedAt})
     RETURNING *`,
    [
      input.eventId,
      input.downstream,
      input.attempt,
      input.status,
      input.errorMessage ?? null,
    ],
  );
  return rowToDelivery(result.rows[0]);
}

export async function listDeliveriesForEvent(eventId: string): Promise<DeliveryAttempt[]> {
  const result = await query<DeliveryAttemptRow>(
    `SELECT * FROM delivery_attempts WHERE event_id = $1 ORDER BY attempted_at`,
    [eventId],
  );
  return result.rows.map(rowToDelivery);
}

// --- internal row mapping ---

interface WebhookEventRow {
  id: string;
  source: string;
  external_id: string;
  payload: unknown;
  signature: string;
  status: EventStatus;
  received_at: Date;
  completed_at: Date | null;
}

interface DeliveryAttemptRow {
  id: string;
  event_id: string;
  downstream: string;
  attempt: number;
  status: DeliveryStatus;
  error_message: string | null;
  attempted_at: Date;
  completed_at: Date | null;
}

function rowToEvent(r: WebhookEventRow): WebhookEvent {
  return {
    id: r.id,
    source: r.source,
    externalId: r.external_id,
    payload: r.payload,
    signature: r.signature,
    status: r.status,
    receivedAt: r.received_at,
    completedAt: r.completed_at,
  };
}

function rowToDelivery(r: DeliveryAttemptRow): DeliveryAttempt {
  return {
    id: r.id,
    eventId: r.event_id,
    downstream: r.downstream,
    attempt: r.attempt,
    status: r.status,
    errorMessage: r.error_message,
    attemptedAt: r.attempted_at,
    completedAt: r.completed_at,
  };
}
