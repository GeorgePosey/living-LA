import { inflateSync } from 'node:zlib';
import { defineAdapter, ts, MPS_PER_KNOT, FT } from '../../core/adapter.ts';
import { CITY } from '../../../../shared/city.ts';
import type { Entity } from '../../../../shared/model.ts';
import { METRIC } from '../../../../shared/units.ts';
import { rainChar, type RainAhead, type RainMap, type WeatherGrid, type WeatherStation, type Wx } from '../../../../shared/weather.ts';
import { readings } from './_readings.ts';

/**
 * Feeds for a map too large to have one weather (see shared/weather.ts for how they are put together). A city takes
 * them by exporting them from a file of its own, with a source record for each in its registry:
 *   export default [weatherGrid(), weatherStations(), radarUS()];
 * The grid and the stations work anywhere; the radar covers the contiguous United States.
 */
type Box = { south: number; west: number; north: number; east: number };
const KM = 111.32, num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
const rd = (v: unknown, n = 1) => { const x = num(v); return x === undefined ? null : Math.round(x * 10 ** n) / 10 ** n; };

/** Points about `km` apart over a box, and never more than `most`: each one counts as a call against the free limit. */
export function gridOf(b: Box, km = 13, most = 120) {
  const W = (b.east - b.west) * KM * Math.cos((((b.south + b.north) / 2) * Math.PI) / 180), H = (b.north - b.south) * KM; let nx = 0, ny = 0;
  for (let d = km; ; d *= 1.05) { nx = Math.max(2, Math.round(W / d) + 1); ny = Math.max(2, Math.round(H / d) + 1); if (nx * ny <= most) break; }
  const at: [number, number][] = []; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) at.push([b.south + ((b.north - b.south) * j) / (ny - 1), b.west + ((b.east - b.west) * i) / (nx - 1)]);
  return { nx, ny, at };
}

/** The weather model at points across the map, in one request. Ten quantities: an eleventh would double the calls counted. */
export const weatherGrid = (box: Box = CITY.bounds, minutes = 30) => defineAdapter({
  id: 'weather-grid',
  intervalMs: minutes * 60e3,
  staleAfterMs: 3 * 3600e3,
  async poll(ctx) {
    // a server started again and again (while its code is being worked on) should not spend the day's calls
    const kept = ctx.cacheGet<WeatherGrid>('grid'); if (kept && Date.now() - kept.t < minutes * 60e3 * 0.8 && kept.w === box.west && kept.n === box.north) { ctx.env('weather-grid', kept, kept.t, 'estimated'); return; }
    const { nx, ny, at } = gridOf(box), list = (k: 0 | 1) => at.map((p) => p[k].toFixed(3)).join(',');
    const d = await ctx.json<any>(`https://api.open-meteo.com/v1/forecast?latitude=${list(0)}&longitude=${list(1)}&wind_speed_unit=ms&timeformat=unixtime&current=temperature_2m,dew_point_2m,wind_speed_10m,wind_direction_10m,visibility,cloud_cover,precipitation,snowfall,snow_depth,weather_code`, { timeoutMs: 40000 });
    if (!Array.isArray(d) || d.length !== at.length) throw new Error(`asked for ${at.length} places, got ${Array.isArray(d) ? d.length : 'none'}`);
    const cur = d.map((p) => p?.current ?? {}), col = (k: string, n = 1, f = 1) => cur.map((c) => rd(num(c[k]) === undefined ? undefined : c[k] * f, n)), t = Math.max(...cur.map((c) => ts(c.time) ?? 0)), per = 3600 / (cur[0].interval || 900);
    const temp = col('temperature_2m'); if (!t || temp.filter((v) => v !== null).length < at.length * 0.7) throw new Error('the model gave no temperature for most places');
    const g: WeatherGrid = { t, w: box.west, s: box.south, e: box.east, n: box.north, nx, ny, elev: d.map((p) => rd(p?.elevation, 0)), temp, dew: col('dew_point_2m'), wind: col('wind_speed_10m'), dir: col('wind_direction_10m', 0), vis: col('visibility', 0), cloud: col('cloud_cover', 2, 0.01), precip: col('precipitation', 2, per), depth: col('snow_depth', 3), code: col('weather_code', 0) };
    ctx.cacheSet('grid', g, 3 * 3600e3); ctx.env('weather-grid', g, t, 'estimated');
  },
});

