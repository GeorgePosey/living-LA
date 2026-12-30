# Architecture

```
 public sources ──► adapters ──► store ──► SSE (1 Hz deltas) ──► browser
                       │           ├──► intelligence rules ──► observations
                       │           └──► SQLite: frames, events, env, health
 OSM · I3S · LiDAR ──► bake ──► 200 MB of compressed tiles ──► browser
```

## Engine and cities

The engine names no place. Everything about one city is in `cities/<id>/`, and `CITY` picks the folder (boston when unset).

```
 shared/ server/ web/ tools/     the engine
 registry/                       source records of the engine's own feeds
 cities/boston/
   city.json                     centre, bounds, time zone, airport, opening view, labels, words
   adapters/  registry/          the city's feeds and their source records
   rules.ts                      what the city notices across its sources
   bake.sh  bake/                its own bake recipe (a city without one is built from worldwide data)
   tiles.env                     the published tiles: file name, checksum, address
   boot.svg  static/  tests/     loading-screen skyline, pictures, and what must stay true of the city
```

`shared/city.ts` reads `city.json` once: the server from disk, the browser from a copy Vite inlines at build time. The loader
reads the city's feeds first and then the engine's, so a city can replace a worldwide feed with a better local one of the same
name. Starting a city: [docs/NEW_CITY.md](docs/NEW_CITY.md).

## Choices

| Question | Choice | Why |
|---|---|---|
| Renderer | Three.js, WebGL 2, hand-written shaders | The look is the product. MapLibre and deck.gl assume a map; we wanted one lighting model over everything. WebGPU would narrow reach for no visible gain here. |
| City data | Baked binary tiles, not vector tiles | Official building meshes, LiDAR heights and draped roads need offline work. PMTiles would still need a tessellator in the client. |
| Transport | Server-Sent Events | One-way, proxies well, reconnects simply. |
| Server | Plain Node HTTP, `better-sqlite3`, `ws` | Three runtime dependencies besides Three.js and tsx. |
| UI | No framework | About 400 lines of DOM. Every feed string goes through `textContent`. |

## Bake (`tools/bake` and `cities/boston/bake`, Python)

There are two recipes. Any place can be built from worldwide data (`tools/bake/world.sh`: OpenStreetMap, Overture, open elevation
tiles). Boston has its own (`cities/boston/bake.sh`), described here, which adds the City's 3D model and LiDAR.

1. `osm_extract` reads the OSM extract. `i3s_split` decodes Boston's official scene layer, welds, drops bottoms and duplicates.
2. `rasters` and `fill_dtm` mosaic LiDAR height-above-ground (2 m) and ground (10 m), filling gaps with Terrarium.
3. `bake` emits tiles, 18 processes, 5 minutes:
   - `g` ground 1 km: land cut to the true coast and terrain grid, land use, sidewalks, roads, rail; bridges follow LiDAR deck heights. Without LiDAR (the worldwide bake) `bridges` works a deck's height out
     from what it crosses, stands it on columns, draws the bridges a city lists with their own towers and arches, and writes `decks.json` for the vehicles
   - `b` buildings, full meshes with names; `m` simplified; `l` 4 km far; `f` 4 km far ground; `t` trees (LiDAR canopy maxima) and street lamps
   - `x` 4 km outlines of buildings a damage survey found destroyed, and what it found at each building in `r` (`surveys`, for a city that lists one)
   - `w` ground 16 km, on a map of more than 6 million height cells: large uses of land, waters and main roads only
   - heights are sixteenths of a metre in 16 bits; a tile with ground near 2,047 m is written from a level of its own, named in its head (`y0`)
4. `shore` (distance to land) and `shapes` (rail and bus lines with tunnels and viaducts).
5. `codec` rewrites every section as per-component deltas, zigzag and byte planes before gzip. That cuts the city by more than half,
   losslessly, and decodes in a worker in about 0.2 ms a tile. On a map of more than 6 million height cells (some 75 km square) it also
   splits the heights: `height.bin` keeps one in four, which is what the page opens with, and `h` has them all in squares of 16 km.

Local frame: metres east and south of the city's centre (42.3554 N, 71.0605 W for Boston), y up. `shared/geo.ts` and `tools/bake/geo.py`
both take it from `cities/<id>/city.json`.
Vertices are `SNORM16×4` + `UNORM8×4`, 12 bytes. Normalized formats matter: non-normalized ones are converted on the CPU by D3D and
Metal drivers and cost a factor of ten. Normals come from screen-space derivatives.


