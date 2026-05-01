import { Worker, Job } from 'bullmq';
import { config } from '../../config';
import { logger } from '../../utils/logger';
import { redis, QUEUE_NAME } from '../index';
import {
  getEvent,
  recordDeliveryAttempt,
  updateEventStatus,
  listDeliveriesForEvent,
} from '../../services/eventRepository';
import type { ProcessJobData } from '../../types';

const DOWNSTREAM_URLS: Record<string, string> = {
  accounting: config.downstreams.accounting,
  crm: config.downstreams.crm,
  warehouse: config.downstreams.warehouse,
};

/**
 * Process a single delivery to one downstream.
 * Throws on failure to trigger BullMQ's retry/backoff.
 * On final failure (max attempts), records as dead_letter.
 */
async function processDelivery(job: Job<ProcessJobData>): Promise<void> {
  const { eventId, downstream } = job.data;
  const attempt = job.attemptsMade + 1;
  const url = DOWNSTREAM_URLS[downstream];

  if (!url) {
    throw new Error(`unknown downstream: ${downstream}`);
  }

  const event = await getEvent(eventId);
  if (!event) {
    logger.error({ eventId }, 'event not found for delivery');
    return;
  }

  logger.info({ eventId, downstream, attempt }, 'delivering to downstream');

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Event-Id': eventId,
        'X-Source': event.source,
      },
      body: JSON.stringify(event.payload),
      signal: AbortSignal.timeout(10_000),
    });

    if (!response.ok) {
      const body = await response.text().catch(() => '<unreadable>');
      throw new Error(`downstream returned ${response.status}: ${body.slice(0, 200)}`);
    }

    await recordDeliveryAttempt({
      eventId,
      downstream,
      attempt,
      status: 'success',
    });

    await maybeMarkEventCompleted(eventId);
    logger.info({ eventId, downstream, attempt }, 'delivery succeeded');
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    const isFinalAttempt = attempt >= config.queueMaxAttempts;

    await recordDeliveryAttempt({
      eventId,
      downstream,
      attempt,
      status: isFinalAttempt ? 'dead_letter' : 'failed',
      errorMessage,
    });

    if (isFinalAttempt) {
      logger.error({ eventId, downstream, attempt, errorMessage }, 'delivery dead-lettered');
      await maybeMarkEventCompleted(eventId);
    } else {
      logger.warn({ eventId, downstream, attempt, errorMessage }, 'delivery failed, will retry');
    }

    throw err; // re-throw so BullMQ schedules a retry (or marks as failed on final attempt)
  }
}

/**
 * If all downstreams have reached terminal states (success or dead_letter),
 * mark the event as completed.
 */
async function maybeMarkEventCompleted(eventId: string): Promise<void> {
  const expectedDownstreams = Object.keys(DOWNSTREAM_URLS).length;
  const deliveries = await listDeliveriesForEvent(eventId);

  // Pick the latest attempt per downstream
  const latestByDownstream = new Map<string, (typeof deliveries)[number]>();
  for (const d of deliveries) {
    const existing = latestByDownstream.get(d.downstream);
    if (!existing || d.attempt > existing.attempt) {
      latestByDownstream.set(d.downstream, d);
    }
  }

  if (latestByDownstream.size < expectedDownstreams) return;

  const allTerminal = Array.from(latestByDownstream.values()).every(
    (d) => d.status === 'success' || d.status === 'dead_letter',
  );

  if (allTerminal) {
    const anyFailed = Array.from(latestByDownstream.values()).some(
      (d) => d.status === 'dead_letter',
    );
    await updateEventStatus(eventId, anyFailed ? 'failed' : 'completed');
  }
}

export function startDeliveryWorker(): Worker<ProcessJobData> {
  const worker = new Worker<ProcessJobData>(QUEUE_NAME, processDelivery, {
    connection: redis,
    concurrency: 10,
  });

  worker.on('error', (err) => logger.error({ err }, 'worker error'));
  worker.on('ready', () => logger.info('delivery worker ready'));

  return worker;
}
