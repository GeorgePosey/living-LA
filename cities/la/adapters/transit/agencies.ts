import { csv, defineAdapter } from '../../../../server/src/core/adapter.ts';
import { inBounds, type Entity } from '../../../../shared/model.ts';
import { gtfsRoutes, unzip, vehiclePositions, type GtfsRoute } from '../../../../server/src/adapters/transit/_gtfs.ts';
import { kindOf } from '../../../../server/src/adapters/transit/gtfs-rt.ts';

/**
 * Buses and trains from every agency here that publishes GTFS-realtime vehicle positions. This is the engine's feed
 * (server/src/adapters/transit/gtfs-rt.ts) with three differences, which is why the agencies are listed here and not
 * under "transit" in city.json:
 *   - a vehicle past the edge of the map is left out. The engine keeps those within 0.05 degrees (about 5 km), which
 *     leaves buses hanging in the dark beyond the east side, where Foothill and Montebello run on.
 *   - a feed may need a key in the Authorization header. LA Metro's does (served by Swiftly), and stays dormant until
 *     SWIFTLY_API_KEY is in .env. THE METRO FEEDS HAVE NOT YET RUN WITH A KEY.
 *   - a feed may name a bus's trip and leave out its route (byTrip). The route is then looked up in the timetable.
 * Torrance's timetable is refused to programs, so its buses go by the route number in the feed.
 * Metro's lines are not drawn either until its vehicles run: add its two GTFS zips to bake.json "gtfs" then.
 */
const SWIFTLY = 'https://api.goswift.ly/real-time';
const FEEDS: { id: string; name: string; vehicles: string; gtfs?: string; byTrip?: boolean; key?: string }[] = [
  { id: 'ladot', name: 'LADOT Transit', vehicles: 'https://www.ladotbus.com/gtfs-rt/vehiclepositions', gtfs: 'https://ladotbus.com/gtfs', byTrip: true },
  { id: 'pasadena', name: 'Pasadena Transit', vehicles: 'https://rt.pasadenatransit.net/rtt/public/utility/gtfsrealtime.aspx/vehicleposition', gtfs: 'https://rt.pasadenatransit.net/rtt/public/utility/gtfs.aspx', byTrip: true },
  { id: 'burbank', name: 'BurbankBus', vehicles: 'https://rideburbankbus.com/gtfs-rt/vehiclepositions', gtfs: 'https://rideburbankbus.com/gtfs', byTrip: true },
  { id: 'foothill', name: 'Foothill Transit', vehicles: 'https://foothilltransit.rideralerts.com/myStop/GTFS-Realtime.ashx?Type=VehiclePosition', gtfs: 'https://foothilltransit.rideralerts.com/myStop/GTFS-Zip.ashx' },
  { id: 'montebello', name: 'Montebello Bus Lines', vehicles: 'https://mbl.rideralerts.com/infopoint/GTFS-Realtime.ashx?Type=VehiclePosition', gtfs: 'https://mbl.rideralerts.com/infopoint/gtfs-zip.ashx' },
  { id: 'long-beach', name: 'Long Beach Transit', vehicles: 'https://gtfs-rt.lbt.vontascloud.com/TMGTFSRealTimeWebService/Vehicle/VehiclePositions.pb', gtfs: 'https://rapid.nationalrtap.org/GTFSFileManagement/UserUploadFiles/14866/google_transit.zip' },
  { id: 'torrance', name: 'Torrance Transit', vehicles: 'https://www.mybusinfo.com/gtfsrt/vehicles' },
  { id: 'culver', name: 'Culver CityBus', vehicles: 'https://nextccbus.org/gtfsrt/vehicles', gtfs: 'https://web.culvercity.org/gtfs/gtfsexport.zip' },
  { id: 'norwalk', name: 'Norwalk Transit', vehicles: 'https://nts.rideralerts.com/InfoPoint/GTFS-Realtime.ashx?Type=VehiclePosition', gtfs: 'https://nts.rideralerts.com/InfoPoint/gtfs-zip.ashx' },
  { id: 'antelope-valley', name: 'Antelope Valley Transit', vehicles: 'https://track-it.avta.com/InfoPoint/GTFS-Realtime.ashx?Type=VehiclePosition', gtfs: 'https://track-it.avta.com/InfoPoint/gtfs-zip.ashx' },
  { id: 'santa-clarita', name: 'Santa Clarita Transit', vehicles: 'https://apps.santaclaritatransit.com/rtt/public/utility/gtfsrealtime.aspx/vehicleposition', gtfs: 'https://apps.santaclaritatransit.com/rtt/public/utility/gtfs.aspx', byTrip: true },
  { id: 'commerce', name: 'Commerce Municipal Bus Lines', vehicles: 'https://citycommbus.com/gtfs-rt/vehiclepositions', gtfs: 'https://citycommbus.com/gtfs', byTrip: true },
  { id: 'beach-cities', name: 'Beach Cities Transit', vehicles: 'https://redondobeachbct.com/gtfs-rt/vehiclepositions', gtfs: 'https://redondobeachbct.com/gtfs', byTrip: true },
  { id: 'monterey-park', name: 'Monterey Park Spirit Bus', vehicles: 'https://passio3.com/montereyp/passioTransit/gtfs/realtime/vehiclePositions', gtfs: 'https://passio3.com/montereyp/passioTransit/gtfs/google_transit.zip' },
  { id: 'metro-bus', name: 'LA Metro', vehicles: `${SWIFTLY}/lametro/gtfs-rt-vehicle-positions`, gtfs: 'https://gitlab.com/LACMTA/gtfs_bus/raw/master/gtfs_bus.zip', key: 'SWIFTLY_API_KEY' },
  { id: 'metro-rail', name: 'LA Metro Rail', vehicles: `${SWIFTLY}/lametro-rail/gtfs-rt-vehicle-positions`, gtfs: 'https://gitlab.com/LACMTA/gtfs_rail/raw/master/gtfs_rail.zip', key: 'SWIFTLY_API_KEY' },
];

