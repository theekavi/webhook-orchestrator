import type { Request, Response, NextFunction } from 'express';
import { config } from '../config';
import { computeSignature, verifySignature, isWithinReplayWindow } from '../utils/hmac';
import { logger } from '../utils/logger';

declare global {
  namespace Express {
    interface Request {
      rawBody?: Buffer;
      webhookSource?: string;
    }
  }
}

/**
 * Verify HMAC signature on incoming webhook.
 * - Source comes from URL param (:source)
 * - Secret looked up by source
 * - Signature in X-Webhook-Signature header
 * - Timestamp in X-Webhook-Timestamp header (replay protection)
 */
export function verifyWebhook(req: Request, res: Response, next: NextFunction): void {
  const source = req.params.source?.toLowerCase();
  if (!source) {
    res.status(400).json({ error: 'missing source' });
    return;
  }

  const secret = config.webhookSecrets[source];
  if (!secret) {
    logger.warn({ source }, 'webhook received for unknown source');
    res.status(404).json({ error: 'unknown source' });
    return;
  }

  const signature = req.header('x-webhook-signature');
  const timestampHeader = req.header('x-webhook-timestamp');

  if (!signature || !timestampHeader) {
    res.status(401).json({ error: 'missing signature or timestamp header' });
    return;
  }

  const timestamp = Number(timestampHeader);
  if (!Number.isFinite(timestamp)) {
    res.status(401).json({ error: 'invalid timestamp' });
    return;
  }

  if (!isWithinReplayWindow(timestamp, config.webhookReplayWindowSeconds)) {
    logger.warn({ source, timestamp }, 'webhook timestamp outside replay window');
    res.status(401).json({ error: 'timestamp outside replay window' });
    return;
  }

  if (!req.rawBody) {
    res.status(500).json({ error: 'raw body not captured' });
    return;
  }

  // Sign over: timestamp + "." + body  (Stripe-style)
  const signedPayload = `${timestampHeader}.${req.rawBody.toString('utf8')}`;
  const expected = computeSignature(secret, signedPayload);

  if (!verifySignature(expected, signature)) {
    logger.warn({ source }, 'invalid webhook signature');
    res.status(401).json({ error: 'invalid signature' });
    return;
  }

  req.webhookSource = source;
  next();
}
