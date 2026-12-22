# Data sources

Generated 2026-12-22 04:25 UTC by `npm run registry` from the registry files and a running server. Do not edit by hand; edit the registry.

**22 sources investigated.** 15 integrated with no credentials, 7 integrated but waiting for a key, 0 baked into the city, 0 verified but not integrated, 0 restricted by terms or access, 0 unavailable, 0 rejected. At generation time 17 adapters were healthy and 0 were failing.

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

## Integrated (15)

| Source | Provider | Class | State | Age | Response | License | Known limitations |
|---|---|---|---|---|---|---|---|
| [Live aircraft positions (adsb.fi, fallback adsb.lol)](https://github.com/adsbfi/opendata) | adsb.fi / adsb.lol | live | ok | 2 s | 390 ms | adsb.fi: personal, non-commercial use, must cite and link a… | PIA, LADD, military, government, police, medical and unowned rotorcraft are withheld. Private aircraft carry a salted id and no registratio… |
| [Earthquakes](https://earthquake.usgs.gov/fdsnws/event/1/) | USGS | live | ok | 76 min | 595 ms | US Government work, public domain | Small events can appear hours later, after review. |
| [Wildlife seen in the last 48 h](https://api.inaturalist.org/v2/docs/) | iNaturalist | near-real-time | ok | 55 min | 0.69 to 1.2 s | per observation, mostly CC BY-NC | People excluded by taxon. Positions rounded to 100 m, obscured ones to 0.1 degree and kept obscured. No observer names; photos only when CC… |
| [Asteroid close approaches](https://ssd-api.jpl.nasa.gov/doc/cad.html) | NASA JPL CNEOS | scheduled | ok | 3 h | 0.36 to 0.64 s | US Government work, public domain | Sizes are a range inferred from brightness. |
| [Moon, planets, meteor showers, eclipses](https://www.imo.net/) | Computed (Meeus; JPL approximate elemen… | scheduled | ok | 0 s | – | own computation | Moon 0.02 degree, planets a few arcminutes; planet magnitudes rough. |
| [Satellites overhead and ISS/Tiangong/Hubble passes](https://celestrak.org/NORAD/documentation/gp-data-formats.php) | CelesTrak + local SGP4 | live | ok | 0 s | 0.46 to 3.8 s | free, credit CelesTrak (as commonly published by the provid… | Basis is estimated. Near-Earth orbits only. Elements refreshed every 6 h (limit 1 per 2 h). Reboosts shift passes by seconds to minutes unt… |
| [Caltrans changeable message signs, District 7](https://cwwp2.dot.ca.gov/documentation/) | California Department of Transportation… | live | ok | 0 s | 270 ms | Caltrans open data; conditions of use not read in this test… | Blank signs and signs out of service are left out. Many signs carry safety slogans, not traffic news. |
| [Caltrans lane closures, District 7](https://cwwp2.dot.ca.gov/documentation/) | California Department of Transportation… | live | ok | 5 min | 3455 ms | Caltrans open data; conditions of use not read in this test… | Without the crew's 10-97 report a closure is shown as scheduled, not observed: the file says what was approved, and crews often start late … |
| [BurbankBus buses](https://rideburbankbus.com/) | City of Burbank | live | ok | 3 s | 117 ms | Terms not read in this test; read them before going public | The address was found by convention and the Mobility Database's static listing, not from a page where the agency documents it. |
| [Foothill Transit buses](https://www.foothilltransit.org/) | Foothill Transit | live | ok | 41 s | 224 ms | Terms not read in this test; read them before going public | The address was found by convention and the Mobility Database's static listing, not from a page where the agency documents it. |
| [LADOT DASH and Commuter Express buses](https://www.ladottransit.com/) | Los Angeles Department of Transportation | live | ok | 1 s | 270 ms | Terms not read in this test; read them before going public | The address was found by convention and the Mobility Database's static listing, not from a page where the agency documents it. Vehicles cam… |
| [Montebello Bus Lines buses](https://www.montebelloca.gov/departments/transportation) | City of Montebello | live | ok | 28 s | 132 ms | Terms not read in this test; read them before going public | The address was found by convention and the Mobility Database's static listing, not from a page where the agency documents it. |
| [Pasadena Transit buses](https://www.cityofpasadena.net/pasadena-transit/) | City of Pasadena | live | ok | 2 s | 217 ms | Terms not read in this test; read them before going public | The address was found by convention and the Mobility Database's static listing, not from a page where the agency documents it. |
| [Open Waters AIS](https://openwaters.io/api/ais/) | Open Waters | live | ok | 5 s | 842 ms | Free personal use, beta, no SLA. Volunteer-receiver data CC… | Depends on volunteer receivers near the harbor; one station supplies most positions. Aids to navigation and base stations are dropped. Boat… |
| [Current weather at the city's centre](https://open-meteo.com/en/docs) | Open-Meteo | near-real-time | ok | 3 min | – | CC BY 4.0, non-commercial free tier | A weather model, not a station: readings are marked estimated. A city with its own weather service replaces this feed with one of the same … |
