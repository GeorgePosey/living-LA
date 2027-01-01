import { describe, expect, it } from 'vitest';
import { HARM, harmAt, percent } from '../shared/shaking.ts';
import { around, mercalli, shaker, shakes } from '../shared/ground.ts';
import { below, between, blend, breakLength, breaks, odds, type Odds, place, type Plane, spot, unpack } from '../shared/whatif.ts';

// magnitude, rake, depth of the start, of the upper edge, dip, width; how far from the ground above, from the break, across, and the ground there (m/s); then g, cm/s, g at 0.3 s and at 1 s.
// Worked out in Python with formulas checked against pygmm's own code, which reproduce eleven scenario maps of the USGS
const REF = [
  [5.2, 180, 9, 6, 90, 8, 4, 7.2, 0, 300, 0.223234, 12.0397, 0.435399, 0.109713],
  [6.3, 0, 8, 2, 90, 14, 12, 12.166, 0, 240, 0.249855, 26.8121, 0.651494, 0.324007],
  [7.8, 180, 9, 0, 90, 15.1, 50, 50, 0, 200, 0.168724, 26.4086, 0.447276, 0.293196],
  [7.1, 90, 10.1, 5.8, 25.9, 16.5, 0, 9, 6, 280, 0.580849, 70.8582, 1.42634, 0.880972],
  [7.1, 90, 10.1, 5.8, 25.9, 16.5, 9, 14, -9, 520, 0.333639, 31.9534, 0.758527, 0.307934],
  [7.1, 90, 10.1, 5.8, 25.9, 16.5, 14, 22, 30, 360, 0.300383, 29.6725, 0.741187, 0.341629],
  [6.7, 30, 11, 1.7, 70, 16.6, 0, 2.4, 1.5, 900, 0.553989, 41.7248, 1.00337, 0.342751],
  [7, 150, 9, 3, 45, 18, 6, 8.5, -6, 320, 0.423351, 53.4004, 1.04377, 0.571374],
  [6.1, 90, 7, 3, 53, 10, 3, 8, 9, 760, 0.323935, 18.9067, 0.61835, 0.174478],
  [7.2, 90, 9, 1.4, 53, 16, 85, 86, 40, 1400, 0.0364131, 3.00546, 0.057707, 0.0239304]];
const SCALE = [[7.08, 4.9, 4.69], [7.08, 10.93, 5.79], [7.08, 31.25, 7.23], [7.08, 76.97, 8.47], [7.8, 7.7, 5.27], [7.8, 19.31, 6.53], [7.8, 45.26, 7.7], [7.8, 103.16, 8.83]];
// 40 km from west to east with a bend at 20, sloping north from 2 to 12 km deep over 10 km of ground; and one that goes straight down
const SLOPE: Plane = { top: [[0, 0], [20000, 0], [40000, 4000]], low: [[0, 10000], [20000, 10000], [40000, 14000]], z: [2, 12] }, WALL: Plane = { top: [[0, 0], [30000, 0]], low: [[0, 0], [30000, 0]], z: [0, 15] };

