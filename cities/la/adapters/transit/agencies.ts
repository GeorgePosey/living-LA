import { defineAdapter } from '../../../../server/src/core/adapter.ts';
import { inBounds, type Entity } from '../../../../shared/model.ts';
import { gtfsRoutes, vehiclePositions, type GtfsRoute } from '../../../../server/src/adapters/transit/_gtfs.ts';
import { kindOf } from '../../../../server/src/adapters/transit/gtfs-rt.ts';

/**
 * Buses and trains from every agency here that publishes GTFS-realtime vehicle positions. This is the engine's feed
 * (server/src/adapters/transit/gtfs-rt.ts) with two differences, which is why the agencies are listed here and not
 * under "transit" in city.json:
 *   - a vehicle past the edge of the map is left out. The engine keeps those within 0.05 degrees (about 5 km), which
 *     leaves buses hanging in the dark beyond the east side, where Foothill and Montebello run on.
 *   - a feed may need a key in the Authorization header. LA Metro's does (served by Swiftly), and stays dormant until
 *     SWIFTLY_API_KEY is in .env. THE METRO FEEDS HAVE NOT YET RUN WITH A KEY.
 * Metro's lines are not drawn either until its vehicles run: add its two GTFS zips to bake.json "gtfs" then.
 */
const SWIFTLY = 'https://api.goswift.ly/real-time';
const FEEDS: { id: string; name: string; vehicles: string; gtfs: string; key?: string }[] = [
  { id: 'ladot', name: 'LADOT Transit', vehicles: 'https://www.ladotbus.com/gtfs-rt/vehiclepositions', gtfs: 'https://ladotbus.com/gtfs' },
  { id: 'pasadena', name: 'Pasadena Transit', vehicles: 'https://rt.pasadenatransit.net/rtt/public/utility/gtfsrealtime.aspx/vehicleposition', gtfs: 'https://rt.pasadenatransit.net/rtt/public/utility/gtfs.aspx' },
  { id: 'burbank', name: 'BurbankBus', vehicles: 'https://rideburbankbus.com/gtfs-rt/vehiclepositions', gtfs: 'https://rideburbankbus.com/gtfs' },
  { id: 'foothill', name: 'Foothill Transit', vehicles: 'https://foothilltransit.rideralerts.com/myStop/GTFS-Realtime.ashx?Type=VehiclePosition', gtfs: 'https://foothilltransit.rideralerts.com/myStop/GTFS-Zip.ashx' },
  { id: 'montebello', name: 'Montebello Bus Lines', vehicles: 'https://mbl.rideralerts.com/infopoint/GTFS-Realtime.ashx?Type=VehiclePosition', gtfs: 'https://mbl.rideralerts.com/infopoint/gtfs-zip.ashx' },
  { id: 'metro-bus', name: 'LA Metro', vehicles: `${SWIFTLY}/lametro/gtfs-rt-vehicle-positions`, gtfs: 'https://gitlab.com/LACMTA/gtfs_bus/raw/master/gtfs_bus.zip', key: 'SWIFTLY_API_KEY' },
  { id: 'metro-rail', name: 'LA Metro Rail', vehicles: `${SWIFTLY}/lametro-rail/gtfs-rt-vehicle-positions`, gtfs: 'https://gitlab.com/LACMTA/gtfs_rail/raw/master/gtfs_rail.zip', key: 'SWIFTLY_API_KEY' },
];

export default FEEDS.map((f) => {
  const id = 'transit-' + f.id; let routes: { at: number; r: Record<string, GtfsRoute> } | undefined;
  return defineAdapter({
    id,
    intervalMs: 15e3,
    staleAfterMs: 120e3,
    requires: f.key ? [f.key] : undefined,
    async poll(ctx) {
      const d = vehiclePositions(await ctx.buffer(f.vehicles, { timeoutMs: 12e3, headers: f.key ? { authorization: ctx.secret(f.key)! } : undefined })), now = Date.now();
      if (!routes || now - routes.at > 24 * 3600e3) {
        const r = await ctx.buffer(f.gtfs, { timeoutMs: 90e3 }).then(gtfsRoutes).catch(() => undefined);
        routes = r ? { at: now, r } : { at: now - 23 * 3600e3, r: routes?.r ?? {} };
      }
      const out: Entity[] = [];
      for (const v of d.vehicles) {
        if (!v.id || !inBounds(v.lat, v.lon)) continue;
        const t = v.t ?? d.t ?? now; if (now - t > 10 * 60e3) continue;
        const r = v.route ? routes.r[v.route] : undefined, kind = kindOf(r?.type), rail = kind !== 'bus';
        const short = r?.short ?? v.route ?? '', name = r?.name || short;
        out.push({
          id: `${id}:${v.id}`, kind, source: id, basis: 'observed', label: rail ? name || f.name : short || f.name,
          lat: v.lat, lon: v.lon, heading: v.bearing, speed: v.speed, t, expires: now + 90e3,
          props: { route: rail ? v.route : short || v.route, routeName: name || undefined, agency: f.name, vehicle: v.label ?? v.id, color: r?.color, trip: v.trip },
        });
      }
      ctx.setEntities(out);
    },
  });
});
