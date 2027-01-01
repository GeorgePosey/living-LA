import { afterEach, describe, expect, it, vi } from 'vitest';
import { aheadAt, bandOf, DEEP, FALL, floodAt, HURT, rainDays, RARE, RISK, rainOf, rareAt, riskAt, riskGrid, yearsOf, SOAK, soakAt } from '../shared/flood.ts';
import { floodRiskUS, floodWarnings, riskDay } from '../server/src/adapters/env/_warnings.ts';
import { rainSteps, rainToCome, wettest } from '../server/src/adapters/env/_weathermap.ts';
import { CENTER } from '../shared/model.ts';
import * as THREE from 'three';

const Y = [2, 5, 10, 25, 50, 100, 200, 500, 1000], R = [600, 850, 1050, 1330, 1550, 1780, 2020, 2350, 2620], FL = [{ years: 19.5 }, { years: 99.5 }];

describe('how rare a day of rain is', () => {
  it('goes by the table of the place, and by the logarithm of the years between its entries', () => {
    expect(yearsOf(599, R, Y)).toBe(0); expect(yearsOf(600, R, Y)).toBeCloseTo(2, 6); expect(yearsOf(1780, R, Y)).toBeCloseTo(100, 6); expect(yearsOf(9999, R, Y)).toBe(1000);
    expect(yearsOf(1665, R, Y)).toBeCloseTo(Math.sqrt(50 * 100), 4); expect(yearsOf(NaN, R, Y)).toBe(0);
    for (const y of [2, 7, 19.5, 99.5, 640]) expect(yearsOf(rainOf(y, R, Y), R, Y)).toBeCloseTo(y, 6);
    // the second place of a longer list
    expect(yearsOf(1780, [...R.map((v) => v * 2), ...R], Y, 9)).toBeCloseTo(100, 6);
  });
  it('changes color exactly where one of the study floods begins', () => {
    expect(FL.map((f) => bandOf(f.years, RARE))).toEqual([4, 6]);
    for (const f of FL) { const k = bandOf(f.years, RARE), mm = rainOf(f.years, R, Y); expect(Math.floor(rareAt(mm + 0.01, R, Y))).toBe(k); expect(Math.floor(rareAt(mm - 0.01, R, Y))).toBe(k - 1); }
    let last = -1; for (let mm = 0; mm < 3000; mm += 5) { const v = rareAt(mm, R, Y); expect(v).toBeGreaterThanOrEqual(last); expect(v).toBeLessThan(7); last = v; }
  });
  it('shows a flood only where the rain is at least as rare', () => { expect([0, 1, 3.99, 4, 5.99, 6, 6.9].map((v) => floodAt(v, FL))).toEqual([-1, -1, -1, 0, 0, 1, 1]); });
  it('sorts depths and damage into the bands of the keys', () => {
    expect([0, 0.029, 0.03, 0.1, 0.3, 1, 5].map((v) => bandOf(v, DEEP))).toEqual([0, 0, 1, 2, 3, 4, 4]); expect([0, 1, 10, 11, 20, 21, 30, 31, 50, 51].map((v) => bandOf(v, HURT))).toEqual([0, 1, 1, 2, 2, 3, 3, 4, 5, 5]);
  });
});