/** The most that falls in any 24 hours of an hourly list, and when those begin (an index). */
export function wettest(mm: (number | null)[], n = 24) { let sum = 0, best = 0, at = 0; for (let i = 0; i < mm.length; i++) { sum += mm[i] ?? 0; if (i >= n) sum -= mm[i - n] ?? 0; if (sum > best + 1e-6) { best = sum; at = Math.max(0, i - n + 1); } } return { mm: best, at }; }
/** One answer of the National Weather Service's forecast database (NDFD): when each step begins and ends, and the rain in it at each of the n places asked for, mm. */
export function rainSteps(xml: string, n: number): { at: [number, number][]; mm: (number | null)[][] } {
  const all = (re: RegExp, t: string) => [...t.matchAll(re)], lay = new Map(all(/<time-layout[^>]*>([\s\S]*?)<\/time-layout>/g, xml).map(([, t]) => { const one = (k: string) => all(new RegExp(`<${k}-valid-time[^>]*>([^<]+)<`, 'g'), t).map((m) => Date.parse(m[1])), a = one('start'), b = one('end'); return [/<layout-key>([^<]+)</.exec(t)?.[1], a.map((v, i): [number, number] => [v, b[i]])] as const; }));
  let at: [number, number][] | undefined; const mm: (number | null)[][] = [];
  for (const [, k, t] of all(/<parameters applicable-location="point(\d+)">([\s\S]*?)<\/parameters>/g, xml)) { const q = /<precipitation type="liquid" units="centimeters" time-layout="([^"]+)">([\s\S]*?)<\/precipitation>/.exec(t); if (!q) continue; at ??= lay.get(q[1]); mm[+k - 1] = all(/<value(?:\s[^>]*)?(?:\/>|>([^<]*)<\/value>)/g, q[2]).map((m) => { const v = parseFloat(m[1]); return Number.isFinite(v) && v >= 0 ? v * 10 : null; }); }
  if (!at?.length || at.some(([a, b]) => !(b > a))) throw new Error('the forecast names no times'); if (mm.length !== n || !Array.from(mm).every((v) => v?.length === at!.length)) throw new Error(`asked for the rain at ${n} places, got ${mm.filter(Boolean).length}`); return { at, mm };
}
/** What of it is still to come, by the service's own day, from 12:00 to 12:00 UTC like its flood risk map, and the most in any 24 hours. The rain of a step is spread evenly over its hours; a day is always whole steps. */
export function rainToCome({ at, mm }: ReturnType<typeof rainSteps>, now: number): Pick<RainAhead, 'to' | 'days' | 'mm' | 'peak' | 'when' | 'steps'> {
  const H = 3600e3, from = Math.floor(now / H) * H, to = at.at(-1)![1], n = Math.max(0, Math.round((to - from) / H)), day = (t: number) => Math.floor((t / H - 12) / 24), hour = Array.from({ length: n }, (_, i) => day(from + i * H)), names = [...new Set(hour)];
  const by = mm.map((v) => { const h: (number | null)[] = Array(n).fill(null); at.forEach(([a, b], k) => { if (v[k] !== null) for (let t = a; t < b; t += H) { const i = Math.round((t - from) / H); if (i >= 0 && i < n) h[i] = (v[k]! * H) / (b - a); } }); return h; }), top = by.map((h) => wettest(h)), mean = (a: number, b: number) => { let s = 0; for (const h of by) for (let i = a; i < b; i++) s += h[i] ?? 0; return s / by.length; };
  return { to, days: names.map((d) => from + hour.indexOf(d) * H), mm: names.map((d) => by.map((h) => rd(h.reduce((s: number, v, i) => s + (hour[i] === d ? v ?? 0 : 0), 0))!)), peak: top.map((v) => rd(v.mm)!), when: top.map((v) => from + v.at * H), steps: at.filter(([, b]) => b > from).map(([a, b]) => { const i = Math.max(0, Math.round((a - from) / H)); return [from + i * H, b, rd(mean(i, Math.round((b - from) / H)), 2)!]; }) };
}
/** How much rain the National Weather Service forecasts at points across the map, in the United States: three days in steps of six hours, from its forecast database. */
export const rainAheadUS = (box: Box = CITY.bounds, /** how far apart the points are: a mountain and the dry valley behind it must not run together */ km = 5, /** the service asks not to be asked more often than once an hour */ minutes = 60) => defineAdapter({
  id: 'rain-ahead',
  intervalMs: minutes * 60e3,
  staleAfterMs: 6 * 3600e3,
  async poll(ctx) {
    const { nx, ny, at } = gridOf(box, km, 800), kept = ctx.cacheGet<RainAhead>('nws-12z'); if (kept && Date.now() - kept.t < minutes * 60e3 * 0.8 && kept.w === box.west && kept.n === box.north && kept.nx === nx && kept.ny === ny) { ctx.env('rain-ahead', kept, kept.t, 'estimated'); return; }
    // a hundred places are the most it answers for at once
    const all: ReturnType<typeof rainSteps> = { at: [], mm: [] }; for (let i = 0; i < at.length; i += 100) { const P = at.slice(i, i + 100), r = rainSteps(await ctx.text(`https://digital.weather.gov/xml/sample_products/browser_interface/ndfdXMLclient.php?whichClient=NDFDgenMultiZipCode&listLatLon=${P.map(([a, o]) => `${a.toFixed(3)},${o.toFixed(3)}`).join('%20')}&product=time-series&Unit=m&qpf=qpf`, { timeoutMs: 40000 }), P.length); if (i && r.at[0][0] !== all.at[0][0]) throw new Error('the forecast changed while it was read'); all.at = r.at; all.mm.push(...r.mm); }
    if (all.mm.some((v) => v.every((x) => x === null))) throw new Error('no forecast for some of the places');
    const now = Date.now(), out: RainAhead = { t: now, w: box.west, s: box.south, e: box.east, n: box.north, nx, ny, ...rainToCome(all, now) }; ctx.cacheSet('nws-12z', out, 6 * 3600e3); ctx.env('rain-ahead', out, now, 'estimated');
  },
});