export default FEEDS.map((f) => {
  const id = 'transit-' + f.id; let routes: { at: number; r: Record<string, GtfsRoute>; trips: Map<string, string> } | undefined;
  return defineAdapter({
    id,
    intervalMs: 15e3,
    staleAfterMs: 120e3,
    requires: f.key ? [f.key] : undefined,
    async poll(ctx) {
      const d = vehiclePositions(await ctx.buffer(f.vehicles, { timeoutMs: 12e3, headers: f.key ? { authorization: ctx.secret(f.key)! } : undefined })), now = Date.now();
      if (!routes || now - routes.at > 24 * 3600e3) {
        // the timetable is read once a day; if it cannot be had, what is known stays and it is asked for again in an hour
        const got = f.gtfs ? await ctx.buffer(f.gtfs, { timeoutMs: 90e3 }).then((zip) => ({ r: gtfsRoutes(zip), trips: new Map(f.byTrip ? csv(unzip(zip, ['trips.txt'])['trips.txt'] ?? '').map((t) => [t.trip_id, t.route_id] as const) : []) })).catch(() => undefined) : { r: {}, trips: new Map<string, string>() };
        routes = got ? { at: now, ...got } : { at: now - 23 * 3600e3, r: routes?.r ?? {}, trips: routes?.trips ?? new Map() };
      }
      const out: Entity[] = [];
      for (const v of d.vehicles) {
        if (!v.id || !inBounds(v.lat, v.lon)) continue;
        const t = v.t ?? d.t ?? now; if (now - t > 10 * 60e3) continue;
        const route = v.route ?? (v.trip ? routes.trips.get(v.trip) : undefined), r = route ? routes.r[route] : undefined, kind = kindOf(r?.type), rail = kind !== 'bus';
        const short = r ? r.short ?? r.name.replace(/^route\s+/i, '') : route ?? '', name = r?.name || short;
        out.push({
          id: `${id}:${v.id}`, kind, source: id, basis: 'observed', label: rail ? name || f.name : short || f.name,
          lat: v.lat, lon: v.lon, heading: v.bearing, speed: v.speed, t, expires: now + 90e3,
          props: { route: rail ? route : short || route, routeName: name || undefined, agency: f.name, vehicle: v.label ?? v.id, color: r?.color, trip: v.trip },
        });
      }
      ctx.setEntities(out);
    },
  });
});
