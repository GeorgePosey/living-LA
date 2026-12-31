"""What an earthquake would do that has not happened: what the page needs to work it out by itself for any place and size.
  whatif.py <G> <OUT>     writes <OUT>/whatif/meta.json, base.bin.gz, one <id>.bin.gz for each scenario and k/<tx>_<ty>.bin.gz
Reads cities/<CITY>/quakes.json ("whatif": which USGS scenarios to offer), the grid of the past earthquakes
(<OUT>/quakes/meta.json) and, in <G>/quakes:

  types.npz                what every building may be (cities/la/bake/kinds.py shows how)
  raw/*.grid.xml           a ShakeMap with SVEL, how soft the ground is
  scen/<id>.xml, .rupture  the shaking map and the broken fault of each scenario, faults/*.json all the faults the USGS has here

base.bin: g, the speed of shear waves in the top 30 m (m/s) for each cell of the grid; c, t, n: how many buildings of which class
stand in which cell. A class is a mix of types: where its name stands in names, then type (from 1) and share, in turn (meta.json: classes). A scenario: m, the shaking in hundredths of the Mercalli scale, and s and l, how the ground moves at 0.3 and
at 1 second, in thousandths of g. odds.bin: z, the odds by FEMA's Hazus (hazus.py) for every type, in short, middling and long
shaking, for slight to complete damage, at each step of s and of l (meta.json: s, l): thousandths of a standard deviation, from
-5000 for never to 5000 for certain. k/: the class of each building, in the order of its tile."""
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
def top(r):
    """The upper edge of each piece of a fault, west to east, [lon, lat]."""
    L = []
    for f in r['features']:
        for poly in f['geometry']['coordinates']:
            for q in poly:
                q = np.array(q)[:-1]; z = q[:len(q) // 2]; z = z[np.argsort(z[:, 0])] if abs(z[0, 0] - z[-1, 0]) > 1e-9 else z
                if len(z) > 1: L.append(shapely.LineString(z[:, :2]).simplify(.004))
    return [np.round(l.coords, 4).tolist() for l in L]
sc = []
for i, name in SET['scenarios']:
    e = json.load(open(f'{G}/quakes/faults/{i}.json')); q = read(f'{G}/quakes/scen/{i}.xml'); a = np.stack((np.round(gaussian_filter(q('MMI'), .8, mode='nearest') * 100), np.round(q('PSA03') * 10), np.round(q('PSA10') * 10)), 2).astype('i2'); codec.write(f'{TO}/{i}.bin', {}, {k: a[:, :, j:j + 1].reshape(-1, 1) for j, k in enumerate('msl')})
    sc.append(dict(id=i, name=name, m=round(e['m'] + 1e-6, 1), lon=round(e['at'][0], 4), lat=round(e['at'][1], 4), line=top(e['r']), v=hashlib.sha256(a.tobytes()).hexdigest()[:8]))
# every fault once, for the way a break of one's own would run
F, seen = [], set()
for f in sorted(glob.glob(f'{G}/quakes/faults/*.json'), key=lambda f: json.load(open(f))['m']):
    e = json.load(open(f)); name = re.sub(r'\s+', ' ', re.sub(r'^M [\d.]+ Scenario Earthquake - ', '', e['title'])).strip()
    for l in top(e['r']):
        k = tuple(np.round((l[0], l[-1]), 2).ravel().tolist())
        if k in seen or min(p[1] for p in l) > 35.1: continue
        seen.add(k); F.append([re.sub(r'\s*(alt ?\d|\(.*?\)|:.*)$', '', name).replace('S. San Andreas', 'San Andreas').strip(), l])
AX = dict(s=[.03, 5, 45], l=[.01, 4, 51]); gs, gl = np.meshgrid(np.geomspace(*AX['s']), np.geomspace(*AX['l']), indexing='ij')
z = np.stack([np.stack([ndtri(np.clip(hazus.odds(q, gs, gl, M), 3e-7, 1 - 3e-7)).transpose(2, 0, 1) for M in (5.3, 6.7, 7.8)]) for q in types]); codec.write(f'{TO}/odds.bin', {}, dict(z=np.round(z * 1000).astype('i2').reshape(-1, 1)))
json.dump(dict(grid=g, types=types, names=names, classes=classes, **AX, count=int(num.sum()), none=none, scenarios=sc, faults=F, v=hashlib.sha256(open(f'{TO}/base.bin.gz', 'rb').read() + open(f'{TO}/odds.bin.gz', 'rb').read()).hexdigest()[:8], kv=hashlib.sha256(of.tobytes()).hexdigest()[:8]), open(f'{TO}/meta.json', 'w'), separators=(',', ':'))
sz = lambda p: sum(os.path.getsize(f) for f in glob.glob(p)) / 1e3; print(f"{num.sum():,} buildings in {len(np.unique(u // W)):,} cells, {none:,} without a record; {len(sc)} scenarios, {len(F)} faults; {sz(TO + '/*.*'):.0f} KB, and {sz(TO + '/k/*'):.0f} KB of types in {len(glob.glob(TO + '/k/*')):,} tiles")
