import { describe, expect, it } from 'vitest';
import { settle } from '../web/src/ui/sheet.ts';

describe('the Analysis panel of a phone, let go', () => {
  const low = 212, tall = 572;
  it('rests at the nearer of its two heights', () => { expect(settle(230, low, tall, 0)).toBe('low'); expect(settle(380, low, tall, 0)).toBe('low'); expect(settle(410, low, tall, 0)).toBe('tall'); });
  it('follows a quick pull, however short', () => { expect(settle(240, low, tall, 1)).toBe('tall'); expect(settle(540, low, tall, -1)).toBe('low'); });
  it('goes away when it is pushed down from where it opens, not from the top at once', () => { expect(settle(100, low, tall, 0)).toBe('away'); expect(settle(190, low, tall, -1)).toBe('away'); expect(settle(300, low, tall, -1)).toBe('low'); expect(settle(170, low, tall, -1, true)).toBe('low'); expect(settle(60, low, tall, 0, true)).toBe('low'); });
});
