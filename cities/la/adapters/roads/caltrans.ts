import { defineAdapter, distM, localTime, plain } from '../../../../server/src/core/adapter.ts';
import { inBounds, type CityEvent, type Entity } from '../../../../shared/model.ts';

/**
 * Caltrans District 7 (Los Angeles and Ventura counties), from the department's open data files at cwwp2.dot.ca.gov:
 * the lane closure system and the changeable message signs over the freeways. No key.
 */
const BASE = 'https://cwwp2.dot.ca.gov/data/d7';
/** the files open with a byte-order mark on some days, which JSON.parse refuses */
const rows = (s: string, key: string): any[] => (JSON.parse(s.replace(/^﻿/, '')).data ?? []).map((r: any) => r[key]).filter(Boolean);
const lower = (s: unknown) => String(s ?? '').trim().toLowerCase();
const DIR: Record<string, string> = { North: ' northbound', South: ' southbound', East: ' eastbound', West: ' westbound' };

/** Closures that are in force now. The file lists every request for the coming weeks, about 8 MB, so it is read every 15 minutes. */
const closures = defineAdapter({
  id: 'caltrans-lane-closures',
  intervalMs: 15 * 60e3,
  staleAfterMs: 60 * 60e3,
  async poll(ctx) {
    const now = Date.now(), out: CityEvent[] = [];
    for (const x of rows(await ctx.text(`${BASE}/lcs/lcsStatusD07.json`, { timeoutMs: 60e3, maxBytes: 30e6 }), 'lcs')) {
      const c = x.closure ?? {}, w = c.closureTimestamp ?? {}, b = x.location?.begin ?? {}, e = x.location?.end ?? {};
      // 1022 is a cancelled request and 1098 a closure the crew has picked up
      if (c.code1022?.isCode1022 === 'true' || c.code1098?.isCode1098 === 'true') continue;
      const start = +w.closureStartEpoch * 1000, end = w.isClosureEndIndefinite === 'true' ? undefined : +w.closureEndEpoch * 1000 || undefined;
      if (!start || start > now || (end && end < now)) continue;
      const lat = +b.beginLatitude, lon = +b.beginLongitude; if (!lat || !lon || !inBounds(lat, lon)) continue;
      const full = c.typeOfClosure === 'Full', main = c.facility === 'Mainline', road = `${b.beginRoute || 'Road'}${DIR[x.location?.travelFlowDirection] ?? ''}`;
      const conn = /Connector/.test(c.facility) && !!e.endLocationName && e.endLocationName !== b.beginLocationName;
      const part = main || c.facility === 'Conventional Hwy' ? '' : ' ' + lower(c.facility);
      const what = full ? 'closed' : c.lanesClosed ? `lane${/,/.test(c.lanesClosed) ? 's' : ''} ${c.lanesClosed} of ${c.totalExistingLanes} closed` : 'lanes closed';
      // only the two ends are given: over a longer stretch, a straight line between them would leave the road and cross the houses
      const path = +e.endLatitude && +e.endLongitude && distM(lat, lon, +e.endLatitude, +e.endLongitude) < 3000 ? [[lat, lon], [+e.endLatitude, +e.endLongitude]] : undefined;
      out.push({
        id: 'caltrans-lane-closures:' + x.index, kind: full ? 'road-closure' : 'construction', source: 'caltrans-lane-closures',
        // 1097 is the crew reporting the closure in place; without it this is the approved schedule
        basis: c.code1097?.isCode1097 === 'true' ? 'observed' : 'scheduled',
        // a connector's two ends are the two freeways it joins, so it reads better as "to" than "at"
        title: plain(`${road}${part} ${conn ? 'to ' + e.endLocationName : 'at ' + (b.beginLocationName || b.beginNearbyPlace || 'postmile ' + b.beginPostmile)}: ${what}`, 110),
        detail: plain([c.typeOfWork, !conn && e.endLocationName && e.endLocationName !== b.beginLocationName ? 'to ' + e.endLocationName : '', c.durationOfClosure === 'Long Term' ? 'long term' : ''].filter(Boolean).join(', '), 200) || undefined,
        lat, lon, place: b.beginNearbyPlace || undefined, t: +x.recordTimestamp?.recordEpoch * 1000 || now, start, end,
        severity: full && main ? 2 : full && /Connector/.test(c.facility) || main ? 1 : 0, expires: now + 40 * 60e3,
        props: { route: b.beginRoute, facility: c.facility, work: c.typeOfWork, lanes: c.lanesClosed || undefined, of: c.totalExistingLanes || undefined, path },
      });
    }
    // one ramp is often on several requests at once (each lane, each crew); the visitor needs it once
    const seen = new Set<string>(), one = out.sort((a, b) => b.severity - a.severity || (a.basis === 'observed' ? 0 : 1) - (b.basis === 'observed' ? 0 : 1)).filter((e) => { const k = `${e.title}|${e.lat?.toFixed(4)}|${e.lon?.toFixed(4)}`; return !seen.has(k) && !!seen.add(k); });
    ctx.setEvents(one.slice(0, 350));
  },
});

/** "S/O EL SEGUNDO BLVD" is written "south of El Segundo Blvd" */
const SIDE: Record<string, string> = { N: 'north of', S: 'south of', E: 'east of', W: 'west of' };
export const spot = (s: unknown) => String(s ?? '').trim().replace(/\b([NSEW])\/O\b/gi, (_, d) => SIDE[d.toUpperCase()]).replace(/\b[A-Z]{2,}\b(?!-\d)/g, (w) => (/^([NSEW]B|JCT|SR|US)$/.test(w) ? w : w[0] + w.slice(1).toLowerCase()));

/** What each freeway message sign is showing. Blank signs and signs out of service are left out. */
const signs = defineAdapter({
  id: 'caltrans-message-signs',
  intervalMs: 5 * 60e3,
  staleAfterMs: 30 * 60e3,
  async poll(ctx) {
    const now = Date.now(), out: Entity[] = [];
    for (const x of rows(await ctx.text(`${BASE}/cms/cmsStatusD07.json`, { timeoutMs: 40e3 }), 'cms')) {
      const l = x.location ?? {}, m = x.message ?? {}, lat = +l.latitude, lon = +l.longitude;
      if (x.inService !== 'true' || m.display === 'Blank' || !lat || !lon || !inBounds(lat, lon)) continue;
      const page = (p: any, n: number) => [1, 2, 3].map((i) => String(p?.[`phase${n}Line${i}`] ?? '').trim()).filter(Boolean).join(' ');
      const pages = [page(m.phase1, 1), page(m.phase2, 2)].filter(Boolean); if (!pages.length) continue;
      const r = x.recordTimestamp ?? {};
      out.push({
        id: 'caltrans-message-signs:' + x.index, kind: 'sign', source: 'caltrans-message-signs', basis: 'observed',
        label: plain(`${l.route}${DIR[l.direction] ?? ''}, ${spot(l.locationName)}`, 80), lat, lon,
        t: localTime(`${r.recordDate}T${r.recordTime}`) ?? now, expires: now + 20 * 60e3,
        props: { message: plain(pages.join(' / '), 200), route: l.route, place: l.nearbyPlace || undefined },
      });
    }
    ctx.setEntities(out);
  },
});

export default [closures, signs];
