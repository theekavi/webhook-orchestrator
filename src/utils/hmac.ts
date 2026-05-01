import { createHmac, timingSafeEqual } from 'crypto';

/**
 * Compute HMAC-SHA256 of a payload using a shared secret.
 */
export function computeSignature(secret: string, payload: string | Buffer): string {
  return createHmac('sha256', secret).update(payload).digest('hex');
}

/**
 * Compare two signatures in constant time to prevent timing attacks.
 * Returns false if lengths differ (without leaking which one was wrong).
 */
export function verifySignature(expected: string, provided: string): boolean {
  if (expected.length !== provided.length) {
    return false;
  }
  try {
    return timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(provided, 'hex'));
  } catch {
    return false;
  }
}

/**
 * Check whether a given Unix timestamp falls within the allowed replay window.
 */
export function isWithinReplayWindow(timestamp: number, windowSeconds: number): boolean {
  const now = Math.floor(Date.now() / 1000);
  const diff = Math.abs(now - timestamp);
  return diff <= windowSeconds;
}
