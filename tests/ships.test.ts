import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Entity } from '../shared/model.ts';
import type { Fix, Ship, Ships } from '../shared/ships.ts';
import { between, runAt, shipsAt } from '../server/src/adapters/sea/simulated.ts';
import { loadAdapters, loadRegistry, ROOT } from '../server/src/core/load.ts';

describe('a ship between two positions', () => {
  const q: Fix[] = [[0, 3370000, -11820000, 100, 90, 0], [600, 3370000, -11810000, 100, 90, 0], [1200, 3370000, -11810000, 0, 180, 5]];
  it('is on the line between them, with the bow where it goes and the speed it takes', () => { const p = between(q, 300); expect(p.lat).toBeCloseTo(33.7, 5); expect(p.lon).toBeCloseTo(-118.15, 5); expect(p.heading).toBeCloseTo(90, 0); expect(p.speed).toBeCloseTo(15.4, 0); });
  it('lies still at its berth with the heading it sent', () => { const p = between(q, 1190); expect(p.speed).toBe(0); expect(p.heading).toBeGreaterThan(170); expect(p.nav).toBe(5); });
  it('backs into its berth without turning round', () => { const p = between([[0, 3370000, -11810000, 20, 90, 0], [100, 3370000, -11810100, 20, 92, 0]], 50); expect(p.heading).toBeCloseTo(91, 0); expect(p.course).toBe(270); });
  it('is not there before, after, or between its runs, and goes on into the next round', () => {
    const s: Ship = { k: 'tug', y: 'Tug', r: [q, q.map((x) => [x[0] + 9000, ...x.slice(1)] as Fix)] };
    expect([0, 1200, 1201, 8999, 9000].map((t) => runAt(s, t, 10000)?.join(' ') ?? null)).toEqual(['0 0', '0 1200', null, null, '1 9000']);
    const late: Ship = { k: 'tug', y: 'Tug', r: [q.map((x) => [x[0] + 9500, ...x.slice(1)] as Fix)] }; expect([9400, 9600, 100, 800].map((t) => runAt(late, t, 10000)?.join(' ') ?? null)).toEqual([null, '0 9600', '0 10100', null]);
  });
  it('says on which day the trip was made, and nothing when it stays where it is', () => {
    const start = Date.UTC(2026, 8, 24), d: Ships = { source: '', start, days: 7, loop: 10000, ships: [{ k: 'tug', y: 'Tug', r: [q], g: [[[0, 86400], [600, 3 * 86400]]] }, { k: 'tug', y: 'Tug', r: [q], g: [[]] }] };
    expect([100, 700].map((s) => shipsAt(d, 10000e3 * 7 + s * 1000, 's').map((e) => e.props.trip))).toEqual([[start + 86400e3, undefined], [start + 3 * 86400e3, undefined]]);
  });
});

/** do two hulls overlap? As the page draws them, a container ship 15 m wide for every 100 m of length */
function overlap(a: Entity, b: Entity, mx: number): boolean {
  const box = (e: Entity) => { const h = ((e.heading ?? 0) * Math.PI) / 180; return { x: e.lon * mx, n: e.lat * 110923, s: Math.sin(h), c: Math.cos(h), l: Number(e.props.length) / 2, w: Number(e.props.length) * 0.075 }; }, A = box(a), B = box(b), dx = B.x - A.x, dn = B.n - A.n;
  if (Math.hypot(dx, dn) > A.l + B.l + 60) return false;
  return ([[A.s, A.c], [A.c, -A.s], [B.s, B.c], [B.c, -B.s]] as const).every(([x, n]) => { const r = (q: typeof A) => q.l * Math.abs(q.s * x + q.c * n) + q.w * Math.abs(q.c * x - q.s * n); return Math.abs(dx * x + dn * n) < r(A) + r(B); });
}

