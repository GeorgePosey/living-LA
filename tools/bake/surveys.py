"""Damage surveys: after a fire, an earthquake or a storm, inspectors record what became of each building. A city that lists
such surveys in bake.json has the buildings found destroyed taken off its map, an outline left on the ground where each
stood, and what was found shown on the card of every building inspected.

bake.json:  "surveys": [{ "id": "eaton", "name": "Eaton Fire", "when": "January 2025",
   "url": "https://.../FeatureServer/0",       an ArcGIS point layer, one point for each building inspected
   "found": "DAMAGE", "kind": "STRUCTURETYPE", the fields that hold the finding and the kind of building
   "gone": ["Destroyed (>50%)"],               findings that mean the building is no longer there
   "skip": ["Inaccessible"],                   findings that say nothing
   "before": "2025-01-01",                     a day the buildings still stood, and
   "osm": "https://.../socal-250101.osm.pbf",  OpenStreetMap as it was then, for the outlines (download.geofabrik.de keeps
                                               the first of January of every year)
   "say": { "No Damage": "None found" },       plainer words for a finding or a kind of building, optional
   "source": "CAL FIRE damage inspections, early 2025" }]

surveys.py <G>     downloads each survey and its outlines to <G>/survey/, once
match()            is used by bake.py: which footprints are gone, and what was found at the ones that stand"""
import sys, os, json, time, collections, subprocess, urllib.request, urllib.parse
import numpy as np, shapely
from shapely import STRtree
sys.path.insert(0, __file__.rsplit('/', 1)[0])
from geo import *

UA = {'User-Agent': 'living-city-bake'}
NEAR = 6.0          # metres a point may lie outside the building it is about: inspectors often stand at the door
def ask(url, data=None):
    for k in range(4):
        try: return json.load(urllib.request.urlopen(urllib.request.Request(url, data and urllib.parse.urlencode(data).encode(), UA), timeout=240))
        except Exception as e:
            if k == 3: raise
            print('  again:', e, flush=True); time.sleep(60 * (k + 1))

def points(s):
    """Every inspection: [lon, lat, finding, kind]."""
    out, n = [], 0
    while True:
        q = dict(where='1=1', outFields=f"{s['found']},{s['kind']}", outSR=4326, orderByFields='OBJECTID', resultOffset=n, resultRecordCount=2000, f='json')
        r = ask(s['url'] + '/query?' + urllib.parse.urlencode(q)); fs = r.get('features') or []
        if 'error' in r: raise SystemExit(f"{s['id']}: {r['error']}")
        out += [[f['geometry']['x'], f['geometry']['y'], f['attributes'][s['found']], f['attributes'][s['kind']]] for f in fs if f.get('geometry')]; n += len(fs)
        if not fs or not (r.get('exceededTransferLimit') or len(fs) == 2000): break
    want = ask(s['url'] + '/query?where=1%3D1&returnCountOnly=true&f=json')['count']
    assert n == want, f"{s['id']}: got {n} inspections, the layer holds {want}"
    return out

def snapshot(G, url):
    """An old OpenStreetMap extract, downloaded once."""
    f = f"{G}/survey/{url.rsplit('/', 1)[1]}"
    if not os.path.exists(f):
        print('  downloading', url, flush=True)
        if subprocess.run(['curl', '-fsSL', '--retry', '3', '-o', f + '.part', url]).returncode: raise SystemExit('could not download ' + url)
        os.replace(f + '.part', f)
    return f

def outlines(f, boxes):
    """Every building in an extract that touches one of the boxes [w, s, e, n]: for each box, rings of [lon, lat]."""
    import osmium
    got = [[] for _ in boxes]; key = osmium.filter.KeyFilter('building')
    for o in osmium.FileProcessor(f).with_locations().with_areas(key).with_filter(key):
        if not o.is_area(): continue
        for r in o.outer_rings():
            c = [[n.lon, n.lat] for n in r if n.location.valid()]
            if len(c) < 4: continue
            for k, (w, s_, e, n_) in enumerate(boxes):
                if any(w <= x <= e and s_ <= y <= n_ for x, y in c): got[k].append(c)
    return got

