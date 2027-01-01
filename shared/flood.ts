import { METRIC } from './units.ts';
import type { RainAhead, RiskDay } from './weather.ts';

/**
 * Floods for any daily rain (web/src/live/flood.ts), from two things a city bakes (tools/bake/flood.py): how much rain falls in 24 hours once in
 * so many years at each place, by NOAA Atlas 14, and how deep the water of a few floods stands on each lot, by a study of the place. Rain that is as
 * rare as one of the study's floods shows that flood; the study says nothing of the rain in between, so the smaller one stands for it.
 */
/** How rare a day's rain is: once in so many years on average, from and up to. The colors change at the fourth, where a 1-in-20 flood begins, and at the sixth, a 1-in-100 one. */
export const RARE: { from: number; name: string; css: string }[] = [
  { from: 2, name: 'Every 2 to 5 years', css: '#b9f0c4' }, { from: 5, name: 'Every 5 to 10 years', css: '#74cf92' }, { from: 10, name: 'Every 10 to 20 years', css: '#2a9a63' },
  { from: 19.5, name: 'Every 20 to 50 years', css: '#ffd257' }, { from: 50, name: 'Every 50 to 100 years', css: '#f58a2c' }, { from: 99.5, name: 'Rarer than every 100 years', css: '#a30f2c' },
];
/** The depth of the water on a lot, in the bands of the study: metres from which each begins. */
export const DEEP: { from: number; css: string }[] = [{ from: 0.03, css: '#a9dcff' }, { from: 0.1, css: '#4aa8f5' }, { from: 0.3, css: '#1a63dc' }, { from: 1, css: '#06257f' }];
/** Damage as a share of what the building costs to repair or replace, in FEMA's ranges, two of them drawn together; over half is what FEMA calls substantial damage. */
export const HURT: { from: number; name: string; css: string }[] = [
  { from: 1, name: '1–10%', css: '#ffc6d6' }, { from: 10.5, name: '11–20%', css: '#ff78b0' }, { from: 20.5, name: '21–30%', css: '#d0087a' }, { from: 30.5, name: '31–50%', css: '#8a2bc4' }, { from: 50, name: 'Over 50%', css: '#33085c' },
];
/** The steps of the National Weather Service's flood risk map (Excessive Rainfall Outlook), with its names and what it says of each: the chance, in percent and at least, of rain heavy enough for flash floods within 40 km (25 miles) of a place, and how many flash floods to expect. The colors are its own but for Moderate, which it shows in red: here that is orange, so that red never stands for the second step. */
export const RISK: { name: string; least: number; css: string; means: string }[] = [
  { name: 'Marginal', least: 5, css: '#38a800', means: 'Isolated, possible' }, { name: 'Slight', least: 15, css: '#fffe00', means: 'Scattered, possible' },
  { name: 'Moderate', least: 40, css: '#ff9f1c', means: 'Numerous, likely' }, { name: 'High', least: 70, css: '#ff69c5', means: 'Widespread, expected' },
];
/** The rain of a whole storm that is over, mm from which each color begins: 1, 2, 3, 4, 6, 8 and 10 inches, or as many times 25 mm. */
export const SOAK: { from: number; css: string }[] = ([[1, '#cdeef0'], [2, '#86d3d6'], [3, '#3fa9cf'], [4, '#2f6fc0'], [6, '#4038ac'], [8, '#7a25a8'], [10, '#c0148a']] as const).map(([n, css]) => ({ from: n * (METRIC ? 25 : 25.4), css }));
/** The rain that is forecast, for one day or all of them, in the same colors with smaller steps, for it brings less than a whole storm: 0.1, 0.5, 1, 2, 3, 4 and 6 inches, or 2.5, 10, 25, 50, 75, 100 and 150 mm. */
export const FALL: { from: number; css: string }[] = (METRIC ? [2.5, 10, 25, 50, 75, 100, 150] : [0.1, 0.5, 1, 2, 3, 4, 6].map((n) => n * 25.4)).map((from, i) => ({ from, css: SOAK[i].css }));
/** Either as a place on its scale, whole numbers where a color begins. */
export function soakAt(mm: number, S = SOAK) { const k = bandOf(mm, S); if (!k) return Math.max(0, mm / S[0].from); const a = S[k - 1].from, b = S[k]?.from ?? a * 2; return k + Math.min(0.999, (mm - a) / (b - a)); }
/** How high the risk is at a place on one of its days: 0 under the first step, else its number from 1. */
export function riskAt(d: RiskDay, lon: number, lat: number) { let top = 0; for (const a of d.areas) { if (a.level <= top) continue; let on = false; for (const r of a.rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][1] > lat !== r[j][1] > lat && lon < ((r[j][0] - r[i][0]) * (lat - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) on = !on; if (on) top = a.level; } return top; }
/** The same for a whole grid at once, row by row from the north: a place for every `d` degrees from `w` and `n`. */
export function riskGrid(D: RiskDay, w: number, n: number, d: number, nx: number, ny: number) {
  const out = new Uint8Array(nx * ny); for (const a of D.areas) for (let j = 0; j < ny; j++) {
    const lat = n - j * d, X: number[] = []; for (const r of a.rings) for (let i = 0, k = r.length - 1; i < r.length; k = i++) if (r[i][1] > lat !== r[k][1] > lat) X.push(((r[k][0] - r[i][0]) * (lat - r[i][1])) / (r[k][1] - r[i][1]) + r[i][0]);
    X.sort((p, q) => p - q); for (let q = 0; q + 1 < X.length; q += 2) for (let i = Math.max(0, Math.ceil((X[q] - w) / d)); i < nx && w + i * d < X[q + 1]; i++) out[j * nx + i] = Math.max(out[j * nx + i], a.level);
  } return out;
}
/** Which band a value falls in: 0 for none, then from 1. */
export const bandOf = (v: number, B: { from: number }[]) => { let k = B.length; while (k && v < B[k - 1].from) k--; return k; };

/** How often a day with this much rain comes, once in so many years, from a place's own list: r, the rain of 24 hours for each of `years`. Between two of them the rain goes with the logarithm of the years, as rain does. Under the first it is 0, and past the last the last. */
export function yearsOf(mm: number, r: ArrayLike<number>, years: number[], o = 0) {
  if (!(mm >= r[o])) return 0; let i = 1; while (i < years.length && mm >= r[o + i]) i++; if (i === years.length) return years[i - 1];
  return Math.exp(Math.log(years[i - 1]) + ((mm - r[o + i - 1]) / (r[o + i] - r[o + i - 1])) * Math.log(years[i] / years[i - 1]));
}
/** The other way round: the rain that comes once in so many years. */
export function rainOf(y: number, r: ArrayLike<number>, years: number[], o = 0) { let i = 1; while (i < years.length - 1 && y > years[i]) i++; return r[o + i - 1] + (Math.log(y / years[i - 1]) / Math.log(years[i] / years[i - 1])) * (r[o + i] - r[o + i - 1]); }
/** How rare as a place on the scale of RARE, 0 to 7: whole numbers where a color begins. Under 2 years, where nothing is colored, it goes from 0 to 1 with the rain, so that the edge between places is even. */
export function rareAt(mm: number, r: ArrayLike<number>, years: number[], o = 0) {
  if (mm < r[o]) return Math.max(0, mm / r[o]); const y = yearsOf(mm, r, years, o), k = bandOf(y, RARE), a = RARE[k - 1].from, b = RARE[k]?.from ?? 1000; return k + Math.min(0.999, Math.log(y / a) / Math.log(b / a));
}
/** Which of the study's floods rain this rare brings: -1 none, else its number. */
export const floodAt = (rare: number, floods: { years: number }[]) => { let k = -1; floods.forEach((f, i) => { if (rare >= bandOf(f.years, RARE)) k = i; }); return k; };
/** One day of the rain forecast: from when to when, and mm at each of its points. Those that are over are left out. */
export interface RainDay { from: number; to: number; mm: number[] }
export const rainDays = (f: RainAhead, now: number): RainDay[] => f.days.map((from, i) => ({ from, to: f.days[i + 1] ?? f.to, mm: f.mm[i] })).filter((d) => d.to > now);
/** All of them together, as one. */
export const rainAll = (D: RainDay[]): RainDay | undefined => (D.length ? { from: D[0].from, to: D.at(-1)!.to, mm: D[0].mm.map((_, i) => D.reduce((a, d) => a + d.mm[i], 0)) } : undefined);
/** The most rain expected in any 24 hours at a place, between the points of the forecast, mm. */
export function aheadAt(f: RainAhead, lon: number, lat: number, v: number[] = f.peak) {
  const u = Math.min(f.nx - 1, Math.max(0, ((lon - f.w) / (f.e - f.w)) * (f.nx - 1))), w = Math.min(f.ny - 1, Math.max(0, ((lat - f.s) / (f.n - f.s)) * (f.ny - 1))), i = Math.min(f.nx - 2, Math.floor(u)), j = Math.min(f.ny - 2, Math.floor(w)), a = u - i, b = w - j, k = j * f.nx + i;
  return (v[k] * (1 - a) + v[k + 1] * a) * (1 - b) + (v[k + f.nx] * (1 - a) + v[k + f.nx + 1] * a) * b;
}