describe('the rain ahead', () => {
  it('finds the wettest 24 hours, across midnight and over gaps', () => {
    const h = Array<number | null>(72).fill(0); h.fill(2, 20, 40); h[30] = null; expect(wettest(h)).toEqual({ mm: 38, at: 16 }); expect(wettest(Array(10).fill(1))).toEqual({ mm: 10, at: 0 }); expect(wettest([])).toEqual({ mm: 0, at: 0 });
  });
  // two places, six steps of six hours from 10 AM on 31 December in Los Angeles, in centimeters as the Weather Service sends them
  const xml = (one: string[], two: string[]) => { const at = (i: number) => new Date(Date.UTC(2026, 11, 31, 18 + 6 * i)).toISOString(), P = (k: number, v: string[]) => `<parameters applicable-location="point${k}"><precipitation type="liquid" units="centimeters" time-layout="k-p6h-n6-1"><name>Liquid Precipitation Amount</name>${v.map((q) => (q ? `<value>${q}</value>` : '<value xsi:nil="true"/>')).join('\n')}</precipitation></parameters>`; return `<data><time-layout time-coordinate="local" summarization="none"><layout-key>k-p6h-n6-1</layout-key>${one.map((_, i) => `<start-valid-time>${at(i)}</start-valid-time><end-valid-time>${at(i + 1)}</end-valid-time>`).join('')}</time-layout>${P(1, one)}${P(2, two)}</data>`; };
  const ONE = ['6.00', '1.20', '2.40', '0.00', '0.60', '3.00'], TWO = ['0.00', '0.00', '', '0.00', '0.00', '0.60'];
  it('reads the steps of the Weather Service, and says so when places or times are missing', () => {
    const r = rainSteps(xml(ONE, TWO), 2); expect(r.at.length).toBe(6); expect(r.at[0]).toEqual([Date.UTC(2026, 11, 31, 18), Date.UTC(2027, 0, 1, 0)]); expect(r.mm[0].map((v) => +v!.toFixed(3))).toEqual([60, 12, 24, 0, 6, 30]); expect(r.mm[1]).toEqual([0, 0, null, 0, 0, 6]);
    expect(() => rainSteps(xml(ONE, TWO), 3)).toThrow(/3 places, got 2/); expect(() => rainSteps('<html>busy</html>', 2)).toThrow(); expect(() => rainSteps(xml(ONE, ['1']), 2)).toThrow();
  });
  it('counts what is still to come, by day here, and the wettest 24 hours', () => {
    const now = Date.UTC(2026, 11, 31, 21, 20), f = rainToCome(rainSteps(xml(ONE, TWO), 2), now); // 1:20 PM, in the first step: the three hours from 1 PM are left of it
    expect(f.to).toBe(Date.UTC(2027, 0, 2, 6)); expect(f.days).toEqual([Date.UTC(2026, 11, 31, 21), Date.UTC(2027, 0, 1, 12)]); expect(f.mm.map((d) => d[0])).toEqual([30 + 12 + 24, 0 + 6 + 30]); const D = rainDays(f as any, now); expect(D.map((d) => [d.from, d.to])).toEqual([[f.days[0], f.days[1]], [f.days[1], f.to]]); expect(rainDays(f as any, f.days[1]).map((d) => d.to)).toEqual([f.to]); expect(f.peak[0]).toBe(30 + 12 + 24 + 3); expect(f.when[0]).toBe(Date.UTC(2026, 11, 31, 21)); expect(f.peak[1]).toBe(6); expect(f.steps[0]).toEqual([Date.UTC(2026, 11, 31, 21), Date.UTC(2027, 0, 1, 0), 15]); expect(f.steps.at(-1)).toEqual([Date.UTC(2027, 0, 2, 0), Date.UTC(2027, 0, 2, 6), 18]);
  });
  it('lies between the points of the forecast, and holds at the edge of the map', () => {
    const f = { w: -119, e: -118, s: 34, n: 35, nx: 2, ny: 2, peak: [0, 10, 20, 30] } as any; expect(aheadAt(f, -118.5, 34.5)).toBeCloseTo(15); expect(aheadAt(f, -118, 34)).toBeCloseTo(10); expect(aheadAt(f, -119, 35)).toBeCloseTo(20); expect(aheadAt(f, -100, 80)).toBeCloseTo(30);
  });
});