def fetch(G, surveys):
    os.makedirs(G + '/survey', exist_ok=True); todo = [s for s in surveys if not os.path.exists(f"{G}/survey/{s['id']}.json")]; pts = {}
    for s in todo: pts[s['id']] = points(s); print(f"survey {s['id']}: {s['name']}, {len(pts[s['id']])} inspections", flush=True)
    rings = {}
    for url in dict.fromkeys(s['osm'] for s in todo if s.get('osm')):
        ss = [s for s in todo if s.get('osm') == url]; f = snapshot(G, url)
        bb = [[min(p[0] for p in pts[s['id']]) - .001, min(p[1] for p in pts[s['id']]) - .001, max(p[0] for p in pts[s['id']]) + .001, max(p[1] for p in pts[s['id']]) + .001] for s in ss]
        for s, r in zip(ss, outlines(f, bb)): rings[s['id']] = r; print(f"  {s['id']}: {len(r)} buildings on the map of {s['before']}", flush=True)
    for s in todo:
        f = f"{G}/survey/{s['id']}.json"; json.dump(dict(taken=time.strftime('%Y-%m-%d'), points=pts[s['id']], outlines=rings.get(s['id'], [])), open(f + '.part', 'w')); os.replace(f + '.part', f)

def small(kind): return 'utility' in (kind or '').lower() or 'motor home' in (kind or '').lower()
def assign(P, kinds, rank, geoms):
    """The footprint each point is about, or -1. A point inside a footprint is about it. Others take the nearest within
    NEAR metres that no point is inside of, nearest first. Where a house and its shed fall in one footprint, the house
    speaks for it; between two findings of the same standing, the graver one does. Returns (footprint of each point, point of each footprint)."""
    of = np.full(len(P), -1); by = {}
    if not len(geoms) or not len(P): return of, by
    t = STRtree(geoms); pt = shapely.points(P); area = shapely.area(geoms); inside = collections.defaultdict(list)
    for a, b in zip(*t.query(pt, predicate='intersects')):
        if of[a] < 0 or area[b] < area[of[a]]: of[a] = b                           # the smaller of two that overlap
    for a, b in enumerate(of):
        if b >= 0: inside[b].append(a)
    cand = []; far = np.where(of < 0)[0]
    if len(far):
        for a, b in zip(*t.query(pt[far], predicate='dwithin', distance=NEAR)):
            if b not in inside: cand.append((float(shapely.distance(pt[far[a]], geoms[b])), int(far[a]), int(b)))
    took = collections.defaultdict(list)
    for d, a, b in sorted(cand):
        if of[a] < 0 and (b not in took): of[a] = b; took[b].append(a)
    for src in (inside, took):
        for b, l in src.items():
            best = min(l, key=lambda a: (small(kinds[a]), -rank[a])); by[int(b)] = best
            for a in l:
                if a != best and rank[a] != rank[best]: of[a] = -1                 # says something the footprint does not
    return of, by

