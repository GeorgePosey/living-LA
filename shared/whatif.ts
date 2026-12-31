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
/** The share of a normal distribution below z. */
export function below(z: number) { const t = 1 / (1 + 0.2316419 * Math.abs(z)), p = 0.3989422804 * Math.exp((-z * z) / 2) * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429)))); return z > 0 ? 1 - p : p; }
/** The odds of every type of building, as tools/bake/whatif.py wrote them: z, and the steps of s and of l (from, to, how many). */
export interface Odds { z: Int16Array; s: [number, number, number]; l: [number, number, number] }
/** Shaking lasts longer in a bigger earthquake, and wears a building down: short, middling, long. */
const lasts = (M: number) => (M <= 5.5 ? 0 : M < 7.5 ? 1 : 2);
/** Where s and l lie among the steps, for odds(). */
export function place(T: Odds, s: number, l: number): [number, number, number, number] {
  const f = (v: number, [a, b, n]: [number, number, number]) => Math.min(n - 1.0001, Math.max(0, (Math.log(Math.max(v, 1e-6) / a) / Math.log(b / a)) * (n - 1))), i = f(s, T.s), j = f(l, T.l); return [i | 0, j | 0, i % 1, j % 1];
}
/** The odds of slight, moderate, heavy and complete damage or worse, for a building of type t (from 1) in an earthquake of magnitude M. */
export function odds(T: Odds, t: number, M: number, [i, j, a, b]: readonly [number, number, number, number]): [number, number, number, number] {
  const ns = T.s[2], nl = T.l[2], at = (d: number) => { const k = ((((t - 1) * 3 + lasts(M)) * 4 + d) * ns + i) * nl + j, z = T.z; return below(((z[k] * (1 - b) + z[k + 1] * b) * (1 - a) + (z[k + nl] * (1 - b) + z[k + nl + 1] * b) * a) / 1000); }; return [at(0), at(1), at(2), at(3)];
}

/** Levels of damage of Hazus from the worst, in plain words. */
export const DAMAGE: { name: string; is: string; css: string }[] = [
  { name: 'Complete', is: 'Fallen, or in danger of falling. Most would be torn down.', css: '#7a0177' },
  { name: 'Heavy', is: 'Not safe to live in until repaired. Wood houses may slide off their foundations.', css: '#c51b8a' },
  { name: 'Moderate', is: 'Large cracks at doors and windows. Brick chimneys fall.', css: '#f768a1' },
  { name: 'Slight', is: 'Small cracks in plaster. Usable.', css: '#fbb4b9' },
];
/** What a type of Hazus is called here. Its era: HC after 1975, MC 1941 to 1975 (wood houses: 1975 and before), PC before 1941, LC strengthened. */
export function kindName(type: string): string {
  if (type.includes('.SOFT')) return `Soft-story apartments, ${type.endsWith('.PC') ? 'not yet strengthened' : 'strengthened'}`;
  const k = type.split('.')[0], era = type.split('.').at(-1), old = era !== 'HC', when = old ? ', 1975 and before' : ', after 1975';
  if (era === 'LS') return 'Brick, before 1934, strengthened'; if (k === 'URM') return 'Brick, before 1934, others'; if (k === 'MH') return 'Mobile homes';
  return ({ W1: 'Wood houses and small buildings', W2: 'Wood apartments and large wood buildings', PC1: 'Concrete warehouses and stores', C2: 'Concrete buildings', S1: 'Steel-frame buildings', S3: 'Metal buildings', RM1: 'Brick and block' }[k] ?? 'Other') + when;
}
