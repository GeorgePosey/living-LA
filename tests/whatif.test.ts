import { describe, expect, it } from 'vitest';
import { HARM, harmAt, percent } from '../shared/shaking.ts';
import { away, below, between, blend, breakLength, breaks, mercalli, odds, type Odds, place, type Plane, shake, spot, unpack } from '../shared/whatif.ts';

const REF = [[5, 3, 300, 0.188602, 7.73129, 0.313879, 0.0731808], [6, 10, 250, 0.247796, 19.8506, 0.691146, 0.302761], [6.7, 0, 400, 0.527393, 56.5121, 1.53454, 0.750487], [7.1, 20, 760, 0.150159, 13.1836, 0.381483, 0.148003], [7.8, 50, 200, 0.163711, 23.0647, 0.448738, 0.290345], [7.8, 5, 1400, 0.271573, 30.94, 0.653546, 0.336322]];

describe('an earthquake that has not happened', () => {
  // REF: magnitude, km, m/s, g, cm/s, g at 0.3 s and at 1 s, worked out in Python with the coefficients as published, which twelve USGS scenario maps were compared with
  it('shakes the ground as the published formula has it', () => {
    for (const [M, km, v, pga, pgv, short, long] of REF) { const s = shake(M, km, v); expect(s.pga / pga).toBeCloseTo(1, 3); expect(s.pgv / pgv).toBeCloseTo(1, 3); expect(s.s / short).toBeCloseTo(1, 3); expect(s.l / long).toBeCloseTo(1, 3); }
  });
  it('shakes harder closer, on soft ground and when it is bigger', () => {
    expect(shake(7, 5, 300).pgv).toBeGreaterThan(shake(7, 20, 300).pgv); expect(shake(7, 20, 250).pgv).toBeGreaterThan(shake(7, 20, 700).pgv); expect(shake(7.5, 20, 300).pgv).toBeGreaterThan(shake(6.5, 20, 300).pgv);
  });
  it('puts it on the scale people know', () => { expect(mercalli(0, 0)).toBe(1); expect(mercalli(3, 400)).toBe(10); const s = shake(7.1, 0, 300), m = mercalli(s.pga, s.pgv); expect(m).toBeGreaterThan(8); expect(m).toBeLessThan(9.5); });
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
  // 40 km from west to east with a bend at 20, sloping north from 2 to 12 km deep over 10 km of ground; and one that goes straight down
  const SLOPE: Plane = { top: [[0, 0], [20000, 0], [40000, 4000]], low: [[0, 10000], [20000, 10000], [40000, 14000]], z: [2, 12] }, WALL: Plane = { top: [[0, 0], [30000, 0]], low: [[0, 0], [30000, 0]], z: [0, 15] };
  it('finds the place on a fault that is nearest to a click', () => {
    let q = spot(SLOPE, 10000, 5000); expect([q.s, q.d, q.x, q.n].map(Math.round)).toEqual([10000, 0, 10000, 5000]); expect(q.v).toBeCloseTo(0.5, 6);
    q = spot(SLOPE, 5000, -3000); expect([q.s, q.v, q.d, q.x, q.n].map((v) => Math.round(v))).toEqual([5000, 0, 3000, 5000, 0]); q = spot(SLOPE, 30000, 7000); expect(q.d).toBe(0); expect(q.v).toBeCloseTo(0.5, 6); expect(q.x).toBeCloseTo(30000, 3);
    q = spot(WALL, 12000, 800); expect([q.s, q.d, q.x, q.n].map(Math.round)).toEqual([12000, 800, 12000, 0]); expect(q.v).toBeCloseTo(0.6, 6);
  });
  it('breaks a piece of the fault around that place, no longer or wider than the fault', () => {
    let r = breaks(SLOPE, 5.5, spot(SLOPE, 10000, 5000)); expect(r.long).toBeCloseTo(breakLength(5.5), 6); expect((r.top[0][0] + r.top[1][0]) / 2).toBeCloseTo(10000, 3); expect((r.top[0][1] + r.low[0][1]) / 2).toBeCloseTo(5000, 3); expect(r.z[0]).toBeGreaterThan(2);
    r = breaks(SLOPE, 6.3, spot(SLOPE, 1000, 0)); expect(r.top[0][0]).toBeCloseTo(0, 6); expect(r.z[0]).toBeCloseTo(2, 6); r = breaks(SLOPE, 7.8, spot(SLOPE, 10000, 5000)); expect(r.top.map((p) => p.map(Math.round))).toEqual(SLOPE.top); expect(r.low.map((p) => p.map(Math.round))).toEqual(SLOPE.low); expect(r.z).toEqual([2, 12]);
  });
  it('measures how far a place is from the ground above the break', () => {
    const d = away(SLOPE); expect(d(10000, 5000)).toBe(0); expect(d(30000, 7000)).toBe(0); expect(d(10000, -4000)).toBeCloseTo(4, 6); expect(d(10000, 13000)).toBeCloseTo(3, 6); expect(d(-3000, -4000)).toBeCloseTo(5, 6); const w = away(WALL); expect(w(10000, 2500)).toBeCloseTo(2.5, 6); expect(w(10000, 0)).toBeCloseTo(0, 6);
  });
  it('mixes the odds of the types a building may be', () => { const P = [[], [0.5, 0.2, 0.1, 0], [1, 0.8, 0.4, 0.2]]; blend([7, 1, 0.75, 2, 0.25], (t) => P[t]).forEach((v, i) => expect(v).toBeCloseTo([0.625, 0.35, 0.175, 0.05][i], 9)); expect(blend([0, 2, 1], (t) => P[t])).toEqual(P[2]); });
  it('gives a share the band its rounded percent names', () => {
    const band = (p: number) => HARM[Math.floor(harmAt(p)) - 2]?.name; expect([0, 0.0009, 0.001, 0.0091, 0.0094, 0.0096, 0.024, 0.026, 0.094, 0.096, 0.29, 0.296, 0.8, 1].map(band)).toEqual([undefined, undefined, 'Under 1%', 'Under 1%', 'Under 1%', '1–2%', '1–2%', '3–9%', '3–9%', '10–29%', '10–29%', '30%+', '30%+', '30%+']);
    expect([0.0002, 0.001, 0.0091, 0.0094, 0.0096, 0.024, 0.026, 0.094, 0.096, 0.296].map(percent)).toEqual(['under 0.1%', '0.1%', '0.9%', '0.9%', '1%', '2%', '3%', '9%', '10%', '30%']); for (let p = 0, a = 0; p <= 1; p += 0.0005) { const m = harmAt(p); expect(m).toBeGreaterThanOrEqual(a); expect(m).toBeLessThan(7); a = m; }
  });
});
