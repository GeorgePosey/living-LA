import { afterEach, describe, expect, it, vi } from 'vitest';
import { Decks, loadDecks } from '../web/src/live/decks.ts';

// One bridge that runs north for 400 m and rises from 5 m to 45 m and back, 12 m wide; a road passes under its middle, going east.
const bridge = [6, 0, 0, 50, 0, 200, 450, 0, 400, 50];
describe('what drives over a bridge', () => {
  const d = new Decks([bridge]);
  it('is drawn on the deck, whichever way it goes', () => { for (const h of [0, 180, 10, 350]) expect(d.at(2, -100, h)).toBeCloseTo(25, 1); expect(d.at(0, -200, 0)).toBeCloseTo(45, 1); expect(d.at(0, -350, 180)).toBeCloseTo(15, 1); });
  it('stays on the ground when it passes under', () => { for (const h of [90, 270, 60, 125]) expect(d.at(0, -200, h)).toBeNull(); });
  it('stays on the ground beside the bridge and past its ends', () => { expect(d.at(30, -200, 0)).toBeNull(); expect(d.at(0, 40, 0)).toBeNull(); expect(d.at(0, -440, 0)).toBeNull(); expect(d.at(9000, 9000, 0)).toBeNull(); });
  it('takes the nearer of two decks side by side', () => { const two = new Decks([bridge, [6, 20, 0, 100, 20, 400, 100]]); expect(two.at(19, -200, 0)).toBeCloseTo(10, 1); expect(two.at(1, -200, 0)).toBeCloseTo(45, 1); });
});
describe('the line that marks a closure', () => {
  // a bridge that runs east for 1,000 m and bows 40 m to the north on its way, 40 m up, closed to traffic
  const closed = [-8, 0, 0, 400, 500, 40, 400, 1000, 0, 400], d = new Decks([closed]);
  it('follows the deck, though only its two ends are known', () => { const q = d.along(0, 0, 1000, 0); expect(q.length).toBeGreaterThan(30); expect(q.every((o) => o.y === 40)).toBe(true); expect(Math.min(...q.map((o) => o.z))).toBeLessThan(-38); });
  it('runs on the ground before the deck and after it', () => { const q = d.along(-400, 0, 1400, 0); expect(q[0]).toEqual({ x: -400, z: 0, y: null }); expect(q[q.length - 1].y).toBeNull(); expect(q.filter((o) => o.y === 40).length).toBeGreaterThan(30); });
  it('stays on a deck that bows far out, and meets the ground where the deck ends', () => {
    const arc = Array.from({ length: 21 }, (_, i) => [i * 100, Math.round(260 * Math.sin((i / 20) * Math.PI)), 300]), q = new Decks([[-8, ...arc.flat()]]).along(0, 0, 2400, 0);
    expect(Math.min(...q.map((o) => o.z))).toBeLessThan(-240); const up = q.map((o) => o.y !== null), last = up.lastIndexOf(true); expect(up.slice(0, last + 1).every(Boolean)).toBe(true); expect(q[last].x).toBeGreaterThan(1900); expect(q[q.length - 1]).toEqual({ x: 2400, z: 0, y: null });
    for (let i = 1; i < q.length; i++) expect(Math.hypot(q[i].x - q[i - 1].x, q[i].z - q[i - 1].z)).toBeLessThan(60);
  });
  it('is not lifted onto a bridge that it passes under', () => { expect(d.along(500, -300, 500, 300).every((o) => o.y === null)).toBe(true); });
  it('keeps to the half that is driven its way', () => { const two = new Decks([[6, 0, 0, 100, 1000, 0, 100], [6, 1000, 14, 200, 0, 14, 200]]); expect(two.along(0, -7, 1000, -7).every((o) => o.y === 10)).toBe(true); expect(two.along(1000, -7, 0, -7).every((o) => o.y === 20)).toBe(true); expect(two.along(0, -45, 1000, -45).every((o) => o.y === 10)).toBe(true); expect(two.along(1000, 30, 0, 30).every((o) => o.y === 20)).toBe(true); expect(two.along(0, -60, 1000, -60).every((o) => o.y === 10)).toBe(true); });
  it('lifts nothing that drives: a closed deck carries no traffic', () => { expect(d.at(500, -40, 90)).toBeNull(); });
  it('is a point where both ends are the same', () => { expect(d.along(3000, 0, 3000, 0).every((o) => o.y === null)).toBe(true); });
});
describe('a city without decks', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('has none, and nothing fails', async () => { vi.stubGlobal('fetch', async () => new Response('', { status: 404 })); expect(await loadDecks('x')).toBeNull(); vi.stubGlobal('fetch', async () => { throw new Error('offline'); }); expect(await loadDecks('x')).toBeNull(); });
});
