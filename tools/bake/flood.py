"""Floods that a study has worked out, and the rain that would bring them: what the page needs to show them for any daily rain (web/src/live/flood.ts).
  flood.py <G> <OUT>     writes <OUT>/flood/meta.json, rain.bin.gz, base.bin.gz, water.bin.gz, harm.bin.gz, zones.bin.gz, n/<tx>_<ty>.bin.gz and k/<tx>_<ty>.bin.gz
Reads cities/<CITY>/flood.json (the study's floods and how often each comes, the smaller first) and, in <G>:

  flood/lots.npz       the depth of each flood on each lot, its people and its outline (cities/la/bake/depths.py shows how)
  flood/noaa/*.zip     NOAA Atlas 14: the rain of 24 hours that comes once in so many years on average, thousandths of an inch
  flood/fema/*.json    FEMA's flood zones, and its communities with the year each joined the insurance program (cities/la/bake/zones.py)
  quakes/nsi/*.npz     the National Structure Inventory: use, floors and foundation of each building (cities/la/bake/nsi.py)

rain: r, tenths of a millimetre, a column for each number of years (meta.json: years), over the grid of NOAA's cells.
base: for each cell with lots of the study (c) and each flood: b, buildings by the depth on their lot (bands: under the first, then each); d, buildings by their
damage (none, then each of FEMA's ranges); p, people by the depth on their lot. water, harm: squares of 1/32 km over the study (meta.json: far): for each flood
how much of the square is wet lots (or how many of its buildings are damaged), and the mean band there times that; and s, in squares of 1/8 km, whether the study covers a place.
n/: the lots of a tile, 256 a side: 0 no lot of the study, else 1 + band of the first flood + 5 x band of the second. k/: for each building of a tile, in its order:
d, centimetres on its lot in each flood, -1 not in the study; p, tenths of a percent of damage in each; t, what it is (meta.json: names), 0 no record."""
import glob, hashlib, json, os, sys, time, zipfile
from concurrent.futures import ProcessPoolExecutor
import numpy as np, rasterio.features, shapely
from rasterio.transform import from_origin
from scipy.ndimage import binary_closing, binary_fill_holes, gaussian_filter
from scipy.spatial import cKDTree
import codec, hazus_flood as hz
from geo import CITY_DIR, GX0, GN0, TILE, X0, X1, N0, N1, fwd, inv
G, OUT = sys.argv[1], sys.argv[2]; TO = f'{OUT}/flood'; F = f'{G}/flood'; SET = json.load(open(f'{CITY_DIR}/flood.json', encoding='utf8')); BANDS = np.array(SET['bands']); HARM = np.array([1, 10.5, 20.5, 30.5, 50]); NEAR, FAR = 256, 32; t0 = time.time()
say = lambda *a: print(f'{time.time() - t0:4.0f} s ', *a, flush=True)
def lots():
    """The outline of each lot; a ring that runs the other way is a hole."""
    d = np.load(f'{F}/lots.npz'); p, o, r = d['p'].astype('f8'), d['o'], d['r']; k = np.diff(o); ok = k >= 4; q = np.full(len(k), None, object); q[ok] = shapely.polygons(shapely.linearrings(p[np.repeat(ok, k)], indices=np.repeat(np.arange(ok.sum()), k[ok])))
    one = np.diff(r) == 1; g = np.full(len(r) - 1, None, object); g[one] = q[r[:-1][one]]
    for i in np.flatnonzero(~one):
        s = [q[j] for j in range(r[i], r[i + 1]) if q[j] is not None]; a = [shapely.is_ccw(shapely.get_exterior_ring(t)) for t in s]; out = shapely.union_all(shapely.make_valid([t for t, w in zip(s, a) if not w])); g[i] = shapely.difference(out, shapely.union_all(shapely.make_valid([t for t, w in zip(s, a) if w]))) if any(a) else out
    return g, d['h'], d['people']
