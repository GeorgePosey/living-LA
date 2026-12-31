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

What the records leave open can be looked into one building at a time, on an aerial photo, say. bake.json then names a file of
what was decided, "checked": "bake/checked.json", with "photo": { "seen": "April 2026" } and

   "buildings": [{ "at": [lon, lat], "survey": "eaton", a place inside the building, and the survey it belongs to
      "is": "gone",                a building of today's map that is no longer there: taken off, with an outline in its place
         "record": [lon, lat],     the inspection that is about it, if there is one; without one it is not called destroyed
            "none",                a shape of today's map that is no building, a pool, say: taken off, with nothing in its place
            "stands",              a building that today's map leaves out, or the survey would take off: drawn
         "record": [lon, lat],     the inspection that called it destroyed, if it has been repaired since: its card says both
         "part": [[lon, lat], ...] a frame around it, where the shape on the map holds others as well: that shape is cut
            "unclear",             left as the map has it; kept so that nobody looks twice
      "why": "...", "on": "2026-12-30" }]

surveys.py <G>     downloads each survey and its outlines to <G>/survey/, once
extra()            is used by bake.py: the buildings that stand and that today's map leaves out
match()            the same: which footprints are gone, and what was found at the ones that stand"""
import sys, os, json, time, collections, subprocess, urllib.request, urllib.parse
import numpy as np, shapely
from shapely import STRtree
from shapely.geometry import Polygon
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

def looked():
    """What was decided about single buildings: (when the photo was taken, the entries)."""
    f = json.load(open(os.path.join(CITY_DIR, 'bake.json'), encoding='utf8')).get('checked')
    d = json.load(open(os.path.join(CITY_DIR, f), encoding='utf8')) if f else {}
    return d.get('photo', {}).get('seen', ''), d.get('buildings', [])
def before(G, s):
    """The outlines of the day before, in metres."""
    rings = [q for q in (shapely.polygons(np.column_stack(fwd(*np.array(o).T))) for o in json.load(open(f"{G}/survey/{s['id']}.json"))['outlines']) if q.area >= 6]
    old = np.array([q if q.is_valid else q.buffer(0) for q in rings], dtype=object); return old[[q.geom_type == 'Polygon' for q in old]] if len(old) else old
def around(at, geoms, tree=None, p=None):
    """The smallest footprint that holds a place, or -1."""
    k = (tree or STRtree(geoms)).query(p or shapely.Point(*np.ravel(fwd(*at))), predicate='intersects') if len(geoms) else []
    return int(min(k, key=lambda j: geoms[j].area)) if len(k) else -1
def extra(G, surveys, geoms):
    """The buildings that stand and that today's map leaves out or joins to what is gone: (outlines, height of each or None, the
    footprint of today's map each is cut from or -1). What today's map leaves out has the outline of the day before. Heights
    come from <G>/survey/<id>-tags.json, [[ring, tags], ...], if a city has it."""
    out, tall, src = [], [], []
    for s in surveys:
        mine = [c for c in looked()[1] if c['survey'] == s['id'] and c['is'] == 'stands']
        if not mine: continue
        old = before(G, s); to, tt = STRtree(old), STRtree(geoms) if len(geoms) else None; f = f"{G}/survey/{s['id']}-tags.json"
        T = [(shapely.polygons(np.column_stack(fwd(*np.array(r).T))), t['height']) for r, t in json.load(open(f)) if t.get('height', '').replace('.', '', 1).isdigit()] if os.path.exists(f) else []; tq = np.array([q for q, _ in T], dtype=object)
        def height(q): k = around(None, tq, p=q.representative_point()) if len(T) else -1; return float(T[k][1]) if k >= 0 else None
        for c in mine:
            if 'part' in c:
                f = Polygon(np.column_stack(fwd(*np.array(c['part']).T))); b = around(c['at'], geoms, tt); k = around(c['at'], old, to); assert b >= 0 or k >= 0, f"{s['id']}: no outline at {c['at']}"
                out.append(max(shapely.get_parts((geoms[b] if b >= 0 else old[k]).intersection(f)), key=lambda q: q.area)); tall.append(height(out[-1])); src.append(b)
            elif around(c['at'], geoms, tt) < 0: k = around(c['at'], old, to); assert k >= 0, f"{s['id']}: no outline at {c['at']}"; out.append(old[k]); tall.append(height(old[k])); src.append(-1)
    return np.array(out, dtype=object), tall, src

def small(kind): return 'utility' in (kind or '').lower() or 'motor home' in (kind or '').lower()
def assign(P, kinds, rank, geoms, held=()):
    """The footprint each point is about, or -1. A point inside a footprint is about it. Others take the nearest within
    NEAR metres that no point is inside of, nearest first. Footprints in "held" are spoken for and take none. Where a house and its shed fall in one footprint, the house
    speaks for it; between two findings of the same standing, the graver one does. Returns (footprint of each point, point of each footprint)."""
    of = np.full(len(P), -1); by = {}
    if not len(geoms) or not len(P): return of, by
    t = STRtree(geoms); pt = shapely.points(P); area = shapely.area(geoms); inside = collections.defaultdict(list)
    for a, b in zip(*t.query(pt, predicate='intersects')):
        if b not in held and (of[a] < 0 or area[b] < area[of[a]]): of[a] = b                           # the smaller of two that overlap
    for a, b in enumerate(of):
        if b >= 0: inside[b].append(a)
    cand = []; far = np.where(of < 0)[0]
    if len(far):
        for a, b in zip(*t.query(pt[far], predicate='dwithin', distance=NEAR)):
            if b not in inside and b not in held: cand.append((float(shapely.distance(pt[far[a]], geoms[b])), int(far[a]), int(b)))
    took = collections.defaultdict(list)
    for d, a, b in sorted(cand):
        if of[a] < 0 and (b not in took): of[a] = b; took[b].append(a)
    for src in (inside, took):
        for b, l in src.items():
            best = min(l, key=lambda a: (small(kinds[a]), -rank[a])); by[int(b)] = best
            for a in l:
                if a != best and rank[a] != rank[best]: of[a] = -1                 # says something the footprint does not
    return of, by

def nearest(pt, geoms):
    """{footprint: metres to the nearest of these points}, for the footprints that have one within NEAR."""
    if not len(pt) or not len(geoms): return {}
    b = np.unique(STRtree(geoms).query(pt, predicate='dwithin', distance=NEAR)[1]); return dict(zip(b.tolist(), shapely.distance(geoms[b], pt[STRtree(pt).nearest(geoms[b])]).tolist()))

def match(G, surveys, geoms):
    """For the city's own footprints: (set of those that are gone, {footprint: what was found}, outlines to draw).
    An outline is (polygon, finding). A finding is [event, when, what, kind, 1 if gone], or 2 for a building that inspectors
    called destroyed and that has been repaired since. Two more may follow: how many main
    buildings were inspected in this one shape, by finding, where it was not the same for all of them, [[what, how many], ...]
    or 0; 1 (or 0) for an outline taken from today's map because the old one had none; and when the photo was taken that shows
    it gone, where that is what is known: the finding is then None, or what was found while it still stood.
    What inspectors found standing is not taken off. A house keeps its footprint from the point of a shed beside it, and a
    shape that holds several buildings, a school, say, is gone only if more of them were destroyed than were not. What was looked
    into by itself (above) goes before all of it."""
    gone, found, lost, report = set(), {}, [], {}
    if not surveys: return gone, found, lost, report
    tree = STRtree(geoms) if len(geoms) else None; seen, one = looked()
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
        old = before(G, s)
        of, by = assign(P, kinds, rank, old); shapes = [(old[b], a) for b, a in by.items() if dead[a]]; newer = set()
        # the main buildings in each shape, those found standing and those destroyed: of before, and of today's map
        big = np.array([not small(k) for k in kinds]); pt = shapely.points(P)
        up, down, all_ = collections.Counter(), collections.Counter(), collections.defaultdict(list)
        for a, b in zip(*tree.query(pt, predicate='intersects')) if tree is not None else []:
            all_[int(b)].append(bool(dead[a]))
            if big[a]: (down if dead[a] else up)[int(b)] += 1
        mine = [c for c in one if c['survey'] == s['id']]; at = {k: [around(c['at'], geoms, tree) for c in mine if c['is'] == k] for k in ('gone', 'stands', 'none')}
        # a shape that was cut, because only a part of it stands, makes way for that part
        cut = {int(b) for c in mine if 'part' in c for b in tree.query(shapely.Point(*np.ravel(fwd(*c['at']))), predicate='intersects')} - set(at['stands'])
        stays = ({b for b in up if up[b] >= down[b]} | set(at['stands'])) - {-1} - cut; gone |= cut | {b for b in at['none'] if b >= 0}
        # What the outlines of before do not have, the city's own footprints may. Not one that inspectors found standing: a point
        # that says so is inside it, or lies nearer to it than any that says destroyed and is not about another building.
        inn = np.zeros(len(P), bool); inn[tree.query(pt, predicate='intersects')[0]] = True
        near_dead, near_up = nearest(pt[dead & (of < 0)], geoms), nearest(pt[~dead & ~inn], geoms); near_up.update((b, 0.0) for b, l in all_.items() if not all(l))
        spared = {b for b, d in near_dead.items() if near_up.get(b, NEAR) < d}
        left = np.where(of < 0)[0]; of2, by2 = assign(P[left], [kinds[a] for a in left], rank[left], geoms, stays | spared | gone); taken = STRtree([q for q, _ in shapes]) if shapes else None
        for b, k in by2.items():
            a = int(left[k])
            if not dead[a] or (taken is not None and any(shapes[j][0].intersection(geoms[b]).area > .2 * min(shapes[j][0].area, geoms[b].area) for j in taken.query(geoms[b], predicate='intersects'))): continue
            for q in shapely.get_parts(geoms[b]): shapes.append((q, a)); newer.add(id(q))
            gone.add(b)
        # one outline for a place: where an old map has a building inside another, the larger
        shapes.sort(key=lambda t: -t[0].area); once = STRtree([q for q, _ in shapes]) if shapes else None
        shapes = [(q, a) for k, (q, a) in enumerate(shapes) if not any(j < k and shapes[j][0].intersection(q).area > .6 * q.area for j in once.query(q, predicate='intersects'))]
        # A footprint of today's map that lies on one that is gone is gone too, unless inspectors found that very building
        # standing. One in which they found nothing but destroyed buildings is gone even where the old outline has another shape.
        gone |= {b for b, l in all_.items() if b not in stays and (b in down or all(l))}; whole = shapes; shapes = []
        def mix(ins):
            """What was found at each main building in one shape, where it was not the same for all: the gravest last."""
            c = collections.Counter(int(a) for a in ins if big[a])
            if len({pts[a][2] for a in c}) < 2: return None
            return [[w.get(f, f), n] for f, n in sorted(collections.Counter(pts[a][2] for a in c).items(), key=lambda t: 1e3 if t[0] in g_ else num(t[0]))]
        PT = STRtree(pt)
        for q, a in whole:
            fresh = id(q) in newer; keep = [int(b) for b in tree.query(q, predicate='intersects') if int(b) in stays and q.intersection(geoms[b]).area > .2 * min(q.area, geoms[b].area)] if tree is not None else []
            for b in tree.query(q, predicate='intersects') if tree is not None else []:
                if int(b) not in stays and q.intersection(geoms[b]).area > .4 * geoms[b].area: gone.add(int(b))
            # where part of the shape still stands, only what is beside it and holds a destroyed building is drawn as lost
            for r in [q] if not keep else [r for r in shapely.get_parts(q.difference(shapely.union_all([geoms[b] for b in keep]).buffer(.5))) if r.geom_type == 'Polygon' and r.area >= 12 and any(dead[k] for k in PT.query(r, predicate='dwithin', distance=1))]:
                m = mix(PT.query(r, predicate='intersects')); shapes.append((r, a)); lost.append((r, say(a) + ([m or 0] if m or fresh else []) + ([1] if fresh else [])))
        # what a photo shows to be gone, by the outline of the day before if it is of the same building
        ot = STRtree(old) if len(old) else None; shown = collections.Counter()
        for c, b in zip([c for c in mine if c['is'] == 'gone'], at['gone']):
            k = around(c['at'], old, ot); q = old[k] if k >= 0 and (b < 0 or old[k].intersection(geoms[b]).area > .5 * old[k].union(geoms[b]).area) else geoms[b]; fresh = q is not (old[k] if k >= 0 else None)
            assert k >= 0 or b >= 0, f"{s['id']}: nothing at {c['at']}"; stays.discard(b); gone.update({b} - {-1})
            a = int(np.argmin(shapely.distance(pt, shapely.Point(*np.ravel(fwd(*c['record'])))))) if 'record' in c else None
            if a is not None and dead[a]: shapes.append((q, a)); lost.append((q, say(a) + ([0, 1] if fresh else []))); shown['photo_record'] += 1
            else: lost.append((q, ([s['name'], s['when'], None, None] if a is None else say(a)[:4]) + [1, 0, int(fresh), seen])); shown['photo_gone'] += 1
        shown['photo_stands'] = len(at['stands'])
        # what was found at the ones that stand
        ok = np.where(~dead)[0]
        of3, by3 = assign(P[ok], [kinds[a] for a in ok], rank[ok], geoms)
        n = 0
        for b, k in by3.items():
            if b not in gone: found[b] = say(int(ok[k])); n += 1
        shared = [b for b in stays if down[b] and up[b]]; PTS = {b: PT.query(geoms[b], predicate='intersects') for b in shared}
        for b in shared:
            if b not in found: found[b] = say(max((a for a in PTS[b] if big[a] and not dead[a]), key=lambda a: rank[a])); n += 1
        for c, b in zip([c for c in mine if c['is'] == 'stands'], at['stands']):
            if 'record' in c and b >= 0: found[b] = say(int(np.argmin(shapely.distance(pt, shapely.Point(*np.ravel(fwd(*c['record'])))))))[:4] + [2]; n += 1
        # a shape that joins buildings with different findings gives the count of each, not the gravest for all of them
        for b in sorted({int(b) for b in by3 if b not in gone} | set(shared)):
            ins = PTS[b] if b in PTS else PT.query(geoms[b], predicate='intersects'); m = mix(ins)
            if m: found[b][3] = '; '.join(sorted({w.get(kinds[a], kinds[a]) for a in ins if big[a]})); found[b].append(m)
        # inspections of destroyed buildings whose place has an outline: its own, or one it stands in or beside
        T = STRtree([q for q, _ in shapes] + [geoms[b] for b in shared]) if shapes or shared else None; D = np.where(dead)[0]
        hit = set(T.query(shapely.points(P[D]), predicate='dwithin', distance=NEAR)[0].tolist()) if T is not None else set()
        homes = [i for i, a in enumerate(D) if not small(kinds[a])]
        report[s['id']] = dict(destroyed=len(D), marked=len(hit), unmarked=len(D) - len(hit), buildings=len(homes), buildings_marked=sum(i in hit for i in homes), outlines=len(shapes), from_today=sum(len(v) == 7 for _, v in lost if v[0] == s['name']), stands_in_part=len(shared), standing=len(ok), standing_matched=int((of3 >= 0).sum()), standing_shown=n, **shown)
    return gone, found, lost, report

if __name__ == '__main__':
    f = os.path.join(CITY_DIR, 'bake.json'); fetch(sys.argv[1], json.load(open(f, encoding='utf8')).get('surveys', []))
