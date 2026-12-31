"""What an earthquake would do that has not happened: what the page needs to work it out by itself for any place and size.
  whatif.py <G> <OUT>     writes <OUT>/whatif/meta.json, base.bin.gz, one <id>.bin.gz for each scenario and k/<tx>_<ty>.bin.gz
Reads cities/<CITY>/quakes.json ("whatif": which USGS scenarios to offer, and which more of its faults one's own may start on), the grid of the past earthquakes
(<OUT>/quakes/meta.json) and, in <G>/quakes:

  types.npz                what every building may be (cities/la/bake/kinds.py shows how)
  raw/*.grid.xml           a ShakeMap with SVEL, how soft the ground is
  scen/<id>.xml, .rupture  the shaking map and the broken fault of each scenario, faults/<id>.json the scenario itself: its size, where it starts and its fault

base.bin: g, the speed of shear waves in the top 30 m (m/s) for each cell of the grid; c, t, n: how many buildings of which class
stand in which cell. A class is a mix of types: where its name stands in names, then type (from 1) and share, in turn (meta.json: classes). A scenario: m, the shaking in hundredths of the Mercalli scale, and s and l, how the ground moves at 0.3 and
at 1 second, in thousandths of g. odds.bin: z, the odds by FEMA's Hazus (hazus.py) for every type, in short, middling and long
shaking and at each magnitude of meta.json (m), for slight to complete damage, at each step of s and of l (meta.json: s, l): thousandths
of a standard deviation, from -5000 for never to 5000 for certain; a magnitude as the difference from the one before it in the file (SIZES). k/: the class of each building, in the order of its tile."""
import glob, hashlib, json, os, re, sys, numpy as np, shapely
from scipy.ndimage import gaussian_filter, map_coordinates
import codec, hazus
from scipy.special import ndtri
from geo import CITY_DIR, fwd, inv
G, OUT = sys.argv[1], sys.argv[2]; TO = f'{OUT}/whatif'; os.makedirs(TO + '/k', exist_ok=True); [os.remove(f) for f in glob.glob(f'{TO}/*.*') + glob.glob(f'{TO}/k/*')]
SET = json.load(open(f'{CITY_DIR}/quakes.json', encoding='utf8'))['whatif']; g = json.load(open(f'{OUT}/quakes/meta.json'))['grid']; D, NX, NY = g['d'], g['nx'], g['ny']; X, Y = g['w'] + np.arange(NX) * D, g['n'] - np.arange(NY) * D
def read(f):
    b = open(f, 'rb').read(); s = dict(re.findall(rb'(\w+)="([^"]*)"', re.search(rb'<grid_specification[^>]+>', b)[0])); F = [m[1].decode() for m in re.finditer(rb'<grid_field index="\d+" name="([^"]+)"', b)]; a = np.fromstring(b[b.index(b'<grid_data>') + 11:b.index(b'</grid_data>')], 'f8', sep=' ').reshape(int(s[b'nlat']), int(s[b'nlon']), len(F))
    lon, lat = a[:, :, F.index('LON')], a[:, :, F.index('LAT')]; at = np.meshgrid((Y - lat[0, 0]) / ((lat[-1, 0] - lat[0, 0]) / (len(lat) - 1)), (X - lon[0, 0]) / ((lon[0, -1] - lon[0, 0]) / (lon.shape[1] - 1)), indexing='ij'); return lambda k: map_coordinates(a[:, :, F.index(k)], at, order=1, mode='nearest')
soft = next(f for f in sorted(glob.glob(f'{G}/quakes/raw/*.grid.xml'), key=os.path.getmtime, reverse=True) if b'name="SVEL"' in open(f, 'rb').read(6000)); vs = np.round(read(soft)('SVEL')).astype('i2')
# the stock: one count for each type in each cell
d = np.load(f'{G}/quakes/types.npz'); of, one = d['of'], d['one']; mix = json.loads(str(d['mix'])); names = sorted(set(d['names'][1:].tolist())); types = sorted({q for a in mix for q, _ in a}); classes = [[]] + [[names.index(n), *(v for q, w in a for v in (types.index(q) + 1, w))] for n, a in zip(d['names'][1:].tolist(), mix[1:])]; m = json.load(open(f'{OUT}/meta.json')); P, i0 = [], 0
for t in m['tiles']['b']:
    h, s = codec.read(f'{OUT}/b/{t[0]}_{t[1]}.bin.gz'); i = s.get('info')
    if i is None: continue
    k = of[i0:i0 + len(i)]; P.append(np.column_stack(((i[:, 0] + i[:, 2]) / 8. + t[0] * 1000 + 500, (i[:, 1] + i[:, 3]) / 8. + t[1] * 1000 + 500))); i0 += len(i)
    if k.any(): codec.write(f'{TO}/k/{t[0]}_{t[1]}.bin', {}, {'k': k.reshape(-1, 1)})