def band(h): return np.where(np.isnan(h), 0, np.digitize(np.nan_to_num(h), BANDS)).astype('u1')
def paint(t):
    """The lots of one tile as a picture, the deepest on top."""
    i = TREE.query(shapely.box(t[0] * TILE, t[1] * TILE, (t[0] + 1) * TILE, (t[1] + 1) * TILE)); i = i[np.argsort(CODE[i], kind='stable')]; a = rasterio.features.rasterize(((LOT[j], int(CODE[j])) for j in i), out_shape=(NEAR, NEAR), transform=from_origin(t[0] * TILE, (t[1] + 1) * TILE, TILE / NEAR, TILE / NEAR), dtype='u1') if len(i) else np.zeros((NEAR, NEAR), 'u1')
    if a.any(): codec.write(f'{TO}/n/{t[0]}_{t[1]}.bin', {}, {'a': a.reshape(-1, 1)})
    b = np.maximum(a.astype(int) - 1, 0); return t, small([b % 5, b // 5], a > 0)
def small(B, there):
    """Four squares of 1/32 km a side from a picture: for each flood how much is wet and that times the band, 0 to 255; and how much there is at all."""
    S = lambda v: v.reshape(FAR, NEAR // FAR, FAR, NEAR // FAR).mean((1, 3)); return np.stack([np.round(v).astype('u1') for b in B for v in (S(b > 0) * 255, S(b) * 255 / 4)] + [np.round(S(there) * 255).astype('u1')], 2)
if __name__ == '__main__':
    import multiprocessing as mp
    for k in ('', '/n', '/k'): os.makedirs(TO + k, exist_ok=True); [os.remove(f) for f in glob.glob(f'{TO}{k}/*.*')]
    LOT, H, PEOPLE = lots(); B = band(H); CODE = 1 + B[:, 0] + 5 * B[:, 1]; good = np.array([g is not None and not shapely.is_empty(g) for g in LOT]); LOT, H, PEOPLE, B, CODE = (a[good] for a in (LOT, H, PEOPLE, B, CODE)); TREE = shapely.STRtree(LOT); say(f'{len(LOT):,} lots')
    # ---- NOAA's rain
    Y = SET['years']; R = []
    for y in Y:
        z = zipfile.ZipFile(glob.glob(f'{F}/noaa/*w{y}yr24ha.zip')[0]); b = z.read(next(n for n in z.namelist() if n.endswith('.asc'))); L = b.split(b'\n', 6); q = {k.lower(): float(v) for k, v in (l.split() for l in L[:6])}; cell = q[b'cellsize']; W0, Ntop = q[b'xllcorner'], q[b'yllcorner'] + q[b'nrows'] * cell; lon0, lat0 = inv(X0, N0); lon1, lat1 = inv(X1, N1)
        i0, i1, j0, j1 = int((lon0 - W0) / cell) - 1, int((lon1 - W0) / cell) + 2, int((Ntop - lat1) / cell) - 1, int((Ntop - lat0) / cell) + 2; a = np.fromstring(L[6], 'f4', sep=' ').reshape(int(q[b'nrows']), int(q[b'ncols']))[j0:j1, i0:i1]; R.append(a)
    R = np.stack(R, 2); sea = R[:, :, 0] < 0; at = np.argwhere(~sea); R[sea] = R[tuple(at[cKDTree(at).query(np.argwhere(sea))[1]].T)]; R = R * .254; NY, NX = R.shape[:2]; grid = dict(w=round(W0 + (i0 + .5) * cell, 6), n=round(Ntop - (j0 + .5) * cell, 6), d=cell, nx=NX, ny=NY); assert (np.diff(R, axis=2) > 0).all()
    codec.write(f'{TO}/rain.bin', {}, {'r': np.round(R).astype('i2').reshape(-1, len(Y))}); say(f'rain {NX} x {NY}, {sea.mean():.0%} of it sea; once in {Y[-3]} years {np.percentile(R[~sea][:, -3], [0, 50, 100]) / 254} inches')
    def cells(x, n): lon, lat = inv(x, n); return np.clip(np.round((grid['n'] - lat) / cell), 0, NY - 1).astype(int) * NX + np.clip(np.round((lon - grid['w']) / cell), 0, NX - 1).astype(int)
    # ---- which lot a place is on: the smallest that holds it
    AREA = shapely.area(LOT)
    def on(x, n):
        t = shapely.STRtree(shapely.points(x, n)); out = np.full(len(x), -1); q, p = t.query(LOT, predicate='contains'); s = np.lexsort((q, np.round(AREA[q], 1), p)); q, p = q[s], p[s]; first = np.r_[True, p[1:] != p[:-1]]; out[p[first]] = q[first]; return out
    # ---- the buildings of the inventory
    Z = [np.load(f) for f in glob.glob(f'{G}/quakes/nsi/*.npz')]; z = {k: np.concatenate([a[k] for a in Z]) for k in ('x', 'y', 'occ', 'year', 'floors', 'base')}; x, n = fwd(z['x'], z['y']); lot = on(x, n); has = lot >= 0; say(f'{len(x):,} buildings in the inventory, {has.sum():,} on a lot of the study')
    x, n, lot = x[has], n[has], lot[has]; z = {k: v[has] for k, v in z.items()}; occ = np.char.partition(z['occ'].astype('U12'), '-')[:, 0]
    T = json.load(open(f'{F}/fema/towns.json')); poly = shapely.make_valid(np.array([shapely.union_all(shapely.make_valid([shapely.polygons(fwd_ring) for fwd_ring in (np.column_stack(fwd(*np.array(r).T)) for r in t['rings']) if len(fwd_ring) > 3])) for t in T])); joined = np.zeros(len(x), int); q, p = shapely.STRtree(shapely.points(x, n)).query(poly, predicate='contains'); np.maximum.at(joined, p, np.array([t['since'] for t in T])[q])
    after = (joined > 0) & (z['year'] // 10 >= joined // 10) # by decades, as FEMA counts them
    key = np.array([f'{o}|{min(3, max(1, int(f))) if o == "RES1" else 0}|{b}|{int(a)}' for o, f, b, a in zip(occ, z['floors'], z['base'], after)]); u, which = np.unique(key, return_inverse=True); wet = H[lot]; wet = np.where(wet >= BANDS[0], wet, 0); feet = wet / .3048; pct = np.zeros_like(feet); names = ['']; name = np.zeros(len(u), int); lost = 0
    for i, k in enumerate(u):
        o, f, b, a = k.split('|'); c = hz.curve(o, f, b); m = which == i
        if c is None: lost += int(m.sum()); continue
        pct[m] = np.where(feet[m] > 0, hz.damage(c, feet[m], hz.FLOOR['after' if a == '1' else 'before'].get(b, 1)), 0); say_ = hz.NAMES[o]
        if o == 'RES1': say_ = {'1': 'One-story', '2': 'Two-story', '3': 'Three-story'}[f] + ' house'
        say_ += {'S': ' on a slab', 'C': ' over a crawlspace', 'B': ' with a basement', 'P': ' on piers', 'I': ' on piles', 'W': ' on raised walls'}.get(b, ''); name[i] = names.index(say_) if say_ in names else names.append(say_) or len(names) - 1
    pct = np.floor(pct * 10 + 1e-6) / 10 # to a tenth, downward, so that the counts, the colors and the cards all put a building in the same range
    say(f'{len(u)} kinds, {lost} without a curve; after joining {after.mean():.1%}; foundations', dict(zip(*np.unique(z['base'], return_counts=True))))
    # ---- counts for each of NOAA's cells
    HB = np.digitize(pct, HARM).astype(int); WB = B[lot].astype(int); cb = cells(x, n); cx = shapely.centroid(LOT); cl = cells(shapely.get_x(cx), shapely.get_y(cx)); C = np.unique(np.r_[cb, cl]); ib, il = np.searchsorted(C, cb), np.searchsorted(C, cl); K = SET['floods']
    def tally(i, v, w, m): return np.stack([np.stack([np.bincount(i[v[:, j] == q], None if w is None else w[v[:, j] == q], len(C)) for q in range(m)], 1) for j in range(len(K))], 1).reshape(len(C), -1)
    cb_, ch_, cp_ = tally(ib, WB, None, 5), tally(ib, HB, None, 6), tally(il, B.astype(int), PEOPLE.astype('f8'), 5); codec.write(f'{TO}/base.bin', {}, dict(c=C.astype('i4'), b=cb_.astype('i4').reshape(-1), d=ch_.astype('i4').reshape(-1), p=np.round(cp_).astype('i4').reshape(-1)))
    for j, k in enumerate(K): say(k['name'], '| buildings by depth', cb_.reshape(len(C), -1, 5).sum(0)[j].astype(int).tolist(), '| by damage', ch_.reshape(len(C), -1, 6).sum(0)[j].astype(int).tolist(), '| people by depth', cp_.reshape(len(C), -1, 5).sum(0)[j].round().astype(int).tolist())
    # ---- the buildings of the map
    M = json.load(open(f'{OUT}/meta.json'))['tiles']['b']; I = []
    for t in M:
        i = codec.read(f'{OUT}/b/{t[0]}_{t[1]}.bin.gz')[1].get('info'); I.append(np.zeros((0, 2)) if i is None else np.column_stack(((i[:, 0] + i[:, 2]) / 8. + t[0] * 1000 + 500, (i[:, 1] + i[:, 3]) / 8. + t[1] * 1000 + 500)))
    P = np.concatenate(I); of = on(P[:, 0], P[:, 1]); mine = np.full(len(P), -1); ok = np.flatnonzero(of >= 0); near = cKDTree(np.column_stack((x, n))).query(P[ok], k=6)[1]
    for j in range(6): h = (mine[ok] < 0) & (lot[near[:, j]] == of[ok]); mine[ok[h]] = near[h, j]
    s = np.argsort(lot, kind='stable'); a = np.searchsorted(lot[s], of); more = (mine < 0) & (of >= 0) & (lot[s][np.minimum(a, len(s) - 1)] == of); mine[more] = s[a[more]]; say(f'{len(P):,} buildings on the map, {(of >= 0).sum():,} on a lot of the study, {(mine >= 0).sum():,} with a record')
    cm = np.where(np.isnan(H[of]), -1, np.round(H[of] * 100)).astype('i2'); cm[of < 0] = -1; pc = np.where(mine[:, None] >= 0, np.round(pct[mine] * 10), 0).astype('i2'); kind = np.where(mine >= 0, name[which[mine]], 0).astype('i2'); i = 0
    for t, q in zip(M, I):
        r = slice(i, i + len(q)); i += len(q)
        if len(q) and (of[r] >= 0).any(): codec.write(f'{TO}/k/{t[0]}_{t[1]}.bin', {}, dict(d=cm[r], p=pc[r], t=kind[r].reshape(-1, 1)))
    # ---- the lots as pictures
    b = shapely.total_bounds(LOT); tx0, ty0, tx1, ty1 = (int(np.floor(v / TILE)) for v in b); tiles = [(i, j) for j in range(ty0, ty1 + 1) for i in range(tx0, tx1 + 1)]; W, HH = (tx1 - tx0 + 1) * FAR, (ty1 - ty0 + 1) * FAR; A = np.zeros((HH, W, 5), 'u1')
    with ProcessPoolExecutor(5, mp_context=mp.get_context('fork')) as ex:
        for (i, j), a in ex.map(paint, tiles, chunksize=16): r, c = (ty1 - j) * FAR, (i - tx0) * FAR; A[r:r + FAR, c:c + FAR] = a
    say(f'{len(tiles):,} tiles of lots')
    d = np.zeros((HH, W, 5)); c, r = ((P[:, 0] - tx0 * TILE) / TILE * FAR).astype(int), (((ty1 + 1) * TILE - P[:, 1]) / TILE * FAR).astype(int); h = (mine >= 0) & (c >= 0) & (c < W) & (r >= 0) & (r < HH); hb = HB[mine]
    np.add.at(d[:, :, 4], (r[h], c[h]), 1)
    for j in range(2): np.add.at(d[:, :, 2 * j], (r[h], c[h]), hb[h, j] > 0); np.add.at(d[:, :, 2 * j + 1], (r[h], c[h]), hb[h, j])
    m = np.maximum(d[:, :, 4:], 1); D = np.round(np.concatenate((d[:, :, :4] / m * 255 / [1, 5, 1, 5], 0 * m), 2)).astype('u1')
    sec = lambda a, k: {q: a[:, :, i].reshape(-1, 1) for i, q in enumerate(k)}
    # what the study covers, in squares of 1/8 km: its lots with the streets, parks and rivers between them, and not what lies past its edge
    s = A[:, :, 4].reshape(HH // 4, 4, W // 4, 4).mean((1, 3)) > 25; e = np.pad(s, 12); disk = lambda n: np.hypot(*np.mgrid[-n:n + 1, -n:n + 1]) <= n; s = binary_fill_holes(binary_closing(e, disk(6)))[12:-12, 12:-12]; s = np.round(np.clip(gaussian_filter(s * 1., .8), 0, 1) * 255).astype('u1'); say(f'the study covers {(s > 127).sum() / 64:.0f} km2')
    codec.write(f'{TO}/water.bin', {}, {**sec(A, ('w0', 'v0', 'w1', 'v1')), 's': s.reshape(-1, 1)}); codec.write(f'{TO}/harm.bin', {}, sec(D, ('w0', 'v0', 'w1', 'v1')))
    # ---- FEMA's zones, those that touch as one
    def zone(rings):
        q = [shapely.polygons(np.column_stack(fwd(*np.array(r).T))) for r in rings if len(r) > 3]; hole = [shapely.is_ccw(shapely.get_exterior_ring(t)) for t in q]; u = lambda k: shapely.union_all([shapely.make_valid(t) for t, w in zip(q, hole) if w == k]); return shapely.difference(u(False), u(True))
    Zs = [zone(f['geometry']['rings']) for p in glob.glob(f'{F}/fema/[0-9]*.json') for f in json.load(open(p)) if f.get('geometry')]
    # each ring whole, cut at the edge of the map, so that the page can fill what lies within: what an odd number of rings go round
    U = shapely.intersection(shapely.simplify(shapely.union_all(Zs, grid_size=.5), 5), shapely.box(X0, N0, X1, N1)); R = [r for g in shapely.get_parts(U) if shapely.get_type_id(g) == 3 for r in (shapely.get_exterior_ring(g), *(shapely.get_interior_ring(g, i) for i in range(shapely.get_num_interior_rings(g))))]
    L = [l for l in map(shapely.get_coordinates, R) if np.hypot(*np.ptp(l, axis=0)) > 40]; zp = np.round(np.concatenate(L)).astype('i4'); codec.write(f'{TO}/zones.bin', {}, dict(x=zp[:, 0].copy(), n=zp[:, 1].copy(), k=np.array([len(l) for l in L], 'i4'))); say(f'zones: {shapely.area(U) / 1e6:.0f} km2 on the map, {len(L):,} rings, {len(zp):,} points')
    v = hashlib.sha256(b''.join(open(f'{TO}/{k}.bin.gz', 'rb').read() for k in ('rain', 'base', 'water', 'harm', 'zones')) + cm.tobytes() + pc.tobytes()).hexdigest()[:8]
    json.dump(dict(grid=grid, years=Y, floods=K, bands=SET['bands'], far=dict(x=tx0 * TILE, z=-(ty1 + 1) * TILE, w=W, h=HH, m=TILE / FAR), names=names, buildings=len(x), people=round(float(PEOPLE.sum())), lots=len(LOT), v=v), open(f'{TO}/meta.json', 'w'), separators=(',', ':'), ensure_ascii=False)
    for k in ('*.*', 'n/*', 'k/*'): say(k, len(glob.glob(f'{TO}/{k}')), 'files', round(sum(os.path.getsize(f) for f in glob.glob(f'{TO}/{k}')) / 1e6, 1), 'MB')