type Row = [string, number | undefined, string];
// in the units the rest of the map speaks
const deg = (n: string, c?: number): Row => [n, c === undefined || METRIC ? c : Math.round(c * 1.8 + 32), METRIC ? '°C' : '°F'], wind = (n: string, v?: number): Row => [n, v === undefined ? v : METRIC ? v : Math.round(v * 2.23694), METRIC ? 'm/s' : 'mph'];
const AMOUNT: Record<string, number> = { CLR: 0, SKC: 0, NSC: 0, NCD: 0, CAVOK: 0, FEW: 0.19, SCT: 0.44, BKN: 0.75, OVC: 1, OVX: 1, VV: 1 };
/** An airport's coded report (METAR), as aviationweather.gov lays it out, to a station of the map. */
export function stationOf(m: any): WeatherStation | undefined {
  const t = ts(m?.obsTime), lat = num(m?.lat), lon = num(m?.lon); if (!t || lat === undefined || lon === undefined || !m.icaoId) return undefined;
  // weather in the vicinity (VC…) is not weather at the station
  const w = String(m.wxString ?? '').split(/\s+/).filter((x) => x && !/^[-+]?VC/.test(x)), has = (re: RegExp) => w.some((x) => re.test(x)), falls = w.find((x) => /RA|DZ|SN|SG|PL|GS|GR|UP/.test(x));
  const wx: Wx | undefined = has(/TS/) ? 'thunder' : has(/PL|FZRA|FZDZ/) || (has(/RA/) && has(/SN/)) ? 'sleet' : has(/SN|SG/) ? 'snow' : has(/RA|DZ|UP|GS|GR/) ? 'rain' : has(/FG/) ? 'fog' : undefined;
  const vis = /^(\d+ )?(\d+)\/(\d+)|^([\d.]+)/.exec(String(m.visib ?? '')), miles = vis ? (vis[4] ? +vis[4] : +(vis[1] ?? 0) + +vis[2] / +vis[3]) : undefined, layers: any[] = Array.isArray(m.clouds) ? m.clouds : [];
  const kn = (v: unknown) => (num(v) === undefined ? undefined : Math.round((v as number) * MPS_PER_KNOT * 10) / 10), o: WeatherStation = {
    id: String(m.icaoId), name: String(m.name ?? m.icaoId).split(',')[0].replace(/\b(Intl|Arpt|Rgnl|Muni|Fld|Exec|Cnty)\b/g, (x) => ({ Intl: 'International', Arpt: 'Airport', Rgnl: 'Regional', Muni: 'Municipal', Fld: 'Field', Exec: 'Executive', Cnty: 'County' })[x]!), lat, lon, elev: num(m.elev) ?? 0, t,
    tempC: num(m.temp), dewC: num(m.dewp), windMps: kn(m.wspd), windDir: num(m.wdir), gustMps: kn(m.wgst), visibilityM: miles === undefined ? undefined : Math.round(miles * 1609.344),
    // no cloud group at all means not reported, which is not the same as clear
    cloud: layers.length ? Math.max(...layers.map((l) => AMOUNT[l.cover] ?? 0)) : undefined, wx, amount: falls ? (falls.startsWith('-') ? 1 : falls.startsWith('+') ? 3 : 2) : undefined,
  };
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as unknown as WeatherStation;
}