**Overlays.** A city may also bake lines and dots that are neither buildings nor feeds (an old shoreline, a flood line, power
lines): `o/meta.json` and one `o/<id>.json` each. Every one becomes a layer, off until switched on, drawn over the city
(`web/src/live/overlays.ts`). Boston's are made by `cities/boston/bake/overlays.py`.

**Wikipedia.** A record may name a Wikidata item (`wk`), and `r/wiki.json` lists the ones the records name. For those and no others
the server fetches an article's opening words and its picture's credit (`/city/wiki/<id>.json`) or the picture (`/city/wiki/<id>.jpg`)
when a card is opened. Boston's list comes from `cities/boston/bake/fetch_wiki.py`.

**Tours.** A city may bake a list of guided tours, `tours/tours.json`: stops with a place, text, and the addresses of a recording
and a picture, which the server relays (`/city/tours/audio/...`, `/city/tours/img/...`). The places panel lists them and a bar at the
foot of the screen runs one (`web/src/live/tours.ts`). Boston's come from `cities/boston/bake/tours.py`, which needs a free National
Park Service key at bake time only.

**The city in a year.** A city may bake, for each vertex of its building tiles, the year its building was built: `years/meta.json`
and `years/<kind>/<tx>_<ty>.bin` (runs of count and year). The building shader throws away a vertex whose year is later than the
one shown (`uYear`), in the picture and in the shadows alike; a tile without years always shows. The tiles are not changed, and
nothing is fetched until the slider is used. Boston's come from `cities/boston/bake/years.ts`, which works out which building each
connected piece of a tile's mesh belongs to.

**The city to come.** A city may bake the buildings that are approved or rising as one mesh, `future/meta.json` and
`future/mesh.bin`. A switch in the time panel shows them, lit like the rest and marked with floor lines
(`web/src/live/future.ts`). Boston's come from `cities/boston/bake/future.py`.

**A place before, after and now.** A city may bake what stood in a place before something happened to it, and what is being
built there since, as `change/meta.json` and one `change/<tx>_<ty>.bin` per kilometre (`web/src/live/change.ts`). The Analysis
map shows "now": the city's own tiles with what is finished or under construction added, each tile fetched once its homes would
be drawn. The Analysis panel, which only such a city has, moves between the three, and while it is open also shows what has a
permit and no more. "After" is the tiles alone; "before" adds the buildings that stood there, hides the outlines of the lost
ones and paints construction ground as homes again (`uWas` in `ground.ts`, so no tile is baked twice). The card of an outline
says how its lot is doing, or that no record was found. Los Angeles' come from `cities/la/bake/change.py`, which draws them with
the shapes of the city's own bake (`tools/bake/forms.py`); `cities/la/bake/refresh.sh` brings them up to date.

**The ground in the past.** A city may list maps and air photographs of earlier years in `past/maps.json` (where each covers, its zoom
levels, its tile address, who to credit). Nothing else is copied: the server relays a tile on request (`/city/past/<id>/<z>/<x>/<y>`)
and lets it be cached for a month, and the page lays the tiles in view on the ground (`web/src/live/pastmaps.ts`).
Boston's list is made by `cities/boston/bake/pastmaps.py`.

**Building records.** A city may bake a second, small layer beside its tiles: `r/meta.json` and one `r/<tx>_<ty>.json` per building
tile, giving each building (by its place in the tile) the public record of the lot it stands on. The tiles are not changed, and the
layer has its own version, so it can be rebuilt and deployed alone. The card loads one file on a click (`web/src/live/records.ts`).
Boston's are made by `cities/boston/bake/fetch_records.py` and `records.py`, the last two steps of its bake; either can be run alone.

## Renderer (`web/src/engine`)

- **tiles**: distance-based LOD. Far 4 km tiles stay until near tiles have loaded; a per-tile 16-bit mask discards covered cells
  (integer bit tests, since floating-point powers of two are not exact on every GPU). Far terrain and skyline is fetched in the background after the first
  view, nearest first, so no flight outruns the ground: all of a city, and as much of a county as the device's budget holds. On a large
  map, ground more than 70 km away is drawn from the 16 km tiles, which stand in for the 4 km ones the way those do for the near ones,
  and the skyline thins out with distance and ends at 110 km. Mid and far building tiles carry the real, vertex-clustered form of every tower, so the
  skyline never collapses to boxes. LRU eviction under a byte budget.
  Distance and culling go by the ground in each tile, not by the sea, so high country works like the coast.
- **heights**: the shader reads slopes, two bytes a point, from one texture for the whole map and, on a large map, from sixteen fine
  squares around the camera in another. `City.height` reads the same squares, so vehicles stand on the ground that is drawn.
