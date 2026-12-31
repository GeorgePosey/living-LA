/**
 * What an earthquake that has not happened would do: how hard the ground shakes, and the odds of damage by kind of building.
 * Shaking: Boore, Stewart, Seyhan and Atkinson (2014), an average over earthquakes like it. Its scale from ground motion:
 * Worden and others (2012), as in the USGS ShakeMap. Damage: FEMA's Hazus, whose tables tools/bake/whatif.py has fitted.
 */
interface Terms { e: number; e4: number; e5: number; e6: number; mh: number; c1: number; c2: number; c3: number; h: number; c: number; vc: number; f4: number; f5: number }
/** For any kind of fault. Mref 4.5, Rref 1 km and Vref 760 m/s are the same for both. */
const PGA: Terms = { e: 0.4473, e4: 1.431, e5: 0.05053, e6: -0.1662, mh: 5.5, c1: -1.134, c2: 0.1917, c3: -0.008088, h: 4.5, c: -0.6, vc: 1500, f4: -0.15, f5: -0.00701 };
const PGV: Terms = { e: 5.037, e4: 1.073, e5: -0.1536, e6: 0.2252, mh: 6.2, c1: -1.243, c2: 0.1489, c3: -0.00344, h: 5.3, c: -0.84, vc: 1300, f4: -0.1, f5: -0.00844 };
/** The formula gives the middle of all directions; the USGS maps, and the tables fitted on one, the strongest of two. */
const STRONGEST = 1.2;
const rock = (t: Terms, M: number, km: number) => { const d = M - t.mh, r = Math.hypot(km, t.h); return t.e + (d <= 0 ? t.e4 * d + t.e5 * d * d : t.e6 * d) + (t.c1 + t.c2 * (M - 4.5)) * Math.log(r) + t.c3 * (r - 1); };
const soil = (t: Terms, pgaRock: number, v: number) => t.c * Math.log(Math.min(v, t.vc) / 760) + t.f4 * (Math.exp(t.f5 * (Math.min(v, 760) - 360)) - Math.exp(t.f5 * 400)) * Math.log((pgaRock + 0.1) / 0.1);
/** The peak acceleration (g) and speed (cm/s) of the ground, km from the break, where shear waves run at v m/s near the surface. */
export function shake(M: number, km: number, v: number) { const r = Math.exp(rock(PGA, M, km)); return { pga: r * Math.exp(soil(PGA, r, v)), pgv: Math.exp(rock(PGV, M, km) + soil(PGV, r, v)) }; }
/** Modified Mercalli intensity from the two, 1 to 10. */
export function mercalli(pga: number, pgv: number) { const a = Math.log10(Math.max(pga * 980.665, 1e-3)), b = Math.log10(Math.max(pgv, 1e-3)); return Math.min(10, Math.max(1, ((a <= 1.57 ? 1.78 + 1.55 * a : -1.6 + 3.7 * a) + (b <= 0.53 ? 3.78 + 1.47 * b : 2.89 + 3.16 * b)) / 2)); }
export const strongest = (pga: number) => pga * STRONGEST;
/** How long a piece of a fault breaks, km (Wells and Coppersmith 1994, under the ground, all kinds). */
export const breakLength = (M: number) => 10 ** (-2.44 + 0.59 * M);
/** How far the odds spread: FEMA's allowance for the building and for shaking that is foreseen, not measured. */
export const SPREAD = 0.64;
/** The share of a normal distribution below z. */
export function below(z: number) { const t = 1 / (1 + 0.2316419 * Math.abs(z)), p = 0.3989422804 * Math.exp((-z * z) / 2) * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429)))); return z > 0 ? 1 - p : p; }
/** The odds of slight, moderate, heavy and complete damage or worse, for a building with these thresholds (g). */
export const odds = (pga: number, half: readonly number[]) => half.map((m) => below(Math.log(Math.max(pga, 1e-4) / m) / SPREAD));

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
  if (k === 'URM') return 'Brick, before 1934'; if (k === 'MH') return 'Mobile homes';
  return ({ W1: 'Wood houses and small buildings', W2: 'Wood apartments and large wood buildings', PC1: 'Concrete warehouses and stores', C2: 'Concrete buildings', S1: 'Steel-frame buildings', S3: 'Metal buildings', RM1: 'Brick and block' }[k] ?? 'Other') + when;
}