P = np.concatenate(P); assert i0 == len(of), 'types.npz is of another bake: run stock.py and kinds.py again'
x, n, t = np.r_[P[one, 0], d['x']], np.r_[P[one, 1], d['n']], np.r_[of[one], d['extra']]; none = int((t == 0).sum()); lon, lat = inv(x, n); c, r = np.round((lon - g['w']) / D).astype(int), np.round((g['n'] - lat) / D).astype(int); ok = (t > 0) & (c >= 0) & (c < NX) & (r >= 0) & (r < NY)
W = 1 << 15; u, num = np.unique((r[ok] * NX + c[ok]) * W + t[ok].astype(int), return_counts=True); codec.write(f'{TO}/base.bin', {}, dict(g=vs.reshape(-1, 1), c=(u // W - 32768).astype('i2').reshape(-1, 1), t=(u % W).astype('i2').reshape(-1, 1), n=num.astype('i2').reshape(-1, 1)))
def plane(e):
    """A fault: the size of its scenario, which way it slips (rake: 90 up the slope, 0 or 180 sideways), how deep it reaches (km), and its upper and lower edge from end to end, point for point, [lon, lat]."""
    P = [np.array(q)[:-1] for f in e['r']['features'] for poly in f['geometry']['coordinates'] for q in poly]; T, L = [P[0][0]], [P[0][-1]]
    for q in P: k = len(q) // 2; assert max(np.abs(q[0] - T[-1])[:2].max(), np.abs(q[-1] - L[-1])[:2].max()) < 2e-3, e['title']; T.append(q[k - 1]); L.append(q[k])
    T, L = np.array(T), np.array(L); return dict(m=round(e['m'] + 1e-6, 1), rake=e['r']['metadata']['rake'], z=[round(float(T[:, 2].min()), 1), round(float(L[:, 2].max()), 1)], top=np.round(T[:, :2], 4).tolist(), low=np.round(L[:, :2], 4).tolist())
sc, F = [], []
for i, name in SET['scenarios']:
    e = json.load(open(f'{G}/quakes/faults/{i}.json')); F.append(dict(name=name, **plane(e))); q = read(f'{G}/quakes/scen/{i}.xml'); a = np.stack((np.round(gaussian_filter(q('MMI'), .8, mode='nearest') * 100), np.round(q('PSA03') * 10), np.round(q('PSA10') * 10)), 2).astype('i2'); codec.write(f'{TO}/{i}.bin', {}, {k: a[:, :, j:j + 1].reshape(-1, 1) for j, k in enumerate('msl')})
    sc.append(dict(id=i, name=name, m=F[-1]['m'], lon=round(e['at'][0], 4), lat=round(e['at'][1], 4), deep=round(e['at'][2], 1), v=hashlib.sha256(a.tobytes()).hexdigest()[:8]))
# the faults one's own may start on: those of the scenarios, in the same order, and any more
F += [dict(name=name, **plane(json.load(open(f'{G}/quakes/faults/{i}.json')))) for i, name in SET.get('more', [])]
# the longest swings grow with the magnitude, and how long it lasts steps up past 5.5 and at 7.5
SIZES = (5.5, 5, 6.7, 6, 5.51, 7.8); assert [hazus.LONG(M) for M in SIZES] == [0, 0, 1, 1, 1, 2]
AX = dict(s=[.03, 5, 45], l=[.01, 4, 51]); gs, gl = np.meshgrid(np.geomspace(*AX['s']), np.geomspace(*AX['l']), indexing='ij')
z = np.stack([np.stack([ndtri(np.clip(hazus.odds(q, gs, gl, M), 3e-7, 1 - 3e-7)).transpose(2, 0, 1) for M in SIZES]) for q in types]); z = np.round(z * 1000).astype('i2'); z[:, 1:] = np.diff(z, axis=1); codec.write(f'{TO}/odds.bin', {}, dict(z=z.reshape(-1, 1)))
json.dump(dict(grid=g, types=types, names=names, classes=classes, m=SIZES, **AX, count=int(num.sum()), none=none, scenarios=sc, faults=F, v=hashlib.sha256(open(f'{TO}/base.bin.gz', 'rb').read() + open(f'{TO}/odds.bin.gz', 'rb').read()).hexdigest()[:8], kv=hashlib.sha256(of.tobytes()).hexdigest()[:8]), open(f'{TO}/meta.json', 'w'), separators=(',', ':'))
sz = lambda p: sum(os.path.getsize(f) for f in glob.glob(p)) / 1e3; print(f"{num.sum():,} buildings in {len(np.unique(u // W)):,} cells, {none:,} without a record; {len(sc)} scenarios, {len(F)} faults; {sz(TO + '/*.*'):.0f} KB, and {sz(TO + '/k/*'):.0f} KB of types in {len(glob.glob(TO + '/k/*')):,} tiles")
