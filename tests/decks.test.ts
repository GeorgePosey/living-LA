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
describe('a city without decks', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('has none, and nothing fails', async () => { vi.stubGlobal('fetch', async () => new Response('', { status: 404 })); expect(await loadDecks('x')).toBeNull(); vi.stubGlobal('fetch', async () => { throw new Error('offline'); }); expect(await loadDecks('x')).toBeNull(); });
});
