"""Bake a city into quantized binary tiles for the renderer, from worldwide data: OpenStreetMap, Overture Maps and
open elevation tiles. Adapted from the bake in github.com/seanhorgan/living-kerry and living-dublin (MIT).
The place comes from cities/<CITY>/city.json; what only a local knows comes from the optional bake.json and
areas.geojson beside it (see docs/NEW_CITY.md).

  web/public/city/
    meta.json                     frame constants, tile list, labels, areas
    height.bin                    int16 (1/16 m) terrain grid
    g/{x}_{y}.bin                 ground, 1 km
    f/{x}_{y}.bin                 ground, 4 km far LOD
    b/{x}_{y}.bin  m/  l/         buildings: full, mid, far (4 km)
    t/{x}_{y}.bin                 trees + street lights
    w/{x}_{y}.bin                 ground, 16 km, for the far side of a large map
    decks.json                    how high the bridges run, for what drives over them
    x/{x}_{y}.bin                 outlines where buildings stood, 4 km    } from a damage survey
    r/{x}_{y}.json                what was found at each building, 1 km  } (bake.json "surveys")
"""
import sys, os, json, struct, pickle, gzip, math, time, collections, traceback, re, gc
import numpy as np, shapely, mapbox_earcut as earcut
from shapely.geometry import box, Polygon
from shapely import STRtree
from scipy import ndimage
from rasterio.features import rasterize
from rasterio.transform import Affine
from multiprocessing import Pool
sys.path.insert(0, __file__.rsplit('/', 1)[0])
from geo import *
import surveys, bridges
from forms import BMesh, extrude, gable, obb, rnd01, shape

GEO, OUT = sys.argv[1], sys.argv[2]
# what only someone local knows, all optional: {"fresh": [names of dammed or fresh water], "dense": [area names], "landmarks": [[regex, style, tint]]}
BAKE = json.load(open(os.path.join(CITY_DIR, 'bake.json'), encoding='utf8')) if os.path.exists(os.path.join(CITY_DIR, 'bake.json')) else {}
ONLY = sys.argv[3] if len(sys.argv) > 3 else ''
Q = 16.0
WIDE = GW * GH > 6e6      # a map of some 75 km square or more is seen from so far off that it gets one more level of ground
for d in 'gfbmlt' + 'xr' * bool(BAKE.get('surveys')) + 'w' * WIDE: os.makedirs(f'{OUT}/{d}', exist_ok=True)
MAT = {k: i for i, k in enumerate(['land', 'park', 'wood', 'grass', 'pitch', 'cemetery', 'golf', 'beach', 'wetland', 'rock', 'residential', 'commercial', 'industrial', 'campus', 'railyard', 'construction', 'parking', 'plaza', 'aerodrome', 'apron', 'pier', 'seawall', 'track', 'playground', 'scrub', 'reserve', 'pool', 'sidewalk', 'footpath', 'service', 'street', 'avenue', 'highway', 'runway', 'taxiway', 'rail', 'breakwater', 'water', 'deckside', 'busway', 'concourse'])}
t0 = time.time()
def log(*a): print(f'[{time.time() - t0:6.1f}]', *a, flush=True)

# ------------------------------------------------------------------ inputs
L = pickle.load(open(GEO + '/osm/layers.pkl', 'rb'))
import duckdb
con = duckdb.connect()
ov = con.execute(f"select subtype, class, name, is_salt, wkb from '{GEO}/overture/water.parquet' where subtype not in ('physical','human_made')").fetchall()
ocean = [to_local(shapely.from_wkb(bytes(r[4]))) for r in ov if r[0] == 'ocean']
ocean = [g if g.is_valid else g.buffer(0) for g in ocean]
inland = [(g, n) for g, w, n, s, td in L['water'] if g.area > 200 and w not in ('wastewater',)]
big_ocean = shapely.union_all(ocean) if ocean else Polygon()
shapely.prepare(big_ocean)
piers = [g for g, k, fl in L['pier'] if fl != 'yes' and g.area > 20]
log('water', len(ocean), len(inland), 'piers', len(piers))

