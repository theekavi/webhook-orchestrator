import { logger } from './utils/logger';
import { startDeliveryWorker } from './queue/processors/deliveryProcessor';
import { redis, deliveryQueue } from './queue';
import { closePool } from './db/pool';

logger.info('starting delivery worker process');
const worker = startDeliveryWorker();

async function shutdown(signal: string): Promise<void> {
  logger.info({ signal }, 'worker shutting down');
  await worker.close();
  await deliveryQueue.close();
  await redis.quit();
  await closePool();
  process.exit(0);
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
