"""The shaking that new buildings had to be designed for, by edition of the building code, from the design maps service of the USGS
(earthquake.usgs.gov/ws/designmaps), which FEMA's study of building codes used too ("Building Codes Save", 2020, appendix F).
  design.py <G>    writes <G>/quakes/design.json: a grid (w, n, d, nx, ny), and for each edition s and l: for the two older ones the
                   mapped shaking at 0.2 s and 1 s on rock (Ss, S1), for the newest what to design for on the ground there (SDS, SD1), in g
asce7-05: codes of 2006 and 2009, for what was built from 2009 to 2014; asce7-10: 2012 and 2015, for 2015 to 2020 (FEMA's table C-9); nehrp-2020: the newest."""
import glob, json, os, re, ssl, sys, time, urllib.request, certifi, numpy as np
from concurrent.futures import ThreadPoolExecutor
from scipy.ndimage import map_coordinates
D = .05; EDITIONS = ('asce7-05', 'asce7-10', 'nehrp-2020')
def soil(G):
    """lon, lat to the speed of shear waves in the top 30 m (m/s), from the newest ShakeMap that has it."""
    b = open(next(f for f in sorted(glob.glob(f'{G}/quakes/raw/*.grid.xml'), key=os.path.getmtime, reverse=True) if b'name="SVEL"' in open(f, 'rb').read(6000)), 'rb').read(); s = dict(re.findall(rb'(\w+)="([^"]*)"', re.search(rb'<grid_specification[^>]+>', b)[0])); F = [m[1].decode() for m in re.finditer(rb'<grid_field index="\d+" name="([^"]+)"', b)]
    a = np.fromstring(b[b.index(b'<grid_data>') + 11:b.index(b'</grid_data>')], 'f8', sep=' ').reshape(int(s[b'nlat']), int(s[b'nlon']), len(F)); x0, y0, x1, y1 = *a[0, 0, :2], *a[-1, -1, :2]; v = a[:, :, F.index('SVEL')]
    return lambda lon, lat: map_coordinates(v, [(np.asarray(lat) - y0) / (y1 - y0) * (v.shape[0] - 1), (np.asarray(lon) - x0) / (x1 - x0) * (v.shape[1] - 1)], order=1, mode='nearest')
def at(G, edition):
    """lon, lat to s and l of an edition."""
    g = json.load(open(f'{G}/quakes/design.json')); return lambda lon, lat: [map_coordinates(np.array(g[edition][k], 'f8').reshape(g['ny'], g['nx']), [(g['n'] - np.asarray(lat)) / g['d'], (np.asarray(lon) - g['w']) / g['d']], order=1, mode='nearest') for k in 'sl']
if __name__ == '__main__':
    G, OUT = sys.argv[1:3]; q = json.load(open(f'{OUT}/quakes/meta.json'))['grid']; W, N = q['w'], q['n']; nx, ny = (int(np.ceil((q[k] - 1) * q['d'] / D)) + 1 for k in ('nx', 'ny')); lon, lat = np.meshgrid(W + np.arange(nx) * D, N - np.arange(ny) * D); v = soil(G)(lon, lat).ravel(); ctx = ssl.create_default_context(cafile=certifi.where())
    ground = np.array(['DE', 'D', 'CD', 'C', 'BC', 'B'])[np.digitize(v, [213, 305, 442, 640, 914])]
    def ask(e, y, x, c):
        for k in range(5):
            try: d = json.load(urllib.request.urlopen(urllib.request.Request(f'https://earthquake.usgs.gov/ws/designmaps/{e}.json?latitude={y:.4f}&longitude={x:.4f}&riskCategory=II&siteClass={c}&title=x', headers={'user-agent': 'open-data-client/1.0'}), timeout=40, context=ctx))['response']['data']; return (d['sds'], d['sd1']) if e == EDITIONS[2] else (d['ss'], d['s1'])
            except Exception as err:
                if k == 4: raise err
                time.sleep(2 * (k + 1))
    out = dict(w=W, n=N, d=D, nx=nx, ny=ny)
    with ThreadPoolExecutor(6) as ex:
        for e in EDITIONS: r = list(ex.map(lambda i: ask(e, lat.ravel()[i], lon.ravel()[i], ground[i] if e == EDITIONS[2] else 'D'), range(nx * ny))); out[e] = dict(s=[a for a, _ in r], l=[b for _, b in r]); print(e, len(r), 'places', flush=True)
    json.dump(out, open(f'{G}/quakes/design.json', 'w'))
