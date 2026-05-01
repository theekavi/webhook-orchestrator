import { Queue, Worker, QueueEvents } from 'bullmq';
import IORedis from 'ioredis';
import { config } from '../config';
import { logger } from '../utils/logger';
import type { ProcessJobData } from '../types';

export const QUEUE_NAME = 'webhook-deliveries';

export const redis = new IORedis(config.redisUrl, {
  maxRetriesPerRequest: null,
});

redis.on('error', (err) => logger.error({ err }, 'redis error'));

export const deliveryQueue = new Queue<ProcessJobData>(QUEUE_NAME, {
  connection: redis,
  defaultJobOptions: {
    attempts: config.queueMaxAttempts,
    backoff: {
      type: 'exponential',
      delay: config.queueBackoffMs,
    },
    removeOnComplete: { count: 1000 },
    removeOnFail: false, // keep failed jobs for inspection
  },
});

export const queueEvents = new QueueEvents(QUEUE_NAME, { connection: redis });

queueEvents.on('completed', ({ jobId }) => {
  logger.debug({ jobId }, 'job completed');
});

queueEvents.on('failed', ({ jobId, failedReason }) => {
  logger.warn({ jobId, failedReason }, 'job failed');
});

export type DeliveryWorker = Worker<ProcessJobData>;
