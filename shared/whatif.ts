/**
 * What an earthquake that has not happened would do: how hard the ground shakes, and the odds of damage by kind of building.
 * Shaking: Boore, Stewart, Seyhan and Atkinson (2014), an average over earthquakes like it. Its scale from ground motion:
 * Worden and others (2012), as in the USGS ShakeMap. Damage: FEMA's Hazus, worked out beforehand by tools/bake/hazus.py for every
 * type of building and strength of shaking, and looked up here.
 */
interface Terms { e: number; e4: number; e5: number; e6: number; mh: number; c1: number; c2: number; c3: number; h: number; c: number; vc: number; f4: number; f5: number }
/** For any kind of fault. Mref 4.5, Rref 1 km and Vref 760 m/s are the same for both. */
const PGA: Terms = { e: 0.4473, e4: 1.431, e5: 0.05053, e6: -0.1662, mh: 5.5, c1: -1.134, c2: 0.1917, c3: -0.008088, h: 4.5, c: -0.6, vc: 1500, f4: -0.15, f5: -0.00701 };
const PGV: Terms = { e: 5.037, e4: 1.073, e5: -0.1536, e6: 0.2252, mh: 6.2, c1: -1.243, c2: 0.1489, c3: -0.00344, h: 5.3, c: -0.84, vc: 1300, f4: -0.1, f5: -0.00844 };
/** How the ground moves at 0.3 and at 1 second, which is what bends low and tall buildings. */
const SHORT: Terms = { e: 1.2217, e4: 0.95676, e5: -0.1959, e6: -0.092855, mh: 6.14, c1: -1.0948, c2: 0.13388, c3: -0.005475, h: 4.93, c: -0.84165, vc: 1308.47, f4: -0.21912, f5: -0.0067 };
const LONG: Terms = { e: 0.3932, e4: 1.5004, e5: -0.18983, e6: 0.17895, mh: 6.2, c1: -1.193, c2: 0.10248, c3: -0.00121, h: 5.74, c: -1.05, vc: 1109.95, f4: -0.10521, f5: -0.00844 };
/** The USGS averages several formulas for its scenarios, and maps the stronger of two directions where this one has the middle of all.
 * Within 30 km of a fault that comes out this much stronger, over twelve of them; and Hazus is set for the maps of the USGS. */
const USGS = { s: 1.31, l: 1.45 };
const rock = (t: Terms, M: number, km: number) => { const d = M - t.mh, r = Math.hypot(km, t.h); return t.e + (d <= 0 ? t.e4 * d + t.e5 * d * d : t.e6 * d) + (t.c1 + t.c2 * (M - 4.5)) * Math.log(r) + t.c3 * (r - 1); };
const soil = (t: Terms, pgaRock: number, v: number) => t.c * Math.log(Math.min(v, t.vc) / 760) + t.f4 * (Math.exp(t.f5 * (Math.min(v, 760) - 360)) - Math.exp(t.f5 * 400)) * Math.log((pgaRock + 0.1) / 0.1);
/** The peak acceleration (g) and speed (cm/s) of the ground, km from the break, where shear waves run at v m/s near the surface; s and l, how it moves at 0.3 and 1 s (g). */
export function shake(M: number, km: number, v: number) { const r = Math.exp(rock(PGA, M, km)); const at = (t: Terms) => Math.exp(rock(t, M, km) + soil(t, r, v)); return { pga: r * Math.exp(soil(PGA, r, v)), pgv: at(PGV), s: at(SHORT) * USGS.s, l: at(LONG) * USGS.l }; }
/** Modified Mercalli intensity from the two, 1 to 10. */
export function mercalli(pga: number, pgv: number) { const a = Math.log10(Math.max(pga * 980.665, 1e-3)), b = Math.log10(Math.max(pgv, 1e-3)); return Math.min(10, Math.max(1, ((a <= 1.57 ? 1.78 + 1.55 * a : -1.6 + 3.7 * a) + (b <= 0.53 ? 3.78 + 1.47 * b : 2.89 + 3.16 * b)) / 2)); }
/** How long a piece of a fault breaks, km (Wells and Coppersmith 1994, under the ground, all kinds). */
export const breakLength = (M: number) => 10 ** (-2.44 + 0.59 * M);
/** How far down the slope of the fault it breaks, km (the same). */
export const breakWidth = (M: number) => 10 ** (-1.01 + 0.32 * M);

