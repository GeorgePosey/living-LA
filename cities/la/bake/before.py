"""The buildings of before a survey's event, with what the map of that day said about each: height, year, lot.
  before.py <G> <survey id>...     reads the old extract named in bake.json "surveys", writes <G>/survey/<id>-tags.json
Los Angeles County gave OpenStreetMap its own building outlines, with a measured height and the lot number on each, so what
stood before the fires need not be guessed. It takes a minute or two, once."""
import json, os, sys
import osmium
from geo import CITY_DIR
G, ids = sys.argv[1], sys.argv[2:]
S = [s for s in json.load(open(f'{CITY_DIR}/bake.json', encoding='utf8'))['surveys'] if s['id'] in ids]
KEEP = ('height', 'start_date', 'lacounty:ain', 'building', 'building:levels', 'name', 'amenity', 'addr:housenumber', 'addr:street')
for url in dict.fromkeys(s['osm'] for s in S):
    f = f"{G}/survey/{url.rsplit('/', 1)[1]}"; boxes = {}
    for s in S:
        if s['osm'] != url: continue
        p = json.load(open(f"{G}/survey/{s['id']}.json"))['points']; boxes[s['id']] = (min(q[0] for q in p) - .001, min(q[1] for q in p) - .001, max(q[0] for q in p) + .001, max(q[1] for q in p) + .001)
    got = {k: [] for k in boxes}; key = osmium.filter.KeyFilter('building')
    for o in osmium.FileProcessor(f).with_locations().with_areas(key).with_filter(key):
        if not o.is_area(): continue
        for r in o.outer_rings():
            c = [[round(n.lon, 7), round(n.lat, 7)] for n in r if n.location.valid()]
            if len(c) < 4: continue
            for k, (w, s_, e, n_) in boxes.items():
                if w <= c[0][0] <= e and s_ <= c[0][1] <= n_: got[k].append([c, {t: o.tags[t] for t in KEEP if t in o.tags}])
    for k, l in got.items(): json.dump(l, open(f'{G}/survey/{k}-tags.json', 'w'), separators=(',', ':')); print(k, len(l), 'buildings,', sum('height' in t for _, t in l), 'with a height', flush=True)
