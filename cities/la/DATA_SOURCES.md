# Data sources

Generated 2026-12-30 02:50 UTC by `npm run registry` from the registry files and a running server. Do not edit by hand; edit the registry.

**34 sources investigated.** 27 integrated with no credentials, 7 integrated but waiting for a key, 0 baked into the city, 0 verified but not integrated, 0 restricted by terms or access, 0 unavailable, 0 rejected. At generation time 27 adapters were healthy and 0 were failing.

Classes: *live*, *near-real-time*, *scheduled*, *historical*, *static*, *simulated*. "Age" is how old the newest observation was when we last heard from the source. Full fields (endpoints, limits, licenses, caveats) are in the registry files and in the app under data sources.

## Waiting for a key

| Source | What it adds | To activate |
|---|---|---|
| Traffic flow vector tiles | Vector tiles: speed relative to free flow, closures | TOMTOM_API_KEY (free, no card) |
| Traffic incidents | JSON | TOMTOM_API_KEY |
| LA Metro buses | GTFS-realtime vehicle positions | SWIFTLY_API_KEY |
| LA Metro rail | GTFS-realtime vehicle positions | SWIFTLY_API_KEY |
| Birds | JSON | EBIRD_API_KEY |
| AIS Stream | AIS position and static messages over websocket | AISSTREAM_API_KEY (free at aisstream.io) |
| AISHub data exchange | Latest vessel positions JSON | AISHUB_USERNAME (run and share an AIS receiver) |

## Integrated (27)

