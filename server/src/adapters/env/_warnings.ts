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
/** Whether an outline reaches into a box, and further than its outermost `edge` degrees: a side of it runs through the box or lies in it, or else the whole box lies in the outline. */
function reaches(ring: number[][], box: Box, edge = 0) {
  const b = { west: box.west + edge, east: box.east - edge, south: box.south + edge, north: box.north - edge };
  const through = (p: number[], q: number[]) => { let from = 0, to = 1; for (const [s, d, lo, hi] of [[p[0], q[0] - p[0], b.west, b.east], [p[1], q[1] - p[1], b.south, b.north]]) { if (!d) { if (s <= lo || s >= hi) return false; } else { from = Math.max(from, Math.min((lo - s) / d, (hi - s) / d)); to = Math.min(to, Math.max((lo - s) / d, (hi - s) / d)); } } return from < to; };
  const x = (b.west + b.east) / 2, y = (b.south + b.north) / 2; let on = false;
  for (let k = 0, m = ring.length - 1; k < ring.length; m = k++) { if (through(ring[m], ring[k])) return true; if (ring[k][1] > y !== ring[m][1] > y && x < ((ring[m][0] - ring[k][0]) * (y - ring[k][1])) / (ring[m][1] - ring[k][1]) + ring[k][0]) on = !on; } return on;
}
/** What a message does with each hazard it speaks of (NEW, CON, CAN and so on), and whether it leaves the end open. A cancelled one can still be on the list, marked as any other. */
const acts = (p: any) => [...[p.parameters?.VTEC].flat().join(' ').matchAll(/\/\w\.([A-Z]{3})\.[^/]*-(\d{6}T\d{4})Z\//g)].map((m) => ({ does: m[1], open: m[2] === '000000T0000' }));
/** A warning that only touches the map's outermost mile, in the mist, would push one for a place people look at out of sight. */
const SLIVER = 0.02;
type Box = { south: number; west: number; north: number; east: number };
/** "A", "A and B", or "A, B and 12 more areas". */
const listed = (n: string[]) => (n.length < 3 ? n.join(' and ') : n.length < 5 ? `${n.slice(0, -1).join(', ')} and ${n.at(-1)}` : `${n.slice(0, 2).join(', ')} and ${n.length - 2} more areas`);
export function floodWarnings(d: any, areas: Record<string, string>, box: Box, now = Date.now()): FloodWarning[] {
  // the same thing for the same time is one line, however many forecast offices sent it
  const all = new Map<string, { event: string; on: string[]; start?: number; end?: number; open: boolean }>();
  for (const f of Array.isArray(d?.features) ? d.features : []) {
    const p = f?.properties; if (!p || p.status !== 'Actual' || p.messageType === 'Cancel' || !FLOOD.test(String(p.event))) continue;
    const rings: number[][][] = f.geometry?.type === 'Polygon' ? [f.geometry.coordinates[0]] : f.geometry?.type === 'MultiPolygon' ? f.geometry.coordinates.map((q: number[][][]) => q[0]) : [];
    const on = ((p.geocode?.UGC ?? []) as string[]).flatMap((c) => (areas[c] && !(rings.length && c[2] === 'C') ? [areas[c]] : [])); if (rings.length ? !rings.some((r) => reaches(r, box, SLIVER)) : !on.length) continue;
    const act = acts(p); if (act.length && act.every((a) => a.does === 'CAN' || a.does === 'UPG')) continue; // called off, or replaced by a graver one
    // `expires` is when the message is to be followed by another, not when the danger ends
    const end = ts(p.ends), start = ts(p.onset) ?? ts(p.effective), open = !end && act.some((a) => a.open); if ((end ?? (open ? Infinity : ts(p.expires) ?? Infinity)) < now) continue;
    // one with an outline names whole counties, of which it covers a part
    const event = plain(p.event, 60), names = on.length ? on : plain(p.areaDesc, 200).split(/;\s*/).filter(Boolean).map((n) => `part of ${n.replace(/, [A-Z]{2}$/, '')} County`), key = `${event}|${end ?? open}`, o = all.get(key);
    if (o) { o.on.push(...names); o.start = Math.min(o.start ?? Infinity, start ?? Infinity); } else all.set(key, { event, on: names, start, end, open });
  }
  const order = Object.values(areas); return [...all.values()].map((q) => ({ ...q, on: [...new Set(q.on)].sort((a, b) => order.indexOf(a) - order.indexOf(b)) })).map(({ event, on, start, end, open }): FloodWarning => ({ event, where: listed(on), ...(on.length > 4 ? { all: on } : {}), rank: rank(event), ...(start && start < Infinity ? { start } : {}), ...(end ? { end } : open ? { open } : {}) })).sort((a, b) => b.rank - a.rank || (a.end ?? Infinity) - (b.end ?? Infinity) || 0).slice(0, 12);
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
    // an empty answer for a day that had areas a moment ago is believed when the next one says the same
    const was = ctx.cacheGet<{ days: RiskDay[]; held: number[] }>('was'), held: number[] = [], out = (all as RiskDay[]).filter((d) => d.to > now).map((d) => { const o = d.issued || was?.held.includes(d.to) ? undefined : was?.days.find((q) => q.to === d.to && q.areas.length); if (o) held.push(d.to); return o ?? d; });
    ctx.cacheSet('was', { days: out, held }, 3600e3); ctx.env('flood-risk', { t: now, days: out } satisfies FloodRisk, now, 'estimated');
  },
});
