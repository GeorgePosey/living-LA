"""The what-if damage tried on earthquakes that happened: what it gives, next to what was reported (METHODOLOGY-EARTHQUAKES.md).
  hindcast.py <G>     reads <G>/quakes: stock.npz, types.npz, lacity.json and raw/<id>.grid.xml, the USGS map of each earthquake
Counts what stands today and stood then. Strengthening is counted from when it was asked for: brick in the City of Los Angeles by 1994,
elsewhere from the state law of 1986, soft-story apartments from 2015. For a measured earthquake FEMA has the shaking vary less than for
a scenario, but keeps the figures in its software. So each is worked out for a spread of .2 and .3, and for a scenario's .45 and .5."""
import json, re, sys, numpy as np, shapely
from scipy.ndimage import map_coordinates
import hazus
from geo import inv
Q = sys.argv[1] + '/quakes'; d = np.load(f'{Q}/stock.npz'); t = np.load(f'{Q}/types.npz'); one = t['one'] & (t['of'] > 0); far = t['extra'] > 0
lon, lat = inv(np.r_[d['x'][one], t['x'][far]].astype('f8'), np.r_[d['n'][one], t['n'][far]].astype('f8')); year = np.r_[d['year'][one], t['made'][far]]; T = t['names'][np.r_[t['of'][one], t['extra'][far]]]
city = shapely.build_area(shapely.multilinestrings([shapely.linearrings(r) for r in json.load(open(f'{Q}/lacity.json'))['features'][0]['geometry']['rings']])); shapely.prepare(city); city = shapely.contains_xy(city, lon, lat)
def then(y):
    """The types as they were in year y."""
    o = T.astype('U10'); brick = np.char.endswith(T, '.LS') | np.char.startswith(T, 'URM')
    if y < 1994: old = brick & (city | (y < 1986)); o[old] = np.where(np.char.startswith(T[old], 'RM1.M') | np.char.startswith(T[old], 'URM.M'), 'URM.M.PC', 'URM.L.PC')
    if y < 2015: o[np.char.startswith(T, 'W2.SOFT')] = 'W2.PC'
    return np.char.replace(o, '.SOFT', '')
def run(name, i, M, y):
    b = open(f'{Q}/raw/{i}.grid.xml', 'rb').read(); F = [m[1].decode() for m in re.finditer(rb'<grid_field index="\d+" name="([^"]+)"', b)]; g = dict(re.findall(rb'(\w+)="([^"]*)"', re.search(rb'<grid_specification[^>]+>', b)[0])); a = np.fromstring(b[b.index(b'<grid_data>') + 11:b.index(b'</grid_data>')], 'f8', sep=' ').reshape(int(g[b'nlat']), int(g[b'nlon']), len(F)); x0, y0, x1, y1 = a[0, 0, 0], a[0, 0, 1], a[-1, -1, 0], a[-1, -1, 1]
    m = year <= y; at = [(lat[m] - y0) / (y1 - y0) * (a.shape[0] - 1), (lon[m] - x0) / (x1 - x0) * (a.shape[1] - 1)]; s, l = (np.log(np.maximum(map_coordinates(a[:, :, F.index(k)], at, order=1, mode='nearest') / 100, .02)) for k in ('PSA03', 'PSA10')); K = then(y)[m]; c = city[m]
    gs, gl = np.linspace(np.log(.02), np.log(4), 40), np.linspace(np.log(.02), np.log(3), 40); grid = np.meshgrid(np.exp(gs), np.exp(gl), indexing='ij'); names, ix = np.unique(K, return_inverse=True); print(f'{name}, {m.sum():,} buildings')
    for shake in ((.2, .2), (.3, .3), hazus.SHAKE):
        p = np.zeros((len(K), 4), 'f4')
        for q, n in enumerate(names):
            j = ix == q; z = hazus.odds(n, *grid, M, shake)
            for e in range(4): p[j, e] = map_coordinates(z[:, :, e], [np.interp(s[j], gs, np.arange(40)), np.interp(l[j], gl, np.arange(40))], order=1)
        print(f'  spread {shake[0]:<4} heavy or complete {p[:, 2].sum():8,.0f}, City of Los Angeles {p[c, 2].sum():8,.0f}   complete {p[:, 3].sum():7,.0f}, City {p[c, 3].sum():7,.0f}')
if __name__ == '__main__':
    A = [('Northridge 1994', 'ci3144585', 6.7, 1994), ('San Fernando 1971', 'ci3347678', 6.6, 1971), ('Whittier Narrows 1987', 'ci731691', 5.9, 1987), ('Highland Park 2024', 'ci40699207', 4.4, 2024), ('Manhattan Beach 2026', 'ci41581136', 5., 2026)]
    for q in A:
        if len(sys.argv) < 3 or q[1] in sys.argv[2:]: run(*q)
