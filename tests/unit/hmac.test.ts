import { describe, it, expect } from 'vitest';
import { computeSignature, verifySignature, isWithinReplayWindow } from '../../src/utils/hmac';

describe('hmac utilities', () => {
  describe('computeSignature', () => {
    it('produces a deterministic SHA-256 hex digest', () => {
      const sig = computeSignature('secret', 'hello');
      expect(sig).toMatch(/^[a-f0-9]{64}$/);
      expect(sig).toBe(computeSignature('secret', 'hello'));
    });

    it('produces different signatures for different secrets', () => {
      const a = computeSignature('secret-a', 'payload');
      const b = computeSignature('secret-b', 'payload');
      expect(a).not.toBe(b);
    });

    it('produces different signatures for different payloads', () => {
      const a = computeSignature('secret', 'payload-a');
      const b = computeSignature('secret', 'payload-b');
      expect(a).not.toBe(b);
    });
  });

  describe('verifySignature', () => {
    it('returns true for matching signatures', () => {
      const sig = computeSignature('secret', 'payload');
      expect(verifySignature(sig, sig)).toBe(true);
    });

    it('returns false for mismatched signatures', () => {
      const a = computeSignature('secret', 'payload-a');
      const b = computeSignature('secret', 'payload-b');
      expect(verifySignature(a, b)).toBe(false);
    });

    it('returns false for signatures of different lengths', () => {
      expect(verifySignature('abc', 'abcdef')).toBe(false);
    });

    it('returns false for invalid hex without throwing', () => {
      expect(verifySignature('not-hex-zz', 'also-bad-zz')).toBe(false);
    });
  });

  describe('isWithinReplayWindow', () => {
    it('accepts current timestamps', () => {
      const now = Math.floor(Date.now() / 1000);
      expect(isWithinReplayWindow(now, 300)).toBe(true);
    });

    it('rejects timestamps outside the window', () => {
      const old = Math.floor(Date.now() / 1000) - 1000;
      expect(isWithinReplayWindow(old, 300)).toBe(false);
    });

    it('accepts timestamps just inside the window', () => {
      const justInside = Math.floor(Date.now() / 1000) - 299;
      expect(isWithinReplayWindow(justInside, 300)).toBe(true);
    });

    it('rejects future timestamps outside the window', () => {
      const future = Math.floor(Date.now() / 1000) + 1000;
      expect(isWithinReplayWindow(future, 300)).toBe(false);
    });
  });
});
