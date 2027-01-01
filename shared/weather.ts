/**
 * Weather that differs across a map. A map the size of a county has fog on the coast, rain in one valley and snow on
 * a mountain at the same hour; one reading for its centre says the same thing of all of them.
 *
 * Three things a feed may bring, each optional but the first (server/src/adapters/env/_weathermap.ts fetches them):
 *  - a grid of a weather model: everywhere, but smoothed over kilometres and never an observation;
 *  - the reports of weather stations: real, but only where a station stands;
 *  - rain seen by radar: where it falls and how hard, to the kilometre, and nothing else.
 * `Field.at` answers for any place from all three. The model is the ground, the stations near a place (and near its
 * height) pull it to what they measured, and the radar decides where and how hard it rains. Temperature is compared at sea level
 * and put back at the height of the place, so a peak is cold even where every station near it stands in a valley.
 */
export type Wx = 'clear' | 'cloudy' | 'fog' | 'rain' | 'snow' | 'sleet' | 'thunder';
export interface WeatherGrid {
  t: number; w: number; s: number; e: number; n: number; nx: number; ny: number;
  /** row by row from the south-west corner; null where the model gave nothing */
  elev: (number | null)[]; temp: (number | null)[]; dew: (number | null)[]; wind: (number | null)[]; dir: (number | null)[]; vis: (number | null)[];
  /** 0–1 */ cloud: (number | null)[]; /** mm/h of water */ precip: (number | null)[]; /** metres lying */ depth: (number | null)[]; /** WMO weather code */ code: (number | null)[];
}
export interface WeatherStation {
  id: string; name: string; lat: number; lon: number; elev: number; t: number;
  tempC?: number; dewC?: number; windMps?: number; windDir?: number; gustMps?: number; visibilityM?: number; cloud?: number; wx?: Wx; /** 1 light, 2 moderate, 3 heavy */ amount?: number;
}
export interface RainMap { t: number; w: number; s: number; e: number; n: number; nx: number; ny: number; /** one character a cell, row by row from the north-west: 0 none, then 1–9 and a–z, see rainOf; - where no radar reaches */ cells: string }
export interface Spot {
  tempC: number; dewC?: number; humidity?: number; windMps: number; windDir: number; gustMps?: number; visibilityM: number; cloud: number;
  precipMmH: number; rainMmH: number; snowMmH: number; snowDepthM: number; wx: Wx; text: string;
}

const LAPSE = 0.0065; // °C a metre, the standard atmosphere's
/** What a station's "light rain" stands for, mm/h. */
const LIGHT = 0.8;
const R = Math.PI / 180, KM = 111.32;
const HOUR = 3600e3;
/** Older than this, a part is left out rather than shown as now. An airport reports once an hour, a few minutes late. */
export const FRESH = { grid: 3 * HOUR, station: 1.75 * HOUR, rain: 0.6 * HOUR };
const S = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Rain rates are packed into one character on a scale that doubles every five steps: 0.1 mm/h is 1, 12 is about z. */
export const rainChar = (mmh: number) => (mmh < 0.1 ? '0' : Math.min(35, Math.max(1, Math.round(1 + 5 * Math.log2(mmh / 0.1)))).toString(36));
export const rainOf = (c: string) => { const k = parseInt(c, 36); return k > 0 ? 0.1 * 2 ** ((k - 1) / 5) : 0; };

/** How white the ground is, 0–1, and how wet: what the scene draws from a reading. */
export const snowCover = (w: { snowDepthM?: number; snowMmH?: number; tempC?: number; wx?: string }) => Math.max(S(0, 0.07, w.snowDepthM ?? 0), ((w.snowMmH ?? 0) > 0 || w.wx === 'snow') && (w.tempC ?? 5) < 1 ? 0.35 : 0);
export const wetness = (w: { precipMmH?: number; snowMmH?: number; wx?: string }) => ((w.snowMmH ?? 0) > 0 || w.wx === 'snow' ? 0.25 : Math.min(1, (w.precipMmH ?? 0) > 0 ? 0.55 + w.precipMmH! * 0.15 : w.wx === 'rain' || w.wx === 'thunder' ? 0.5 : 0));

