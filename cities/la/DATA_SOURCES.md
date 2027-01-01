# Data sources

Generated 2027-01-01 22:05 UTC by `npm run registry` from the registry files and a running server. Do not edit by hand; edit the registry.

**48 sources investigated.** 34 integrated with no credentials, 5 integrated but waiting for a key, 9 baked into the city, 0 verified but not integrated, 0 restricted by terms or access, 0 unavailable, 0 rejected. At generation time 34 adapters were healthy and 0 were failing.

Classes: *live*, *near-real-time*, *scheduled*, *historical*, *static*, *simulated*. "Age" is how old the newest observation was when we last heard from the source. Full fields (endpoints, limits, licenses, caveats) are in the registry files and in the app under data sources.

## Waiting for a key

| Source | What it adds | To activate |
|---|---|---|
| Traffic flow vector tiles | Vector tiles: speed relative to free flow, closures | TOMTOM_API_KEY (free, no card) |
| Traffic incidents | JSON | TOMTOM_API_KEY |
| LA Metro buses | GTFS-realtime vehicle positions | SWIFTLY_API_KEY |
| LA Metro rail | GTFS-realtime vehicle positions | SWIFTLY_API_KEY |
| Birds | JSON | EBIRD_API_KEY |

## Integrated (34)

| Source | Provider | Class | State | Age | Response | License | Known limitations |
|---|---|---|---|---|---|---|---|
| [Live aircraft positions (adsb.fi, fallback adsb.lol)](https://github.com/adsbfi/opendata) | adsb.fi / adsb.lol | live | ok | 1 s | 273 ms | adsb.fi: personal, non-commercial use, must cite and link a… | PIA, LADD, military, government, police, medical and unowned rotorcraft are withheld. Private aircraft carry a salted id and no registratio… |
| [Earthquakes](https://earthquake.usgs.gov/fdsnws/event/1/) | USGS | live | ok | 74 min | 0.29 s | US Government work, public domain | Small events can appear hours later, after review. |
| [Wildlife seen in the last 48 h](https://api.inaturalist.org/v2/docs/) | iNaturalist | near-real-time | ok | 48 s | 0.69 to 1.2 s | per observation, mostly CC BY-NC | People excluded by taxon. Positions rounded to 100 m, obscured ones to 0.1 degree and kept obscured. No observer names; photos only when CC… |
| [Asteroid close approaches](https://ssd-api.jpl.nasa.gov/doc/cad.html) | NASA JPL CNEOS | scheduled | ok | 4 d | 0.36 to 0.64 s | US Government work, public domain | Sizes are a range inferred from brightness. |
| [Moon, planets, meteor showers, eclipses](https://www.imo.net/) | Computed (Meeus; JPL approximate elemen… | scheduled | ok | 0 s | – | own computation | Moon 0.02 degree, planets a few arcminutes; planet magnitudes rough. |
| [Satellites overhead and ISS/Tiangong/Hubble passes](https://celestrak.org/NORAD/documentation/gp-data-formats.php) | CelesTrak + local SGP4 | live | ok | 0 s | 85 ms | free, credit CelesTrak (as commonly published by the provid… | Basis is estimated. Near-Earth orbits only. Elements refreshed every 6 h (limit 1 per 2 h). Reboosts shift passes by seconds to minutes unt… |
| [Caltrans changeable message signs](https://cwwp2.dot.ca.gov/documentation/) | California Department of Transportation… | live | ok | 16 s | 307 ms | Caltrans Conditions of Use (dot.ca.gov/conditions-of-use, d… | Blank signs and signs out of service are left out. Many signs carry safety slogans, not traffic news. |
| [Caltrans lane closures](https://cwwp2.dot.ca.gov/documentation/) | California Department of Transportation… | live | ok | 5 min | – | Caltrans Conditions of Use (dot.ca.gov/conditions-of-use, d… | Without the crew's 10-97 report a closure is shown as scheduled, not observed: the file says what was approved, and crews often start late … |
| [Antelope Valley Transit buses](https://www.avta.com/) | Antelope Valley Transit Authority | live | ok | – | 81 ms | Public address in the Mobility Database, no key; no terms p… | None seen yet. |
| [Beach Cities Transit buses](https://redondobeachbct.com/) | City of Redondo Beach | live | ok | – | 147 ms | Public address in the Mobility Database, no key; no terms p… | The feed leaves the route out; it is looked up from the trip. |
| [BurbankBus buses](https://rideburbankbus.com/) | City of Burbank | live | ok | – | 153 ms | Terms not read in this test; read them before going public | The address was found by convention and the Mobility Database's static listing, not from a page where the agency documents it. |
| [Commerce Municipal Bus Lines buses](https://citycommbus.com/) | City of Commerce | live | ok | – | 141 ms | Public address in the Mobility Database, no key; no terms p… | The feed leaves the route out; it is looked up from the trip. |
| [Culver CityBus buses](https://www.culvercitybus.com/) | Culver CityBus | live | ok | 3 s | 38 ms | Public address in the Mobility Database, no key; no terms p… | None seen yet. |
| [Foothill Transit buses](https://www.foothilltransit.org/) | Foothill Transit | live | ok | 5 s | 77 ms | Foothill Transit Developer License Agreement, not read. Its… | The address was found by convention and the Mobility Database's static listing, not from a page where the agency documents it. |
| [Irvine Connect shuttle](https://www.cityofirvine.org/irvine-connect) | City of Irvine | live | ok | – | 235 ms | Public address in the Mobility Database, no key; no terms p… | Not yet seen with a shuttle running. |
| [LADOT DASH and Commuter Express buses](https://www.ladottransit.com/) | Los Angeles Department of Transportation | live | ok | 1 s | 158 ms | LADOT GTFS terms (ladottransit.com/?p=1842), seen in a sear… | The address was found by convention and the Mobility Database's static listing, not from a page where the agency documents it. Vehicles cam… |
| [Long Beach Transit buses](https://ridelbt.com/gtfs-feed/) | Long Beach Transit | live | ok | 16 s | 113 ms | The agency publishes the address on its GTFS page, with an … | The Mobility Database still lists the old address, which no longer exists. |
| [Montebello Bus Lines buses](https://www.montebelloca.gov/departments/transportation) | City of Montebello | live | ok | 31 s | 82 ms | Terms not read in this test; read them before going public | The address was found by convention and the Mobility Database's static listing, not from a page where the agency documents it. |
| [Monterey Park Spirit Bus](https://www.montereypark.ca.gov/) | City of Monterey Park | live | ok | – | 79 ms | Public address in the Mobility Database, no key; no terms p… | None seen yet. |
| [Norwalk Transit buses](https://www.norwalk.org/) | Norwalk Transit System | live | ok | – | 82 ms | Public address in the Mobility Database, no key; no terms p… | None seen yet. |
| [OC Bus](https://www.octa.net/about/about-octa/open-data) | Orange County Transportation Authority … | live | ok | 13 s | 227 ms | OCTA open data page, read 2026-12-31: data feeds are offere… | A bus on its way to or from its line has no route, and is shown under the agency's name. |
| [Pasadena Transit buses](https://www.cityofpasadena.net/pasadena-transit/) | City of Pasadena | live | ok | 9 s | 54 ms | Terms not read in this test; read them before going public | The address was found by convention and the Mobility Database's static listing, not from a page where the agency documents it. |
| [Santa Clarita Transit buses](https://santaclaritatransit.com/) | City of Santa Clarita Transit | live | ok | 12 s | 91 ms | Public address in the Mobility Database, no key; no terms p… | The feed leaves the route out; it is looked up from the trip. |
| [Torrance Transit buses](https://transit.torranceca.gov/) | Torrance Transit | live | ok | – | 274 ms | Public address in the Mobility Database, no key; no terms p… | Its timetable is refused to programs (HTTP 403), so buses go by the route number in the feed and its lines are not drawn. |
| [Ventura County buses](https://www.goventura.org/) | Ventura County Transportation Commissio… | live | ok | – | 147 ms | Public address (its timetable is in the Mobility Database),… | Buses that have not reported for ten minutes are left out. |
| [NOAA Marine Cadastre ship records](https://hub.marinecadastre.gov/pages/vesseltraffic) | NOAA Office for Coastal Management, fro… | simulated | ok | 0 s | – | CC0 1.0, public domain. Credit asked for: NOAA Office for C… | Simulated, not live. Each large ship follows a trip that it really made in the recorded week, September 23 to 30, 2026: its own route at it… |
| [Airport and mountain weather stations](https://aviationweather.gov/data/api/) | NOAA/NWS Aviation Weather Center | near-real-time | ok | 2 min | 0.3 s; reports 5 to 60 … | US public domain | Some stations leave out cloud or visibility. Automatic ones see no cloud above about 12,000 feet. |
| [Current weather at 110 places across the county](https://open-meteo.com/en/docs) | Open-Meteo | near-real-time | ok | 7 s | 0.3 s | CC BY 4.0, non-commercial free tier | A weather model, not a station: readings are marked estimated. Corrected near the stations of weather-stations and for the height of the gr… |
| [Current weather at the city's centre](https://open-meteo.com/en/docs) | Open-Meteo | near-real-time | ok | 14 s | – | CC BY 4.0, non-commercial free tier | A weather model, not a station: readings are marked estimated. A city with its own weather service replaces this feed with one of the same … |
| [Flash flood risk for the next 3 days (Excessive Rainfall Outlook)](https://mapservices.weather.noaa.gov/vector/rest/services/hazards/wpc_precip_hazards/MapServer) | National Weather Service, Weather Predi… | near-real-time | ok | 0 s | 0.5 s | US public domain | Drawn for wide areas: the chance is for anywhere within 25 miles of a place, not for a street or a building. |
| [Flood warnings, watches and advisories in force](https://www.weather.gov/documentation/services-web-api) | NOAA/NWS | live | ok | 0 s | 543 ms | US public domain | Named by area as the service words it; San Bernardino County reaches far past this map. |
| [Rain forecast for the next 3 days at about 650 places across the map](https://digital.weather.gov/xml/) | National Weather Service, National Digi… | near-real-time | ok | 0 s | 3 to 5 s a request | US public domain | Rain amounts go three days ahead. Says nothing of how the rain falls within the six hours. |
| [Rain radar](https://opengeo.ncep.noaa.gov/geoserver/www/index.html) | NOAA/NWS | live | ok | 89 s | 0.2 s; picture 2 min old | US public domain | The picture of the radar layer only. How hard it rains comes from the rain rate above. |
| [Rain rate](https://www.nssl.noaa.gov/projects/mrms/) | NOAA, Multi-Radar Multi-Sensor system (… | live | ok | 3 min | 0.5 s; rate 2 to 3 min … | US public domain | Radars estimate rain from its echoes, so single places can be well off. A beam can pass over low drizzle, so a station's own report of ligh… |

## Baked into the city (9)

| Source | Provider | License | Result | Limitations |
|---|---|---|---|---|
| [Aerial photos, looked at only](https://www.arcgis.com/home/item.html?id=10df2279f9684e4a9f6a7f08febac2a9) | Esri, Vantor, Earthstar Geographics, an… | Esri Master License Agreement; looked at to check… | 1,719 buildings looked at, and 96 with a known record as a test: 93 agreed | Shows whether a building is there, not why it is gone. Trees and shade hide some. |
| [Building inspections](https://data.lacity.org/d/9w5z-rg2h) | City of Los Angeles, Department of Buil… | CC0 1.0 | Visits to the permits above since January 7, 2025 | A visit that looked at work is taken to mean that work has begun. |
| [Building outlines of January 1, 2025](https://download.geofabrik.de/north-america/us/california/socal.html) | OpenStreetMap contributors, by Geofabrik | ODbL 1.0 | 68,227 outlines around the two fires, most with a measured height | Some buildings were never mapped, and some outlines join several buildings. |
| [Building permits, issued and submitted](https://data.lacity.org/d/pi9x-tg5x) | City of Los Angeles, Department of Buil… | CC BY 4.0; sorted and simplified for this map | Permits of four ZIP codes since January 7, 2025, matched to lots by lot number | Permits for condominiums are filed by building, not by lot. Some permits carry another lot number and were matched one by one. |
| [Damage inspections, Eaton Fire](https://www.arcgis.com/home/item.html?id=6254ba9f9c4f4b0f886f24c902c8eda3) | California Department of Forestry and F… | State of California, credit CAL FIRE; no warranty… | 18,428 inspections: 9,419 destroyed, 8,969 standing, 40 inaccessible | Some points fall just outside the outline of a building, so each is matched to the nearest footprint within 6 m. A few buildings … |
| [Damage inspections, Palisades Fire](https://www.arcgis.com/home/item.html?id=c336759e45764c45861a1e62c4c5e2db) | California Department of Forestry and F… | State of California, credit CAL FIRE; no warranty… | 12,081 inspections: 6,845 destroyed, 5,236 standing | As for the Eaton Fire. |
| [Eaton Fire rebuilding permits](https://www.arcgis.com/home/item.html?id=b1840f1074e1482a9d81b852cd925f59) | City of Pasadena | None stated; a public city layer, credited | 121 rows, for 88 of the 147 lots that lost a building | Does not say whether work has begun. |
| [Lots of the 2025 fires](https://www.arcgis.com/home/item.html?id=34502c8345fd43e7bf37a5cbc694e047) | County of Los Angeles | County of Los Angeles eGIS terms of use; for info… | 11,965 lots; rebuilding stage given for the land the county governs | Only the lot number, city, damage and stage are asked for. Owners' details are never requested. |
| [Rebuilding cases (EPIC-LA)](https://www.arcgis.com/home/item.html?id=e87c8fcf5a2c4f7e87198b0c208d3d9f) | County of Los Angeles | County of Los Angeles eGIS terms of use; for info… | 7,625 cases | The kind of building and its floor area are read from the description, and left out where it is not clear. |
