import { z } from 'zod';

const ConfigSchema = z.object({
  nodeEnv: z.enum(['development', 'test', 'production']).default('development'),
  port: z.coerce.number().int().positive().default(3000),
  logLevel: z.string().default('info'),

  databaseUrl: z.string().url(),
  redisUrl: z.string().url(),

  webhookSecrets: z.record(z.string(), z.string()),
  webhookReplayWindowSeconds: z.coerce.number().int().positive().default(300),

  queueMaxAttempts: z.coerce.number().int().positive().default(5),
  queueBackoffMs: z.coerce.number().int().positive().default(2000),

  downstreams: z.object({
    accounting: z.string().url(),
    crm: z.string().url(),
    warehouse: z.string().url(),
  }),
});

export type Config = z.infer<typeof ConfigSchema>;

function parseWebhookSecrets(): Record<string, string> {
  const secrets: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    const match = key.match(/^WEBHOOK_SECRET_(.+)$/);
    if (match && value) {
      secrets[match[1].toLowerCase()] = value;
    }
  }
  return secrets;
}

export const config: Config = ConfigSchema.parse({
  nodeEnv: process.env.NODE_ENV,
  port: process.env.PORT,
  logLevel: process.env.LOG_LEVEL,
  databaseUrl: process.env.DATABASE_URL,
  redisUrl: process.env.REDIS_URL,
  webhookSecrets: parseWebhookSecrets(),
  webhookReplayWindowSeconds: process.env.WEBHOOK_REPLAY_WINDOW_SECONDS,
  queueMaxAttempts: process.env.QUEUE_MAX_ATTEMPTS,
  queueBackoffMs: process.env.QUEUE_BACKOFF_MS,
  downstreams: {
    accounting: process.env.DOWNSTREAM_ACCOUNTING_URL ?? 'http://localhost:4001/orders',
    crm: process.env.DOWNSTREAM_CRM_URL ?? 'http://localhost:4002/contacts',
    warehouse: process.env.DOWNSTREAM_WAREHOUSE_URL ?? 'http://localhost:4003/fulfillment',
  },
});