type P = readonly [number, number];
/** A fault, or a piece of one, seen from above: its upper and its lower edge from end to end, point for point, in metres east and north, and how deep they lie, km. One that goes straight down has both in the same place. */
export interface Plane { top: P[]; low: P[]; z: readonly [number, number] }
/** A place on a fault: metres along from its first end, how far down (0 at the upper edge to 1), where that is, and how far from the place asked for. */
export interface Spot { s: number; v: number; x: number; n: number; d: number }
/** Where an earthquake starts on a fault that goes straight down: six tenths of the way, as in the scenarios of the USGS. */
const START = 0.6;
const mix = (a: P, b: P, t: number): P => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const long = (a: P, b: P) => Math.hypot(b[0] - a[0], b[1] - a[1]);
/** How far a place is from a line between two points, and how far along that is. */
const off = (x: number, n: number, a: P, b: P): [number, number] => { const dx = b[0] - a[0], dn = b[1] - a[1], t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (n - a[1]) * dn) / (dx * dx + dn * dn || 1e-9))); return [Math.hypot(x - a[0] - t * dx, n - a[1] - t * dn), t]; };
/** The place on a fault nearest to one on the map. */
export function spot(f: Plane, x: number, n: number): Spot {
  let r: Spot = { s: 0, v: START, x, n, d: Infinity }, s = 0;
  for (let i = 1; i < f.top.length; i++) {
    const a = f.top[i - 1], b = f.top[i], c = f.low[i], e = f.low[i - 1], L = long(a, b), wx = (e[0] - a[0] + c[0] - b[0]) / 2, wn = (e[1] - a[1] + c[1] - b[1]) / 2, k = (b[0] - a[0]) * wn - (b[1] - a[1]) * wx, put = (t: number, v: number, d: number) => { if (d < r.d) { const q = mix(mix(a, b, t), mix(e, c, t), v); r = { s: s + t * L, v, x: q[0], n: q[1], d }; } };
    if (Math.hypot(wx, wn) < 300) { const m = mix(a, e, START), [d, t] = off(x, n, m, mix(b, c, START)); put(t, START, d); }
    else {
      const t = ((x - a[0]) * wn - (n - a[1]) * wx) / k, v = ((b[0] - a[0]) * (n - a[1]) - (b[1] - a[1]) * (x - a[0])) / k;
      if (t >= 0 && t <= 1 && v >= 0 && v <= 1) put(t, v, 0); else { let o = off(x, n, a, b); put(o[1], 0, o[0]); o = off(x, n, e, c); put(o[1], 1, o[0]); o = off(x, n, a, e); put(0, o[1], o[0]); o = off(x, n, b, c); put(1, o[1], o[0]); }
    }
    s += L;
  }
  return r;
}
/** The piece of a fault that breaks in an earthquake of magnitude M that starts at a place on it: that place in the middle, as far as the fault goes on. */
export function breaks(f: Plane, M: number, at: Spot): Plane & { long: number } {
  const S = [0]; for (let i = 1; i < f.top.length; i++) S.push(S[i - 1] + long(f.top[i - 1], f.top[i])); const all = S[S.length - 1], L = Math.min(all, breakLength(M) * 1000), s0 = Math.min(all - L, Math.max(0, at.s - L / 2)), s1 = s0 + L;
  const wide = f.top.reduce((q, p, i) => q + long(p, f.low[i]), 0) / f.top.length, W = Math.min(1, (breakWidth(M) * 1000) / Math.hypot(wide, (f.z[1] - f.z[0]) * 1000)), v0 = Math.min(1 - W, Math.max(0, at.v - W / 2)), top: P[] = [], low: P[] = [];
  const put = (s: number) => { let i = 1; while (i < S.length - 1 && S[i] < s) i++; const t = (s - S[i - 1]) / (S[i] - S[i - 1] || 1), a = mix(f.top[i - 1], f.top[i], t), b = mix(f.low[i - 1], f.low[i], t); top.push(mix(a, b, v0)); low.push(mix(a, b, v0 + W)); };
  put(s0); for (const s of S) if (s > s0 + 1 && s < s1 - 1) put(s); put(s1); return { top, low, z: [f.z[0] + (f.z[1] - f.z[0]) * v0, f.z[0] + (f.z[1] - f.z[0]) * (v0 + W)], long: L / 1000 };
}
/** How far places are from the ground above a fault, km: 0 where it is underneath. The formula for the shaking goes by this. */
export const away = (f: Plane) => (x: number, n: number) => {
  let d = Infinity; for (let i = 1; i < f.top.length && d > 0; i++) {
    const a = f.top[i - 1], b = f.top[i], c = f.low[i], e = f.low[i - 1], R = [a, b, c, e]; let odd = false; for (let j = 0, k = 3; j < 4; k = j++) { const p = R[j], q = R[k]; if (p[1] > n !== q[1] > n && x < ((q[0] - p[0]) * (n - p[1])) / (q[1] - p[1]) + p[0]) odd = !odd; }
    if (odd) return 0; d = Math.min(d, off(x, n, a, b)[0], off(x, n, e, c)[0], off(x, n, a, e)[0], off(x, n, b, c)[0]);
  }
  return d / 1000;
};
/** The share of a normal distribution below z. */
export function below(z: number) { const t = 1 / (1 + 0.2316419 * Math.abs(z)), p = 0.3989422804 * Math.exp((-z * z) / 2) * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429)))); return z > 0 ? 1 - p : p; }
/** The odds of every type of building, as tools/bake/whatif.py wrote them: z, for each of the magnitudes m, and the steps of s and of l (from, to, how many). */
export interface Odds { z: Int16Array; m: number[]; s: [number, number, number]; l: [number, number, number] }
/** Shaking lasts longer in a bigger earthquake, and wears a building down: short, middling, long. */
const lasts = (M: number) => (M <= 5.5 ? 0 : M < 7.5 ? 1 : 2);
/** In the file each magnitude of a type is kept as the difference from the one before it: add them up, in place. */
export function unpack(T: Odds): Odds { const { z, m } = T, n = 4 * T.s[2] * T.l[2]; for (let a = 0; a < z.length; a += n * m.length) for (let k = a + n; k < a + n * m.length; k++) z[k] += z[k - n]; return T; }
/** The two magnitudes of the table that shake for as long as M does and lie to both sides of it, and how far it is from the first to the second. */
export function between(m: number[], M: number): [number, number, number] {
  let a = -1, b = -1; m.forEach((v, i) => { if (lasts(v) !== lasts(M)) return; if (v <= M && (a < 0 || v > m[a])) a = i; if (v >= M && (b < 0 || v < m[b])) b = i; }); if (a < 0) a = b; if (b < 0) b = a; return [a, b, a === b ? 0 : (M - m[a]) / (m[b] - m[a])];
}
/** Where s and l lie among the steps, for odds(). */
export function place(T: Odds, s: number, l: number): [number, number, number, number] {
  const f = (v: number, [a, b, n]: [number, number, number]) => Math.min(n - 1.0001, Math.max(0, (Math.log(Math.max(v, 1e-6) / a) / Math.log(b / a)) * (n - 1))), i = f(s, T.s), j = f(l, T.l); return [i | 0, j | 0, i % 1, j % 1];
}
/** The odds of slight, moderate, heavy and complete damage or worse, for a building of type t (from 1) in an earthquake of magnitude M. */
export function odds(T: Odds, t: number, M: number, [i, j, a, b]: readonly [number, number, number, number]): [number, number, number, number] {
  const ns = T.s[2], nl = T.l[2], z = T.z, [u, v, w] = between(T.m, M), one = (q: number, d: number) => { const k = ((((t - 1) * T.m.length + q) * 4 + d) * ns + i) * nl + j; return (z[k] * (1 - b) + z[k + 1] * b) * (1 - a) + (z[k + nl] * (1 - b) + z[k + nl + 1] * b) * a; }, at = (d: number) => below((w ? one(u, d) * (1 - w) + one(v, d) * w : one(u, d)) / 1000); return [at(0), at(1), at(2), at(3)];
}

/** What a building may be: where its name stands among the names, then a type and its share, and so on. */
export type Class = readonly number[];
/** The odds for a building of a class; one() gives those of a type. */
export function blend(c: Class, one: (t: number) => readonly number[]): [number, number, number, number] {
  const r: [number, number, number, number] = [0, 0, 0, 0]; for (let i = 1; i < c.length; i += 2) { const p = one(c[i]); for (let d = 0; d < 4; d++) r[d] += p[d] * c[i + 1]; } return r;
}

/** Levels of damage of Hazus from the worst, in plain words. */
export const DAMAGE: { name: string; is: string }[] = [
  { name: 'Complete', is: 'Fallen, or in danger of falling. Most would be torn down.' },
  { name: 'Heavy', is: 'Not safe to live in until repaired. Wood houses may slide off their foundations.' },
  { name: 'Moderate', is: 'Large cracks at doors and windows. Brick chimneys fall.' },
  { name: 'Slight', is: 'Small cracks in plaster. Usable.' },
];
