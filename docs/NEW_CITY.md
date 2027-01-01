# Start a city

A city is one folder, `cities/<id>/`. The engine around it draws the place, runs the feeds and serves the page, and it does
not name any city. This guide takes you from coordinates to your own streets with live aircraft, ships and weather in an
afternoon, and then to the local feeds that make it yours.

Boston is the reference: `cities/boston/` uses every part described here. Seattle (`cities/seattle/`) is the small example,
built by following this page: 590,000 buildings, about 350 buses and trains, 50 aircraft and the ships on Puget Sound, from two
JSON files and one 25-line feed. It is an example to read, not a finished city.

## 1. Make the folder

You need Node 22.12 or newer, git, and [uv](https://docs.astral.sh/uv/) for the bake. Everything runs on Linux and macOS. On
Windows, work inside [WSL](https://learn.microsoft.com/windows/wsl/install): the bake and the start script are shell scripts.

[Fork the repository](https://github.com/RealMithrandir/living-boston/fork) on GitHub, so your city has a home of its own, then:

```sh
git clone https://github.com/YOUR-NAME/living-boston && cd living-boston
npm install
npm run new-city -- lisbon "Lisbon" 38.72 -9.14 17
```

The arguments are a folder name, the city's name, the latitude and longitude of its centre, and half the width of the area
in kilometres (14 if left out; up to 60). It writes two files:

- **`city.json`**: the place. Centre, bounds, time zone, the nearest airport with its runway ends, an opening view, and words.
- **`bake.json`**: what to build the map from, with the OpenStreetMap extract for your region already looked up.

You can rename your fork (to `living-lisbon`, say) in its settings. GitHub switches Actions off in a new fork: open its Actions
tab and enable them, and every push is checked the way this repository's are, your city included.

Then check what it guessed:

- **Bounds.** Widen them to take in the harbor, the airport or a neighbouring town. The centre must stay inside.
- **`bake.json` "osm".** The address of an OpenStreetMap extract that covers the place. The command picks the smallest one in
  [Geofabrik](https://download.geofabrik.de/)'s list that holds your centre, and says so if your bounds reach past it, as they can
  near a border. If you widen the bounds, check the extract still contains them.
- **`airport.geoidM`.** The geoid height at the airport, in metres. Left at 0, aircraft are drawn a few tens of metres too high or low.
- **`airports`.** Other airports with airline flights, written the same way as `airport`. A plane's card then says which one it is
  landing at, leaving or parked at. `short` is the name used there ("LAX").
- **`sea`.** `[south, west, north, east]` of the water you want ships on. Left out, the bounds are used.
- **`seasons`.** How leaves and grass follow the year. Left out, trees leaf in spring, turn in October and stand bare in winter, on
  a calendar tuned on Boston. `"south"` is the same calendar six months on, for a temperate city south of the equator.
  `"evergreen"` keeps trees in leaf and grass green all year, for a place without a leafless winter.
- **`units`.** How numbers and times are written. Left out (`"us"`): °F, mph, feet, knots and a 12-hour clock with the month
  first. `"metric"`: °C, km/h, metres and a 24-hour clock with the day first ("Thursday 10 December, 10:31"). The words stay English.

Every field is described in [`shared/city.ts`](../shared/city.ts), and the server says plainly what is wrong with the file when it starts.

## 2. Bake the map

```sh
echo "CITY=lisbon" >> .env      # or put CITY=lisbon in front of each command
npm run bake
```

This needs [uv](https://docs.astral.sh/uv/), 1 to 2 GB of disk and about 4 GB of memory, and takes 5 to 15 minutes. It builds
buildings, terrain, water, streets, trees and street lamps from OpenStreetMap, Overture Maps and open elevation tiles, into
`web/public/city/`. Where a building's height is not recorded it is estimated from the kind of building, so towers that
OpenStreetMap and Overture have no height for come out too short. Seattle's 35 by 38 km took about ten minutes, most of it
reading the state's OpenStreetMap file.

A much larger area works too, up to a whole county, but it takes the time and memory its size asks for. Los Angeles County's 122 by
125 km, with 3.9 million buildings, takes about 10 GB of free memory and 13 minutes on a laptop once its sources are downloaded, and
comes to 820 MB. `BAKE_WORKERS` sets how many processes cut tiles at once. On a Mac, add `BAKE_START=fork` so that they share one copy
of the city instead of each loading its own. `tools/dev/guard.sh` stops the bake before the computer runs out:

```sh
BAKE_START=fork BAKE_WORKERS=4 sh tools/dev/guard.sh "$PWD/guard.log" npm run bake
```

A map of more than some 75 km square gets two things by itself: its ground heights in squares, so that the page opens before all of
them are in, and one more level of ground for the far side of the view.

If you already have another city's tiles there (Boston's, from `tools/get-city.sh`), the bake stops and tells you. Move them, or
set `TILES_DIR` to another folder.

Three optional files make the bake better. Add them when you want to, and bake again:

| File | What it adds |
|---|---|
| `bake.json` → `"gtfs": [addresses]` | Transit lines drawn on the map, from each agency's static GTFS zip. Vehicles then follow them. |
| `bake.json` → `"landmarks": [[regex, style, tint]]` | Materials for named buildings. Styles: wood, brick, brownstone, stone, concrete, glass, industrial, civic, structure, modern. |
| `bake.json` → `"bridges": [...]` | The bridges people know by sight, drawn with their own towers, cables or arches. See "Bridges" below. Every other bridge gets a deck at a believable height and plain supports without being listed. |
| `bake.json` → `"ground": [files]` | A survey of a small spot whose shape the worldwide heights have smoothed away, such as a ravine under a bridge. Each file has `west` and `south` in degrees, `step` in metres, and `rows` of heights in metres, from north to south. `cities/la/bake/shakespeare-ravine.json` is an example. |
| `areas.geojson` | Named neighborhoods as polygons with a `name`. They label the map and mark where streets are lit and built up. `bake.json` → `"dense"` can limit that to some of them. Without the file, the 2.5 km about the centre is one area named after the city. |

A place with an official 3D model or LiDAR can have its own recipe instead, as `cities/<id>/bake.sh`; Boston's is the example.

## 3. Run it

```sh
npm run dev          # http://localhost:5173
```

With nothing but `city.json`, these feeds are already running, because they work anywhere:

| Feed | What you see |
|---|---|
| Aircraft | Planes around the city, with routes, and runway use at your airport |
| Ships | Vessels in your sea area |
| Weather | The sky, cloud, rain and snow follow a weather model for your centre. A map with more than one weather can ask for it place by place, see below |
| Sky | Sun, Moon, planets, satellites overhead, space station passes |
| Earthquakes | Within 400 km, and large ones anywhere |
| Wildlife | iNaturalist sightings from the last two days |

History is kept in `data/`. It belongs to one city: the server refuses to start on another city's history, and tells you to set `DATA_DIR`.

## 4. Add transit

If an agency publishes GTFS-realtime vehicle positions, it needs no code. Add it to `city.json`:

```json
"transit": [
  { "id": "kcm", "name": "King County Metro",
    "vehicles": "https://s3.amazonaws.com/kcm-alerts-realtime-prod/vehiclepositions.pb",
    "gtfs": "https://metro.kingcounty.gov/GTFS/google_transit.zip" }
]
```

`vehicles` is the positions feed and `gtfs` is the agency's static GTFS zip, used for route names, colours and kinds. The feed is
named `transit-kcm`, and needs a source record of that name (next section). Put the same zip under `"gtfs"` in `bake.json` and
bake again, and trains run on their own lines. [The Mobility Database](https://mobilitydatabase.org/) lists feeds by place.

Check it against the real service before you start the server:

```sh
npm run probe -- '^transit-' 10
```

## 5. Add local feeds

Everything else that makes the place itself is a feed you write: one small file under `cities/<id>/adapters/`, picked up
automatically. [`cities/seattle/adapters/water/tide.ts`](../cities/seattle/adapters/water/tide.ts) is a whole one in 25 lines:
it reads the tide gauge on the waterfront, and the harbor in the scene rises and falls with it.

[ADAPTERS.md](ADAPTERS.md) has the contract and the rules. Three of them matter from the first day:

- **Every feed has a source record** in `cities/<id>/registry/*.json`: who publishes it, under what terms, how often, and what
  you saw when you tested it. `npm test` fails without one, and `npm run registry` writes your `DATA_SOURCES.md` from them.
- **Read the terms.** Record a source you may not use as `restricted` and move on. The default aircraft feed is for personal,
  non-commercial use, and the OpenStreetMap attribution has to stay visible.
- **Privacy is part of the design.** Nothing about a named person. No medical calls. Crime and fire only delayed and
  generalized. A feed that maps people to their homes does not belong in a living city.

**A large map has more than one weather.** Los Angeles County can have fog on the beach, rain in a valley and snow on a peak at the
same hour. Put `export default [weatherGrid(), weatherStations(), rainNowUS(), radarUS()];` in a file under your `adapters/env/`, importing
the four from `server/src/adapters/env/_weathermap.ts`, and copy the four records from `cities/la/registry/weather.json`. Sky, rain,
cloud, snow and the line under the title then follow the place in view. Leave out `rainNowUS` and `radarUS` outside the United States. The grid
asks for up to 120 places every half hour, which counts as that many calls against Open-Meteo's free 10,000 a day.

A feed in your folder with the same name as an engine feed replaces it. Boston does this for the weather, with the station at
its airport in place of the model.

## 6. What the city notices

`cities/<id>/rules.ts` exports `RULES`: small functions that read across sources and say something true, such as a gale
warning that coincides with fallen-tree reports. A city without the file runs fine and notices nothing yet.
[Boston's](../cities/boston/rules.ts) is the example, and its tests are in `cities/boston/tests/`.

## 6b. After a fire, a flood or an earthquake (optional)

Building outlines lag behind the world: a neighborhood lost in January can stand on the map for years. If inspectors published what
they found as an ArcGIS point layer, list it in `bake.json` as a survey:

```json
"surveys": [{
  "id": "eaton", "name": "Eaton Fire", "when": "January 2025",
  "url": "https://.../FeatureServer/0", "found": "DAMAGE", "kind": "STRUCTURETYPE",
  "gone": ["Destroyed (>50%)"], "skip": ["Inaccessible"],
  "before": "2025-01-01", "osm": "https://download.geofabrik.de/.../socal-250101.osm.pbf",
  "say": { "No Damage": "None found" }, "source": "CAL FIRE damage inspections, last updated in June 2025"
}]
```

The bake takes the buildings found destroyed off the map, leaves a thin outline on the ground where each stood, and shows what was
found on the card of every building inspected. The outlines come from OpenStreetMap as it was on the day in `before`, because newer
maps may already have dropped the buildings. `tools/bake/surveys.py` explains each field.

A building the inspectors found standing keeps its place even when a shed beside it was lost. Where the map has several buildings in
one shape, a school, say, the shape is taken off only if more of them were destroyed than were not, and its card gives the count of
each finding.

What the records leave open can be looked into one building at a time, on an aerial photo, say. Name a file of the decisions in
`bake.json`, `"checked": "bake/checked.json"`. Each entry gives a place, what was decided (`gone`, `stands` or `unclear`), why and when.
A building that a photo shows to be gone, and that no inspection is about, is never called destroyed: its card says that it no longer
stands and when the photo was taken. `cities/la/bake/checked.json` is an example, and `cities/la/METHODOLOGY.md` explains the whole
method in plain words. A short version can go on the site, as `text.change.how` in `city.json`: headings, each with a paragraph.

To rebuild only the squares a survey covers, over a map already baked by the same code: `bake.py <G> <OUT> surveys`,
then `codec.py <OUT>`.

## 6c. Bridges (optional)

Every bridge gets a deck that clears what it crosses, and columns where there is air below it. The ones people know by sight can be
drawn as themselves. List them in `bake.json`:

```json
"bridges": [{
  "name": "Colorado Street Bridge", "kind": "arch", "paint": "pale",
  "ways": [[17043345]], "count": 11, "main": 71, "deck": 14.5
}]
```

`ways` are the OpenStreetMap ways of the deck (the number in the address of a way on openstreetmap.org), one list for each carriageway.
`kind` is `"suspension"`, `"stayed"` (cables straight from the towers), `"arches"` (beside and above the deck) or `"arch"` (below it).
A bridge that is shut for repairs and tagged as under construction is drawn all the same, with no traffic, when it says `"closed": true`.
The lengths are in metres, from a reference book or the owner of the bridge; `tools/bake/bridges.py` explains each field.

## 7. Words, pictures and tests

- **`city.json` → `places`, `labels`, `text`**: saved views, names on the water, the search hint, credits, and who runs it.
- **`city.json` → `finds`**: things worth finding by name that the map data does not name, such as where a fire or a flood was.
  Search shows the name and flies to the view you give.
- **`city.json` → `text.welcome`, `text.moving`, `text.about`**: the welcome card's paragraphs, About's sentence on what moves
  here, and sections of About on your place alone. Set the first two where the city has no trains or ferries. Left out, the
  words are the engine's.
- **`boot.svg`**: the skyline drawn on the loading screen. Without it there is a plain horizon.
- **`static/media/`**: `poster.jpg`, `social.jpg` (1200×630, the link preview) and `preview.mp4`, shown where the 3D scene cannot run.
  `node tools/dev/social.mjs <still.png>` makes `social.jpg` from a screenshot, with your title and description on it.
- **Your own words.** `title` and `description` in `city.json` fill the page title, the search and link preview tags and the top of
  About, so write them for your place. `npm test` fails if two cities here share a description or one names another.
- **Your name and a signup**, both optional, in `city.json`:

  ```json
  "by": { "name": "Your Name", "url": "https://your.site" },
  "home": "https://your-city.example",
  "newsletter": { "action": "https://your.mail.service/subscribe", "label": "My newsletter: what it is about.", "tag": "living-your-city" }
  ```

  `by` shows as "by Your Name" under the title and in About. `newsletter` is a plain form in About and under the last stop of a
  tour: one field named `email`, a hidden `tag` if you give one, posted in a new tab. With `home` set, the form shows only at
  that address, so a copy of your folder published elsewhere does not carry your signup.
- **The credit.** Every city says "Part of Living World" under its title, linked to the globe at https://world.pja.fyi, and
  About adds "Built on Living Boston". Please keep it: it is how people find the other places. `"credit": false` in `city.json`
  takes it away.
- **`tests/`**: what must stay true of your city. `npm test` runs the engine's tests and yours.

## 8. Put it online

[DEPLOY.md](DEPLOY.md) is the same for every city. Set `CITY` and `COMPOSE_PROJECT_NAME` (for example `living-seattle`) in the
server's `.env`. `tools/pack-city.sh` packs your tiles into one file and pins its checksum in `cities/<id>/tiles.env`; publish the
file (a GitHub release works) and put its address there as `CITY_URL`, so others can fetch your tiles without baking.

Then add your city to [Living World](https://world.pja.fyi): send a pull request or open an issue on
[its list](https://github.com/RealMithrandir/living-world#add-a-city). You can show your own name and link there.

## 9. Layers beside the tiles (optional)

Small layers can sit beside a city's tiles. The engine shows whichever exist, and none is required. Boston makes
six of them in the last steps of its bake; copy and adapt its scripts.

| Layer | Files | What the engine does | Boston's script |
|---|---|---|---|
| Building records | `r/meta.json`, `r/<tx>_<ty>.json.gz` | Shows the record on a building's card | `cities/boston/bake/records.py` |
| Overlays | `o/meta.json`, `o/<id>.json.gz` | Adds a layer for each: lines and dots drawn over the city | `cities/boston/bake/overlays.py` |
| Maps of the past | `past/maps.json` | Lists them in the time panel and relays their tiles from their makers | `cities/boston/bake/pastmaps.py` |
| The city to come | `future/meta.json`, `future/mesh.bin.gz` | Shows approved and rising buildings from a switch in the time panel | `cities/boston/bake/future.py` |
| Before, after and now | `change/meta.json`, `change/<tx>_<ty>.bin.gz` | Shows what has been rebuilt since a disaster, and adds the Analysis button at the lower right, whose list has this as its first module (named by `text.change` in `city.json`): the place before it, after it, and now | `cities/la/bake/change.py` |
| Earthquakes | `quakes/meta.json`, `quakes/<id>.bin.gz` | Adds a module to Analysis (named by `text.quakes` in `city.json`): a slider of the recent earthquakes and how hard each shook every place, from the shaking maps of the USGS. What to list is in `cities/<id>/quakes.json` | `tools/bake/quakes.py`, which works for any place the USGS makes such maps for |
| What if | `whatif/meta.json`, `whatif/*.bin.gz`, `whatif/k/<x>_<y>.bin.gz` | The other half of that module: pick a place on one of the main faults and a magnitude, or a scenario of the USGS, and see the shaking and the odds of damage, by area and building by building. Needs `quakes/` and what each building is made of and how old it is | `tools/bake/whatif.py`, from `types.npz`, which your city's records have to give (Los Angeles: `parcels.py`, `stock.py`, `nsi.py` and `kinds.py` in `cities/la/bake/`, and `tools/bake/design.py`, what the building codes asked for at each place). `kinds.py` sorts buildings by FEMA's rules for California; another state has its own in FEMA's inventory manual. The odds are FEMA's Hazus (`hazus.py`, its tables in `hazus.json`), not moved to match anything. Try yours on a real earthquake whose damage was counted before showing it |
| Past storms | `storms/meta.json`, `storms/<first day>.bin.gz` | Adds Looking back to the floods module of Analysis: a slider of the storms of the last years, the rain that was measured, the floods that were reported and the insurance claims. Needs `flood/`, whose grid it takes. What to list is in `cities/<id>/storms.json` | `tools/bake/storms.py`, which works for any place in the United States |
| Tours | `tours/tours.json` | Lists them in the places panel; flies stop to stop with text, picture and narration | `cities/boston/bake/tours.py` (needs a free key) |
| Years | `years/meta.json`, `years/<kind>/<tx>_<ty>.bin.gz` | A slider in the time panel shows the city as it stood in a year | `cities/boston/bake/years.ts` (needs the records) |

The formats are described at the top of `web/src/live/records.ts`, `overlays.ts`, `pastmaps.ts`, `future.ts`, `change.ts` and `tours.ts`. Each layer has its own
version, so it can be rebuilt and deployed without touching the tiles; `deploy/push.sh` sends what changed. The letters
`b f g l m t` are taken by the tiles themselves.

## Staying up to date

If your fork only adds `cities/<id>/`, it never conflicts with the engine:

```sh
git remote add upstream https://github.com/RealMithrandir/living-boston
git pull upstream main
```

A fix to a worldwide feed, or a new feature in the renderer, reaches your city on that pull. Two things can ask something of you,
and both are announced in the release notes: a new version of `city.json` (the `"v"` field, checked at startup), and a change
to the tile format, which means baking again.

## Sending changes back

Your city stays in your fork. What every city can use is welcome here as a pull request: a fix to the engine, a feed that works
anywhere, a setting in `city.json` that saves the next city an edit. [CONTRIBUTING.md](../CONTRIBUTING.md) has the short list of
what a pull request needs.

If you find you have to edit an engine file to make your city work, that is a gap in the engine. Open an issue, or send the
change, so the next city does not have to. Keeping such edits in small commits of their own, apart from your city's, makes them
easy to send and keeps `git pull upstream main` quiet.

## If you forked before 5 December 2026

Until then Boston was written into the engine, and a fork changed those files in place. They have moved, so a plain
`git pull upstream main` conflicts in every one you touched. It is easier to start from the new layout and carry your city over:

```sh
git remote add upstream https://github.com/RealMithrandir/living-boston
git fetch upstream
git checkout -b city upstream/main            # your old work stays on main
npm run new-city -- lisbon "Lisbon" 38.72 -9.14
```

Then bring over what is yours. `git show main:<path>` prints a file as your fork had it.

| What you changed | Where it goes now |
|---|---|
| `CENTER` and `BOUNDS` in `shared/model.ts`, the same numbers in `tools/bake/geo.py` | `cities/<id>/city.json` |
| Names, opening view, places and labels in `web/index.html` and `web/src/` | `city.json` (`title`, `view`, `places`, `labels`, `text`) |
| A local feed in `server/src/adapters/` | `cities/<id>/adapters/`, in the same subfolder. Imports of `'../../core/…'` become `'../../../../server/src/core/…'` |
| Its record in `registry/` | `cities/<id>/registry/` |
| Rules in `server/src/intel/rules.ts` | `cities/<id>/rules.ts`, exporting `RULES` |
| Your own bake steps in `tools/bake.sh` | `cities/<id>/bake.sh`, or none: the worldwide bake may now do the job |
| `deploy/city.env` | `cities/<id>/tiles.env` |
| Pictures in `web/static/media/` | `cities/<id>/static/media/` |

Three more things changed:

- **Worldwide feeds need no copy.** Aircraft, ships, weather, satellites, earthquakes and wildlife read your `city.json`. If you
  only changed their coordinates, drop your version. Transit that publishes GTFS-realtime is an entry in `city.json` (step 4).
- **The time helpers were renamed.** `bostonTime`, `bostonDate` and `bostonOffsetMs` are `localTime`, `localDate` and `localOffsetMs`,
  and follow the `tz` in `city.json`.
- **Tiles now say which city they are.** Tiles baked before the split do not, and are taken for Boston's, so the server and
  the bake refuse them under another name. Bake again into an empty folder, or mark the ones you have as yours:

  ```sh
  node -e 'const fs=require("fs"),f="web/public/city/meta.json",m=JSON.parse(fs.readFileSync(f));m.city="lisbon";fs.writeFileSync(f,JSON.stringify(m))'
  ```

If you changed the engine itself (the renderer, the server core), this shows those changes since you last pulled:

```sh
git diff $(git merge-base main upstream/main) main -- web/src server/src/core shared
```

Apply the ones you still want, and send the ones every city could use as pull requests.

Check it with `CITY=<id> npm test` and `CITY=<id> npm run dev`, then make this branch your main.

**A server you already run** keeps its folder and its history if you deploy as before with two additions: `CITY=<id>` in `.env`,
and `DIR=/opt/living-boston deploy/push.sh …` (or wherever it is; the script now defaults to `/opt/living-<id>`). Leave
`COMPOSE_PROJECT_NAME` unset there, since a new name starts new containers and an empty history beside the old ones. The script
removes the files that moved.

## What is not generic yet

- **Features of your own.** A city can add feeds, rules, words and pictures, but not its own server routes or panels.
- **Country-wide feeds.** Weather alerts, tide predictions and river gauges are still inside Boston's folder, written for the United States.
- **Seasons of other kinds.** `seasons` in `city.json` gives Boston's calendar, the same six months on, or none. A place with a wet
  and a dry season, or leaves that turn at other dates, has no calendar of its own yet, and the time panel offers the Snow and
  Autumn previews everywhere.
- **English, and Boston's habits.** The interface is in English, temperatures in Fahrenheit, cars on the right.
- **Replayed transit.** Playback draws past vehicles on their lines using Boston's route names.
- **Some of Boston's vocabulary.** The model still has Silver Line and Amtrak as kinds of vehicle, and cards know the Green Line's branches.
