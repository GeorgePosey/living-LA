import { defineAdapter, distM, localTime, plain } from '../../../../server/src/core/adapter.ts';
import { inBounds, type CityEvent, type Entity } from '../../../../shared/model.ts';

/**
 * Caltrans, from the department's open data files at cwwp2.dot.ca.gov: the lane closure system and the changeable message
 * signs over the freeways. No key. Each district has its own files: 7 is Los Angeles and Ventura counties, 12 Orange County,
 * 8 San Bernardino and Riverside counties. They differ in small ways: 8 and 12 write "True" for a sign in service where 7
 * writes "true", and 12 gives most of its signs the index 1.
 */
const DISTRICTS = ['7', '12', '8'], BASE = 'https://cwwp2.dot.ca.gov/data/d', yes = (v: unknown) => lower(v) === 'true';
/** One list out of the districts' files. What a district said last is kept for an hour when its file cannot be had; only when none can be is it an error. */
async function districts<T>(held: Map<string, { at: number; out: T[] }>, read: (d: string) => Promise<T[]>): Promise<T[]> {
  const got = await Promise.allSettled(DISTRICTS.map(async (d) => held.set(d, { at: Date.now(), out: await read(d) })));
  if (got.every((g) => g.status === 'rejected')) throw (got[0] as PromiseRejectedResult).reason;
  return DISTRICTS.flatMap((d) => { const h = held.get(d); return h && Date.now() - h.at < 3600e3 ? h.out : []; });
}
/** A district's number in the ids of what it sends. 7 was here first and has none. */
const mark = (d: string) => (d === '7' ? '' : `d${d}-`);
const heldClosures = new Map<string, { at: number; out: CityEvent[] }>(), heldSigns = new Map<string, { at: number; out: Entity[] }>();
/** the files open with a byte-order mark on some days, which JSON.parse refuses */
const rows = (s: string, key: string): any[] => (JSON.parse(s.replace(/^﻿/, '')).data ?? []).map((r: any) => r[key]).filter(Boolean);
const lower = (s: unknown) => String(s ?? '').trim().toLowerCase();
const DIR: Record<string, string> = { North: ' northbound', South: ' southbound', East: ' eastbound', West: ' westbound' };

/** Closures that are in force now. The files list every request for the coming weeks, about 12 MB together, so they are read every 15 minutes. */
const closures = defineAdapter({
  id: 'caltrans-lane-closures',
  intervalMs: 15 * 60e3,
  staleAfterMs: 60 * 60e3,
  async poll(ctx) {
    const out = await districts(heldClosures, async (d) => { const now = Date.now(), out: CityEvent[] = [];
    for (const x of rows(await ctx.text(`${BASE}${d}/lcs/lcsStatusD${d.padStart(2, '0')}.json`, { timeoutMs: 60e3, maxBytes: 30e6 }), 'lcs')) {
      const c = x.closure ?? {}, w = c.closureTimestamp ?? {}, b = x.location?.begin ?? {}, e = x.location?.end ?? {};
      // 1022 is a cancelled request and 1098 a closure the crew has picked up
      if (yes(c.code1022?.isCode1022) || yes(c.code1098?.isCode1098)) continue;
      const start = +w.closureStartEpoch * 1000, end = yes(w.isClosureEndIndefinite) ? undefined : +w.closureEndEpoch * 1000 || undefined;
      if (!start || start > now || (end && end < now)) continue;
      const lat = +b.beginLatitude, lon = +b.beginLongitude; if (!lat || !lon || !inBounds(lat, lon)) continue;
      const full = c.typeOfClosure === 'Full', main = c.facility === 'Mainline', road = `${b.beginRoute || 'Road'}${DIR[x.location?.travelFlowDirection] ?? ''}`;
      const conn = /Connector/.test(c.facility) && !!e.endLocationName && e.endLocationName !== b.beginLocationName;
      const part = main || c.facility === 'Conventional Hwy' ? '' : ' ' + lower(c.facility);
      const what = full ? 'closed' : c.lanesClosed ? `lane${/,/.test(c.lanesClosed) ? 's' : ''} ${c.lanesClosed} of ${c.totalExistingLanes} closed` : 'lanes closed';
      // only the two ends are given: over a longer stretch, a straight line between them would leave the road and cross the houses
      const path = +e.endLatitude && +e.endLongitude && distM(lat, lon, +e.endLatitude, +e.endLongitude) < 3000 ? [[lat, lon], [+e.endLatitude, +e.endLongitude]] : undefined;
      out.push({
        id: 'caltrans-lane-closures:' + mark(d) + x.index, kind: full ? 'road-closure' : 'construction', source: 'caltrans-lane-closures',
        // 1097 is the crew reporting the closure in place; without it this is the approved schedule
        basis: yes(c.code1097?.isCode1097) ? 'observed' : 'scheduled',
        // a connector's two ends are the two freeways it joins, so it reads better as "to" than "at"
        // a street under or over the freeway, not a part of it
        title: plain(c.facility === 'Surface Street' && b.beginLocationName ? `${b.beginLocationName} at ${b.beginRoute}: ${what}` : `${road}${part} ${conn ? 'to ' + e.endLocationName : 'at ' + (b.beginLocationName || b.beginNearbyPlace || 'postmile ' + b.beginPostmile)}: ${what}`, 110),
        detail: plain([c.typeOfWork, !conn && e.endLocationName && e.endLocationName !== b.beginLocationName ? 'to ' + e.endLocationName : '', c.durationOfClosure === 'Long Term' ? 'long term' : ''].filter(Boolean).join(', '), 200) || undefined,
        lat, lon, place: b.beginNearbyPlace || undefined, t: +x.recordTimestamp?.recordEpoch * 1000 || now, start, end,
        severity: full && main ? 2 : full && /Connector/.test(c.facility) || main ? 1 : 0, expires: now + 40 * 60e3,
        props: { route: b.beginRoute, facility: c.facility, work: c.typeOfWork, lanes: c.lanesClosed || undefined, of: c.totalExistingLanes || undefined, path },
      });
    }
    return out; });
    // one ramp is often on several requests at once (each lane, each crew); the visitor needs it once
    const seen = new Set<string>(), one = out.sort((a, b) => b.severity - a.severity || (a.basis === 'observed' ? 0 : 1) - (b.basis === 'observed' ? 0 : 1)).filter((e) => { const k = `${e.title}|${e.lat?.toFixed(4)}|${e.lon?.toFixed(4)}`; return !seen.has(k) && !!seen.add(k); });
    ctx.setEvents(one.slice(0, 500));
  },
});

