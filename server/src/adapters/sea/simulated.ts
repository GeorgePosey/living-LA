import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { defineAdapter } from '../../core/adapter.ts';
import { CITY_DIR } from '../../core/load.ts';
import type { Entity } from '../../../../shared/model.ts';
import type { Fix, Ship, Ships } from '../../../../shared/ships.ts';
import { NAV, nice } from './_ais.ts';

/** The run a ship is in at `s` seconds into the loop, and how far into the run that is. A run that went past the loop's end is still on at the start of the next round. */
export function runAt(x: Ship, s: number, loop: number): [run: number, t: number] | null {
  for (const t of [s, s + loop]) { const j = x.r.findIndex((q) => t >= q[0][0] && t <= q[q.length - 1][0]); if (j >= 0) return [j, t]; }
  return null;
}

/** Where a ship is at `s`, between the two positions before and after. */
export function between(q: Fix[], s: number) {
  let a = 0, b = q.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (q[m][0] <= s) a = m; else b = m; }
  const A = q[a], B = q[b], k = B[0] > A[0] ? (s - A[0]) / (B[0] - A[0]) : 0, lat = (A[1] + (B[1] - A[1]) * k) / 1e5, lon = (A[2] + (B[2] - A[2]) * k) / 1e5;
  const e = (B[2] - A[2]) * 1.11320 * Math.cos(lat * Math.PI / 180), n = (B[1] - A[1]) * 1.1095, v = B[0] > A[0] ? Math.hypot(e, n) / (B[0] - A[0]) : 0, course = ((Math.atan2(e, n) * 180) / Math.PI + 360) % 360;
  // the bow is where the ship's compass says: one backing into its berth does not turn round for it. Without a compass it is where the ship goes
  const near = k < 0.5 ? A : B, moving = v > 0.3, bow = A[4] < 0 || B[4] < 0 ? near[4] : (A[4] + (((B[4] - A[4] + 540) % 360) - 180) * k + 360) % 360, heading = bow >= 0 ? bow : moving ? course : undefined;
  return { lat, lon, speed: moving ? v : 0, heading, nav: near[5], course: moving && heading != null && Math.abs(((course - heading + 540) % 360) - 180) > 12 ? Math.round(course) : undefined };
}

export function shipsAt(d: Ships, t: number, source: string): Entity[] {
  const loop = d.loop!, s = (t / 1000) % loop, out: Entity[] = [];
  d.ships.forEach((x, i) => {
    const on = runAt(x, s, loop); if (!on) return; const [j, u] = on, p = between(x.r[j], u), trip = x.g?.[j]?.filter((g) => g[0] <= u).pop();
    // a ship that lies still is told again every five minutes, not every time
    const at = p.speed ? t : Math.floor(t / 300e3) * 300e3;
    // a crew often forgets to change the status it sends: a ship on its way is neither moored, at anchor nor aground
    const nav = p.speed > 1 && [1, 5, 6].includes(p.nav) ? 0 : p.nav;
    out.push({ id: `${source}:${i}`, kind: 'vessel', source, basis: 'simulated', label: x.n ? nice(x.n) : x.y, lat: p.lat, lon: p.lon, heading: p.heading == null ? undefined : Math.round(p.heading), speed: p.speed, t: at, expires: at + 15 * 60e3,
      props: { class: x.k, type: x.y, status: nav >= 0 ? NAV[nav] : undefined, length: x.l, beam: x.b, draft: x.d, course: p.course, trip: trip && d.start + trip[1] * 1000 } });
  });
  return out;
}

const file = join(CITY_DIR, 'ships.json');
/** Simulated ships, for a harbor no live feed hears: each follows a trip that a real ship made, at another time. Nothing is asked of anyone: the file is the city's own. */
const simulated = defineAdapter({
  id: 'ships-simulated',
  intervalMs: 15e3,
  async poll(ctx) { ctx.setEntities(shipsAt((plan ??= JSON.parse(readFileSync(file, 'utf8'))), Date.now(), 'ships-simulated')); },
});
let plan: Ships | undefined;
export default existsSync(file) ? [simulated] : [];
