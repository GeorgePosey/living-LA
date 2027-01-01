import { afterEach, describe, expect, it, vi } from 'vitest';
import { U } from '../web/src/engine/env.ts';
import { LEVELS } from '../shared/shaking.ts';
import { toX, toZ } from '../shared/geo.ts';
import { CENTER } from '../shared/model.ts';

// Earthquakes laid over the map: one at a time, each place with its own shaking.
const W = Math.round(CENTER.lon * 10) / 10 - 0.2, N = Math.round(CENTER.lat * 10) / 10 + 0.2, Q = (id: string, past?: 1) => ({ id, m: 5, t: 0, lat: CENTER.lat, lon: CENTER.lon, deep: 8, top: 6, by: [], v: 'v1', url: '', past });
const META = { of: '2026-12-31', since: '2021-12-28', least: 4, km: 161, here: 3, grid: { w: W, n: N, d: 0.1, nx: 5, ny: 4 }, quakes: [Q('old', 1), Q('a'), Q('b')] };
/** 1 in the northwest corner, a tenth more for each step east and a whole more for each step south */
const GRID = Int16Array.from({ length: 20 }, (_, i) => 100 + (i % 5) * 10 + Math.floor(i / 5) * 100);
async function make(has = true, decode = async () => ({ s: { m: GRID } })) {
  vi.stubGlobal('fetch', async () => (has ? { ok: true, json: async () => META } : { ok: false })); vi.stubGlobal('matchMedia', () => ({ matches: false }));
  const en = { onFrame: [] as ((dt: number) => void)[], city: { decode } }, { Quakes } = await import('../web/src/live/quakes.ts'), q = new Quakes(en as any), any = await q.load(); return { q, any, frame: (dt = 0.05, n = 1) => { while (n--) en.onFrame.forEach((f) => f(dt)); } };
}

describe('earthquakes laid over the map', () => {
  afterEach(() => { vi.unstubAllGlobals(); U.uQkOn.value = 0; });

  it('keeps the recent ones apart from the old, and has none where a city has none', async () => {
    const { q, any } = await make(); expect(any).toBe(true); expect(q.recent.map((x) => x.id)).toEqual(['a', 'b']); expect(q.past.map((x) => x.id)).toEqual(['old']);
    const none = await make(false); expect(none.any).toBe(false); expect(none.q.recent).toEqual([]);
  });

  it('knows the shaking of a place, whichever way the grid runs', async () => {
    const { q } = await make(); expect(q.felt(0, 0)).toBeNull(); await q.show(q.recent[0]); const at = (lon: number, lat: number) => q.felt(toX(lon), toZ(lat))!;
    expect(at(W, N)).toBeCloseTo(1, 1); expect(at(W + 0.4, N)).toBeCloseTo(1.4, 1); expect(at(W, N - 0.3)).toBeCloseTo(4, 1); expect(at(W + 0.15, N - 0.15)).toBeCloseTo(2.65, 1); expect(at(W - 3, N + 3)).toBeCloseTo(1, 1);
  });

  it('spreads from where it began, and is gone when it is put away', async () => {
    const { q, frame } = await make(); await q.show(q.recent[0]); expect(U.uQkAt.value.z).toBe(0); frame(0.05, 20); expect(U.uQkAt.value.z).toBeGreaterThan(15000); expect(U.uQkOn.value).toBeGreaterThan(0.9);
    await q.show(null); expect(q.felt(0, 0)).toBeNull(); frame(0.05, 60); expect(U.uQkOn.value).toBe(0);
  });

  it('shows the last one asked for, however late the others come', async () => {
    const wait: ((v: any) => void)[] = [], { q } = await make(true, () => new Promise((ok) => wait.push(ok))); const a = q.show(q.recent[0]), b = q.show(q.recent[1]); wait[1]({ s: { m: GRID } }); await b; wait[0]({ s: { m: new Int16Array(20) } }); await a;
    expect(q.current?.id).toBe('b'); expect(q.felt(toX(W), toZ(N))).toBeCloseTo(1, 1);
  });

  it('lets go of one that cannot be loaded', async () => { const { q } = await make(true, async () => { throw new Error('gone'); }); await q.show(q.recent[0]); expect(q.current).toBeNull(); });

  it('has a word and a color for each whole number of the scale', () => { expect(LEVELS).toHaveLength(10); for (const l of LEVELS) expect(l.css).toMatch(/^#[0-9a-f]{6}$/); });
  it('gives levels with one name one color, and others each their own, so that the legend has every color of the map', () => { for (const a of LEVELS) for (const b of LEVELS) expect(a.css === b.css).toBe(a.name === b.name); });
});