def match(G, surveys, geoms):
    """For the city's own footprints: (set of those that are gone, {footprint: what was found}, outlines to draw).
    An outline is (polygon, finding). A finding is [event, when, what, kind, 1 if gone]."""
    gone, found, lost, report = set(), {}, [], {}
    if not surveys: return gone, found, lost, report
    tree = STRtree(geoms) if len(geoms) else None
    for s in surveys:
        d = json.load(open(f"{G}/survey/{s['id']}.json")); skip = set(s.get('skip', [])); g_ = set(s['gone'])
        # only what lies inside the frame being baked
        pts = [p for p in d['points'] if p[2] not in skip and W <= p[0] <= E and S <= p[1] <= N]
        if not pts: continue
        P = np.column_stack(fwd([p[0] for p in pts], [p[1] for p in pts])); kinds = [p[3] for p in pts]; dead = np.array([p[2] in g_ for p in pts])
        # how grave: the findings carry their share of damage as a number, "Major (26-50%)"; gone is graver than any
        num = lambda t: float(''.join(c if c.isdigit() else ' ' for c in t).split()[0]) if any(c.isdigit() for c in t) else 0.0
        rank = np.array([1e3 if k else num(p[2]) for p, k in zip(pts, dead)])
        w = s.get('say', {}); say = lambda a: [s['name'], s['when'], w.get(pts[a][2], pts[a][2]), w.get(kinds[a], kinds[a]), 1 if dead[a] else 0]
        rings = [q for q in (shapely.polygons(np.column_stack(fwd(*np.array(o).T))) for o in d['outlines']) if q.area >= 6]
        old = np.array([q if q.is_valid else q.buffer(0) for q in rings], dtype=object); old = old[[q.geom_type == 'Polygon' for q in old]] if len(old) else old
        of, by = assign(P, kinds, rank, old); shapes = [(old[b], a) for b, a in by.items() if dead[a]]
        # what the outlines of before do not have, the city's own footprints may
        left = np.where(of < 0)[0]; of2, by2 = assign(P[left], [kinds[a] for a in left], rank[left], geoms); taken = STRtree([q for q, _ in shapes]) if shapes else None; extra = 0
        for b, k in by2.items():
            a = int(left[k])
            if not dead[a] or (taken is not None and any(shapes[j][0].intersection(geoms[b]).area > .2 * min(shapes[j][0].area, geoms[b].area) for j in taken.query(geoms[b], predicate='intersects'))): continue
            for q in shapely.get_parts(geoms[b]): shapes.append((q, a))
            gone.add(b); extra += 1
        # one outline for a place: where an old map has a building inside another, the larger
        shapes.sort(key=lambda t: -t[0].area); once = STRtree([q for q, _ in shapes]) if shapes else None
        shapes = [(q, a) for k, (q, a) in enumerate(shapes) if not any(j < k and shapes[j][0].intersection(q).area > .6 * q.area for j in once.query(q, predicate='intersects'))]
        # A footprint of today's map that lies on one that is gone is gone too, unless inspectors found that very building
        # standing. One in which they found only a destroyed building is gone even where the old outline has another shape.
        stood, fell = set(), set(); big = np.array([not small(k) for k in kinds])
        for a, b in zip(*tree.query(shapely.points(P), predicate='intersects')) if tree is not None else []:
            if big[a]: (fell if dead[a] else stood).add(int(b))
        gone |= fell - stood
        for q, a in shapes:
            for b in tree.query(q, predicate='intersects') if tree is not None else []:
                if int(b) not in stood - fell and q.intersection(geoms[b]).area > .4 * geoms[b].area: gone.add(int(b))
            lost.append((q, say(a)))
        # what was found at the ones that stand
        ok = np.where(~dead)[0]
        of3, by3 = assign(P[ok], [kinds[a] for a in ok], rank[ok], geoms)
        n = 0
        for b, k in by3.items():
            if b not in gone: found[b] = say(int(ok[k])); n += 1
        # inspections of destroyed buildings whose place has an outline: its own, or one it stands in or beside
        T = STRtree([q for q, _ in shapes]) if shapes else None; D = np.where(dead)[0]
        hit = set(T.query(shapely.points(P[D]), predicate='dwithin', distance=NEAR)[0].tolist()) if T is not None else set()
        homes = [i for i, a in enumerate(D) if not small(kinds[a])]
        report[s['id']] = dict(destroyed=len(D), marked=len(hit), unmarked=len(D) - len(hit), buildings=len(homes), buildings_marked=sum(i in hit for i in homes), outlines=len(shapes), from_today=extra, standing=len(ok), standing_matched=int((of3 >= 0).sum()), standing_shown=n)
    return gone, found, lost, report

if __name__ == '__main__':
    f = os.path.join(CITY_DIR, 'bake.json'); fetch(sys.argv[1], json.load(open(f, encoding='utf8')).get('surveys', []))