/** "S/O EL SEGUNDO BLVD" is written "south of El Segundo Blvd" */
const SIDE: Record<string, string> = { N: 'north of', S: 'south of', E: 'east of', W: 'west of' };
export const spot = (s: unknown) => String(s ?? '').trim().replace(/\b([NSEW])\/O\b/gi, (_, d) => SIDE[d.toUpperCase()]).replace(/\b[A-Z]{2,}\b(?!-\d)/g, (w) => (/^([NSEW]B|JCT|SR|US)$/.test(w) ? w : w[0] + w.slice(1).toLowerCase()));

/**
 * A sign's place without the department's own notes. District 12: "CMS 57 - 17TH ST. 32.36 N5" (number, place, postmile, direction
 * and route; OC and OH are the bridges over the road). District 8: "SBD 71 SB [007.00] 0.505 mi S/O Pine Ave (91)".
 */
export const signPlace = (d: string, s: unknown) => { const n = String(s ?? '').trim().replace(/\b\d+(ST|ND|RD|TH)\b/g, lower).replace(/\b([NSEW]) of\b/, (_, k) => SIDE[k]);
  return spot(d === '12' ? n.replace(/^Z?CMS\s*\d+\s*-\s*/i, '').replace(/-?\(WAN\)/gi, '').replace(/\s*\d+\.\d+\s+[NSEW]\d+\s*$/, '').replace(/\s+(OC|OH|AT \d+)$/, '').replace(/[\s-]+$/, '')
    : d === '8' ? n.replace(/^[A-Z]{3} \d+ [NSEW]B \[[\d.]+\]\s*/, '').replace(/\s*\(\d+\)$/, '').replace(/^[\d.]+\s*mi\s+/i, '').replace(/ OC Line$/, ' the Orange County line').replace(/ [NSEW]$/, '') : n); };

/** What each freeway message sign is showing. Blank signs and signs out of service are left out. */
const signs = defineAdapter({
  id: 'caltrans-message-signs',
  intervalMs: 5 * 60e3,
  staleAfterMs: 30 * 60e3,
  async poll(ctx) {
    ctx.setEntities(await districts(heldSigns, async (d) => { const now = Date.now(), out: Entity[] = [];
    for (const x of rows(await ctx.text(`${BASE}${d}/cms/cmsStatusD${d.padStart(2, '0')}.json`, { timeoutMs: 40e3 }), 'cms')) {
      const l = x.location ?? {}, m = x.message ?? {}, lat = +l.latitude, lon = +l.longitude;
      if (!yes(x.inService) || m.display === 'Blank' || /\btest\b/i.test(l.locationName) || !lat || !lon || !inBounds(lat, lon)) continue;
      const page = (p: any, n: number) => [1, 2, 3].map((i) => String(p?.[`phase${n}Line${i}`] ?? '').trim()).filter((t) => t && t !== 'Not Reported').join(' ');
      const pages = [page(m.phase1, 1), page(m.phase2, 2)].filter(Boolean); if (!pages.length) continue;
      // District 12 leaves out the route of a few, and names it at the end of the place: "0.81 S605"
      const r = x.recordTimestamp ?? {}, route = /\d/.test(l.route ?? '') ? l.route : `Route ${/[NSEW](\d+)\s*$/.exec(l.locationName ?? '')?.[1] ?? ''}`.trim();
      out.push({
        id: 'caltrans-message-signs:' + mark(d) + (d === '12' ? `${route}-${l.direction}-${l.postmile}` : x.index), kind: 'sign', source: 'caltrans-message-signs', basis: 'observed',
        label: plain(`${route}${DIR[l.direction] ?? ''}, ${signPlace(d, l.locationName)}`, 80), lat, lon,
        t: localTime(`${r.recordDate}T${r.recordTime}`) ?? now, expires: now + 20 * 60e3,
        props: { message: plain(pages.join(' / '), 200), route, place: spot(l.nearbyPlace) || undefined },
      });
    }
    return out; }));
  },
});

export default [closures, signs];
