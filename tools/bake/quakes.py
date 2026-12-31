"""Earthquakes of the last few years and how hard each shook this place, as a layer of its own beside the tiles.
  quakes.py <G> <OUT> [--fresh]   asks the USGS for the earthquakes and their shaking maps (kept in <G>/quakes; asked again with
                                  --fresh), writes <OUT>/quakes/meta.json and one <OUT>/quakes/<id>.bin.gz for each
Needs the baked city in <OUT>: the shaking is counted over the buildings that stand on the map. What to show is in
cities/<CITY>/quakes.json:

  least, years, km    magnitude and up (3.95 is 4.0 as the USGS writes it), how far back, and how far from the middle of the map an earthquake may have started
  here                the shaking (Modified Mercalli) it must have reached at some building on the map to be listed
  past                earlier ones worth having whatever their age: id at the USGS, and the name they go by
  notes               by id, what was damaged: t, a sentence or two, and by, who says so [name, address]

The shaking is the USGS ShakeMap: what instruments and people reported, filled in between them by a model. It comes every
0.9 km (1.9 for the oldest) in tenths; it is evened out over about two kilometres here, so that lines drawn through it are not stepped, and the numbers
quoted are from the map as it came. A file is the grid of meta.json, west to east and north to south, in hundredths, in the
format of the tiles (codec.py)."""
import concurrent.futures as cf, datetime, hashlib, json, os, re, ssl, sys, time, urllib.parse, urllib.request
import certifi, numpy as np
from scipy.ndimage import gaussian_filter, map_coordinates
import codec
from geo import CITY_DIR, E, LAT0, LON0, N, S, W, inv
G, OUT = sys.argv[1], sys.argv[2]; FRESH = '--fresh' in sys.argv; RAW = f'{G}/quakes/raw'; os.makedirs(RAW, exist_ok=True); TO = f'{OUT}/quakes'
SET = json.load(open(f'{CITY_DIR}/quakes.json', encoding='utf8')); API = 'https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&'
CTX = ssl.create_default_context(cafile=certifi.where()); D = 1 / 120; PAD = 6
# the grid every one is put on: the ShakeMaps' own, over the map and a little beyond
GW, GN = round(W / D) - PAD, round(N / D) + PAD; NX, NY = round(E / D) + PAD - GW + 1, GN - (round(S / D) - PAD) + 1
def get(url):
    for n in range(3):
        try: return urllib.request.urlopen(urllib.request.Request(url, headers={'user-agent': 'open-data-client/1.0'}), timeout=120, context=CTX).read()
        except Exception:
            if n == 2: raise
            time.sleep(3 * (n + 1))
def event(i):
    f = f'{RAW}/{i}.json'
    if FRESH or not os.path.exists(f): b = get(API + f'eventid={i}'); json.loads(b); open(f, 'wb').write(b)
    return json.load(open(f))
def shaking(i, ev):
    """The Modified Mercalli intensity of its ShakeMap on our grid, and which map it is; None where the USGS made none."""
    P = ev['properties']['products'].get('shakemap')
    if not P: return None
    p = max(P, key=lambda x: (x['preferredWeight'], x['updateTime'])); f, k = f'{RAW}/{i}.npz', str(p['updateTime'])
    if os.path.exists(f) and (d := np.load(f))['k'] == k: return d['m']
    x = f'{RAW}/{i}.grid.xml'; b = open(x, 'rb').read() if os.path.exists(x) and not FRESH else get(p['contents']['download/grid.xml']['url'])
    s = dict(re.findall(rb'(\w+)="([^"]*)"', re.search(rb'<grid_specification[^>]+>', b)[0])); F = [m[1] for m in re.finditer(rb'<grid_field index="\d+" name="([^"]+)"', b)]
    a = np.array(b[b.index(b'<grid_data>') + 11:b.index(b'</grid_data>')].split(), 'f8').reshape(int(s[b'nlat']), int(s[b'nlon']), len(F)); lon, lat, m = (a[:, :, F.index(q)] for q in (b'LON', b'LAT', b'MMI'))
    dx, dy = (lon[0, -1] - lon[0, 0]) / (lon.shape[1] - 1), (lat[-1, 0] - lat[0, 0]) / (lat.shape[0] - 1); X, Y = (GW + np.arange(NX)) * D, (GN - np.arange(NY)) * D
    if X[0] < lon[0, 0] - D or X[-1] > lon[0, -1] + D or Y[0] > lat[0, 0] + D or Y[-1] < lat[-1, 0] - D: print(f'  {i}: its shaking map does not reach all of this one; its edge is carried on')
    m = map_coordinates(m, np.meshgrid((Y - lat[0, 0]) / dy, (X - lon[0, 0]) / dx, indexing='ij'), order=1, mode='nearest'); np.savez_compressed(f, m=m.astype('f4'), k=k); return m
