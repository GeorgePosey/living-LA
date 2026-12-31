import { describe, expect, it } from 'vitest';
import { below, breakLength, kindName, mercalli, odds, shake } from '../shared/whatif.ts';

const REF = [[5, 3, 300, 0.188602, 7.73129], [6, 10, 250, 0.247796, 19.8506], [6.7, 0, 400, 0.527393, 56.5121], [7.1, 20, 760, 0.150159, 13.1836], [7.8, 50, 200, 0.163711, 23.0647], [7.8, 5, 1400, 0.271573, 30.94]];

describe('an earthquake that has not happened', () => {
  // REF: magnitude, km, m/s, g, cm/s, worked out in Python with the coefficients as published, which twelve USGS scenario maps were compared with
  it('shakes the ground as the published formula has it', () => {
    for (const [M, km, v, pga, pgv] of REF) { const s = shake(M, km, v); expect(s.pga / pga).toBeCloseTo(1, 3); expect(s.pgv / pgv).toBeCloseTo(1, 3); }
  });
  it('shakes harder closer, on soft ground and when it is bigger', () => {
    expect(shake(7, 5, 300).pgv).toBeGreaterThan(shake(7, 20, 300).pgv); expect(shake(7, 20, 250).pgv).toBeGreaterThan(shake(7, 20, 700).pgv); expect(shake(7.5, 20, 300).pgv).toBeGreaterThan(shake(6.5, 20, 300).pgv);
  });
  it('puts it on the scale people know', () => { expect(mercalli(0, 0)).toBe(1); expect(mercalli(3, 400)).toBe(10); const s = shake(7.1, 0, 300), m = mercalli(s.pga, s.pgv); expect(m).toBeGreaterThan(8); expect(m).toBeLessThan(9.5); });
  it('gives odds that fall with each worse level, half at the threshold', () => {
    const p = odds(0.5, [0.2, 0.35, 0.5, 1]); expect(p[2]).toBeCloseTo(0.5, 5); expect([...p].sort((a, b) => b - a)).toEqual(p); expect(odds(0, [0.2, 0.35, 0.5, 1])[0]).toBeLessThan(1e-6); expect(below(1.96)).toBeCloseTo(0.975, 3); expect(below(-1.96)).toBeCloseTo(0.025, 3);
  });
  it('breaks longer faults for bigger ones', () => { expect(breakLength(6)).toBeCloseTo(12.6, 1); expect(breakLength(7.5)).toBeGreaterThan(90); });
  it('names each kind in plain words', () => { expect(kindName('W2.MC')).toBe('Wood apartments and large wood buildings, 1975 and before'); expect(kindName('URM.L.LC')).toBe('Brick, before 1934'); expect(kindName('W2.SOFT.PC')).toBe('Soft-story apartments, not yet strengthened'); expect(kindName('W2.SOFT.MC')).toBe('Soft-story apartments, strengthened'); expect(kindName('C2.H.HC')).toBe('Concrete buildings, after 1975'); });
});