describe('an earthquake that has not happened', () => {
  it('shakes the ground as the four published formulas have it', () => {
    for (const [M, rake, deep, top, dip, wide, jb, rup, x, v, ...want] of REF) { const s = shaker(M, { rake, deep, z: [top, top + 1], dip, wide })(jb, rup, x, v); [s.pga, s.pgv, s.s, s.l].forEach((q, i) => expect(q / want[i]).toBeCloseTo(1, 4)); }
  });
  it('shakes harder closer, on soft ground, when it is bigger, and above a fault that slants', () => {
    const at = (M: number, km: number, v: number) => shakes(M, { ...WALL, rake: 180, deep: 9 })(15000, km * 1000, v).pgv; expect(at(7, 5, 300)).toBeGreaterThan(at(7, 20, 300)); expect(at(7, 20, 250)).toBeGreaterThan(at(7, 20, 700)); expect(at(7.5, 20, 300)).toBeGreaterThan(at(6.5, 20, 300));
    const s = shakes(7, { ...SLOPE, rake: 90, deep: 8 }); expect(s(10000, 3000, 400).s).toBeGreaterThan(1.2 * s(10000, -3000, 400).s);  // both 3.6 km from the break
  });
  it('puts it on the scale people know, as the maps of the USGS do', () => {
    expect(mercalli(6, 0)).toBe(1); expect(mercalli(6, 4000)).toBe(10);
    // speed and level at places on the USGS map of Puente Hills (7.08) and of San Andreas (7.8)
    for (const [M, pgv, level] of SCALE) expect(Math.abs(mercalli(M, pgv) - level)).toBeLessThan(0.02);
  });
  it('looks up the odds of damage, which fall with each worse level and rise with the shaking and with how long it lasts', () => {
    // two types, three lengths, four levels: standard deviations that grow evenly with the logarithm of the shaking, so between the steps they are known too
    const S: Odds['s'] = [0.1, 1, 5], L: Odds['l'] = [0.1, 10, 9], score = (t: number, d: number, lv: number, s: number, l: number) => t + 0.3 * d - 0.5 * lv + 0.6 * Math.log(s) + 0.4 * Math.log(l), z: number[] = [], step = ([a, b, n]: number[], i: number) => a * (b / a) ** (i / (n - 1));
    for (let t = 1; t <= 2; t++) for (const d of [0, 1, 2]) for (let lv = 0; lv < 4; lv++) for (let i = 0; i < S[2]; i++) for (let j = 0; j < L[2]; j++) z.push(Math.round(score(t, d, lv, step(S, i), step(L, j)) * 1000));
    const T: Odds = { z: Int16Array.from(z), m: [5.3, 6.7, 7.8], s: S, l: L };
    for (const [t, M, d, s, l] of [[1, 5, 0, 0.13, 0.9], [2, 6.7, 1, 0.77, 0.3], [2, 7.8, 2, 0.5, 7]]) { const p = odds(T, t, M, place(T, s, l)); p.forEach((v, lv) => expect(v).toBeCloseTo(below(score(t, d, lv, s, l)), 2)); expect([...p].sort((a, b) => b - a)).toEqual(p); }
    expect(odds(T, 1, 6, place(T, 0, 0))).toEqual(odds(T, 1, 6, place(T, 0.1, 0.1))); expect(odds(T, 2, 6, place(T, 99, 99))[3]).toBeCloseTo(odds(T, 2, 6, place(T, 1, 10))[3], 3); expect(below(1.96)).toBeCloseTo(0.975, 3); expect(below(-1.96)).toBeCloseTo(0.025, 3);
  });
  it('looks between the magnitudes that shake for as long, and never across', () => {
    const m = [5.5, 5, 6.7, 6, 5.51, 7.8]; expect(between(m, 5.25)).toEqual([1, 0, 0.5]); expect(between(m, 5.5)).toEqual([0, 0, 0]); expect(between(m, 5.505)).toEqual([4, 4, 0]); expect(between(m, 6)).toEqual([3, 3, 0]); expect(between(m, 7.4)).toEqual([2, 2, 0]); expect(between(m, 7.5)).toEqual([5, 5, 0]); expect(between(m, 4)).toEqual([1, 1, 0]);
    // one type, one step each way: the second magnitude is kept as a difference
    const T = unpack({ z: Int16Array.from([...Array(16).fill(-1000), ...Array(16).fill(2000)]), m: [5.5, 5], s: [0.1, 1, 2], l: [0.1, 1, 2] }); expect([...T.z.slice(16)]).toEqual(Array(16).fill(1000)); expect(odds(T, 1, 5.25, place(T, 0.3, 0.3))[2]).toBeCloseTo(0.5, 6); expect(odds(T, 1, 5, place(T, 0.3, 0.3))[2]).toBeCloseTo(below(1), 6);
  });
  it('breaks longer faults for bigger ones', () => { expect(breakLength(6)).toBeCloseTo(12.6, 1); expect(breakLength(7.5)).toBeGreaterThan(90); });
  it('finds the place on a fault that is nearest to a click', () => {
    let q = spot(SLOPE, 10000, 5000); expect([q.s, q.d, q.x, q.n].map(Math.round)).toEqual([10000, 0, 10000, 5000]); expect(q.v).toBeCloseTo(0.5, 6);
    q = spot(SLOPE, 5000, -3000); expect([q.s, q.v, q.d, q.x, q.n].map((v) => Math.round(v))).toEqual([5000, 0, 3000, 5000, 0]); q = spot(SLOPE, 30000, 7000); expect(q.d).toBe(0); expect(q.v).toBeCloseTo(0.5, 6); expect(q.x).toBeCloseTo(30000, 3);
    q = spot(WALL, 12000, 800); expect([q.s, q.d, q.x, q.n].map(Math.round)).toEqual([12000, 800, 12000, 0]); expect(q.v).toBeCloseTo(0.6, 6);
  });
  it('starts as far down on both sides of a fault that is almost upright', () => {
    const steep: Plane = { top: [[0, 0], [30000, 0]], low: [[0, 470], [30000, 470]], z: [1.5, 15] }; // Newport-Inglewood, 88 degrees
    for (const n of [-1500, -300, 0, 235, 470, 800, 1900]) { const q = spot(steep, 12000, n); expect(q.v).toBeCloseTo(0.6, 6); expect(Math.round(q.s)).toBe(12000); }
  });
  it('breaks a piece of the fault around that place, no longer or wider than the fault', () => {
    let r = breaks(SLOPE, 5.5, spot(SLOPE, 10000, 5000)); expect(r.long).toBeCloseTo(breakLength(5.5), 6); expect((r.top[0][0] + r.top[1][0]) / 2).toBeCloseTo(10000, 3); expect((r.top[0][1] + r.low[0][1]) / 2).toBeCloseTo(5000, 3); expect(r.z[0]).toBeGreaterThan(2);
    r = breaks(SLOPE, 6.3, spot(SLOPE, 1000, 0)); expect(r.top[0][0]).toBeCloseTo(0, 6); expect(r.z[0]).toBeCloseTo(2, 6); r = breaks(SLOPE, 7.8, spot(SLOPE, 10000, 5000)); expect(r.top.map((p) => p.map(Math.round))).toEqual(SLOPE.top); expect(r.low.map((p) => p.map(Math.round))).toEqual(SLOPE.low); expect(r.z).toEqual([2, 12]);
  });
  it('measures how far a place is from what breaks', () => {
    const f = around(SLOPE), d = (x: number, n: number) => ({ ...f.at(x, n) }); expect(f.dip).toBeCloseTo(45, 0); expect(d(10000, 5000).jb).toBe(0); expect(d(30000, 7000).jb).toBe(0); expect(d(10000, -4000).jb).toBeCloseTo(4, 6); expect(d(10000, 13000).jb).toBeCloseTo(3, 6); expect(d(-3000, -4000).jb).toBeCloseTo(5, 6);
    expect(d(10000, -4000).rup).toBeCloseTo(Math.hypot(4, 2), 6); expect(d(10000, 5000).rup).toBeCloseTo(7 * Math.SQRT1_2, 6); expect(d(10000, 5000).x).toBeGreaterThan(3); expect(d(10000, -4000).x).toBeLessThan(-3);
    const back = around({ top: [...SLOPE.top].reverse(), low: [...SLOPE.low].reverse(), z: SLOPE.z }).at(10000, 5000); expect(back.x).toBeCloseTo(d(10000, 5000).x, 6);
    const w = around(WALL); expect(w.dip).toBe(90); expect({ ...w.at(10000, 2500) }).toEqual({ jb: 2.5, rup: 2.5, x: 0 }); expect(w.at(33000, -4000).jb).toBeCloseTo(5, 6);
  });
  it('mixes the odds of the types a building may be', () => { const P = [[], [0.5, 0.2, 0.1, 0], [1, 0.8, 0.4, 0.2]]; blend([7, 1, 0.75, 2, 0.25], (t) => P[t]).forEach((v, i) => expect(v).toBeCloseTo([0.625, 0.35, 0.175, 0.05][i], 9)); expect(blend([0, 2, 1], (t) => P[t])).toEqual(P[2]); });
  it('gives a share the band its rounded percent names', () => {
    const band = (p: number) => HARM[Math.floor(harmAt(p)) - 2]?.name; expect([0, 0.0009, 0.001, 0.0091, 0.0094, 0.0096, 0.024, 0.026, 0.094, 0.096, 0.29, 0.296, 0.8, 1].map(band)).toEqual([undefined, undefined, 'Under 1%', 'Under 1%', 'Under 1%', '1–2%', '1–2%', '3–9%', '3–9%', '10–29%', '10–29%', '30%+', '30%+', '30%+']);
    expect([0.0002, 0.001, 0.0091, 0.0094, 0.0096, 0.024, 0.026, 0.094, 0.096, 0.296].map(percent)).toEqual(['under 0.1%', '0.1%', '0.9%', '0.9%', '1%', '2%', '3%', '9%', '10%', '30%']); for (let p = 0, a = 0; p <= 1; p += 0.0005) { const m = harmAt(p); expect(m).toBeGreaterThanOrEqual(a); expect(m).toBeLessThan(7); a = m; }
  });
});