def buildings():
    """The middle of every building on the map, as cells of the grid."""
    m = json.load(open(f'{OUT}/meta.json')); P = []
    def one(t):
        h, s = codec.read(f'{OUT}/b/{t[0]}_{t[1]}.bin.gz'); i = s.get('info')
        if i is not None: x, n = (i[:, 0] + i[:, 2]) / 8. + t[0] * 1000 + 500, (i[:, 1] + i[:, 3]) / 8. + t[1] * 1000 + 500; P.append(np.column_stack((x, n)))
    with cf.ThreadPoolExecutor(8) as ex: list(ex.map(one, m['tiles']['b']))
    lon, lat = inv(*np.concatenate(P).T); return np.array([GN - lat / D, lon / D - GW])
def far(lat, lon): r = np.radians; return 6371 * 2 * np.arcsin(np.sqrt(np.sin(r(lat - LAT0) / 2) ** 2 + np.cos(r(lat)) * np.cos(r(LAT0)) * np.sin(r(lon - LON0) / 2) ** 2))

now = datetime.datetime.now(datetime.timezone.utc); since = now.replace(year=now.year - SET['years'], day=min(now.day, 28)).strftime('%Y-%m-%d'); f = f'{RAW}/list.json'
if FRESH or not os.path.exists(f): open(f, 'wb').write(get(API + urllib.parse.urlencode(dict(starttime=since, minmagnitude=SET['least'], latitude=LAT0, longitude=LON0, maxradiuskm=SET['km'], eventtype='earthquake', orderby='time-asc'))))
L = json.load(open(f)); of = datetime.datetime.fromtimestamp(L['metadata']['generated'] / 1000, datetime.timezone.utc); past = {p['id']: p for p in SET.get('past', [])}; ids = [*past, *(q['id'] for q in L['features'] if q['id'] not in past)]
print(f"{len(L['features'])} earthquakes of magnitude {SET['least']} and up within {SET['km']} km since {since}, and {len(past)} earlier ones")
with cf.ThreadPoolExecutor(3) as ex: EV = dict(zip(ids, ex.map(event, ids)))
with cf.ThreadPoolExecutor(3) as ex: SH = dict(zip(ids, ex.map(lambda i: shaking(i, EV[i]), ids)))
at = buildings(); print(f'{at.shape[1]:,} buildings on the map'); out, files = [], {}
for i in ids:
    p, g, m = EV[i]['properties'], EV[i]['geometry']['coordinates'], SH[i]
    if m is None: print(f"  {i} left out: no shaking map"); continue
    v = map_coordinates(m, at, order=0, mode='nearest'); top = float(v.max())
    if i not in past and round(top, 1) < SET['here']: print(f"  {i} left out: M {p['mag']:.1f}, {p['place']}: {top:.1f} here"); continue
    q = dict(id=i, m=round(p['mag'] + 1e-6, 1), t=p['time'], lat=round(g[1], 4), lon=round(g[0], 4), deep=round(max(g[2], 0), 1), top=round(top, 1), by=[int(c) for c in np.bincount(np.clip(np.floor(v + .5), 1, 10).astype(int), minlength=11)], url=p['url'])
    if w := re.match(r'(\d+) ?km ([NSEW]+) of (.+?)(?:, [A-Z]{2})?$', p['place'] or ''): q.update(from_=[int(w[1]), w[2], w[3]])
    if i in past: q.update(past=1, name=past[i]['name'], **({'near': past[i]['near']} if 'near' in past[i] else {}))
    elif p.get('felt'): q.update(felt=p['felt'])
    if a := (p['products'].get('losspager') or [{}])[0].get('properties', {}).get('alertlevel'): q.update(alert=a)
    if n := SET.get('notes', {}).get(i): q.update(note=n['t'], said=n['by'])
    q['v'] = hashlib.sha256(m.tobytes()).hexdigest()[:8]; out.append({k.rstrip('_'): x for k, x in q.items()}); files[i] = np.round(gaussian_filter(m.astype('f8'), 1.8, mode='nearest') * 100).astype('i2').reshape(-1, 1)
    print(f"  {i} M {q['m']} {datetime.datetime.fromtimestamp(p['time'] / 1000, datetime.timezone.utc):%Y-%m-%d} {p['place'][:40]}: up to {top:.1f} here")
for i in SET.get('notes', {}):
    if i not in files: print(f'  note for {i}, which is not listed')
os.makedirs(TO, exist_ok=True); [os.remove(f'{TO}/{x}') for x in os.listdir(TO)]
for i, a in files.items(): codec.write(f'{TO}/{i}.bin', {}, {'m': a})
json.dump(dict(of=of.strftime('%Y-%m-%d'), since=since, least=SET['least'], km=SET['km'], here=SET['here'], grid=dict(w=GW * D, n=GN * D, d=D, nx=NX, ny=NY), quakes=sorted(out, key=lambda q: q['t'])), open(f'{TO}/meta.json', 'w'), separators=(',', ':'), ensure_ascii=False)
print(f"{len(out)} written, {sum(os.path.getsize(f'{TO}/{x}') for x in os.listdir(TO)) / 1e3:.0f} KB")