/** Airport and mountain-top weather stations on the map and a little past its edges, in one request. They also stand on the map as things to click. */
export const weatherStations = (box: Box = CITY.bounds, margin = 0.15) => defineAdapter({
  id: 'weather-stations',
  intervalMs: 10 * 60e3,
  staleAfterMs: 2 * 3600e3,
  async poll(ctx) {
    const d = await ctx.json<any>(`https://aviationweather.gov/api/data/metar?bbox=${[box.south - margin, box.west - margin, box.north + margin, box.east + margin].map((v) => v.toFixed(2)).join(',')}&format=json`);
    const raw = new Map<string, any>((Array.isArray(d) ? d : []).map((m) => [String(m.icaoId), m])), list = [...raw.values()].map(stationOf).filter((s): s is WeatherStation => !!s && Date.now() - s.t < 3 * 3600e3);
    if (!list.length) throw new Error('no station reports in bounds');
    ctx.env('weather-stations', { t: Math.max(...list.map((s) => s.t)), list }, Math.max(...list.map((s) => s.t)));
    ctx.setEntities(list.filter((s) => s.lat >= box.south && s.lat <= box.north && s.lon >= box.west && s.lon <= box.east).map((s): Entity => {
      const m = raw.get(s.id), base = (m.clouds ?? []).find((c: any) => /BKN|OVC|OVX|VV/.test(c.cover))?.base;
      return { id: 'weather-stations:' + s.id, kind: 'sensor', source: 'weather-stations', basis: 'observed', label: `${s.name} weather station`, lat: s.lat, lon: s.lon, t: s.t, props: { readings: readings([deg('Temperature', s.tempC), deg('Dew point', s.dewC), wind('Wind', s.windMps), wind('Gust', s.gustMps), ['Wind from', s.windMps ? s.windDir : undefined, '°'], ['Pressure', m.slp ?? m.altim, 'hPa'], ['Visibility', s.visibilityM === undefined ? undefined : METRIC ? s.visibilityM / 1000 : s.visibilityM / 1609.344, METRIC ? 'km' : 'miles'], ['Cloud base', base == null ? undefined : METRIC ? base * FT : base, METRIC ? 'm' : 'ft']]) } };
    }));
  },
});