/** The words of the masthead. The steps between light, plain and heavy are the ones weather services use. */
export function words(w: { wx: Wx; cloud: number; precipMmH: number; visibilityM: number }) {
  const p = w.precipMmH;
  switch (w.wx) {
    case 'rain': return p < 2.5 ? 'Light rain' : p < 7.6 ? 'Rain' : 'Heavy rain';
    case 'snow': return p < 1 ? 'Light snow' : p < 2.5 ? 'Snow' : 'Heavy snow';
    case 'sleet': return 'Rain and snow'; case 'thunder': return 'Thunderstorm'; case 'fog': return 'Fog';
    default: return w.cloud >= 0.6 ? 'Cloudy' : w.cloud >= 0.3 ? 'Partly cloudy' : 'Clear';
  }
}

const VARS = ['temp', 'dew', 'u', 'v', 'lvis', 'cloud', 'precip', 'depth'] as const;
type Var = (typeof VARS)[number];
/** One known place: where it is, how high, and its value for each quantity (NaN where it has none). */
interface Known { x: number; y: number; h: number; v: Record<Var, number> }
interface Gauge { x: number; y: number; h: number; s: WeatherStation; /** what it measured, less what the model says there */ d: Record<Var, number> }

export class Field {
  private pts: Known[] = []; private gauges: Gauge[] = []; private kx: number; private lat0: number; private lon0: number; private reach: number; private code: number[] = [];
  readonly rain: RainMap | null;
  /** the parts in use, for telling where a reading comes from */
  readonly from: { model: boolean; stations: number; radar: boolean };
  constructor(g: WeatherGrid, stations: WeatherStation[] = [], rain: RainMap | null = null, now = Date.now()) {
    this.lat0 = (g.s + g.n) / 2; this.lon0 = (g.w + g.e) / 2; this.kx = KM * Math.cos(this.lat0 * R);
    const dx = g.nx > 1 ? (g.e - g.w) / (g.nx - 1) : 0, dy = g.ny > 1 ? (g.n - g.s) / (g.ny - 1) : 0; this.reach = 0.62 * Math.max(dx * this.kx, dy * KM, 4);
    for (let j = 0; j < g.ny; j++) for (let i = 0; i < g.nx; i++) {
      const k = j * g.nx + i, h = g.elev[k] ?? 0, t = g.temp[k]; if (t == null) continue; const a = (g.dir[k] ?? 0) * R, sp = g.wind[k];
      this.pts.push({ ...this.xy(g.s + j * dy, g.w + i * dx), h, v: { temp: t + LAPSE * h, dew: g.dew[k] == null ? NaN : g.dew[k]! + LAPSE * h * 0.3, u: sp == null ? NaN : sp * Math.sin(a), v: sp == null ? NaN : sp * Math.cos(a), lvis: g.vis[k] == null ? NaN : Math.log(Math.max(50, Math.min(16093, g.vis[k]!))), cloud: g.cloud[k] ?? NaN, precip: g.precip[k] ?? 0, depth: g.depth[k] ?? 0 } }); this.code.push(g.code[k] ?? 0);
    }
    this.rain = rain && now - rain.t < FRESH.rain ? rain : null;
    for (const s of stations) {
      if (now - s.t > FRESH.station || s.t > now + 0.25 * HOUR) continue; const p = this.xy(s.lat, s.lon), m = this.model(p.x, p.y, s.elev), a = (s.windDir ?? 0) * R, d = { temp: NaN, dew: NaN, u: NaN, v: NaN, lvis: NaN, cloud: NaN, precip: NaN, depth: NaN } as Record<Var, number>;
      if (s.tempC != null) d.temp = s.tempC + LAPSE * s.elev - m.temp; if (s.dewC != null) d.dew = s.dewC + LAPSE * 0.3 * s.elev - m.dew;
      if (s.windMps != null && (s.windDir != null || s.windMps === 0)) { d.u = s.windMps * Math.sin(a) - m.u; d.v = s.windMps * Math.cos(a) - m.v; }
      if (s.visibilityM != null) d.lvis = Math.log(Math.max(50, Math.min(16093, s.visibilityM))) - m.lvis;
      // an automatic station sees no cloud above some 3.7 km, so "clear" from it leaves room for a high thin veil
      if (s.cloud != null) d.cloud = s.cloud === 0 ? Math.min(0, 0.2 - m.cloud) : s.cloud - m.cloud;
      this.gauges.push({ ...p, h: s.elev, s, d });
    }
    this.from = { model: this.pts.length > 0, stations: this.gauges.length, radar: !!this.rain };
  }
  get ok() { return this.pts.length > 0; }
  private xy(lat: number, lon: number) { return { x: (lon - this.lon0) * this.kx, y: (lat - this.lat0) * KM }; }
  /** The model at a place: near points count, among them those of about the same height, and on land those on land: sea air is another air. */
  private model(x: number, y: number, h: number): Record<Var, number> & { thunder: number } {
    const a = { temp: 0, dew: 0, u: 0, v: 0, lvis: 0, cloud: 0, precip: 0, depth: 0 } as Record<Var, number>, n = { ...a }; let th = 0, all = 0, sd = 0, sh = 0; const q = 1 / (2 * this.reach * this.reach);
    for (let i = 0; i < this.pts.length; i++) {
      const p = this.pts[i], d2 = (p.x - x) ** 2 + (p.y - y) ** 2; if (d2 * q > 9 && i < this.pts.length - 1) continue; const dh = (p.h - h) / 420, w = Math.exp(-Math.min(300, d2 * q)) * (Math.exp(-0.5 * dh * dh) + 1e-3) * (p.h > 0.5 === h > 0.5 ? 1 : 0.12) + 1e-30; all += w; const c = this.code[i]; if (c >= 95) th += w; const sn = w * p.v.depth; sd += sn; sh += sn * p.h;
      for (const k of VARS) { const v = p.v[k]; if (v === v) { a[k] += w * v; n[k] += w; } }
    }
    for (const k of VARS) a[k] = n[k] ? a[k] / n[k] : k === 'lvis' ? Math.log(16093) : 0; 
    // snow lying on summits all around says nothing of the valley between them
    if (sd > 0) a.depth *= S(sh / sd - 700, sh / sd - 200, h); return Object.assign(a, { thunder: all ? th / all : 0 });
  }
  /** Rain by radar in mm/h, averaged over the four cells around a place; null off the map, where no radar reaches or without a picture. */
  private seen(lat: number, lon: number): number | null {
    const r = this.rain; if (!r || lat < r.s || lat > r.n || lon < r.w || lon > r.e) return null; if (!r.cells) return 0;
    const fx = ((lon - r.w) / (r.e - r.w)) * r.nx - 0.5, fy = ((r.n - lat) / (r.n - r.s)) * r.ny - 0.5, x0 = Math.floor(fx), y0 = Math.floor(fy), c = (x: number, y: number) => { const q = r.cells[Math.min(r.ny - 1, Math.max(0, y)) * r.nx + Math.min(r.nx - 1, Math.max(0, x))] ?? '0'; return q === '-' ? NaN : rainOf(q); }, tx = fx - x0, ty = fy - y0;
    const v = (c(x0, y0) * (1 - tx) + c(x0 + 1, y0) * tx) * (1 - ty) + (c(x0, y0 + 1) * (1 - tx) + c(x0 + 1, y0 + 1) * tx) * ty; return v === v ? v : null;
  }
  /** The weather at a place `h` metres up. `skip` leaves one station out: how well do the others tell what it measured? */
  at(lat: number, lon: number, h: number, skip?: string): Spot {
    const { x, y } = this.xy(lat, lon), m = this.model(x, y, h), sum = { temp: 0, dew: 0, u: 0, v: 0, lvis: 0, cloud: 0, precip: 0, depth: 0 } as Record<Var, number>, n = { ...sum }; let gust = 0, gn = 0, wet = 0, wn = 0, near = 0, th = 0, ice = 0, falls = 0;
    for (const g of this.gauges) {
      if (g.s.id === skip) continue; const d2 = (g.x - x) ** 2 + (g.y - y) ** 2; if (d2 > 2500) continue; const dh = (g.h - h) / 380, w = Math.exp(-d2 / 200) * Math.exp(-0.5 * dh * dh); if (w < 1e-4) continue;
      for (const k of VARS) { const v = g.d[k]; if (v === v) { sum[k] += w * v; n[k] += w; } } if (g.s.gustMps != null) { gust += w * g.s.gustMps; gn += w; }
      // rain a station reports is told only close by: showers are small
      const c = Math.exp(-d2 / 50) * Math.exp(-0.5 * dh * dh); wn += c; if (g.s.amount) { wet += c * [0, LIGHT, 4, 10][g.s.amount]; falls += c; ice += c * (g.s.wx === 'snow' ? 1 : g.s.wx === 'sleet' ? 0.5 : 0); } if (g.s.wx === 'thunder') th = Math.max(th, c); near = Math.max(near, c);
    }
    const v = {} as Record<Var, number>; for (const k of VARS) v[k] = m[k] + sum[k] / (n[k] + 0.05);
    const tempC = v.temp - LAPSE * h, cloud = Math.min(1, Math.max(0, v.cloud)), visibilityM = Math.exp(Math.min(Math.log(16093), v.lvis)), windMps = Math.hypot(v.u, v.v), windDir = ((Math.atan2(v.u, v.v) / R) % 360 + 360) % 360;
    // where rain falls: the radar where there is one. Under it a station's own word only adds light rain, because a beam can pass over low drizzle: how hard it rained when the station last spoke, up to an hour ago, says little of now. Else the station, and far from one the model
    const told = near > 0.25 ? (wet / wn) * S(0.25, 0.7, near) : 0, r = this.seen(lat, lon); let p = r != null ? Math.max(r, Math.min(told, LIGHT)) : near > 0.6 ? told : m.precip; if (p < 0.1) p = 0;
    // snow reaches the ground a little above freezing; whether it did is best known from someone standing in it
    const cold = 1 - S(0.6, 2.8, tempC), frozen = falls > 0.25 ? cold + (ice / falls - cold) * S(0.25, 0.7, falls) : cold, thunder = th > 0.3 || (p > 0 && m.thunder > 0.5), wx: Wx = p > 0 ? (thunder ? 'thunder' : frozen > 0.8 ? 'snow' : frozen > 0.25 ? 'sleet' : 'rain') : visibilityM < 1000 ? 'fog' : cloud >= 0.6 ? 'cloudy' : 'clear';
    // rain does not fall from a clear sky
    const c = p > 0 ? Math.max(cloud, 0.75) : cloud, dewC = Math.min(tempC, v.dew - LAPSE * 0.3 * h), out = { tempC, dewC, humidity: Math.min(100, 100 * Math.exp((17.625 * dewC) / (243.04 + dewC) - (17.625 * tempC) / (243.04 + tempC))), windMps, windDir, gustMps: gn > 0.05 ? Math.max(windMps, gust / gn) : undefined, visibilityM, cloud: c, precipMmH: p, rainMmH: p * (1 - frozen), snowMmH: wx === 'snow' || wx === 'sleet' ? p * frozen * 10 : 0, snowDepthM: Math.max(0, m.depth), wx };
    return { ...out, text: words(out) };
  }
}

