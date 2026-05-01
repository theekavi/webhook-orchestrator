import { Router } from 'express';
import { z } from 'zod';
import { verifyWebhook } from '../middleware/verifyWebhook';
import {
  persistEvent,
  getEvent,
  listRecentEvents,
  listDeliveriesForEvent,
} from '../services/eventRepository';
import { deliveryQueue } from '../queue';
import { logger } from '../utils/logger';

const router = Router();

const WebhookPayloadSchema = z.object({
  id: z.string().min(1),
}).passthrough();

/**
 * POST /webhooks/:source
 * HMAC-verified ingestion. Persists event, then fans out to downstreams via queue.
 */
router.post('/webhooks/:source', verifyWebhook, async (req, res) => {
  try {
    const parsed = WebhookPayloadSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'payload missing required field: id' });
      return;
    }

    const { event, isDuplicate } = await persistEvent({
      source: req.webhookSource!,
      externalId: parsed.data.id,
      payload: req.body,
      signature: req.header('x-webhook-signature') ?? '',
    });

    if (isDuplicate) {
      logger.info({ eventId: event.id }, 'duplicate webhook, returning existing event');
      res.status(200).json({ event_id: event.id, status: 'duplicate' });
      return;
    }

    // Fan out to all downstreams
    const downstreams: Array<'accounting' | 'crm' | 'warehouse'> = [
      'accounting',
      'crm',
      'warehouse',
    ];
    await Promise.all(
      downstreams.map((downstream) =>
        deliveryQueue.add(`deliver-${downstream}`, { eventId: event.id, downstream }),
      ),
    );

    logger.info({ eventId: event.id, source: event.source }, 'webhook accepted');
    res.status(202).json({ event_id: event.id, status: 'accepted' });
  } catch (err) {
    logger.error({ err }, 'failed to process webhook');
    res.status(500).json({ error: 'internal error' });
  }
});

/**
 * GET /events
 * List recent events (operator UI / debugging).
 */
router.get('/events', async (_req, res) => {
  const events = await listRecentEvents(50);
  res.json({ events });
});

/**
 * GET /events/:id
 * Detail view with all delivery attempts.
 */
router.get('/events/:id', async (req, res) => {
  const event = await getEvent(req.params.id);
  if (!event) {
    res.status(404).json({ error: 'event not found' });
    return;
  }
  const deliveries = await listDeliveriesForEvent(event.id);
  res.json({ event, deliveries });
});

/**
 * POST /events/:id/replay
 * Re-enqueue the event for delivery (used to retry from DLQ after fixing root cause).
 */
router.post('/events/:id/replay', async (req, res) => {
  const event = await getEvent(req.params.id);
  if (!event) {
    res.status(404).json({ error: 'event not found' });
    return;
  }

  const downstreams: Array<'accounting' | 'crm' | 'warehouse'> = [
    'accounting',
    'crm',
    'warehouse',
  ];
  await Promise.all(
    downstreams.map((downstream) =>
      deliveryQueue.add(`replay-${downstream}`, { eventId: event.id, downstream }),
    ),
  );

  logger.info({ eventId: event.id }, 'event replayed');
  res.json({ event_id: event.id, status: 'replayed' });
});

router.get('/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

export default router;