# height grid: smooth DTM from Terrarium, water filled from nearest shore
dtm = np.load(GEO + '/ras/dtm10f.npy'); H10, W10 = dtm.shape; N_END = (TY1 + 1) * TILE
T10 = Affine(10, 0, GX0, 0, -10, N_END)
# Where the worldwide heights have smoothed away something people know, a ravine under a bridge, say, a city can bring a survey
# of that spot (bake.json "ground"): heights every few metres, from north to south. It runs into the rest over its outer 60 m.
SPOTS = []
for f in BAKE.get('ground', []):
    d = json.load(open(os.path.join(CITY_DIR, f), encoding='utf8')); a = np.array(d['rows'], 'f4'); h_, w_ = a.shape
    x0, n0 = shapely.get_coordinates(to_local(shapely.points(d['west'], d['south'])))[0]; x1, n1 = x0 + w_ * d['step'], n0 + h_ * d['step']; SPOTS.append((x0, n0, x1, n1))
    c0, c1, r0, r1 = max(0, int((x0 - GX0) // 10)), min(W10, int((x1 - GX0) // 10) + 1), max(0, int((N_END - n1) // 10)), min(H10, int((N_END - n0) // 10) + 1)
    cx, cn = np.meshgrid(GX0 + np.arange(c0, c1) * 10 + 5., N_END - np.arange(r0, r1) * 10 - 5.); t = np.clip(np.minimum.reduce([cx - x0, x1 - cx, cn - n0, n1 - cn]) / 60, 0, 1)
    dtm[r0:r1, c0:c1] += ((ndimage.map_coordinates(a, [(n1 - cn) / d['step'] - .5, (cx - x0) / d['step'] - .5], order=1, mode='nearest') - dtm[r0:r1, c0:c1]) * t * t * (3 - 2 * t)).astype(dtm.dtype); log('ground:', d['what'])
wet_geoms = [g for g in ocean + [g for g, _ in inland] if not g.is_empty]
wet = rasterize([(g, 1) for g in wet_geoms], out_shape=dtm.shape, transform=T10, dtype='u1', all_touched=True).astype(bool) if wet_geoms else np.zeros(dtm.shape, bool)
pier_r = rasterize([(g, 1) for g in piers], out_shape=dtm.shape, transform=T10, dtype='u1').astype(bool) if piers else np.zeros_like(wet)
wet &= ~pier_r
dtm[pier_r & (dtm < 2.2)] = 2.6
# The elevation tiles have broken pixels along some coasts, thousands of metres down. No land is lower than the shore of the
# Dead Sea, so what reads lower is filled from the nearest good ground, as water is.
void = ~wet & (dtm < -450)
if void.any(): wet |= ndimage.binary_dilation(void, iterations=2) & ~pier_r; log('elevation: filled', int(void.sum()), 'broken cells of 10 m')
del void
if wet.any() and (~wet).any():
    idx = ndimage.distance_transform_edt(wet, return_distances=False, return_indices=True)
    land10 = dtm[idx[0], idx[1]]
else:
    land10 = dtm.copy()
land10 = ndimage.gaussian_filter(land10, 0.9)
land10 = np.maximum(land10, 1.15)
gx = GX0 + np.arange(GW) * CELL; gn = GN0 + np.arange(GH) * CELL
HG = ndimage.map_coordinates(land10, np.meshgrid((N_END - gn) / 10 - .5, (gx - GX0) / 10 - .5, indexing='ij'), order=1, mode='nearest').astype('f4')
HG = np.round(HG * Q) / Q
LOWG = ndimage.minimum_filter(ndimage.gaussian_filter(HG, 1), 13); LOWG = ndimage.gaussian_filter(LOWG, 4)
del dtm, wet, wet_geoms, pier_r, land10; idx = None    # 20 bytes for every 10 m of the map, and not needed again
log('height grid', HG.shape, float(HG.min()), float(HG.max()))
def bil(G, x, n):
    fx = np.clip((np.asarray(x) - GX0) / CELL, 0, GW - 1.001); fn = np.clip((np.asarray(n) - GN0) / CELL, 0, GH - 1.001)
    i, j = fx.astype(int), fn.astype(int); a, b = fx - i, fn - j
    return (G[j, i] * (1 - a) + G[j, i + 1] * a) * (1 - b) + (G[j + 1, i] * (1 - a) + G[j + 1, i + 1] * a) * b
def height(x, n): return bil(HG, x, n)
# A height in a tile is a sixteenth of a metre in 16 bits, which ends at 2,047 m. A tile with ground near that is written
# from a level of its own instead of from the sea; its file says which ("y0"), and all other tiles are as they were.
YB = 0.0
def level(tx, ty, size):
    global YB
    i, j, n = int((tx * size - GX0) // CELL), int((ty * size - GN0) // CELL), int(size // CELL)
    h = HG[max(0, j):max(0, j + n + 1), max(0, i):max(0, i + n + 1)]
    YB = float(round((float(h.min()) + float(h.max())) / 2)) if h.size and h.max() > 1600 else 0.0

# water levels: lakes, ponds and anything the city lists as fresh stay level; water open to the sea follows the tide
def water_level(g):
    b = shapely.get_coordinates(g.exterior if g.geom_type == 'Polygon' else g.geoms[0].exterior); h = height(b[:, 0], b[:, 1]) if len(b) else np.array([2.])
    p10, p60 = np.percentile(h, [8, 60]); return float(p10), float(p60)
FRESH = ('Lake', 'Pond', 'Reservoir', 'Lough', 'Loch', 'Lac ', 'Lago') + tuple(BAKE.get('fresh', []))
def fresh(n): return any(k in (n or '') for k in FRESH)
W_ITEMS = []
for g, n in inland:
    for p in shapely.get_parts(g):
        lo, hi = water_level(p); tidal = False
        if not big_ocean.is_empty and lo < 2.2 and p.area > 3000 and p.distance(big_ocean) < 15:
            tidal = p.buffer(10).intersection(big_ocean).area > 20
        lvl = None if (hi - lo > 5 and p.area > 60000) else max(0.6, lo - 0.5)
        W_ITEMS.append((p, lvl, tidal and not fresh(n), n))
names = [w[3] for w in W_ITEMS if w[2]]; log('tidal inland polys', len(names), [x for x in names if x][:20])
wt_geo = [w[0] for w in W_ITEMS]
ocean_parts = [p for g in ocean for p in shapely.get_parts(g)]
wt_tree, oc_tree, pier_tree = STRtree(wt_geo), STRtree(ocean_parts), STRtree(piers)
area_order = ['residential', 'commercial', 'industrial', 'campus', 'aerodrome', 'railyard', 'cemetery', 'reserve', 'park', 'golf', 'wetland', 'wood', 'scrub', 'grass', 'beach', 'rock', 'construction', 'parking', 'apron', 'plaza', 'track', 'pitch', 'playground', 'pool']
AREAS = sorted([(p, c) for g, c, n, s in L['area'] for p in shapely.get_parts(g) if p.geom_type == 'Polygon' and p.area > 20], key=lambda a: (area_order.index(a[1]), -a[0].area))
ar_tree = STRtree([a[0] for a in AREAS])
log('areas', len(AREAS))

# ------------------------------------------------------------------ roads
WIDTH = {0: 3.7, 1: 3.6, 2: 3.5, 3: 3.4, 4: 3.2, 5: 3.0, 6: 2.8, 7: 3.0, 8: 2.0, 9: 2.4}
DEFL = {0: 2, 1: 2, 2: 2, 3: 2, 4: 2, 5: 2, 6: 1, 7: 2, 8: 1, 9: 1}
def lanes(s, d):
    try: return max(1, min(6, int(float(s.split(';')[0]))))
    except Exception: return d
ROADS = []
for g, c, link, br, tn, ly, name, ln, ow, svc, ref, sw, hw, ms, lit in L['road']:
    if tn: continue
    one = ow in ('yes', '1', '-1')
    d = 1 if link else (DEFL[c] if (not one or c in (0,)) else max(1, DEFL[c] - (1 if c > 3 else 0)))
    n = lanes(ln, d); w = n * WIDTH[c]
    if c == 5: w = max(w, 4.8 if one else 6.4); w += 1.4 if not one else 1.8
    if c in (2, 3, 4) and not link: w += 1.4
    if c == 0 or c == 1: w += 2.0
    if c == 6: w = 3.0 if svc in ('driveway', 'parking_aisle', 'alley', 'drive-through') else 4.2
    if c == 8: w = 2.4 if hw in ('cycleway',) else 1.8
    if c == 7: w = 5.0
    mat = {0: 'highway', 1: 'highway', 2: 'avenue', 3: 'avenue', 4: 'street', 5: 'street', 6: 'service', 7: 'plaza', 8: 'footpath', 9: 'footpath'}[c]
    if hw == 'busway': mat = 'busway'
    try: lyr = int(float(ly))
    except Exception: lyr = 0
    if hw == 'footway' and g.length < 4: continue
    ROADS.append((g, c, MAT[mat], w, br, lyr, one, n, name, link, lit))
# The bridges the city lists by name (bridges.py). A way that the map marks as shut is not a road there, so it is added here;
# no traffic is drawn on a listed bridge that is closed.
CLOSED, KNOWN, KNOWN_OF = set(), [], {}
if BAKE.get('bridges'):
    _ways = json.load(open(GEO + '/osm/bridges.json')); _i = {}
    for i, r in enumerate(ROADS):
        if r[4]: c = shapely.get_coordinates(r[0]); _i[bridges.KEY(c[0]), bridges.KEY(c[-1])] = i
    for spec in BAKE['bridges']:
        idx = []
        for ids in spec['ways']:
            idx.append([])
            for w in ids:
                if str(w) not in _ways: log('bridge', spec['name'], 'way', w, 'is not in the map'); continue
                o = _ways[str(w)]; g = to_local(shapely.LineString(o['c'])); c = shapely.get_coordinates(g); i = _i.get((bridges.KEY(c[0]), bridges.KEY(c[-1])))
                if i is None: i = len(ROADS); n = lanes(o.get('lanes', ''), 2); ROADS.append((g, 0, MAT['highway'], n * WIDTH[0] + 2, True, int(o.get('layer') or 1), o.get('oneway') == 'yes', n, o.get('name', ''), False, ''))
                idx[-1].append(i)
                if spec.get('closed'): CLOSED.add(i)
        if all(idx): KNOWN.append((spec, idx))
rd_tree = STRtree([r[0] for r in ROADS])
RAILS = [(g, k, br, tn, n, s) for g, k, br, tn, ly, n, s, u in L['rail'] if not tn]
def layer(v):
    try: return int(float(v))
    except Exception: return 0
RAIL_LAYER = [layer(r[4]) for r in L['rail'] if not r[3]]
rl_tree = STRtree([r[0] for r in RAILS])
RUN = [(g, k, (float(w) if w.replace('.', '').isdigit() else (45 if k == 'runway' else 22))) for g, k, r, w in L['runway']]
rn_tree = STRtree([r[0] for r in RUN])
log('roads', len(ROADS), 'rails', len(RAILS), 'runways', len(RUN))

# bridge decks: how high each runs, from what it crosses (bridges.py)
KNOWN = [(bridges.Known(spec, [[ROADS[i][0] for i in c] for c in idx], fwd, height), idx) for spec, idx in KNOWN]
_pins = {}
for kn, idx in KNOWN:
    for i in sum(idx, []): KNOWN_OF[i] = kn; _pins[i] = kn.pins(ROADS[i][0])
_br = [('r', i) for i, r in enumerate(ROADS) if r[4]] + [('t', i) for i, r in enumerate(RAILS) if r[2]]
_w = [bridges.Way(ROADS[i][0], ROADS[i][1], ROADS[i][5], pins=_pins.get(i)) if k == 'r' else bridges.Way(RAILS[i][0], 2, RAIL_LAYER[i], rail=True) for k, i in _br]
_under = [(r[0], r[5], bridges.OVER_PATH if r[1] >= 7 else bridges.OVER_LANE if r[1] == 6 else bridges.OVER_ROAD) for r in ROADS if not r[4]] + [(r[0], RAIL_LAYER[i], bridges.OVER_RAIL) for i, r in enumerate(RAILS) if not r[2]]
_foot = [w.cl >= 7 and not w.rail for w in _w]; _a = [i for i, f in enumerate(_foot) if not f]; _b = [i for i, f in enumerate(_foot) if f]
PROF = {_br[i]: bridges.profile(_w[i], st, height) for i, st in zip(_a, bridges.heights([_w[i] for i in _a], height, _under))}
def deck_at(k): s, p, z = PROF[k]; g = (ROADS if k[0] == 'r' else RAILS)[k[1]][0]; return lambda q: float(np.interp(shapely.line_locate_point(g, q), s, z))
# paths come after the roads: those on a road bridge lie on its deck, and those that cross one clear it
def _wide(i):
    h = ROADS[i][3] / 2; kn = KNOWN_OF.get(i); d = kn.k.get('deck', 15) if kn else 0; one = kn and len(kn.lines) == 1
    return max(h + 1.2, d / 2 if one else 0), max(h, d * (.5 if one else .8)) + 5
_deck = [(ROADS[i][0], *_wide(i), deck_at(('r', i))) for k, i in PROF if k == 'r' and ROADS[i][1] <= 6]
RIDERS, WALKS = set(), set()
for i, pin in zip(_b, bridges.riders([_w[i] for i in _b], _deck)):
    if pin: _w[i].pins = pin[0]; (WALKS if pin[1] else RIDERS).add(_br[i])
_over = [(_w[i].g, _w[i].ly, (lambda f, up: lambda q: f(q) + up)(deck_at(_br[i]), bridges.OVER_DECK)) for i in _a]
PROF.update({_br[i]: bridges.profile(_w[i], st, height) for i, st in zip(_b, bridges.heights([_w[i] for i in _b], height, _under + _over))})
del _w, _under, _over, _deck, _a, _b, _foot, _wide
log('bridges', sum(1 for k in PROF if k[0] == 'r'), sum(1 for k in PROF if k[0] == 't'))
def wet_at(c): q = shapely.Point(*c); return bool(len(wt_tree.query(q, predicate='intersects')) or len(oc_tree.query(q, predicate='intersects')))
BELOW = bridges.Below([(r[0], r[3] / 2, deck_at(('r', i)) if ('r', i) in PROF else None) for i, r in enumerate(ROADS) if r[1] <= 7] + [(r[0], 2.0, deck_at(('t', i)) if ('t', i) in PROF else None) for i, r in enumerate(RAILS)])
KPARTS, KCLEAR = collections.defaultdict(list), []
for kn, idx in KNOWN:
    fs = [(ROADS[i][0], deck_at(('r', i))) for i in sum(idx, [])]
    kn.build(lambda q: min(fs, key=lambda f: f[0].distance(q))[1](q), BELOW, wet_at); KCLEAR += kn.clear
    for v, i, tint, lod in kn.parts: q = v.v if i is None else v; c = (q.min(0) + q.max(0)) / 2; KPARTS[math.floor(c[0] / TILE), math.floor(c[1] / TILE)].append((v, i, tint, lod))
    log('  ', kn.k['name'], 'deck', round(float(kn.zm.max()), 1), 'm at its highest,', len(kn.parts), 'parts')

# ------------------------------------------------------------------ mesh helpers
class Mesh:
    def __init__(s): s.v = []; s.a = []; s.i = []; s.n = 0
    def add(s, xyz, attr, idx):
        s.v.append(xyz); s.a.append(attr); s.i.append(np.asarray(idx, 'i8').reshape(-1) + s.n); s.n += len(xyz)
    def arrays(s, ox, on, k=1):
        if not s.n: return None
        v = np.concatenate(s.v); a = np.concatenate(s.a); i = np.concatenate(s.i).astype('u4')
        p = np.empty((len(v), 4), 'i2'); p[:, 0] = np.clip(np.round((v[:, 0] - ox) * Q / k), -32767, 32767); p[:, 1] = np.clip(np.round((v[:, 2] - YB) * Q / k), -32767, 32767)
        p[:, 2] = np.clip(np.round(-(v[:, 1] - on) * Q / k), -32767, 32767); p[:, 3] = np.clip(v[:, 3], -32767, 32767)
        return p, a.astype('u1'), i
def write(path, head, secs):
    body = b''; tab = {}
    for k, a in secs.items():
        if a is None: continue
        b = np.ascontiguousarray(a).tobytes(); tab[k] = [len(body), a.size, a.dtype.str[1:], int(a.shape[-1]) if a.ndim > 1 else 1]; body += b + b'\0' * (-len(b) % 4)
    h = json.dumps({**head, **({'y0': YB} if YB else {}), 's': tab}, separators=(',', ':'), ensure_ascii=True).encode(); h += b' ' * (-len(h) % 4)
    d = struct.pack('<4sI', b'LBT1', len(h)) + h + body
    with open(path + '.gz', 'wb') as f: f.write(gzip.compress(d, 6))
def secs(prefix, mesh, ox, on, k=1):
    r = mesh.arrays(ox, on, k)
    if r is None: return {}
    p, a, i = r
    if len(p) < 65536: i = i.astype('u2')
    return {prefix + 'p': p, prefix + 'a': a, prefix + 'i': i}
def tri_poly(p):
    ext = np.asarray(p.exterior.coords)[:-1, :2]; rings = [ext] + [np.asarray(r.coords)[:-1, :2] for r in p.interiors]
    v = np.concatenate(rings); e = np.cumsum([len(r) for r in rings]).astype('u4')
    return v, earcut.triangulate_float64(v, e).reshape(-1, 3)
def polys(g):
    if g is None or g.is_empty: return
    for p in shapely.get_parts(g):
        if p.geom_type == 'Polygon' and p.area > 0.05: yield p
        elif p.geom_type == 'GeometryCollection': yield from polys(p)
def grid_cells(x0, n0, size, k):
    s = size / k; i, j = np.meshgrid(np.arange(k), np.arange(k)); i, j = i.ravel(), j.ravel()
    return shapely.box(x0 + i * s, n0 + j * s, x0 + (i + 1) * s, n0 + (j + 1) * s)
def drape(mesh, g, cells, ctree, mat, hf, rnd=0):
    for p in polys(g):
        hit = ctree.query(p, predicate='intersects')
        if not len(hit): continue
        shapely.prepare(p)
        full = shapely.covers(p, cells[hit])       # those at the edge of the tile too: all are split the way surface() takes them to be
        for c in hit[full]:
            v = shapely.get_coordinates(cells[c])[:4]; z = hf(v[:, 0], v[:, 1])
            mesh.add(np.column_stack([v, z, np.zeros(4)]), np.tile([mat, 128, 0, rnd], (4, 1)), [0, 1, 2, 0, 2, 3])
        for q in shapely.intersection(p, cells[hit[~full]]):
            for r in polys(q):
                try: v, t = tri_poly(r)
                except Exception: continue
                if not len(t): continue
                A = v[t]; cr = (A[:, 1, 0] - A[:, 0, 0]) * (A[:, 2, 1] - A[:, 0, 1]) - (A[:, 1, 1] - A[:, 0, 1]) * (A[:, 2, 0] - A[:, 0, 0])
                t = np.where((cr < 0)[:, None], t[:, ::-1], t)
                mesh.add(np.column_stack([v, hf(v[:, 0], v[:, 1]), np.zeros(len(v))]), np.tile([mat, 128, 0, rnd], (len(v), 1)), t)
def densify(c, step):
    d = np.hypot(*np.diff(c, axis=0).T); n = np.maximum(1, np.ceil(d / step).astype(int)); out = [c[0]]
    for k in range(len(d)):
        for j in range(1, n[k] + 1): out.append(c[k] + (c[k + 1] - c[k]) * (j / n[k]))
    return np.asarray(out)
def ribbon(mesh, c, w, mat, z, info=0, cap=True, along0=0.0, skirt=0.0, skmat=None):
    if len(c) < 2: return
    d = np.diff(c, axis=0); ln = np.hypot(d[:, 0], d[:, 1]); ok = ln > 0.02
    if not ok.all():
        keep = np.concatenate([[True], ok]); c, z = c[keep], z[keep]
        if len(c) < 2: return
        d = np.diff(c, axis=0); ln = np.hypot(d[:, 0], d[:, 1])
    u = d / ln[:, None]; nrm = np.column_stack([-u[:, 1], u[:, 0]]); a = np.vstack([nrm[:1], nrm]); b = np.vstack([nrm, nrm[-1:]])
    m = a + b; ml = np.hypot(m[:, 0], m[:, 1]); m = np.where(ml[:, None] < 0.3, b, m / np.maximum(ml, 1e-6)[:, None])
    k = np.clip(1 / np.maximum((m * b).sum(1), 0.5), 1, 1.8)[:, None]; hw = w / 2
    l, r = c + m * hw * k, c - m * hw * k; s = along0 + np.concatenate([[0], np.cumsum(ln)]); sv = np.mod(s, 8000) * 4
    if s[-1] - s[0] < 8000 and sv[-1] < sv[0]: sv = s * 4 - (s[0] // 8000) * 32000
    N = len(c); w8 = min(255, int(round(w * 4)))
    v = np.empty((2 * N, 4)); v[0::2, :2] = l; v[1::2, :2] = r; v[0::2, 2] = v[1::2, 2] = z; v[0::2, 3] = v[1::2, 3] = sv
    at = np.empty((2 * N, 4)); at[:] = [mat, 0, w8, info]; at[0::2, 1] = 0; at[1::2, 1] = 255
    i = np.arange(N - 1) * 2; idx = np.column_stack([i + 1, i + 3, i, i, i + 3, i + 2])
    mesh.add(v, at, idx)
    if cap:
        for e, sg in ((0, -1), (N - 1, 1)):
            dirv = u[0 if e == 0 else -1] * sg; nv = np.array([-dirv[1], dirv[0]]); th = np.linspace(0, math.pi, 5)
            pts = c[e] + hw * (np.outer(np.cos(th), nv) * -1 + np.outer(np.sin(th), dirv)); V = np.column_stack([pts, np.full(5, z[e]), np.full(5, sv[e])])
            ac = np.tile([mat, 128, w8, info], (5, 1)); ac[:, 1] = np.clip(127.5 - 127.5 * np.cos(th) * 1, 0, 255)
            mesh.add(V, ac, [0, 1, 2, 0, 2, 3, 0, 3, 4])
    if skirt:
        for side, sg in ((l, 1), (r, -1)):
            V = np.empty((2 * N, 4)); V[0::2, :2] = V[1::2, :2] = side; V[0::2, 2] = z + (0.75 if skmat is not None else 0); V[1::2, 2] = z - skirt; V[:, 3] = 0
            A = np.tile([skmat if skmat is not None else MAT['deckside'], 128, 0, 0], (2 * N, 1)); j = np.arange(N - 1) * 2
            I = np.column_stack([j, j + 1, j + 2, j + 1, j + 3, j + 2]) if sg > 0 else np.column_stack([j, j + 2, j + 1, j + 1, j + 2, j + 3]); mesh.add(V, A, I)
        V = np.empty((2 * N, 4)); V[0::2, :2] = l; V[1::2, :2] = r; V[0::2, 2] = V[1::2, 2] = z - skirt; V[:, 3] = 0
        mesh.add(V, np.tile([MAT['deckside'], 128, 0, 0], (2 * N, 1)), np.column_stack([i, i + 3, i + 1, i, i + 2, i + 3]))
def clip_lines(g, bx):
    r = shapely.intersection(g, bx)
    for p in shapely.get_parts(r):
        if p.geom_type == 'LineString' and p.length > 0.1: yield p
        elif p.geom_type in ('MultiLineString', 'GeometryCollection'): yield from clip_lines(p, bx)
def land_water(bx, simp=0):
    oc = shapely.union_all([shapely.intersection(ocean_parts[k], bx) for k in oc_tree.query(bx, predicate='intersects')] or [Polygon()])
    wt, tid = [], []
    for k in wt_tree.query(bx, predicate='intersects'):
        q = shapely.intersection(wt_geo[k], bx)
        if q.is_empty: continue
        (tid if W_ITEMS[k][2] else wt).append((q, k))
    oc = shapely.union_all([oc] + [q for q, _ in tid]); inl = shapely.union_all([q for q, _ in wt] or [Polygon()])
    pr = shapely.union_all([shapely.intersection(piers[k], bx) for k in pier_tree.query(bx, predicate='intersects')] or [Polygon()])
    if simp: oc, inl = oc.simplify(simp), inl.simplify(simp); oc = oc if oc.is_valid else oc.buffer(0); inl = inl if inl.is_valid else inl.buffer(0)
    land = bx.difference(oc).difference(inl)
    return land, oc, inl, wt, pr
def skirt_edges(mesh, g, bx, hf, depth, mat):
    x0, n0, x1, n1 = bx.bounds
    for p in polys(g):
        for r in [p.exterior] + list(p.interiors):
            c = np.asarray(shapely.geometry.polygon.orient(Polygon(r)).exterior.coords)[:, :2]
            if r is not p.exterior: c = c[::-1]
            m = (c[1:] + c[:-1]) / 2; e = 0.02
            on = (abs(m[:, 0] - x0) < e) | (abs(m[:, 0] - x1) < e) | (abs(m[:, 1] - n0) < e) | (abs(m[:, 1] - n1) < e)
            k = np.where(~on)[0]
            if not len(k): continue
            a, b = c[k], c[k + 1]; za, zb = hf(a[:, 0], a[:, 1]), hf(b[:, 0], b[:, 1]); n = len(k); V = np.empty((4 * n, 4)); V[:, 3] = 0
            V[0::4] = np.column_stack([a, za, 0 * za]); V[1::4] = np.column_stack([b, zb, 0 * zb]); V[2::4] = np.column_stack([a, za - depth, 0 * za]); V[3::4] = np.column_stack([b, zb - depth, 0 * zb])
            o = np.arange(n) * 4; mesh.add(V, np.tile([mat, 128, 0, 0], (4 * n, 1)), np.column_stack([o, o + 2, o + 1, o + 1, o + 2, o + 3]))

def surface(x, n):
    """The ground as it is drawn: each grid square is two flat triangles, split corner to corner. height() bends smoothly
    across the square instead, and on rough ground the two differ by a metre or more, enough for the triangles to come up
    through a road laid at height()."""
    fx = np.clip((np.asarray(x, 'f8') - GX0) / CELL, 0, GW - 1.001); fn = np.clip((np.asarray(n, 'f8') - GN0) / CELL, 0, GH - 1.001)
    i, j = fx.astype(int), fn.astype(int); a, b = fx - i, fn - j
    h00, h10, h01, h11 = HG[j, i], HG[j, i + 1], HG[j + 1, i], HG[j + 1, i + 1]
    return np.where(a + b <= 1, h00 + a * (h10 - h00) + b * (h01 - h00), h11 + (1 - a) * (h01 - h11) + (1 - b) * (h10 - h11))
def across(c, w):
    """The drawn ground under a road, taken at five points across its width, highest of the five: a road on a slope then
    lies on the high side and the hill does not come through its other edge. The same is done halfway between two bends,
    and both are lifted by what a ridge there stands above the road."""
    def top(q, d):
        n = np.column_stack([-d[:, 1], d[:, 0]]) / np.maximum(np.hypot(d[:, 0], d[:, 1]), 1e-6)[:, None] * (w / 2)
        return np.max([surface(q[:, 0] + n[:, 0] * t, q[:, 1] + n[:, 1] * t) for t in (-1, -.5, 0, .5, 1)], axis=0)
    z = top(c, np.gradient(c, axis=0)); up = np.maximum(top((c[1:] + c[:-1]) / 2, np.diff(c, axis=0)) - (z[1:] + z[:-1]) / 2, 0)
    return z + np.maximum(np.r_[up, 0], np.r_[0, up])
def trace(mesh, c, step=4.0):
    """A closed line on the ground, for the outline of a building that is gone. Only its middle is laid down here, each point
    twice, with the way out to either side as two bytes (128 is none, 63.5 to a unit) and which side it is as a third. The
    shader gives it its width, so the line can be told how many pixels it covers and never flickers when it is thin."""
    c = c[:-1] if len(c) > 1 and np.allclose(c[0], c[-1]) else c
    if len(c) < 3: return
    d = np.roll(c, -1, axis=0) - c; ln = np.hypot(d[:, 0], d[:, 1]); u = d / np.maximum(ln, 1e-6)[:, None]; nr = np.column_stack([-u[:, 1], u[:, 0]])
    a = np.roll(nr, 1, axis=0); m = a + nr; ml = np.maximum(np.hypot(m[:, 0], m[:, 1]), 1e-6); m = m / ml[:, None]; m = m * np.minimum(1 / np.maximum((m * nr).sum(1), .5), 1.9)[:, None]
    P, M = [], []
    for k in range(len(c)):
        n = max(1, int(math.ceil(ln[k] / step)))
        for j in range(n): P.append(c[k] + d[k] * (j / n)); M.append(m[k] if j == 0 else nr[k])
    P.append(c[0]); M.append(m[0]); P, M = np.array(P), np.array(M); N = len(P); z = surface(P[:, 0], P[:, 1]) + .06
    v = np.zeros((2 * N, 4)); v[:, :2] = np.repeat(P, 2, axis=0); v[:, 2] = np.repeat(z, 2)
    at = np.zeros((2 * N, 4)); o = np.clip(np.round(M * 63.5 + 128), 0, 255); at[:, 0] = np.repeat(o[:, 0], 2); at[:, 1] = np.repeat(o[:, 1], 2); at[1::2, 2] = 255
    i = np.arange(N - 1) * 2; mesh.add(v, at, np.column_stack([i, i + 1, i + 2, i + 1, i + 3, i + 2]))
def ground_tile(tx, ty):
    x0, n0 = tx * TILE, ty * TILE; bx = box(x0, n0, x0 + TILE, n0 + TILE)
    if not bx.intersects(LIMIT): return None
    land, oc, inl, wt, pr = land_water(bx)
    hasland = not land.is_empty and land.area > 1 or pr.area > 1
    if not hasland and inl.area < 1: return None
    cells = grid_cells(x0, n0, TILE, 32); ct = STRtree(cells)
    base, ov_, st, wa = Mesh(), Mesh(), Mesh(), Mesh()
    drape(base, land, cells, ct, MAT['land'], height)
    skirt_edges(base, land, bx, height, 7, MAT['seawall'])
    po = pr.difference(land).buffer(0)
    pz = lambda x, n: np.maximum(height(x, n), 2.5)
    if not po.is_empty: drape(base, po, cells, ct, MAT['pier'], pz); skirt_edges(base, po, bx, pz, 1.6, MAT['pier'])
    for q, k in wt:
        lvl = W_ITEMS[k][1]; hf = (lambda x, n, l=lvl: np.full(np.shape(x), l)) if lvl is not None else (lambda x, n: np.maximum(bil(LOWG, x, n) - 0.4, 0.75))
        drape(wa, q.buffer(0), cells, ct, MAT['water'], hf)
    seen_land = land if land.area < TILE * TILE - 1 else None
    byc = collections.defaultdict(list)
    for k in ar_tree.query(bx, predicate='intersects'): byc[AREAS[k][1]].append(k)
    for c in area_order:
        for k in sorted(byc.get(c, [])):
            q = shapely.intersection(AREAS[k][0], bx)
            if seen_land is not None and not q.is_empty: q = shapely.intersection(q, seen_land)
            drape(ov_, q, cells, ct, MAT[c], height, rnd=k % 256)
    rk = [k for k in rd_tree.query(bx.buffer(20), predicate='intersects')]
    surf = sorted([k for k in rk if not ROADS[k][4]], key=lambda k: (-ROADS[k][1], k))
    def pieces(k):
        g = ROADS[k][0]
        for p in clip_lines(g, bx.buffer(0.01)):
            c = densify(shapely.get_coordinates(p)[:, :2], 8 if ROADS[k][3] > 9 else 16); s0 = float(shapely.line_locate_point(g, shapely.points(c[0]))); yield c, s0
    P = {k: list(pieces(k)) for k in surf}
    for k in surf:
        _, cl, mat, w, _, _, one, nl, _, link, _ = ROADS[k]
        if cl in (2, 3, 4, 5) and not link:
            for c, s0 in P[k]: ribbon(ov_, c, w + (3.6 if cl < 5 else 2.6), MAT['sidewalk'], across(c, w + (3.6 if cl < 5 else 2.6)))
    for k in surf:
        _, cl, mat, w, _, _, one, nl, _, link, _ = ROADS[k]; info = min(nl, 15) | (16 if one else 0) | (32 if link else 0)
        for c, s0 in P[k]: ribbon(ov_, c, w, mat, across(c, w), info, along0=s0)
    for k in rn_tree.query(bx.buffer(40), predicate='intersects'):
        g, kd, w = RUN[k]
        if kd == 'taxiway':
            for p in clip_lines(g, bx): c = densify(shapely.get_coordinates(p)[:, :2], 24); ribbon(ov_, c, w, MAT['taxiway'], height(c[:, 0], c[:, 1]))
    for k in rn_tree.query(bx.buffer(40), predicate='intersects'):
        g, kd, w = RUN[k]
        if kd == 'runway':
            for p in clip_lines(g, bx): c = densify(shapely.get_coordinates(p)[:, :2], 24); ribbon(ov_, c, max(w, 30), MAT['runway'], height(c[:, 0], c[:, 1]), 0, cap=False, along0=float(shapely.line_locate_point(g, shapely.points(c[0]))))
    for k in rl_tree.query(bx, predicate='intersects'):
        g, kd, br, tn, nm, sv = RAILS[k]
        if br: continue
        for p in clip_lines(g, bx): c = densify(shapely.get_coordinates(p)[:, :2], 24); ribbon(ov_, c, 3.0, MAT['rail'], height(c[:, 0], c[:, 1]), 1 if kd in ('light_rail', 'tram') else 0, cap=False, along0=float(shapely.line_locate_point(g, shapely.points(c[0]))))
    for tag, arr, tree in (('r', ROADS, rd_tree), ('t', RAILS, rl_tree)):
        for k in tree.query(bx, predicate='intersects'):
            if (tag, k) not in PROF or (tag, k) in WALKS: continue      # the deck has its own sidewalk
            s, p, z = PROF[(tag, k)]; m = p[len(p) // 2]
            if not (x0 <= m[0] < x0 + TILE and n0 <= m[1] < n0 + TILE): continue
            if tag == 'r': w, mat, info = ROADS[k][3], ROADS[k][2], min(ROADS[k][7], 15) | (16 if ROADS[k][6] else 0) | (64 if k in CLOSED else 0); cl = ROADS[k][1]
            else: w, mat, info, cl = 3.6, MAT['rail'], 0, 2
            sw_ = cl in (2, 3, 4, 5) and tag == 'r'; kn = KNOWN_OF.get(k) if tag == 'r' else None; W_ = w + (2.4 if sw_ else 0.8)
            if kn is not None and len(kn.lines) == 1: W_ = max(W_, kn.k.get('deck', 0))
            if kn is None and (tag, k) not in RIDERS:
                for b in bridges.bents(s, p, z, W_, height, BELOW, wet_at, rail=tag == 't'):
                    for v, i in bridges.columns(b, W_): st.add(np.column_stack([v, np.zeros(len(v))]), np.tile([MAT['deckside'], 128, 0, 0], (len(v), 1)), i)
            ribbon(st, p, W_, MAT['sidewalk'] if sw_ else MAT['deckside'], z - 0.06, cap=False, skirt=1.2 if cl < 6 else 0.5, skmat=MAT['deckside'] if cl < 6 else None)
            ribbon(st, p, w, mat, z + 0.05, info, cap=False)
    S_ = {**secs('b', base, x0 + 500, n0 + 500), **secs('o', ov_, x0 + 500, n0 + 500), **secs('s', st, x0 + 500, n0 + 500), **secs('w', wa, x0 + 500, n0 + 500)}
    if not S_: return None
    write(f'{OUT}/g/{tx}_{ty}.bin', {}, S_)
    return (tx, ty, base.n, ov_.n, st.n)

def far_tile(tx, ty):
    SZ = 4000; x0, n0 = tx * SZ, ty * SZ; bx = box(x0, n0, x0 + SZ, n0 + SZ)
    if not bx.intersects(LIMIT): return None
    bx = bx.intersection(LIMIT)
    land, oc, inl, wt, pr = land_water(bx, 6)
    if land.is_empty and inl.is_empty: return None
    cells = grid_cells(x0, n0, SZ, 32); ct = STRtree(cells); base, ov_, wa = Mesh(), Mesh(), Mesh()
    drape(base, land, cells, ct, MAT['land'], height); skirt_edges(base, land, bx, height, 7, MAT['seawall'])
    for q, k in wt:
        if q.area < 3000: continue
        lvl = W_ITEMS[k][1]; hf = (lambda x, n, l=lvl: np.full(np.shape(x), l)) if lvl is not None else (lambda x, n: np.maximum(bil(LOWG, x, n) - 0.4, 0.75))
        drape(wa, q.simplify(5).buffer(0), cells, ct, MAT['water'], hf)
    byc = collections.defaultdict(list)
    for k in ar_tree.query(bx, predicate='intersects'):
        if AREAS[k][0].area > 4000 and AREAS[k][1] not in ('parking', 'pitch', 'track', 'playground', 'pool') or AREAS[k][0].area > 15000: byc[AREAS[k][1]].append(k)
    for c in area_order:
        for k in byc.get(c, []):
            g = AREAS[k][0].simplify(8); q = shapely.intersection(g if g.is_valid else g.buffer(0), bx); q = shapely.intersection(q, land); drape(ov_, q, cells, ct, MAT[c], height, rnd=k % 256)
    for k in sorted(rd_tree.query(bx, predicate='intersects'), key=lambda k: -ROADS[k][1]):
        g, cl, mat, w, br, ly, one, nl, _, link, _ = ROADS[k]
        if cl > 4: continue
        for p in clip_lines(g.simplify(4), bx):
            c = densify(shapely.get_coordinates(p)[:, :2], 125); z = height(c[:, 0], c[:, 1])
            if ('r', k) in PROF: s, pp, zz = PROF[('r', k)]; z = np.maximum(z, np.interp([shapely.line_locate_point(g, shapely.points(q)) for q in c], s, zz))
            ribbon(ov_, c, w + (2.5 if cl < 4 else 1.0), mat, z, min(nl, 15) | (16 if one else 0) | (64 if k in CLOSED else 0), cap=False)
    for k in rl_tree.query(bx, predicate='intersects'):
        if RAILS[k][0].length < 40 or RAILS[k][5]: continue
        for p in clip_lines(RAILS[k][0].simplify(4), bx): c = densify(shapely.get_coordinates(p)[:, :2], 125); ribbon(ov_, c, 4, MAT['rail'], height(c[:, 0], c[:, 1]), 0, cap=False)
    for k in rn_tree.query(bx, predicate='intersects'):
        g, kd, w = RUN[k]
        for p in clip_lines(g, bx): c = densify(shapely.get_coordinates(p)[:, :2], 125); ribbon(ov_, c, w, MAT[kd], height(c[:, 0], c[:, 1]), 0, cap=False)
    S_ = {**secs('b', base, x0 + 2000, n0 + 2000), **secs('o', ov_, x0 + 2000, n0 + 2000), **secs('w', wa, x0 + 2000, n0 + 2000)}
    if not S_: return None
    write(f'{OUT}/f/{tx}_{ty}.bin', {}, S_)
    return (tx, ty, base.n, ov_.n)

def wide_tile(tx, ty):
    """16 km of ground for a camera more than 100 km away, where a pixel is that of 50 m or more: the land every 500 m, uses of
    land and waters large enough to be seen, and the main roads. Kept in quarters of a metre, so that it fits the same numbers."""
    SZ, K = 16000, 4; x0, n0 = tx * SZ, ty * SZ; bx = box(x0, n0, x0 + SZ, n0 + SZ).intersection(LIMIT)
    if bx.area < 1: return None
    sound = lambda g: g if g.is_valid else g.buffer(0)
    land, oc, inl, wt, pr = land_water(bx, 25); land = sound(land)
    if land.is_empty and inl.is_empty: return None
    cells = grid_cells(x0, n0, SZ, 32); ct = STRtree(cells); base, ov_, wa = Mesh(), Mesh(), Mesh()
    drape(base, land, cells, ct, MAT['land'], height)
    for q, k in wt:
        if q.area < 40000: continue
        lvl = W_ITEMS[k][1]; drape(wa, sound(q.simplify(25)), cells, ct, MAT['water'], (lambda x, n, l=lvl: np.full(np.shape(x), l)) if lvl is not None else (lambda x, n: np.maximum(bil(LOWG, x, n) - 0.4, 0.75)))
    byc = collections.defaultdict(list)
    for k in ar_tree.query(bx, predicate='intersects'):
        if AREAS[k][0].area > 60000: byc[AREAS[k][1]].append(k)
    for c in area_order:
        for k in byc.get(c, []): drape(ov_, shapely.intersection(shapely.intersection(sound(AREAS[k][0].simplify(30)), bx), land), cells, ct, MAT[c], height, rnd=k % 256)
    for k in sorted(rd_tree.query(bx, predicate='intersects'), key=lambda k: -ROADS[k][1]):
        g, cl, mat, w, *_, nl, _, link, _ = ROADS[k]
        if cl > 3 or link: continue
        for p in clip_lines(g.simplify(25), bx): c = densify(shapely.get_coordinates(p)[:, :2], 500); ribbon(ov_, c, w + 2.5, mat, height(c[:, 0], c[:, 1]), min(nl, 15), cap=False)
    for k in rn_tree.query(bx, predicate='intersects'):
        g, kd, w = RUN[k]
        if w < 40: continue
        for p in clip_lines(g, bx): c = densify(shapely.get_coordinates(p)[:, :2], 500); ribbon(ov_, c, w, MAT[kd], height(c[:, 0], c[:, 1]), 0, cap=False)
    S_ = {}
    for pre, m in (('b', base), ('o', ov_), ('w', wa)): S_.update(secs(pre, m, x0 + SZ / 2, n0 + SZ / 2, K))
    if not S_: return None
    write(f'{OUT}/w/{tx}_{ty}.bin', {}, S_)
    return (tx, ty, base.n, ov_.n)

# ------------------------------------------------------------------ buildings, areas, trees & lights
LIMIT = box(X0, N0, X1, N1)
STY = {k: i for i, k in enumerate(['wood', 'brick', 'brownstone', 'stone', 'concrete', 'glass', 'industrial', 'civic', 'structure', 'modern'])}
# named areas, drawn by someone local in cities/<id>/areas.geojson (polygons with a "name"). Without the file the
# 2.5 km about the centre is one area named after the city, so a first bake still has a lit, built-up middle.
areas_path = os.path.join(CITY_DIR, 'areas.geojson')
HOODS = []
if os.path.exists(areas_path):
  for f in json.load(open(areas_path, encoding='utf8'))['features']:
      g = to_local(shapely.geometry.shape(f['geometry'])); g = g if g.is_valid else g.buffer(0)
      HOODS.append((f['properties'].get('name') or '?', g))
else:
    HOODS.append((CITY['name'], shapely.Point(0, 0).buffer(2500)))
HTREE = STRtree([g for _, g in HOODS])
# areas built up enough for town streets and lamps: the city's list, or every named area
TOWNS = set(BAKE.get('dense') or [n for n, _ in HOODS])

def parse_num(s):
    m = re.search(r'[\d.]+', str(s or ''))
    return float(m.group(0)) if m else None

# OSM buildings lookup for heights, levels, names, and building type
OB = []
for g, btype, nm, ht, lv, rs in L.pop('osm_building', []):
    h = parse_num(ht)
    fl = parse_num(lv)
    if h is None and fl: h = fl * 3.2 + 1.2
    OB.append((g.representative_point(), btype or '', nm or '', h, fl, rs or ''))
OTREE = STRtree([x[0] for x in OB]) if OB else None

# Buildings mapped in pieces (OpenStreetMap building:part): each piece has its own base and top, which is how a tower's
# setbacks and crown are recorded. Heights are metres above the ground; a value in feet is converted.
def metres(s):
    v = parse_num(s)
    return None if v is None else v * 0.3048 if re.search(r"ft|feet|'", str(s)) else v
def part_span(t, h):
    top, lv, ml = metres(t.get('height')), parse_num(t.get('building:levels')), parse_num(t.get('building:min_level')) or 0
    base = metres(t.get('min_height'))
    if base is None: base = ml * 3.2
    if top is None: top = lv * 3.2 + 1.2 if lv else h
    return base, top
PARTS = [(p, t) for g, t in L.get('part', []) for p in polys(g) if p.area > 4]
PTREE = STRtree([p.representative_point() for p, _ in PARTS]) if PARTS else None
# The tallest a building may stand, in metres: bake.json "tallest". Taller values are taken for mistakes in the data.
HMAX = float(BAKE.get('tallest', 120))

# read a piece at a time: the raw outlines of a few million buildings are dropped as soon as they are shapes
_q = con.execute(f"select height, num_floors, min_height, roof_shape, subtype, class, has_parts, name, wkb from '{GEO}/overture/building.parquet'"); rows, bg = [], []
while _part := _q.fetchmany(200000): bg.append(shapely.from_wkb([bytes(r[8]) for r in _part])); rows += [r[:8] for r in _part]
bg = np.concatenate(bg) if bg else np.array([], dtype=object); _part = None
if len(bg):
    bg = shapely.transform(bg, lambda c: np.column_stack(fwd(c[:, 0], c[:, 1])))
# buildings that inspectors found standing and that today's map leaves out (surveys.py)
_x, _h, _k = surveys.extra(GEO, BAKE.get('surveys', []), bg)
if len(_x): bg = np.concatenate([bg, _x]); rows += [rows[k] if k >= 0 else (h, *[None] * 7) for h, k in zip(_h, _k)]; log('buildings added from the map of before', len(_x))
cent = shapely.get_coordinates(shapely.centroid(bg)) if len(bg) else np.zeros((0, 2))
bt = np.floor(cent / TILE).astype(int) if len(bg) else np.zeros((0, 2), int)
BYT = collections.defaultdict(list)
for k, (a, b) in enumerate(bt): BYT[(int(a), int(b))].append(k)
BAREA = shapely.area(bg) if len(bg) else np.zeros(0)
# buildings a damage survey found destroyed are left out; an outline is drawn where each stood (surveys.py)
GONE, FOUND, LOST, SURVEYED = surveys.match(GEO, BAKE.get('surveys', []), bg)
LOST_BY = collections.defaultdict(list)
for q, what in LOST: c = q.centroid; LOST_BY[(int(c.x // TILE), int(c.y // TILE))].append((q, what))
for k, v in SURVEYED.items(): log('survey', k, v)
log('overture buildings', len(rows), 'osm buildings', len(OB), 'areas', len(HOODS))

def hood_at(x, n):
    r = HTREE.query(shapely.points(x, n), predicate='within'); return HOODS[r[0]][0] if len(r) else ''

def style(hood, h, area, cls, sub, rnd):
    if cls in ('industrial', 'warehouse', 'factory', 'hangar', 'farm_auxiliary', 'barn', 'cowshed', 'shed') or sub == 'industrial' or sub == 'agricultural': return 'industrial'
    if cls in ('church', 'cathedral', 'chapel', 'abbey', 'castle', 'civic', 'government', 'library', 'museum', 'courthouse', 'university', 'college', 'school', 'hospital', 'public', 'train_station') or sub in ('civic', 'religious', 'education', 'medical'):
        return 'stone' if cls in ('church', 'cathedral', 'chapel', 'abbey', 'castle', 'courthouse', 'museum') else ('modern' if h > 16 and rnd < .4 else 'civic')
    if h > 22: return 'modern' if rnd < .5 else ('glass' if rnd < .8 else 'stone')
    if hood in TOWNS:
        if area > 1200 and h < 13: return 'industrial' if rnd < .4 else 'modern'
        if h > 11: return 'stone' if rnd < .45 else ('brick' if rnd < .75 else 'modern')
        return 'wood' if rnd < .55 else ('stone' if rnd < .82 else 'brick')
    if area > 900 and h < 11: return 'industrial' if rnd < .7 else 'concrete'
    if h < 12 and area < 450: return 'wood' if rnd < .88 else 'stone'
    return 'stone' if rnd < .5 else ('modern' if rnd < .8 else 'brick')

# Named landmarks get their own materials (tints: 3 white steeple or tower, 9 white structure): bake.json "landmarks"
LANDMARKS = [(re.compile(p, re.I), sty, tint) for p, sty, tint in BAKE.get('landmarks', [])]
def landmark(nm):
    for rx, sty, tint in LANDMARKS:
        if rx.search(nm or ''): return sty, tint
    return None


# Index OSM tree nodes & lamps by tile
OSM_TREES = collections.defaultdict(list)
for x, y, lt, ht in L.get('tree', []):
    h = parse_num(ht) or (7.5 + rnd01(x, y) * 6.5)
    OSM_TREES[(int(x // TILE), int(y // TILE))].append((x, y, float(np.clip(h, 3.0, 26.0))))

LIGHTS = collections.defaultdict(list)
for x, y in L.get('lamp', []):
    LIGHTS[(int(x // TILE), int(y // TILE))].append((x, y))
# Supplement lamps along lit or town-centre streets so built-up areas glow at night
for g, cl, mat, w, br, lyr, one, nl, name, link, lit in ROADS:
    if cl > 5 or link or g.length < 15: continue
    is_lit = (lit == 'yes')
    if not is_lit:
        mp = g.interpolate(0.5, normalized=True)
        h_name = hood_at(mp.x, mp.y)
        is_lit = (cl <= 5 and h_name in TOWNS)
    if not is_lit: continue
    step = 44.0 if cl <= 3 else 56.0
    for s in np.arange(step * 0.5, g.length, step):
        pt = g.interpolate(float(s))
        LIGHTS[(int(pt.x // TILE), int(pt.y // TILE))].append((float(pt.x), float(pt.y)))
LIGHTS = {k: np.array(v[:1200]) for k, v in LIGHTS.items()}

# Canopy areas for organic tree synthesis in woods, parks & nature reserves 
CANOPY_DENSITY = {'wood': 18.0, 'park': 28.0, 'reserve': 34.0, 'golf': 48.0, 'scrub': 42.0, 'cemetery': 38.0}

def building_tile(tx, ty):
    x0, n0 = tx * TILE, ty * TILE; ox, on = x0 + 500, n0 + 500; bx = box(x0, n0, x0 + TILE, n0 + TILE)
    B, M = BMesh(YB), BMesh(YB); names = {}; info = []; tall = []
    bld_geoms = []; recs, rec_of, found = {}, [], None
    def emit_mid(foot, z0, top, sty, r, tint=0):
        o = obb(foot)
        if o is None: return
        c, a, b, ar = o
        if foot.area / max(ar, 1) > 0.72 or foot.area < 350: v, i = extrude(Polygon(c), z0, top, 3)
        else:
            s = foot.simplify(2.5)
            if not s.is_valid or s.geom_type != 'Polygon': s = Polygon(c)
            v, i = extrude(Polygon(s.exterior), z0, top, 3)
        M.add(v, z0, sty, r, i, top, ox, on, tint); tall.append((v, z0, sty, r, i, top, foot.area, tint))
    def rec(x_0, n_0, x_1, n_1, z0, top, name):
        k = 0
        if name: k = names.setdefault(name, len(names) + 1)
        info.append([round((x_0 - ox) * 4), round((n_0 - on) * 4), round((x_1 - ox) * 4), round((n_1 - on) * 4), round(z0 * 4), round(top * 4), k])
        rec_of.append(-1 if found is None else recs.setdefault(json.dumps(found, ensure_ascii=False), len(recs)))

    ks = BYT.get((tx, ty), [])
    for k in ks:
        hgt, fl, minh, rs, sub, cls, parts, name = rows[k]; g = bg[k]; x, n = cent[k]
        if BAREA[k] < 12 or k in GONE: continue
        if KCLEAR and any(q.contains(shapely.Point(x, n)) for q in KCLEAR): continue      # the towers of a listed bridge, drawn as such below
        found = FOUND.get(k)
        # the clip from Overture has a margin of about a kilometre; a building past the city's bounds would stand on nothing
        if not (X0 <= x <= X1 and N0 <= n <= N1): continue
        bld_geoms.append(g)
        osm_h, osm_fl, osm_nm, osm_ty = None, None, '', ''
        if OTREE is not None:
            hits = OTREE.query(g, predicate='intersects')
            for j in hits:
                _, bt_, nm_, h_, fl_, _ = OB[j]
                if nm_ and not osm_nm: osm_nm = nm_
                if bt_ and bt_ != 'yes' and not osm_ty: osm_ty = bt_
                if h_ and (osm_h is None or h_ > osm_h): osm_h = h_
                if fl_ and (osm_fl is None or fl_ > osm_fl): osm_fl = fl_
        nm = name or osm_nm or ''
        bcls = cls or osm_ty or ''
        h = float(hgt) if (hgt and hgt > 2) else osm_h
        floors = fl or osm_fl
        if h is None and floors: h = float(floors) * 3.2 + 1.2
        hood = hood_at(x, n)
        if h is None:
            if re.search(r'windmill|lighthouse', nm, re.I): h = 21.0
            elif re.search(r'cathedral|church|abbey', nm + ' ' + bcls, re.I): h = 19.0
            elif re.search(r'castle', nm + ' ' + bcls, re.I): h = 16.0
            elif bcls in ('hospital', 'university', 'college', 'hotel'): h = 14.0
            elif bcls in ('industrial', 'warehouse', 'retail', 'supermarket', 'commercial'): h = 7.5 if BAREA[k] < 1200 else 9.5
            elif hood in TOWNS and BAREA[k] > 260: h = 9.8
            elif BAREA[k] < 45: h = 3.4
            elif BAREA[k] < 240: h = 6.8 + rnd01(x, n) * 2.2
            else: h = 8.0
        h = float(np.clip(h, 2.6, HMAX)); r = rnd01(x, n)
        lm = landmark(nm)
        # Pieces that lie inside this building. Where they cover most of it they are the building, and the plain block is
        # left out; where they cover a little (a spire, a penthouse) the block stays and only what rises above it is added.
        pp = [(PARTS[j][0], *part_span(PARTS[j][1], h)) for j in PTREE.query(g, predicate='contains')] if PTREE is not None else []
        whole = False
        if pp:
            whole = shapely.union_all([q[0] for q in pp]).intersection(g).area / max(g.area, 1) >= 0.7
            c = shapely.get_coordinates(g); z0 = float(height(c[:, 0], c[:, 1]).min())
            sty_name, tint = lm if lm else (style(hood, h, g.area, bcls, sub or '', r), 0); sty = STY[sty_name]
            peak = h
            for q, b, t in pp:
                t = float(min(t, HMAX))
                if t - b < 0.5 or (not whole and t <= h + 1): continue
                qs = q.simplify(0.35)
                if qs.geom_type != 'Polygon' or not qs.is_valid: qs = q
                v, i = extrude(qs, z0 + b, z0 + t, 4.0 if b < 0.5 else 0.0); B.add(v, z0, sty, r, i, z0 + t, ox, on, tint); peak = max(peak, t)
                if q.area > 30: emit_mid(q, z0, z0 + t, sty, r, tint)
            if whole: rec(*g.bounds, z0, z0 + peak, nm)
        for p in ([] if whole else polys(g)):
            c = shapely.get_coordinates(p); z0 = float(height(c[:, 0], c[:, 1]).min()); area = p.area
            sty_name, tint = lm if lm else (style(hood, h, area, bcls, sub or '', r), 0)
            sty = STY[sty_name]; o = obb(p)
            if o is None: continue
            rec(*p.bounds, z0, z0 + h, nm)
            v, t = shape(p, o, z0, h, sty, r, tint); B.add(v, z0, sty, r, t, z0 + h, ox, on, tint)
            emit_mid(p, z0, z0 + (h if sty else h * .9), sty, r, tint)

    # where a building stood: nothing is built, but it can still be picked, and no tree grows inside its outline
    for q, found in LOST_BY.get((tx, ty), []):
        c = shapely.get_coordinates(q); z = height(c[:, 0], c[:, 1]); rec(*q.bounds, float(z.min()), float(z.max()) + .3, ''); bld_geoms.append(q)
    if recs:
        with open(f'{OUT}/r/{tx}_{ty}.json.gz', 'wb') as f: f.write(gzip.compress(json.dumps(dict(p=[dict(i=json.loads(r)) for r in recs], b=rec_of), separators=(',', ':')).encode(), 9, mtime=0))
    out = None
    for v, i, tint, lod in KPARTS.get((tx, ty), ()):
        a = (v, float(v[:, 2].min()), STY['structure'], .99, i, float(v[:, 2].max())) if i is not None else (v.v, float(v.v[:, 2].min()), STY['structure'], v.o, v.i, v.r)
        if lod & bridges.NEAR: B.add(*a, ox, on, tint)
        if lod & bridges.MID: M.add(*a, ox, on, tint)
        if lod & bridges.FAR: tall.append((*a, 1e4, tint))
    if info or B.n or M.n:
        nl = [''] * (len(names) + 1)
        for k, v in names.items(): nl[v] = k
        write(f'{OUT}/b/{tx}_{ty}.bin', {'names': nl}, {**B.secs(), 'info': np.clip(np.array(info).reshape(-1, 7), -32767, 32767).astype('i2')})
        if M.n: write(f'{OUT}/m/{tx}_{ty}.bin', {}, M.secs())
        out = (tx, ty, B.n, M.n)

    # ---- trees: OSM tree nodes + organic woodland/park canopy scatter
    pts_list = []
    for px, py, ph in OSM_TREES.get((tx, ty), []):
        pts_list.append((px - x0, py - n0, ph))
    canopy_hits = [k for k in ar_tree.query(bx, predicate='intersects') if AREAS[k][1] in CANOPY_DENSITY]
    if canopy_hits:
        kill = list(bld_geoms)
        kill += [shapely.intersection(ocean_parts[k], bx) for k in oc_tree.query(bx, predicate='intersects')]
        kill += [wt_geo[k] for k in wt_tree.query(bx, predicate='intersects')]
        kill += [ROADS[k][0].buffer(ROADS[k][3] / 2 + 2.5) for k in rd_tree.query(bx, predicate='intersects') if ROADS[k][1] <= 5]
        kill += [RUN[k][0].buffer(RUN[k][2] / 2 + 30) for k in rn_tree.query(bx, predicate='intersects')]
        kill += [RAILS[k][0].buffer(5) for k in rl_tree.query(bx, predicate='intersects')]
        kill += [AREAS[k][0] for k in ar_tree.query(bx, predicate='intersects') if AREAS[k][1] in ('aerodrome', 'pitch', 'apron', 'beach', 'parking')]
        T4 = Affine(4, 0, x0, 0, -4, n0 + TILE)
        bm = rasterize([(g, 1) for g in kill if not g.is_empty], out_shape=(250, 250), transform=T4, dtype='u1').astype(bool) if kill else np.zeros((250, 250), bool)
        rng = np.random.default_rng((tx + 500) * 1009 + ty + 500)
        for k in canopy_hits:
            poly, cls = AREAS[k]; step = CANOPY_DENSITY[cls]
            q = shapely.intersection(poly, bx)
            if q.is_empty or q.area < step * step * 0.4: continue
            shapely.prepare(q)
            bx0, bn0, bx1, bn1 = q.bounds
            xs = np.arange(bx0 + step * 0.5, bx1, step); ys = np.arange(bn0 + step * 0.5, bn1, step)
            if not len(xs) or not len(ys): continue
            gx_, gy_ = np.meshgrid(xs, ys); gx_, gy_ = gx_.ravel(), gy_.ravel()
            gx_ += rng.uniform(-step * 0.38, step * 0.38, len(gx_))
            gy_ += rng.uniform(-step * 0.38, step * 0.38, len(gy_))
            inside = shapely.contains_xy(q, gx_, gy_)
            gx_, gy_ = gx_[inside], gy_[inside]
            if not len(gx_): continue
            cc = np.clip(((gx_ - x0) / 4).astype(int), 0, 249)
            rr = np.clip(((n0 + TILE - gy_) / 4).astype(int), 0, 249)
            ok = ~bm[rr, cc]
            gx_, gy_ = gx_[ok], gy_[ok]
            for px, py in zip(gx_, gy_):
                th = (8.5 if cls == 'wood' else 6.5 if cls != 'scrub' else 4.2) + rng.uniform(0, 6.5 if cls == 'wood' else 4.0)
                pts_list.append((float(px - x0), float(py - n0), float(th)))
                if len(pts_list) >= 3200: break
            if len(pts_list) >= 3200: break

    pts = np.array(pts_list, 'f4') if pts_list else np.zeros((0, 3), 'f4')
    tr = np.zeros((len(pts), 4), 'i2')
    if len(pts):
        z = height(pts[:, 0] + x0, pts[:, 1] + n0)
        tr[:, 0] = np.clip(np.round((pts[:, 0] - 500) * Q), -32767, 32767)
        tr[:, 1] = np.clip(np.round((z - YB) * Q), -32767, 32767)
        tr[:, 2] = np.clip(np.round(-(pts[:, 1] - 500) * Q), -32767, 32767)
        tr[:, 3] = np.clip(np.round(pts[:, 2] * 10), 20, 350)
        tr = tr[np.random.default_rng((tx + 100) * 1000 + ty + 100).permutation(len(tr))]
    li = LIGHTS.get((tx, ty)); la = np.zeros((0, 4), 'i2')
    if li is not None and len(li):
        z = height(li[:, 0], li[:, 1]); la = np.zeros((len(li), 4), 'i2')
        la[:, 0] = np.clip(np.round((li[:, 0] - ox) * Q), -32767, 32767)
        la[:, 1] = np.clip(np.round((z - YB) * Q), -32767, 32767)
        la[:, 2] = np.clip(np.round(-(li[:, 1] - on) * Q), -32767, 32767)
    if len(tr) or len(la): write(f'{OUT}/t/{tx}_{ty}.bin', {}, {'t': tr if len(tr) else None, 'l': la if len(la) else None})
    keep = [t for t in tall if t[5] - t[1] > 10 or t[6] > 320]
    return (tx, ty, B.n or min(1, len(info)), M.n, len(tr), len(la), keep)

def run(job):
    k, tx, ty = job; global YB
    if k == 'w': YB = 0.0
    else: level(tx, ty, 4000 if k == 'f' else TILE)
    try: return k, {'g': ground_tile, 'f': far_tile, 'w': wide_tile, 'b': building_tile}[k](tx, ty)
    except Exception: print('ERR', job, traceback.format_exc()[-900:], flush=True); return k, None

# the workers share this copy of the city: let go of what has been read into the lists above, and keep the collector from
# writing to every page of what is left
for _k in [k for k in L if k not in ('place', 'poi')]: del L[_k]
con.close(); gc.collect(); gc.freeze()

def bridge_jobs(rng, want=lambda x, y: True):
    """The tiles that change when bridges do: ground near and far under every deck, and the buildings where a listed bridge
    stands or the ground is surveyed. The far buildings of 4 km are put together from all sixteen squares in them, so those are done as well."""
    ok = set(rng); g, f = set(), set()
    for k, (s, p, z) in PROF.items():
        m = p[len(p) // 2]; g.add((math.floor(m[0] / TILE), math.floor(m[1] / TILE)))
        if k[0] == 'r' and ROADS[k[1]][1] <= 4: f |= {(math.floor(x / 4000), math.floor(y / 4000)) for x, y in p}
    spot = {(x, y) for x0, n0, x1, n1 in SPOTS for x in range(math.floor(x0 / TILE), math.floor(x1 / TILE) + 1) for y in range(math.floor(n0 / TILE), math.floor(n1 / TILE) + 1)}; g |= spot; f |= {(x // 4, y // 4) for x, y in spot}
    b = {(x // 4 * 4 + i, y // 4 * 4 + j) for x, y in {*KPARTS, *spot} for i in range(4) for j in range(4)}
    return [('b', *t) for t in sorted(b & ok) if want(*t)] + [('g', *t) for t in sorted(g & ok) if want(*t)] + [('f', *t) for t in sorted(f) if want(t[0] * 4 + 2, t[1] * 4 + 2)]
def survey_jobs(rng):
    """The squares of the places a damage survey covers, in whole blocks of 4 km for the same reason."""
    P = [p for s in BAKE.get('surveys', []) for p in json.load(open(f"{GEO}/survey/{s['id']}.json"))['points']]; x, n = fwd([p[0] for p in P], [p[1] for p in P])
    k = {(math.floor(a / 4000), math.floor(b / 4000)) for a, b in zip(x, n)}; return [('b', *t) for t in rng if (t[0] // 4, t[1] // 4) in k]
def outlines(man, tot):
    """x/: the outlines of what was lost, by squares of 4 km."""
    man['x'] = []; by = collections.defaultdict(Mesh)
    for q, _ in LOST:
        c = q.centroid; k = (math.floor(c.x / 4000), math.floor(c.y / 4000))
        for r in [q.exterior, *q.interiors]: trace(by[k], shapely.get_coordinates(r.simplify(.3))[:, :2])
    for (tx, ty), m in by.items(): level(tx, ty, 4000); write(f'{OUT}/x/{tx}_{ty}.bin', {}, secs('x', m, tx * 4000 + 2000, ty * 4000 + 2000)); man['x'].append((tx, ty)); tot['outlines'] += m.n
def surveyed():
    day = lambda d: (lambda t: f"{time.strftime('%B', t)} {t.tm_mday}, {t.tm_year}")(time.strptime(d, '%Y-%m-%d'))
    json.dump(dict(v=str(int(time.time())), built=time.strftime('%Y-%m-%d'), by='survey', sources=dict(i='; '.join(dict.fromkeys(s['source'] for s in BAKE['surveys'])), o='; '.join(dict.fromkeys(f"OpenStreetMap, {day(s['before'])}" for s in BAKE['surveys'] if s.get('before'))))), open(f'{OUT}/r/meta.json', 'w'), separators=(',', ':'))
    json.dump(SURVEYED, open(f'{GEO}/survey/report.json', 'w'), indent=1)
def decks():
    """decks.json: the height of every deck that vehicles use, so that a bus is drawn on the bridge and not under it.
    One list for each: half its width, then x, n and the height in decimetres at each bend. The width of one that is closed
    is negative: nothing drives there, but the line that marks the closure follows it."""
    out = []
    for k, (s, p, z) in PROF.items():
        if k[0] == 'r' and ROADS[k[1]][1] > 5 or (z - height(p[:, 0], p[:, 1])).max() < 1.2: continue
        keep = shapely.get_coordinates(shapely.LineString(np.column_stack([s, z * 6])).simplify(1.5)); q = np.unique(np.r_[np.searchsorted(s, keep[:, 0] - .01), np.arange(0, len(s), 6), len(s) - 1]); q = q[q < len(s)]
        out.append([round((ROADS[k[1]][3] if k[0] == 'r' else 3.6) / 2) * (-1 if k[0] == 'r' and k[1] in CLOSED else 1), *(int(v) for i in q for v in (round(p[i, 0]), round(p[i, 1]), round(z[i] * 10)))])
    d = json.dumps(out, separators=(',', ':')); open(f'{OUT}/decks.json', 'w').write(d); open(f'{OUT}/decks.json.gz', 'wb').write(gzip.compress(d.encode(), 9, mtime=0)); log('decks', len(out), len(d))

if __name__ == '__main__':
    jobs = []
    rng = [(tx, ty) for tx in range(TX0, TX1 + 1) for ty in range(TY0, TY1 + 1)]
    if ONLY == 'core': rng = [(x, y) for x, y in rng if -14 <= x <= 14 and -12 <= y <= 12]
    jobs += [('b', *t) for t in rng] + [('g', *t) for t in rng]
    fr = sorted({(math.floor(x / 4), math.floor(y / 4)) for x, y in rng}); jobs += [('f', *t) for t in fr]
    jobs.sort(key=lambda j: (abs(j[1]) + abs(j[2])) * (4 if j[0] == 'f' else 1))
    if WIDE: jobs = [('w', *t) for t in sorted({(math.floor(x / 16), math.floor(y / 16)) for x, y in rng})] + jobs
    if ONLY == 'wide': jobs = [j for j in jobs if j[0] == 'w']     # this level alone, for a map already baked by the same code
    if ONLY == 'surveys':                                          # only the places a survey covers
        jobs = survey_jobs(rng)
        for f in os.listdir(f'{OUT}/r'): os.remove(f'{OUT}/r/{f}')
    if ONLY == 'bridges': jobs = bridge_jobs(rng)                  # only what holds a bridge, likewise
    man = {'g': [], 'f': [], 'b': [], 'm': [], 'l': [], 't': [], **({'w': []} if WIDE else {})}; far = collections.defaultdict(list); tot = collections.Counter()
    ncpu = int(os.environ.get('BAKE_WORKERS') or min(16, max(4, (os.cpu_count() or 8) - 1)))
    # macOS starts workers by spawn, so each one loads the whole city again (7 GB apiece for Los Angeles).
    # BAKE_START=fork shares the parent's copy instead, as Linux does by default.
    if os.environ.get('BAKE_START'): import multiprocessing; multiprocessing.set_start_method(os.environ['BAKE_START'], force=True)
    with Pool(ncpu) as p:
        for c, (k, r) in enumerate(p.imap_unordered(run, jobs, chunksize=2)):
            if c % 500 == 0: log(c, '/', len(jobs), dict(tot))
            if r is None: continue
            if k == 'g': man['g'].append(r[:2]); tot['gbase'] += r[2]; tot['gover'] += r[3]
            elif k == 'f': man['f'].append(r[:2]); tot['fover'] += r[3]
            elif k == 'w': man['w'].append(r[:2]); tot['wbase'] += r[2]; tot['wover'] += r[3]
            else:
                tx, ty, bn, mn, tn, ln, keep = r; tot['bv'] += bn; tot['mv'] += mn; tot['trees'] += tn; tot['lamps'] += ln
                if bn: man['b'].append((tx, ty))
                if mn: man['m'].append((tx, ty))
                if tn or ln: man['t'].append((tx, ty))
                far[(math.floor(tx / 4), math.floor(ty / 4))].append((tx, ty, keep))
    if ONLY != 'surveys': decks()
    if ONLY == 'wide':
        m = json.load(open(f'{OUT}/meta.json')); m['tiles']['w'] = sorted(man['w']); json.dump(m, open(f'{OUT}/meta.json', 'w'), separators=(',', ':')); log('done', dict(tot)); sys.exit()
    for (tx, ty), parts in sorted(far.items()):        # in order: workers finish as they please, and the same city should give the same file
        items = [i for *_, keep in sorted(parts, key=lambda p: p[:2]) for i in keep]
        ox, on = tx * 4000 + 2000, ty * 4000 + 2000; level(tx, ty, 4000); B = BMesh(YB)
        for v, z0, sty, r, i, top, a, tint in items: B.add(v, z0, sty, r, i, top, ox, on, tint)
        if B.n: write(f'{OUT}/l/{tx}_{ty}.bin', {}, B.secs()); man['l'].append((tx, ty)); tot['lv'] += B.n
    if ONLY in ('bridges', 'surveys'):
        if ONLY == 'surveys': outlines(man, tot); surveyed()
        m = json.load(open(f'{OUT}/meta.json'))
        for k, v in man.items(): m['tiles'][k] = sorted(set(v) | ({tuple(t) for t in m['tiles'].get(k, [])} if k != 'x' or ONLY == 'bridges' else set()))
        if SPOTS and ONLY == 'bridges': open(f'{OUT}/height.bin.gz', 'wb').write(gzip.compress(np.round(HG * Q).astype('<u2').tobytes(), 6))
        json.dump(m, open(f'{OUT}/meta.json', 'w'), separators=(',', ':')); log('done', dict(tot), {k: len(v) for k, v in man.items()}); sys.exit()
    if LOST: outlines(man, tot)
    # A place always has buildings. Zero vertices means the Overture clip or the frame transform is
    # wrong, and an empty city ships silently otherwise.
    if not tot['bv']:
        raise SystemExit('bake produced no building vertices: check the Overture clip against geo.py')
    HG16 = np.round(HG * Q).astype('<u2').view('<i2')      # ground above 2,047 m wraps round; meta "high" says to read it unsigned
    open(f'{OUT}/height.bin.gz', 'wb').write(gzip.compress(HG16.tobytes(), 6))
    places = [dict(n=n, k=k, x=round(x), y=round(y)) for x, y, k, n, pop in L['place'] if k in ('city', 'town', 'suburb', 'neighbourhood', 'village', 'hamlet', 'quarter', 'island', 'islet', 'locality', 'square')]
    poi = [dict(n=n, k=f'{k}={v}', x=round(x), y=round(y), a=round(a), w=1 if wd else 0) for x, y, k, v, n, wd, a, oid in L['poi'] if X0 < x < X1 and N0 < y < N1]
    hd = [dict(n=n, x=round(g.representative_point().x), y=round(g.representative_point().y), a=round(g.area), r=[[round(a), round(b)] for a, b in max(polys(g), key=lambda p: p.area).simplify(12).exterior.coords]) for n, g in HOODS]
    st = {}
    for g, c, m, w, br, ly, one, nl, name, link, _lit in ROADS:
        if name and c <= 5:
            p = g.interpolate(.5, normalized=True); k = (name, round(p.x / 2500), round(p.y / 2500))
            if k not in st or g.length > st[k][2]: st[k] = (round(p.x), round(p.y), g.length)
    json.dump(dict(lat0=LAT0, lon0=LON0, mLat=M_LAT, mLon=M_LON, tile=TILE, cell=CELL, gx0=GX0, gn0=GN0, gw=GW, gh=GH, mats=list(MAT), styles=list(STY), tiles=man, hoods=hd, built=time.strftime('%Y-%m-%d'), city=CITY_ID, **(dict(high=1) if HG.max() > 2047 else {})), open(f'{OUT}/meta.json', 'w'), separators=(',', ':'))
    json.dump(dict(places=places, poi=poi, streets=[[k[0], v[0], v[1]] for k, v in st.items()]), open(f'{OUT}/places.json', 'w'), separators=(',', ':'))
    if BAKE.get('surveys'): surveyed()
    log('done', dict(tot), {k: len(v) for k, v in man.items()})