describe('warnings of the National Weather Service', () => {
  const now = Date.UTC(2026, 11, 31, 20), box = { west: -119, east: -117.6, south: 33.7, north: 34.8 }, area = { CAZ1: 'Beaches', CAZ2: 'Valleys', CAZ3: 'Foothills', CAZ4: 'Mountains', CAZ5: 'Desert' }, at = (h: number) => new Date(now + h * 3600e3).toISOString();
  const a = (p: object, geometry: object | null = null) => ({ properties: { status: 'Actual', messageType: 'Alert', event: 'Flood Watch', geocode: { UGC: ['CAZ1'] }, areaDesc: 'x', onset: at(-1), ends: at(9), ...p }, geometry }), get = (...f: object[]) => floodWarnings({ features: f }, area, box, now), sq = (x: number, y: number, r: number) => ({ type: 'Polygon', coordinates: [[[x - r, y - r], [x + r, y - r], [x + r, y + r], [x - r, y + r], [x - r, y - r]]] });
  it('takes those about floods for the areas of the map, and nothing that is over, a test or called off', () => {
    expect(get(a({})).map((w) => [w.event, w.where, w.rank])).toEqual([['Flood Watch', 'Beaches', 2]]);
    expect(get(a({ event: 'Wind Advisory' }), a({ geocode: { UGC: ['CAZ999'] } }), a({ ends: at(-0.1) }), a({ status: 'Test' }), a({ messageType: 'Cancel' }))).toEqual([]);
    // called off or replaced, though the message is marked as any other; one that is about to run out still holds
    const v = (...does: string[]) => ({ parameters: { VTEC: does.map((d) => `/O.${d}.KLOX.FA.A.0006.000000T0000Z-270102T1200Z/`) } }); expect(get(a(v('CAN')), a(v('UPG')), a(v('CAN', 'UPG')))).toEqual([]); for (const d of ['NEW', 'CON', 'EXT', 'EXA', 'EXP']) expect(get(a(v(d)))).toHaveLength(1); expect(get(a(v('CAN', 'CON')))).toHaveLength(1);
    // without an end: in force until told otherwise, and never until the message runs out
    const open = { ends: null, expires: at(-0.1), parameters: { VTEC: ['/O.NEW.KLOX.FL.W.0001.270101T0000Z-000000T0000Z/'] } }; expect(get(a(open))[0]).toMatchObject({ open: true }); expect(get(a(open))[0].end).toBeUndefined(); expect(get(a({ ends: null, expires: at(3) }))[0]).not.toHaveProperty('end'); expect(get(a({ ends: null, expires: at(-0.1) }))).toEqual([]);
    expect(floodWarnings({}, area, box, now)).toEqual([]); expect(floodWarnings(null, area, box, now)).toEqual([]);
    // one that only touches the edge of the map stays out; one that runs through a corner of it does not
    const ring = (...r: number[][]) => ({ type: 'Polygon', coordinates: [[...r, r[0]]] }), { west: w, east: e, north: n } = box, mid = (w + e) / 2; expect(get(a({}, ring([mid - .2, n - .006], [mid + .2, n - .006], [mid + .2, n + .3], [mid - .2, n + .3])))).toEqual([]);
    expect(get(a({}, ring([mid - .2, n - .05], [mid + .2, n - .05], [mid + .2, n + .3], [mid - .2, n + .3])))).toHaveLength(1); expect(get(a({}, ring([e - .2, n + .1], [e + .1, n - .2], [e + .1, n + .1])))).toHaveLength(1);
  });
  it('makes one line of the same thing for the same time, the gravest first', () => {
    expect(get(a({}), a({ geocode: { UGC: ['CAZ2', 'CAZ1'] } }), a({ event: 'Flash Flood Warning', geocode: { UGC: ['CAZ3'] } })).map((w) => `${w.event}: ${w.where}`)).toEqual(['Flash Flood Warning: Foothills', 'Flood Watch: Beaches and Valleys']);
    expect(get(a({ geocode: { UGC: Object.keys(area) } }))[0].where).toBe('Beaches, Valleys and 3 more areas'); expect(get(a({}), a({ ends: at(12) }))).toHaveLength(2);
  });
  it('names every area where the line only counts them, and takes what is sent for a whole county', () => {
    expect(get(a({ geocode: { UGC: Object.keys(area) } }))[0].all).toEqual(Object.values(area)); expect(get(a({}))[0].all).toBeUndefined();
    const all = { ...area, CAC037: 'Los Angeles County' }, w = (p: object, g: object | null = null) => floodWarnings({ features: [a(p, g)] }, all, box, now), o = { event: 'Hydrologic Outlook', geocode: { UGC: ['CAC037', 'CAC073'] }, areaDesc: 'Los Angeles, CA; San Diego, CA' };
    expect(w(o)[0].where).toBe('Los Angeles County'); expect(w({ ...o, geocode: { UGC: ['CAC073'] } })).toEqual([]); expect(w({ ...o, areaDesc: 'Los Angeles, CA' }, sq(-118.3, 34.2, 0.1))[0].where).toBe('part of Los Angeles County');
  });
  it('goes by the outline where there is one', () => {
    const o = { event: 'Flash Flood Warning', geocode: { UGC: ['CAC037'] }, areaDesc: 'Los Angeles, CA; Ventura, CA' };
    expect(get(a(o, sq(-118.3, 34.2, 0.1)))[0].where).toBe('part of Los Angeles County and part of Ventura County');
    expect(get(a(o, sq(-118.3, 34.2, 5)))).toHaveLength(1); // the map lies inside it
    expect(get(a(o, sq(-121, 36, 0.3)))).toEqual([]);
  });
});

