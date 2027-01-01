import { defineAdapter, plain, ts } from '../../core/adapter.ts';
import { CITY } from '../../../../shared/city.ts';
import type { FloodRisk, FloodWarning, RiskDay } from '../../../../shared/weather.ts';

/**
 * What the National Weather Service warns of at this moment that has to do with floods, in the United States. A city takes it by exporting it
 * from a file of its own, with its state and the service's forecast areas and the counties that lie on its map, by code (api.weather.gov/points/<lat>,<lon> names them):
 *   export default [floodWarningsUS('CA', { CAZ366: 'Los Angeles County Beaches' })];
 * One with an outline of its own, such as a flash flood warning, counts if that outline reaches the map; the others if they are for one of these areas.
 */
const FLOOD = /flood|hydrologic|excessive rain|debris flow/i;
/** How plainly the service speaks: something is happening or about to, it may, or it is a lesser nuisance. */
const rank = (e: string) => (/emergency/i.test(e) ? 4 : /warning/i.test(e) ? 3 : /watch/i.test(e) ? 2 : 1);
/** Whether an outline reaches into a box: a corner of it lies inside, or a place of the box lies in it. */
function reaches(ring: number[][], b: Box) {
  if (ring.some(([x, y]) => x > b.west + 0.02 && x < b.east - 0.02 && y > b.south + 0.02 && y < b.north - 0.02)) return true;
  for (let j = 0; j < 16; j++) for (let i = 0; i < 16; i++) { const x = b.west + ((i + 0.5) / 16) * (b.east - b.west), y = b.south + ((j + 0.5) / 16) * (b.north - b.south); let on = false; for (let k = 0, m = ring.length - 1; k < ring.length; m = k++) if (ring[k][1] > y !== ring[m][1] > y && x < ((ring[m][0] - ring[k][0]) * (y - ring[k][1])) / (ring[m][1] - ring[k][1]) + ring[k][0]) on = !on; if (on) return true; } return false;
}
type Box = { south: number; west: number; north: number; east: number };
/** "A", "A and B", or "A, B and 12 more areas". */
const listed = (n: string[]) => (n.length < 3 ? n.join(' and ') : n.length < 5 ? `${n.slice(0, -1).join(', ')} and ${n.at(-1)}` : `${n.slice(0, 2).join(', ')} and ${n.length - 2} more areas`);
export function floodWarnings(d: any, areas: Record<string, string>, box: Box, now = Date.now()): FloodWarning[] {
  // the same thing for the same time is one line, however many forecast offices sent it
  const all = new Map<string, { event: string; on: string[]; start?: number; end?: number }>();
  for (const f of Array.isArray(d?.features) ? d.features : []) {
    const p = f?.properties; if (!p || p.status !== 'Actual' || p.messageType === 'Cancel' || !FLOOD.test(String(p.event))) continue;
    const rings: number[][][] = f.geometry?.type === 'Polygon' ? [f.geometry.coordinates[0]] : f.geometry?.type === 'MultiPolygon' ? f.geometry.coordinates.map((q: number[][][]) => q[0]) : [];
    const on = ((p.geocode?.UGC ?? []) as string[]).flatMap((c) => (areas[c] && !(rings.length && c[2] === 'C') ? [areas[c]] : [])); if (rings.length ? !rings.some((r) => reaches(r, box)) : !on.length) continue;
    const end = ts(p.ends) ?? ts(p.expires), start = ts(p.onset) ?? ts(p.effective); if (end && end < now) continue;
    // one with an outline names whole counties, of which it covers a part
    const event = plain(p.event, 60), names = on.length ? on : plain(p.areaDesc, 200).split(/;\s*/).filter(Boolean).map((n) => `part of ${n.replace(/, [A-Z]{2}$/, '')} County`), key = `${event}|${end}`, o = all.get(key);
    if (o) { o.on.push(...names); o.start = Math.min(o.start ?? Infinity, start ?? Infinity); } else all.set(key, { event, on: names, start, end });
  }
  const order = Object.values(areas); return [...all.values()].map(({ event, on, start, end }) => ({ event, on: [...new Set(on)].sort((a, b) => order.indexOf(a) - order.indexOf(b)), start, end })).map(({ event, on, start, end }): FloodWarning => ({ event, where: listed(on), ...(on.length > 4 ? { all: on } : {}), rank: rank(event), ...(start && start < Infinity ? { start } : {}), ...(end ? { end } : {}) })).sort((a, b) => b.rank - a.rank || (a.end ?? 0) - (b.end ?? 0)).slice(0, 12);
}
export const floodWarningsUS = (state: string, areas: Record<string, string>, box: Box = CITY.bounds) => defineAdapter({
  id: 'flood-warnings',
  intervalMs: 2 * 60e3,
  staleAfterMs: 15 * 60e3,
  async poll(ctx) { const d = await ctx.json<any>(`https://api.weather.gov/alerts/active?area=${state}`, { headers: { accept: 'application/geo+json' } }); if (!Array.isArray(d?.features)) throw new Error('no list of warnings'); ctx.env('flood-warnings', { t: Date.now(), list: floodWarnings(d, areas, box) }, Date.now()); },
});