| Source | Provider | Class | State | Age | Response | License | Known limitations |
|---|---|---|---|---|---|---|---|
| [Live aircraft positions (adsb.fi, fallback adsb.lol)](https://github.com/adsbfi/opendata) | adsb.fi / adsb.lol | live | ok | 2 s | 286 ms | adsb.fi: personal, non-commercial use, must cite and link a… | PIA, LADD, military, government, police, medical and unowned rotorcraft are withheld. Private aircraft carry a salted id and no registratio… |
| [Earthquakes](https://earthquake.usgs.gov/fdsnws/event/1/) | USGS | live | ok | 23 min | 0.29 s | US Government work, public domain | Small events can appear hours later, after review. |
| [Wildlife seen in the last 48 h](https://api.inaturalist.org/v2/docs/) | iNaturalist | near-real-time | ok | 34 min | 0.69 to 1.2 s | per observation, mostly CC BY-NC | People excluded by taxon. Positions rounded to 100 m, obscured ones to 0.1 degree and kept obscured. No observer names; photos only when CC… |
| [Asteroid close approaches](https://ssd-api.jpl.nasa.gov/doc/cad.html) | NASA JPL CNEOS | scheduled | ok | – | 0.36 to 0.64 s | US Government work, public domain | Sizes are a range inferred from brightness. |
| [Moon, planets, meteor showers, eclipses](https://www.imo.net/) | Computed (Meeus; JPL approximate elemen… | scheduled | ok | 0 s | – | own computation | Moon 0.02 degree, planets a few arcminutes; planet magnitudes rough. |
| [Satellites overhead and ISS/Tiangong/Hubble passes](https://celestrak.org/NORAD/documentation/gp-data-formats.php) | CelesTrak + local SGP4 | live | ok | 0 s | 162 ms | free, credit CelesTrak (as commonly published by the provid… | Basis is estimated. Near-Earth orbits only. Elements refreshed every 6 h (limit 1 per 2 h). Reboosts shift passes by seconds to minutes unt… |
| [Caltrans changeable message signs, District 7](https://cwwp2.dot.ca.gov/documentation/) | California Department of Transportation… | live | ok | 0 s | – | Caltrans Conditions of Use (dot.ca.gov/conditions-of-use, d… | Blank signs and signs out of service are left out. Many signs carry safety slogans, not traffic news. |
| [Caltrans lane closures, District 7](https://cwwp2.dot.ca.gov/documentation/) | California Department of Transportation… | live | ok | 8 min | – | Caltrans Conditions of Use (dot.ca.gov/conditions-of-use, d… | Without the crew's 10-97 report a closure is shown as scheduled, not observed: the file says what was approved, and crews often start late … |
| [Antelope Valley Transit buses](https://www.avta.com/) | Antelope Valley Transit Authority | live | ok | 29 s | 143 ms | Public address in the Mobility Database, no key; no terms p… | None seen yet. |
| [Beach Cities Transit buses](https://redondobeachbct.com/) | City of Redondo Beach | live | ok | 2 s | 115 ms | Public address in the Mobility Database, no key; no terms p… | The feed leaves the route out; it is looked up from the trip. |
| [BurbankBus buses](https://rideburbankbus.com/) | City of Burbank | live | ok | 2 s | 157 ms | Terms not read in this test; read them before going public | The address was found by convention and the Mobility Database's static listing, not from a page where the agency documents it. |
| [Commerce Municipal Bus Lines buses](https://citycommbus.com/) | City of Commerce | live | ok | 2 s | 166 ms | Public address in the Mobility Database, no key; no terms p… | The feed leaves the route out; it is looked up from the trip. |
| [Culver CityBus buses](https://www.culvercitybus.com/) | Culver CityBus | live | ok | 3 s | 42 ms | Public address in the Mobility Database, no key; no terms p… | None seen yet. |
| [Foothill Transit buses](https://www.foothilltransit.org/) | Foothill Transit | live | ok | 25 s | 163 ms | Foothill Transit Developer License Agreement, not read. Its… | The address was found by convention and the Mobility Database's static listing, not from a page where the agency documents it. |
| [LADOT DASH and Commuter Express buses](https://www.ladottransit.com/) | Los Angeles Department of Transportation | live | ok | 1 s | 415 ms | LADOT GTFS terms (ladottransit.com/?p=1842), seen in a sear… | The address was found by convention and the Mobility Database's static listing, not from a page where the agency documents it. Vehicles cam… |
| [Long Beach Transit buses](https://ridelbt.com/gtfs-feed/) | Long Beach Transit | live | ok | 13 s | 456 ms | The agency publishes the address on its GTFS page, with an … | The Mobility Database still lists the old address, which no longer exists. |
| [Montebello Bus Lines buses](https://www.montebelloca.gov/departments/transportation) | City of Montebello | live | ok | 30 s | 139 ms | Terms not read in this test; read them before going public | The address was found by convention and the Mobility Database's static listing, not from a page where the agency documents it. |
| [Monterey Park Spirit Bus](https://www.montereypark.ca.gov/) | City of Monterey Park | live | ok | 2 s | 296 ms | Public address in the Mobility Database, no key; no terms p… | None seen yet. |
| [Norwalk Transit buses](https://www.norwalk.org/) | Norwalk Transit System | live | ok | 3 s | 139 ms | Public address in the Mobility Database, no key; no terms p… | None seen yet. |
| [Pasadena Transit buses](https://www.cityofpasadena.net/pasadena-transit/) | City of Pasadena | live | ok | 7 s | 215 ms | Terms not read in this test; read them before going public | The address was found by convention and the Mobility Database's static listing, not from a page where the agency documents it. |
| [Santa Clarita Transit buses](https://santaclaritatransit.com/) | City of Santa Clarita Transit | live | ok | 19 s | 118 ms | Public address in the Mobility Database, no key; no terms p… | The feed leaves the route out; it is looked up from the trip. |
| [Torrance Transit buses](https://transit.torranceca.gov/) | Torrance Transit | live | ok | 31 s | 389 ms | Public address in the Mobility Database, no key; no terms p… | Its timetable is refused to programs (HTTP 403), so buses go by the route number in the feed and its lines are not drawn. |
| [Open Waters AIS](https://openwaters.io/api/ais/) | Open Waters | live | ok | 5 min | 824 ms | Free personal use, beta, no SLA. Volunteer-receiver data CC… | Depends on volunteer receivers near the harbor; one station supplies most positions. Aids to navigation and base stations are dropped. Boat… |
| [Airport and mountain weather stations](https://aviationweather.gov/data/api/) | NOAA/NWS Aviation Weather Center | near-real-time | ok | 5 min | 420 ms | US public domain | Some stations leave out cloud or visibility. Automatic ones see no cloud above about 12,000 feet. |
| [Current weather at 110 places across the county](https://open-meteo.com/en/docs) | Open-Meteo | near-real-time | ok | 5 min | 363 ms | CC BY 4.0, non-commercial free tier | A weather model, not a station: readings are marked estimated. Corrected near the stations of weather-stations and for the height of the gr… |
| [Current weather at the city's centre](https://open-meteo.com/en/docs) | Open-Meteo | near-real-time | ok | 11 min | – | CC BY 4.0, non-commercial free tier | A weather model, not a station: readings are marked estimated. A city with its own weather service replaces this feed with one of the same … |
| [Rain radar](https://opengeo.ncep.noaa.gov/geoserver/www/index.html) | NOAA/NWS | live | ok | 2 min | 196 ms | US public domain | Reads echoes, not drops: a beam can pass over low drizzle, so a station's own report of rain counts beside it. |
