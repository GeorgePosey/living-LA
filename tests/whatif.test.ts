import { describe, expect, it } from 'vitest';
import { below, breakLength, kindName, mercalli, odds, type Odds, place, shake } from '../shared/whatif.ts';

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
    for (let t = 1; t <= 2; t++) for (let d = 0; d < 3; d++) for (let lv = 0; lv < 4; lv++) for (let i = 0; i < S[2]; i++) for (let j = 0; j < L[2]; j++) z.push(Math.round(score(t, d, lv, step(S, i), step(L, j)) * 1000));
    const T: Odds = { z: Int16Array.from(z), s: S, l: L };
    for (const [t, M, d, s, l] of [[1, 5, 0, 0.13, 0.9], [2, 6.7, 1, 0.77, 0.3], [2, 7.8, 2, 0.5, 7]]) { const p = odds(T, t, M, place(T, s, l)); p.forEach((v, lv) => expect(v).toBeCloseTo(below(score(t, d, lv, s, l)), 2)); expect([...p].sort((a, b) => b - a)).toEqual(p); }
    expect(odds(T, 1, 6, place(T, 0, 0))).toEqual(odds(T, 1, 6, place(T, 0.1, 0.1))); expect(odds(T, 2, 6, place(T, 99, 99))[3]).toBeCloseTo(odds(T, 2, 6, place(T, 1, 10))[3], 3); expect(below(1.96)).toBeCloseTo(0.975, 3); expect(below(-1.96)).toBeCloseTo(0.025, 3);
  });
  it('breaks longer faults for bigger ones', () => { expect(breakLength(6)).toBeCloseTo(12.6, 1); expect(breakLength(7.5)).toBeGreaterThan(90); });
  it('names each kind in plain words', () => { expect(kindName('W2.MC')).toBe('Wood apartments and large wood buildings, 1975 and before'); expect(kindName('URM.L.LC')).toBe('Brick, before 1934, others'); expect(kindName('RM1.L.LS')).toBe('Brick, before 1934, strengthened'); expect(kindName('W2.SOFT.PC')).toBe('Soft-story apartments, not yet strengthened'); expect(kindName('W2.SOFT.MC')).toBe('Soft-story apartments, strengthened'); expect(kindName('C2.H.HC')).toBe('Concrete buildings, after 1975'); });
});