/** The rain that is forecast at points across the map, rows from the south, columns from the west, from `t`, when it was asked for, to `to`: mm on each of the Weather Service's days, which run from 12:00 to 12:00 UTC as on its flood risk map (`days`, when each begins: the first at `t`; the last may end early, at `to`), the most in any 24 hours and when those begin, and for each step of the forecast when it begins and ends and the average over the map. */
export interface RainAhead { t: number; to: number; w: number; s: number; e: number; n: number; nx: number; ny: number; days: number[]; mm: number[][]; peak: number[]; when: number[]; steps: [number, number, number][] }
/**
 * The National Weather Service's flood risk map, its Excessive Rainfall Outlook: for each of the coming days from when to when it holds, when it was drawn (0: not said), and where
 * the risk is how high. level: 1 marginal to 4 high (RISK in shared/flood.ts). rings: outlines as [longitude, latitude], holes among them, so that a place lies in an area if it is inside an odd number of them.
 */
export interface FloodRisk { t: number; days: RiskDay[] }
export interface RiskDay { from: number; to: number; issued: number; areas: { level: number; rings: [number, number][][] }[] }
/** One of the National Weather Service's that has to do with floods. rank: 4 an emergency, 3 a warning, 2 a watch, 1 an advisory or statement. */
export interface FloodWarning { event: string; where: string; /** every area by name, where `where` only counts them */ all?: string[]; rank: number; start?: number; end?: number; /** in force until the service says otherwise */ open?: boolean }