- **trace**: outlines on the ground, drawn by the share of each pixel they cover, so they fade with distance and do not flicker.
  `tools/dev/shimmer.mjs` measures that.
- **ground**: one shader for all surfaces. Overlays use painter's order with no depth writes. Lane markings, a hierarchy of street
  light (arterials bright, side streets dim, park paths dark) and representative cars are procedural.
- **buildings**: facades, windows and occupancy by hour are procedural; the form is measured. Beyond window range a facade still
  shows its floors as bands, lit floor by floor at night. Named landmarks from the City's model get their known material
  (the gilded State House dome, the Hancock's mirror glass, white steeples, the CITGO sign).
- **water**: drawn after the land, so hidden water costs nothing. The city is rendered a second time, mirrored about the waterline
  at half resolution on alternate frames, and the water reflects it: once as a wave-broken mirror, and again as long columns that
  only true light sources throw toward the viewer. No shader features that depend on `flat` interpolation: Direct3D emulates them
  with geometry shaders.
- **sky**: solar and lunar ephemeris drive light; observed cloud, visibility, precipitation, snow depth, wind and tide bend it.
  City lights come up through sunset.
- **post**: HDR scene → AO → bloom → grade (AgX) at an internal resolution, then a contrast-adaptive sharpening pass resamples to
  the display's full resolution. The canvas always matches the display; a pixel budget per tier decides the internal size.
- **device**: four tiers set reach, density and the pixel budget. The frame loop sheds internal resolution in small steps before
  it ever drops a tier, and climbs back after a calm spell. Software rendering, missing WebGL 2 and repeated context loss get a film.
- The shadow map is fixed in the world and redrawn only when the view, the sun or the loaded city changes.

## Live client (`web/src/live`)

- **fleet**: each fix is projected onto its route; the displayed position chases the latest fix over one reporting interval, so motion is
  smooth and lags by about that much. Aircraft and vessels dead-reckon from reported velocity for at most 25 s.
  Nothing is extrapolated along a route beyond the last report. Underground trains are drawn translucent.
- **world**: glyphs with zoom thresholds and screen-space de-collision; venue light when an event is on.
- **local weather** (`localweather.ts`, for a city that has the feeds of `server/src/adapters/env/_weathermap.ts`): a model grid,
  airport stations and radar are blended for each place by `shared/weather.ts`. Temperatures are compared at sea level and put back at
  the height of the ground; a station pulls the model near it and at a like height; radar says where rain falls. The result is a small
  texture that sky, ground, trees and buildings read, and the reading under the title is the one for the place in view. Without the
  feeds, or once they are too old, the single `weather` reading holds everywhere. History playback uses the readings of that time.
- **Exaggeration:** models grow as you zoom out so they stay legible. Aircraft altitude is compressed above 250 m.

## Server (`server/src`)

- **Adapter** = `{ id, intervalMs, poll | stream }`, discovered from the file system. It gets a context, never the store.
- **Runner** schedules with jitter, backs off exponentially from at most a minute, honours `Retry-After`, uses conditional requests,
  tracks latency and newest observation, and marks quiet sources stale. A failing adapter cannot affect another.
- Sources slower than five minutes keep their last good result in SQLite, so a restart neither blanks the city nor re-polls everyone.
- **Streams**: each delta is deflated once with a full flush and the same bytes go to every viewer, so cost barely grows with the audience.
- **Guard**: per-visitor token buckets (IPv6 by /64), stream caps, a small gate around history and image work, body caches, header and
  request timeouts. History is served in aligned five-minute blocks that a CDN can cache. A watchdog thread restarts a stalled process.
- **Store** holds the normalized entity, event, env and observation maps, a grid spatial index, and coalesced per-field patches.
- **History**: a gzipped frame of every moving thing each 15 s (about 100 MB a day), events, env, observations. Limits in `.env`.
- **Intelligence** (`intel/engine.ts`, with each city's own `rules.ts`): rules run every 20 s and emit short sentences marked *observed*, *correlation* or *inferred*, with
  evidence ids. Baselines are running means kept in SQLite. No LLM is involved.
- **On demand**: departures for one station and camera or radar images are fetched through a shared cache. The image relay serves only
  URLs that live data currently references.

## What is not observed

Cars on streets (labeled simulated), window lights, street-lamp pools outside Boston, tree species, roof pitch of small houses outside
Boston, and lane counts where OSM has none. These are representative and never presented as data. Weather between stations and grid
points is an estimate.

## Failure behaviour

Provider down: last good data stays, marked stale, then expires. Server down: the city keeps rendering, the status line says so, and the client reconnects
with backoff to a fresh snapshot. Slow client: dropped and resynchronized. SQLite unavailable: live view continues without history.