/** Pixels of a PNG as RGBA. Only what a map server sends: not interlaced, 8 bits a channel, or a palette of 1 to 8 bits. */
export function pngPixels(b: Buffer): { w: number; h: number; rgba: Uint8Array } {
  if (b.length < 45 || b.readUInt32BE(0) !== 0x89504e47) throw new Error('not a PNG');
  const w = b.readUInt32BE(16), h = b.readUInt32BE(20), bits = b[24], type = b[25], ch = ({ 2: 3, 3: 1, 6: 4 } as Record<number, number>)[type];
  if (!ch || b[28] || (type !== 3 && bits !== 8) || w * h > 4e6) throw new Error(`PNG of a kind not read here: type ${type}, ${bits} bits`);
  let pal: Buffer = Buffer.alloc(0), tr: Buffer = Buffer.alloc(0); const idat: Buffer[] = [];
  for (let p = 8; p + 8 <= b.length;) { const n = b.readUInt32BE(p), k = b.toString('latin1', p + 4, p + 8), d = b.subarray(p + 8, p + 8 + n); if (k === 'PLTE') pal = d; else if (k === 'tRNS') tr = d; else if (k === 'IDAT') idat.push(d); else if (k === 'IEND') break; p += 12 + n; }
  const line = Math.ceil((w * ch * bits) / 8), bpp = Math.max(1, (ch * bits) >> 3), raw = inflateSync(Buffer.concat(idat), { maxOutputLength: (line + 1) * h + 64 }), px = new Uint8Array(line * h), rgba = new Uint8Array(w * h * 4); if (raw.length < (line + 1) * h) throw new Error('PNG cut short');
  for (let y = 0; y < h; y++) {
    const f = raw[y * (line + 1)], o = y * line;
    for (let i = 0; i < line; i++) {
      const v = raw[y * (line + 1) + 1 + i], a = i >= bpp ? px[o + i - bpp] : 0, u = y ? px[o + i - line] : 0, c = i >= bpp && y ? px[o + i - line - bpp] : 0; let q = 0;
      if (f === 1) q = a; else if (f === 2) q = u; else if (f === 3) q = (a + u) >> 1; else if (f === 4) { const e = a + u - c, pa = Math.abs(e - a), pb = Math.abs(e - u), pc = Math.abs(e - c); q = pa <= pb && pa <= pc ? a : pb <= pc ? u : c; }
      px[o + i] = v + q;
    }
    for (let x = 0; x < w; x++) {
      const k = (y * w + x) * 4;
      if (type === 3) { const i = bits === 8 ? px[o + x] : (px[o + ((x * bits) >> 3)] >> (8 - bits - ((x * bits) & 7))) & ((1 << bits) - 1); rgba[k] = pal[i * 3] ?? 0; rgba[k + 1] = pal[i * 3 + 1] ?? 0; rgba[k + 2] = pal[i * 3 + 2] ?? 0; rgba[k + 3] = i < tr.length ? tr[i] : 255; }
      else { rgba[k] = px[o + x * ch]; rgba[k + 1] = px[o + x * ch + 1]; rgba[k + 2] = px[o + x * ch + 2]; rgba[k + 3] = ch === 4 ? px[o + x * 4 + 3] : 255; }
    }
  }
  return { w, h, rgba };
}