describe('the flood risk map of the National Weather Service', () => {
  const box = { west: -119, east: -117.6, south: 33.7, north: 34.8 }, sq = (x: number, y: number, r: number) => [[x - r, y - r], [x + r, y - r], [x + r, y + r], [x - r, y + r], [x - r, y - r]], t = { issue_time: '2026-12-31 19:21:00', start_time: '2027-01-01 12:00:00', end_time: '2027-01-02 12:00:00' };
  const f = (dn: number, ...coordinates: number[][][]) => ({ properties: { dn, ...t }, geometry: { type: 'Polygon', coordinates } }), day = riskDay({ features: [f(3, sq(-118.3, 34.2, 0.9), sq(-118.3, 34.2, 0.2)), f(4, sq(-118.3, 34.2, 0.2)), f(1, sq(-90, 40, 1))] }, box)!;
  it('reads when a day begins and ends, and leaves out what does not reach the map', () => {
    expect([day.from, day.to, day.issued]).toEqual([Date.UTC(2027, 0, 1, 12), Date.UTC(2027, 0, 2, 12), Date.UTC(2026, 11, 31, 19, 21)]); expect(day.areas.map((a) => a.level)).toEqual([3, 4]);
    expect(riskDay({ features: [f(2, sq(-90, 40, 1))] }, box)!.areas).toEqual([]); expect(riskDay({ features: [] }, box)).toBeUndefined();
  });
  it('counts an outline that only just reaches the map, or runs through a corner of it, and not one beside it', () => {
    const on = (...ring: number[][]) => riskDay({ features: [{ properties: { dn: 2, ...t }, geometry: { type: 'Polygon', coordinates: [[...ring, ring[0]]] } }] }, box)!.areas.length;
    expect(on([-118.5, 34.794], [-118, 34.794], [-118, 35], [-118.5, 35])).toBe(1); expect(on([-118.5, 34.81], [-118, 34.81], [-118, 35], [-118.5, 35])).toBe(0);
    expect(on([-117.9, 35], [-117.4, 34.5], [-117.4, 35])).toBe(1); expect(on([-117.6, 35], [-117.4, 34.7], [-117.4, 35])).toBe(0); expect(on([-130, 20], [-100, 20], [-100, 50], [-130, 50])).toBe(1);
  });
  it('believes an empty day only when it is told so twice', async () => {
    const area = { features: [{ properties: { dn: 4, ...t }, geometry: { type: 'Polygon', coordinates: [sq(-118.3, 34.2, 0.9)] } }] };
    const kept = new Map<string, unknown>(); let got: any, full = true; const ctx = { json: async (u: string) => (/MapServer\/0\//.test(u) && full ? area : { features: [] }), cacheGet: (k: string) => kept.get(k), cacheSet: (k: string, v: unknown) => kept.set(k, v), env: (_: string, v: unknown) => { got = v; } } as any;
    vi.useFakeTimers({ now: Date.parse('2027-01-01T18:00:00Z') }); try { const ask = async () => { await floodRiskUS(1, box).poll(ctx); return got.days.map((d: any) => [d.areas.length, d.issued > 0]); };
      expect(await ask()).toEqual([[1, true]]); full = false; expect(await ask()).toEqual([[1, true]]); expect(await ask()).toEqual([[0, false]]); expect(await ask()).toEqual([[0, false]]); full = true; expect(await ask()).toEqual([[1, true]]); full = false; expect(await ask()).toEqual([[1, true]]); } finally { vi.useRealTimers(); }
  });
  it('fails on an answer it does not understand, rather than show no risk', () => { for (const d of [null, { error: { code: 500 } }, { features: [f(7, sq(-118, 34, 1))] }, { features: [{ properties: { dn: 1 }, geometry: null }] }]) expect(() => riskDay(d, box)).toThrow(); });
  it('says the level of a place, in the hole of a lower one too, and the same over a whole grid', () => {
    expect([riskAt(day, -118.3, 34.2), riskAt(day, -118.8, 34.2), riskAt(day, -116, 34.2)].map((v) => RISK[v - 1]?.name)).toEqual(['High', 'Moderate', undefined]);
    const nx = 41, ny = 37, w = -119.33, n = 35.21, d = 0.05, g = riskGrid(day, w, n, d, nx, ny); for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) expect(g[j * nx + i], `${i} ${j}`).toBe(riskAt(day, w + i * d, n - j * d)); expect(new Set(g)).toEqual(new Set([0, 3, 4]));
  });
});

describe('floods over the map', () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  /** Two cells of rain side by side, the first with half as much rain needed; each with buildings in every band. */
  async function make() {
    const G = { w: CENTER.lon, n: CENTER.lat, d: 0.01, nx: 2, ny: 2 }, r = Int16Array.from([...R.map((v) => v / 2), ...R, ...R.map((v) => v / 2), ...R]), rep = (one: number[], two: number[]) => Int32Array.from([...one, ...two, ...one, ...two]);
    const base = { c: Int32Array.of(0, 1), b: rep([90, 4, 3, 2, 1], [80, 8, 6, 4, 2]), p: rep([900, 40, 30, 20, 10], [800, 80, 60, 40, 20]), d: rep([95, 2, 1, 1, 1, 0], [85, 5, 4, 3, 2, 1]) };
    vi.stubGlobal('fetch', async () => ({ ok: true, json: async () => ({ grid: G, years: Y, floods: [{ name: 'a', chance: 0.05, years: 19.5 }, { name: 'b', chance: 0.01, years: 99.5 }], far: { x: 0, z: 0, w: 8, h: 8, m: 30 }, names: ['', 'House'], v: '1' }) })); vi.stubGlobal('matchMedia', () => ({ matches: false }));
    const { Flood } = await import('../web/src/live/flood.ts'), masks: any[] = [], en = { onFrame: [], city: { decode: async (f: string) => ({ s: f.includes('rain') ? { r } : /water|harm/.test(f) ? { s: new Uint8Array(4), w0: new Uint8Array(64), v0: new Uint8Array(64), w1: new Uint8Array(64), v1: new Uint8Array(64) } : base }), paint() {} } }, q = { mask: (...m: any[]) => masks.push(m), show: async () => {} }, F = new Flood(en as any, q as any); await F.load(); return { F, masks };
  }
  it('counts each place by its own rain: more floods where less is needed, and everyone is counted once', async () => {
    const { F } = await make(), mid = (rainOf(99.5, R, Y) / 10) * 0.6; // rarer than 1 in 100 in the first cell, more common than 1 in 20 in the second
    await F.show({ kind: 'rain', mm: mid }); const S = F.sum!; expect(S.reach.reduce((a, b) => a + b)).toBe(200); expect(S.deep.reduce((a, b) => a + b)).toBe(200); expect(S.people.reduce((a, b) => a + b)).toBe(2000); expect(S.hurt.reduce((a, b) => a + b)).toBe(200);
    expect(S.reach).toEqual([100, 0, 100]); expect(S.deep).toEqual([180, 8, 6, 4, 2]); expect(S.hurt).toEqual([185, 5, 4, 3, 2, 1]);
    await F.show({ kind: 'rain', mm: 10 }); expect(F.sum!.reach).toEqual([200, 0, 0]); expect(F.sum!.deep).toEqual([200, 0, 0, 0, 0]);
  });
  it('shows a whole flood of the study everywhere, whatever the rain', async () => {
    const { F } = await make(); await F.show({ kind: 'study', flood: 0 }); expect(F.sum!.reach).toEqual([0, 200, 0]); expect(F.sum!.deep).toEqual([180, 8, 6, 4, 2]); await F.show({ kind: 'study', flood: 1 }); expect(F.sum!.deep).toEqual([160, 16, 12, 8, 4]);
  });
  it('tells a building the study does not have from a file that did not come, and says when the tables did not', async () => {
    const { F } = await make(), city = (F as any).en.city, get = city.decode; let fault = 'Error: 404'; city.decode = async (f: string) => { if (f.includes('/k/')) throw fault; return get(f); };
    await F.show({ kind: 'study', flood: 1 }); expect(await F.building('b:0_0:0', 0, 0)).toMatchObject({ d: null }); fault = 'TypeError: Failed to fetch'; expect(await F.building('b:1_0:0', 0, 0)).toBe('lost');
    const { F: G } = await make(); (G as any).en.city.decode = async () => { throw fault; }; let told = 0; G.onShow.push(() => { told++; }); await G.show({ kind: 'rain', mm: 100 }); expect(G.lost).toBe(true); expect(told).toBe(1); expect(G.on).toBe(false);
  });
  it('shows the forecast as risk or rain and a chosen rain as water, and comes back to what each was left at', async () => {
    const { F, masks } = await make(), how = () => masks.at(-1)[1]; await F.show({ kind: 'ahead' }); expect([F.view, how()]).toEqual(['rain', 7]); F.opens = () => 'risk'; await F.show({ kind: 'ahead' }); expect([F.view, how()]).toEqual(['risk', 6]); F.setView('rain'); expect(how()).toBe(7); await F.show({ kind: 'ahead' }); expect(F.view).toBe('rain');
    await F.show(null); await F.show({ kind: 'rain', mm: 100 }); expect([F.view, how()]).toEqual(['water', 4]); F.setView('damage'); await F.show({ kind: 'rain', mm: 120 }); expect(F.view).toBe('damage');
    await F.show({ kind: 'ahead' }); expect(F.view).toBe('rain'); await F.show({ kind: 'rain', mm: 120 }); expect(F.view).toBe('damage');
  });
  it('opens on the day with the most risk, and keeps to the one that is chosen', async () => {
    const { F } = await make(), at = (from: number, level: number) => ({ from, to: from + 1, issued: 1, areas: level ? [{ level, rings: [[[-180, -90], [180, -90], [180, 90], [-180, 90]] as [number, number][]] }] : [] }); let days = [at(1, 3), at(2, 4), at(3, 4)]; F.risk = () => ({ t: 0, days });
    expect(F.day!.from).toBe(2); F.setDay(days[0].to); expect(F.day!.from).toBe(1); expect(F.riskOf(F.day!, 0, 0)).toBe(3); days = days.slice(1); expect(F.day!.from).toBe(2);
  });
  it('shows the rain of the day that is chosen, the same one as for the risk, and else of all the days together', async () => {
    const { F, masks } = await make(), a = { t: 0, to: 30, w: CENTER.lon - 1, e: CENTER.lon + 1, s: CENTER.lat - 1, n: CENTER.lat + 1, nx: 2, ny: 2, days: [0, 10, 20], mm: [10, 60, 5].map((v) => Array(4).fill(v)), peak: Array(4).fill(65), when: [], steps: [] }; let now = 1; F.ahead = () => a as any; F.rains = () => rainDays(a as any, now); F.risk = () => ({ t: 0, days: [0, 10].map((from) => ({ from, to: from + 10, issued: 0, areas: [] })) });
    const mm = () => Math.round(F.at(1, 1)!.mm); await F.show({ kind: 'ahead' }); const look = () => [masks.at(-1)[1], Math.floor(THREE.DataUtils.fromHalfFloat(masks.at(-1)[0].image.data[0]))]; expect(mm()).toBe(75); expect(look()).toEqual([7, bandOf(75, FALL)]); expect(Math.round(F.at(1, 1)!.day)).toBe(65); /* how rare it is goes by the wettest 24 hours */ F.setDay(20); expect([mm(), F.day!.to]).toEqual([60, 20]); expect(look()).toEqual([7, bandOf(60, FALL)]); expect(Math.round(F.at(1, 1)!.day)).toBe(60);
    F.setView('risk'); F.setDay(10); F.setView('rain'); expect([mm(), F.rainDay!.from]).toEqual([10, 0]);
    now = 11; await F.show({ kind: 'ahead' }); expect([mm(), F.rainDay]).toEqual([65, undefined]); F.setDay(0); expect(mm()).toBe(65); // a day that is over is let go of, and no longer counted
  });
  it('colors a wet forecast, however common its rain is', async () => {
    const { F, masks } = await make(), a = { t: 0, to: 20, w: CENTER.lon - 1, e: CENTER.lon + 1, s: CENTER.lat - 1, n: CENTER.lat + 1, nx: 2, ny: 2, days: [0, 10], mm: [20, 8].map((v) => Array(4).fill(v)), peak: Array(4).fill(22), when: [], steps: [] }; F.ahead = () => a as any; F.rains = () => rainDays(a as any, 1);
    await F.show({ kind: 'ahead' }); expect(F.at(1, 1)!.years).toBe(0); /* more often than every 2 years */ expect(THREE.DataUtils.fromHalfFloat(masks.at(-1)[0].image.data[0])).toBeGreaterThanOrEqual(3); expect(masks.at(-1)[1]).toBe(7);
  });
  it('shows a storm that is over: its rain day by day, its reports, and nothing of the study', async () => {
    const { F, masks } = await make(), city = (F as any).en.city, get = city.decode, one = { t: 0, lat: CENTER.lat, lon: CENTER.lon, mud: 0, say: 'Water on the road.' }, S = { days: 3, gauge: 'Here', least: 2.5, since: '', reports: '', claims: '', grid: F.meta!.grid, v: '1', storms: [{ id: 'a', t: 0, to: 3 * 864e5, gauge: 80, top: [90, 0, 0], floods: 1, mud: 0, claims: 0, paid: 0, sum: 0, zips: [] }, { id: 'b', t: 9 * 864e5, to: 12 * 864e5, gauge: 20, top: [20, 0, 0], floods: 0, mud: 0, claims: 0, paid: 0, sum: 0, zips: [] }] };
    F.storms = S as any; let fault = false; city.decode = async (f: string) => { if (!f.includes('/storms/')) return get(f); if (fault) throw 'TypeError: Failed to fetch'; return f.includes('/a.') ? { head: { r: [one] }, s: { d: Int16Array.from(Array(4).fill([100, 200, 500]).flat()) } } : { head: {}, s: { d: new Int16Array(12) } }; };
    await F.show({ kind: 'past', id: 'a' }); expect([F.view, masks.at(-1)[1]]).toEqual(['storm', 7]); expect(F.past!.id).toBe('a'); expect(F.reports).toEqual([one]); expect(F.sum).toBeNull(); expect(F.each3(1, 1).map(Math.round)).toEqual([10, 20, 50]); expect(F.at(1, 1)!.mm).toBeCloseTo(80); expect(Math.floor(F.at(1, 1)!.rare)).toBe(SOAK.findIndex((q) => q.from > 80));
    fault = true; await F.show({ kind: 'past', id: 'b' }); expect(F.lost).toBe(true); expect(F.past!.id).toBe('a'); expect(F.reports).toHaveLength(1); fault = false; await F.show({ kind: 'past', id: 'b' }); expect(F.lost).toBe(false); expect(F.reports).toEqual([]); expect(F.at(1, 1)!.rare).toBe(0);
    void F.show({ kind: 'past', id: 'a' }); await F.show({ kind: 'past', id: 'b' }); expect(F.past!.id).toBe('b'); await F.show({ kind: 'rain', mm: 100 }); expect(F.view).toBe('water'); expect(F.past).toBeNull(); expect(F.reports).toEqual([]); expect(F.sum).toBeTruthy();
  });
  it('puts the rain of a storm in its color', () => { for (const [i, q] of SOAK.entries()) { expect(Math.floor(soakAt(q.from))).toBe(i + 1); expect(Math.floor(soakAt(q.from - 0.01))).toBe(i); } expect(soakAt(0)).toBe(0); expect(soakAt(5000)).toBeLessThan(SOAK.length + 1); });
  it('leaves nothing behind when it is put away', async () => {
    const { F, masks } = await make(); await F.show({ kind: 'rain', mm: 100 }); expect(masks.at(-1)[0]).toBeTruthy(); await F.show(null); expect(masks.at(-1)[0]).toBeNull(); expect(F.sum).toBeNull(); expect(F.on).toBe(false); expect(F.at(0, 0)).toBeNull();
  });
});