/** One day of the Excessive Rainfall Outlook, as NOAA's map service sends it, without the areas that do not reach the map. Undefined where it has nothing for the whole country, and so names no times either. */
export function riskDay(d: any, box: Box): RiskDay | undefined {
  if (!Array.isArray(d?.features)) throw new Error('no flood risk map'); const utc = (v: unknown) => ts(typeof v === 'string' ? `${v.replace(' ', 'T')}Z` : undefined), F = d.features.map((f: any) => ({ p: f?.properties ?? {}, g: f?.geometry })), one = F[0]?.p; if (!one) return undefined;
  const from = utc(one.start_time), to = utc(one.end_time), issued = utc(one.issue_time); if (!from || !to || !issued || to <= from) throw new Error('a flood risk map without times');
  return { from, to, issued, areas: F.flatMap(({ p, g }: any) => {
    const level = Number(p.dn); if (![1, 2, 3, 4].includes(level)) throw new Error(`a flood risk of "${p.dn}"`);
    return ((g?.type === 'Polygon' ? [g.coordinates] : g?.type === 'MultiPolygon' ? g.coordinates : []) as [number, number][][][]).filter((q) => reaches(q[0], box)).map((rings) => ({ level, rings: rings.map((r) => r.map(([x, y]): [number, number] => [Math.round(x * 1e3) / 1e3, Math.round(y * 1e3) / 1e3])) }));
  }) };
}
/** The National Weather Service's map of how likely rain is that is heavy enough for flash floods, day by day, in the contiguous United States: its Excessive Rainfall Outlook, redrawn a few times a day. */
export const floodRiskUS = (days = 3, box: Box = CITY.bounds) => defineAdapter({
  id: 'flood-risk',
  intervalMs: 20 * 60e3,
  staleAfterMs: 2 * 3600e3,
  async poll(ctx) {
    const all = await Promise.all(Array.from({ length: days }, async (_, i) => riskDay(await ctx.json<any>(`https://mapservices.weather.noaa.gov/vector/rest/services/hazards/wpc_precip_hazards/MapServer/${i}/query?where=1%3D1&outSR=4326&outFields=dn,issue_time,start_time,end_time&returnGeometry=true&geometryPrecision=3&f=geojson`), box)));
    // a day without any risk in the whole country comes without its times: it follows on the one before, or goes before the next. Each ends at 12:00 UTC
    const now = Date.now(), D = 864e5; for (let i = 0; i < days; i++) { const next = all.findIndex((d, k) => k > i && d), from = all[i - 1]?.to ?? (next > 0 ? all[next]!.from - (next - i) * D : Math.floor((now - D / 2) / D) * D + D / 2 + i * D); all[i] ??= { from, to: from + D, issued: 0, areas: [] }; }
    ctx.env('flood-risk', { t: now, days: (all as RiskDay[]).filter((d) => d.to > now) } satisfies FloodRisk, now, 'estimated');
  },
});