/** The colours of the radar's own legend, one for each dBZ from 0 to 72. */
const DBZ = '7c89af7281ac687aaa6074a75a6fa6536aa44d66a24661a04666a44b76ae5186b75695c15ca5cb5db1cb5bbac258c2b956cab053d2a74cd6943ed67830d65b23d63f15d6230ece140dbf130daf120ca0110b90100b840f0b7c0d0a730c0a6b0b0a630a226b0853860784a005b6bb03e7d501fdde05f9d40ef5cb17f1c120edb82aecb32af1b321f5b217f9b20efdb105f60202e30505d10809be0b0cac0f10a40f0fa70c0caa0809ad0505b00202fdf2fff7d5fef1bafeec9efde682fde674fcec75fdf175fef775fffc75ffa400f89300f08300e77200df6200d7'.match(/../g)!.map((x) => parseInt(x, 16));
export function dbzOf(r: number, g: number, b: number) { let best = 0, bd = 1e9; for (let i = 0; i * 3 < DBZ.length; i++) { const d = (DBZ[i * 3] - r) ** 2 + (DBZ[i * 3 + 1] - g) ** 2 + (DBZ[i * 3 + 2] - b) ** 2; if (d < bd) { bd = d; best = i; } } return best; }
/** The weather service's usual relation between echo and rain. Above 53 dBZ it is hail that shines, not more rain. */
export const rainRate = (dbz: number) => (dbz < 10 ? 0 : (10 ** (Math.min(53, dbz) / 10) / 300) ** (1 / 1.4));
/** A radar picture to rain on a grid `by` times coarser. */
export function rainCells(p: { w: number; h: number; rgba: Uint8Array }, by = 2) {
  const nx = Math.floor(p.w / by), ny = Math.floor(p.h / by); let out = '', any = false;
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { let s = 0; for (let j = 0; j < by; j++) for (let i = 0; i < by; i++) { const k = ((y * by + j) * p.w + x * by + i) * 4; if (p.rgba[k + 3] > 100) s += rainRate(dbzOf(p.rgba[k], p.rgba[k + 1], p.rgba[k + 2])); } const c = rainChar(s / (by * by)); if (c !== '0') any = true; out += c; }
  return { nx, ny, cells: any ? out : '' };
}

const RADAR = 'https://opengeo.ncep.noaa.gov/geoserver/conus/conus_bref_qcd/ows?service=WMS';
/** NOAA's composite of its radars, a new picture every two minutes: drawn as a layer, and read for where rain is falling. */
export const radarUS = (box: Box = CITY.bounds) => defineAdapter({
  id: 'radar',
  intervalMs: 5 * 60e3,
  staleAfterMs: 30 * 60e3,
  async poll(ctx) {
    const caps = await ctx.text(RADAR + '&version=1.3.0&request=GetCapabilities'), time = /<Dimension[^>]*name="time"[^>]*default="([\dT:.Z-]+)"/.exec(caps)?.[1], t = ts(time); if (!time || !t) throw new Error('no radar valid time');
    if (Date.now() - t > 25 * 60e3) throw new Error(`the newest radar picture is ${Math.round((Date.now() - t) / 60e3)} minutes old`);
    const W = (box.east - box.west) * KM * Math.cos((((box.south + box.north) / 2) * Math.PI) / 180), H = (box.north - box.south) * KM, map = (w: number, h: number, f: string) => `${RADAR}&version=1.1.1&request=GetMap&layers=conus_bref_qcd&styles=&format=${encodeURIComponent(f)}&transparent=true&srs=EPSG:4326&bbox=${box.west},${box.south},${box.east},${box.north}&width=${w}&height=${h}&time=${encodeURIComponent(time)}`;
    // the radar's own cell is a kilometre; two of ours to one on the map
    const w = 2 * Math.min(200, Math.max(8, Math.round(W / 2))), h = 2 * Math.min(200, Math.max(8, Math.round(H / 2))), png = pngPixels(await ctx.buffer(map(w, h, 'image/png8'))), k = Math.min(1, 1000 / Math.max(W, H) / 7);
    const rain: RainMap = { t, w: box.west, s: box.south, e: box.east, n: box.north, ...rainCells(png) };
    ctx.env('radar', { provider: 'NOAA/NWS radar mosaic (base reflectivity, quality controlled)', url: map(Math.round(W * 7 * k), Math.round(H * 7 * k), 'image/png'), bounds: box, units: 'dBZ', attribution: 'Radar: NOAA/NWS', rain }, t);
  },
});
