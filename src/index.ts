import express, { Request, Response, NextFunction } from 'express';
import pinoHttp from 'pino-http';
import { config } from './config';
import { logger } from './utils/logger';
import routes from './routes';
import { closePool } from './db/pool';
import { redis, deliveryQueue } from './queue';

const app = express();

// Capture raw body for HMAC verification BEFORE express.json() parses it
app.use(
  express.json({
    verify: (req: Request, _res, buf) => {
      req.rawBody = Buffer.from(buf);
    },
  }),
);

app.use(pinoHttp({ logger }));

app.use('/', routes);

// Global error handler
app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  logger.error({ err }, 'unhandled error');
  res.status(500).json({ error: 'internal error' });
});

const server = app.listen(config.port, () => {
  logger.info({ port: config.port, env: config.nodeEnv }, 'server started');
});

async function shutdown(signal: string): Promise<void> {
  logger.info({ signal }, 'shutting down');
  server.close();
  await deliveryQueue.close();
  await redis.quit();
  await closePool();
  process.exit(0);
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