for (const city of readdirSync(join(ROOT, 'cities')).filter((c) => existsSync(join(ROOT, 'cities', c, 'ships.json')))) describe(`the simulated ships of ${city}`, () => {
  const d = JSON.parse(readFileSync(join(ROOT, 'cities', city, 'ships.json'), 'utf8')) as Ships, c = JSON.parse(readFileSync(join(ROOT, 'cities', city, 'city.json'), 'utf8')), L = d.loop!, MX = 111320 * Math.cos((c.center.lat * Math.PI) / 180);
  const T0 = Math.floor(Date.UTC(2027, 0, 1) / 1000 / L) * L * 1000, far = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => Math.hypot((a.lon - b.lon) * MX, (a.lat - b.lat) * 110923), large = (e: Entity) => Number(e.props.length) >= 100 && e.props.class !== 'tug';
  it('stay on the water the city names', () => { const [s, w, n, e] = c.sea; for (const x of d.ships) for (const q of x.r) { expect(q[0][0]).toBeGreaterThanOrEqual(0); expect(q[0][0]).toBeLessThan(L); for (const f of q) expect(f[1] / 1e5 >= s - 1e-3 && f[1] / 1e5 <= n + 1e-3 && f[2] / 1e5 >= w - 1e-3 && f[2] / 1e5 <= e + 1e-3).toBe(true); } });
  it('never go faster than their kind can', () => { let top = 0, slow = 0; for (const x of d.ships) for (const q of x.r) for (let i = 1; i < q.length; i++) { expect(q[i][0]).toBeGreaterThan(q[i - 1][0]); const v = between(q, (q[i][0] + q[i - 1][0]) / 2).speed; if (v > top) top = v; if ((x.l ?? 0) >= 100 && v > slow) slow = v; } expect(top).toBeLessThan(31); expect(slow).toBeLessThan(14); });
  it('name no small boat but a working one, and hold no number that could', () => { for (const x of d.ships) { expect(Object.keys(x).every((k) => 'nkylbdrg'.includes(k))).toBe(true); if (!((x.l ?? 0) >= 24) && !/^(Tug|Towing vessel|Pilot boat|Law enforcement vessel|Search and rescue vessel|Dredger)$/.test(x.y)) expect(x.n).toBeUndefined(); } });
  it('do not jump, not even when the loop starts over', () => {
    let was = new Map(shipsAt(d, T0 + (L - 60) * 1000, 's').map((e) => [e.id, e])); const jumps: string[] = [];
    for (let t = L - 45; t < L + 90; t += 15) { const now = new Map(shipsAt(d, T0 + t * 1000, 's').map((e) => [e.id, e])); for (const [id, e] of now) { const o = was.get(id); if (o && far(o, e) > 31 * 15 + 3) jumps.push(`${e.label} ${far(o, e).toFixed(0)} m`); } for (const [id, o] of was) if (large(o) && !now.has(id) && o.speed! < 1) jumps.push(`${o.label} is gone`); was = now; }
    expect(jumps).toEqual([]);
  });
  it('keep clear of each other: no two large ones touch, at any time', () => {
    const hit = new Set<string>(); let most = 0, sum = 0, n = 0, still = 0;
    for (let t = 0; t < L; t += 20) { const l = shipsAt(d, T0 + t * 1000, 's').filter(large); for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) if (overlap(l[i], l[j], MX)) hit.add(`${l[i].label} and ${l[j].label}`); const go = l.filter((e) => e.speed! > 1).length; most = Math.max(most, go); sum += go; n++; if (!go) still++; }
    expect([...hit]).toEqual([]); expect(sum / n).toBeGreaterThan(4); expect(still).toBe(0);
  });
  it('let no smaller boat sail through a large one', () => {
    const hit = new Set<string>();
    for (let t = 0; t < L; t += 10) { const l = shipsAt(d, T0 + t * 1000, 's'), big = l.filter(large).map((e) => { const h = ((e.heading ?? 0) * Math.PI) / 180; return { e, s: Math.sin(h), c: Math.cos(h), l: Number(e.props.length) / 2, w: Number(e.props.length) * 0.065 }; }); for (const b of l) if (!large(b) && b.speed! > 1) for (const a of big) { const dx = (b.lon - a.e.lon) * MX, dn = (b.lat - a.e.lat) * 110923; if (Math.abs(dx * a.s + dn * a.c) < a.l && Math.abs(dx * a.c - dn * a.s) < a.w) hit.add(`${b.label} through ${a.e.label}`); } }
    expect([...hit]).toEqual([]);
  });
  it('say no ship on its way is moored or at anchor', () => { for (let t = 0; t < L; t += 300) for (const e of shipsAt(d, T0 + t * 1000, 's')) if (e.speed! > 1) expect(String(e.props.status)).not.toMatch(/Moored|At anchor|Aground/); });
  it('let a large ship come and go at sea, never inside the harbor', () => {
    for (const x of d.ships) if ((x.l ?? 0) >= 100 && x.r[0].length > 2) for (const f of [x.r[0][0], x.r.at(-1)!.at(-1)!]) expect(f[1] / 1e5 < 33.71 || f[2] / 1e5 < -118.3, `${x.n} at ${f}`).toBe(true);
  });
  it('fill the water at every hour, and none is passed off as live', () => { for (let h = 0; h < 48; h++) { const t = T0 + h * 3600e3, l = shipsAt(d, t, 's'); expect(l.length).toBeGreaterThan(200); expect(new Set(l.map((e) => e.id)).size).toBe(l.length); expect(l.every((e) => e.basis === 'simulated' && e.expires! > t)).toBe(true); } });
  it('are the city\'s only ships, and the site says they are simulated', async () => {
    if (process.env.CITY !== city) return; const on = (await loadAdapters()).map((a) => a.id), reg = loadRegistry().map((r) => r.id);
    for (const l of [on, reg]) { expect(l).toContain('ships-simulated'); for (const x of ['openwaters', 'aishub', 'aisstream']) expect(l).not.toContain(x); }
    for (const t of [c.text.welcome[0], c.text.moving]) expect(t).toMatch(/[Ss]hip movements are simulated/); expect(JSON.stringify(c.text.credits)).toContain('Marine Cadastre');
    const day = (t: number) => new Date(t).toLocaleDateString('en-US', { timeZone: c.tz, month: 'long', year: 'numeric' }); expect(JSON.stringify(c.text.credits)).toContain(`Ships of ${day(d.start + 864e5)}`); for (const t of c.text.welcome) expect(t).not.toMatch(/September/);
  });
});
