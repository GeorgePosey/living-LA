"""The what-if damage tried on earthquakes that happened, and on scenarios the State ran through FEMA's own Hazus: what ours gives,
next to what was reported or what FEMA's program gave (METHODOLOGY-EARTHQUAKES.md).
  hindcast.py <G> [id ...]    reads <G>/quakes: stock.npz, types.npz, lacity.json, and raw/<id>.grid.xml, the USGS map of an earthquake, or
                              scen/<id>.xml, of a scenario
Counts what stands today, and for an earthquake that happened, what stood then."""
import json, os, re, sys, numpy as np, shapely
from scipy.ndimage import map_coordinates
import hazus
from geo import inv
Q = sys.argv[1] + '/quakes'; d = np.load(f'{Q}/stock.npz'); t = np.load(f'{Q}/types.npz'); one = t['one'] & (t['of'] > 0); far = t['extra'] > 0; MIX = json.loads(str(t['mix']))
lon, lat = inv(np.r_[d['x'][one], t['x'][far]].astype('f8'), np.r_[d['n'][one], t['n'][far]].astype('f8')); K = np.r_[t['of'][one], t['extra'][far]]; year = np.r_[np.where(d['year'][one] > 0, d['year'][one], 1950), t['made'][far]]
city = shapely.build_area(shapely.multilinestrings([shapely.linearrings(r) for r in json.load(open(f'{Q}/lacity.json'))['features'][0]['geometry']['rings']])); shapely.prepare(city); city = shapely.contains_xy(city, lon, lat)
KIND = lambda q: 'Mobile' if q == 'MH' else {'W': 'Wood', 'S': 'Steel', 'C': 'Concrete', 'P': 'Precast', 'R': 'RM', 'U': 'URM'}[q[0]]
def run(name, i, M, y=9999):
    f = next(f for f in (f'{Q}/raw/{i}.grid.xml', f'{Q}/scen/{i}.xml') if os.path.exists(f)); b = open(f, 'rb').read(); F = [m[1].decode() for m in re.finditer(rb'<grid_field index="\d+" name="([^"]+)"', b)]; g = dict(re.findall(rb'(\w+)="([^"]*)"', re.search(rb'<grid_specification[^>]+>', b)[0])); a = np.fromstring(b[b.index(b'<grid_data>') + 11:b.index(b'</grid_data>')], 'f8', sep=' ').reshape(int(g[b'nlat']), int(g[b'nlon']), len(F)); x0, y0, x1, y1 = a[0, 0, 0], a[0, 0, 1], a[-1, -1, 0], a[-1, -1, 1]
    m = year <= y; at = [(lat[m] - y0) / (y1 - y0) * (a.shape[0] - 1), (lon[m] - x0) / (x1 - x0) * (a.shape[1] - 1)]; s, l = (np.log(np.maximum(map_coordinates(a[:, :, F.index(k)], at, order=1, mode='nearest') / 100, .02)) for k in ('PSA03', 'PSA10')); k = K[m]; c = city[m]
    gs, gl = np.linspace(np.log(.02), np.log(5), 48), np.linspace(np.log(.02), np.log(4), 48); grid = np.meshgrid(np.exp(gs), np.exp(gl), indexing='ij'); share = {}
    for j, x in enumerate(MIX):
        for q, w in x: share.setdefault(q, np.zeros(len(MIX)))[j] = w
    p = np.zeros((len(k), 4)); by = {}; js, jl = np.interp(s, gs, np.arange(48)), np.interp(l, gl, np.arange(48))
    for q, w in share.items():
        w = w[k]; j = np.flatnonzero(w)
        if not len(j): continue
        z = hazus.odds(q, *grid, M); r = np.stack([map_coordinates(z[:, :, e], [js[j], jl[j]], order=1) for e in range(4)], 1) * w[j, None]; p[j] += r; o = by.setdefault(KIND(q.split('.')[0]), np.zeros(5)); o += [w.sum(), *r.sum(0)]
    P, C = p.sum(0), p[c].sum(0); print(f'{name}, {m.sum():,} buildings: heavy or complete {P[2]:,.0f} (City of Los Angeles {C[2]:,.0f}), complete {P[3]:,.0f} ({C[3]:,.0f}); moderate {P[1] - P[2]:,.0f}, slight {P[0] - P[1]:,.0f}', flush=True)
    if y == 9999: [print(f'  {q:9}{o[0]:11,.0f}   slight {o[1] - o[2]:9,.0f}  moderate {o[2] - o[3]:9,.0f}  heavy {o[3] - o[4]:8,.0f}  complete {o[4]:8,.0f}') for q, o in sorted(by.items())]
if __name__ == '__main__':
    A = [('Northridge 1994', 'ci3144585', 6.7, 1994), ('San Fernando 1971', 'ci3347678', 6.6, 1971), ('Whittier Narrows 1987', 'ci731691', 5.9, 1987), ('Highland Park 2024', 'ci40699207', 4.4, 2024), ('Manhattan Beach 2026', 'ci41581136', 5., 2026), ('Puente Hills, a scenario', 'bssc2014puentehillsellbgeol_m7p08_se', 7.08), ('Compton, a scenario', 'bssc2014comptonellbgeol_m7p45_se', 7.45)]
    for q in A:
        if len(sys.argv) < 3 or q[1] in sys.argv[2:]: run(*q)
