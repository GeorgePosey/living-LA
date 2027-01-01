"""Storms of the last few years: the rain that was measured, the floods that were reported and the insurance claims that followed, as a layer of its own beside the tiles.
  storms.py <G> <OUT> [--fresh]   asks NOAA and FEMA (answers are kept in <G>/storms; asked again with --fresh), writes <OUT>/storms/meta.json and one
                                  <OUT>/storms/<first day>.bin.gz for each
Needs <OUT>/flood/meta.json (flood.py), whose grid it takes. What to show is in cities/<CITY>/storms.json:

  since, days, least    every storm from that day on that brought at least so many inches in so many days to the gauge
  gauge                 the rain gauge that decides, as the Regional Climate Centers call it, its name, and where it stands if the name does not say
  offices, counties     the Weather Service offices and the counties (FIPS) the map touches
  names, zips           names of storms by their first day, and what a ZIP code is called

Rain: NOAA's Stage IV, which NOAA's river forecast centers make, in squares of 4.8 km. Its days end at 12:00 UTC, so a storm here runs
from that hour on its first day. Between the squares the rain is taken to change evenly. Floods: NOAA's Storm Events Database, the reports of floods, flash floods
and debris flows that began in those days. It comes out about three months late: a storm newer than that is marked so. Claims: FEMA's National Flood Insurance
Program, by the day of the loss; only how many, what was paid in all, and up to five ZIP codes, of those with three or more, so that none stands for one home (more: there were others).
FEMA gives a claim's place to 0.1 degree, so those in a square that reaches over the edge of the map count too. NOAA lists coastal floods without a place, so none can be shown.
A file holds d, tenths of a millimetre on each of the days over the grid, west to east and north to south, and in its head r, the reports."""
import collections, concurrent.futures as cf, csv, datetime as D, glob, gzip, hashlib, io, json, os, re, ssl, sys, time, urllib.parse, urllib.request
import certifi, numpy as np, rasterio
from rasterio.warp import transform, transform_bounds
from rasterio.windows import from_bounds
from scipy.ndimage import distance_transform_edt, map_coordinates
import codec
from geo import CITY_DIR, E, N, S, W
G, OUT = sys.argv[1], sys.argv[2]; FRESH = '--fresh' in sys.argv; RAW = f'{G}/storms'; os.makedirs(RAW, exist_ok=True); TO = f'{OUT}/storms'; csv.field_size_limit(10 ** 8)
SET = json.load(open(f'{CITY_DIR}/storms.json', encoding='utf8')); DAYS = SET['days']; CTX = ssl.create_default_context(cafile=certifi.where()); UTC = D.timezone.utc; day = D.timedelta(1)
KINDS = {'Flood': 0, 'Flash Flood': 0, 'Debris Flow': 1}; PAID = ('amountPaidOnBuildingClaim', 'amountPaidOnContentsClaim', 'amountPaidOnIncreasedCostOfComplianceClaim')
def get(url, data=None):
    for n in range(3):
        try: return urllib.request.urlopen(urllib.request.Request(url, data, {'user-agent': 'open-data-client/1.0', **({'content-type': 'application/json'} if data else {})}), timeout=90, context=CTX).read()
        except Exception:
            if n == 2: raise
            time.sleep(2)
def kept(name, make):
    """What was asked for once is not asked for again."""
    f = f'{RAW}/{name}.json'
    if FRESH or not os.path.exists(f): v = make(); json.dump(v, open(f + '.part', 'w')); os.replace(f + '.part', f)
    return json.load(open(f))
# ---- which storms: the wettest days in a row at the gauge, each at least a day clear of the next
def gauge():
    d = json.loads(get('https://data.rcc-acis.org/StnData', json.dumps({'sid': SET['gauge'][0], 'sdate': SET['since'], 'edate': str(D.date.today() - day), 'elems': [{'name': 'pcpn'}]}).encode())); return d['data']
def storms(v):
    mm = [0 if b in ('M', 'T', '') else float(b.rstrip('AS')) for _, b in v]; T = sorted(((round(sum(mm[i:i + DAYS]), 2), i) for i in range(len(mm) - DAYS + 1)), key=lambda t: (-t[0], -t[1])); out = [] # of two alike the later, which begins on a wet day
    for s, i in T:
        if s < SET['least']: break
        if all(abs(i - j) > DAYS for _, j in out): out.append((s, i))
    return [(v[i][0], s) for s, i in sorted(out, key=lambda t: t[1])]
# ---- the rain
def rain(d):
    f = f'{RAW}/rain-{d:%Y%m%d}.npz'
    if not os.path.exists(f):
        with rasterio.MemoryFile(get(f'https://water.noaa.gov/resources/downloads/precip/stageIV/{d:%Y/%m/%d}/nws_precip_1day_{d:%Y%m%d}_conus.tif')) as m, m.open() as r:
            w = from_bounds(*transform_bounds('EPSG:4326', r.crs, W - .1, S - .1, E + .1, N + .1), r.transform).round_offsets().round_lengths()
            np.savez_compressed(f, a=r.read(window=w), t=np.array(r.window_transform(w)[:6]), crs=r.crs.to_wkt(), nodata=np.array(np.nan if r.nodata is None else r.nodata))
    z = np.load(f); a = z['a'][0].astype('f8'); a[(a == float(z['nodata'])) | (a < 0)] = np.nan; return a, z['t'], str(z['crs'])
def cells(lon, lat, t, crs): x, y = transform('EPSG:4326', crs, np.ravel(lon), np.ravel(lat)); return (np.array(y) - t[5]) / t[4] - .5, (np.array(x) - t[2]) / t[0] - .5
def filled(a): i = distance_transform_edt(np.isnan(a), return_distances=False, return_indices=True); return a[tuple(i)]
# ---- the floods that were reported
def events():
    L = re.findall(r'StormEvents_details-ftp_v1\.0_d(\d{4})_c(\d{8})\.csv\.gz', get(B := 'https://www.ncei.noaa.gov/pub/data/swdi/stormevents/csvfiles/').decode()); new = {y: max(c for z, c in L if z == y) for y, _ in L if y >= SET['since'][:4]}
    def one(q): return [r for r in csv.DictReader(io.TextIOWrapper(gzip.GzipFile(fileobj=io.BytesIO(get(f'{B}StormEvents_details-ftp_v1.0_d{q[0]}_c{q[1]}.csv.gz'))), 'utf8', errors='replace')) if r['WFO'] in SET['offices'] and r['EVENT_TYPE'] in KINDS and r['BEGIN_LAT']]
    with cf.ThreadPoolExecutor(3) as ex: return {'of': max(new.values()), 'rows': [r for a in ex.map(one, new.items()) for r in a]}
def when(r, k): return D.datetime.strptime(r[k].title(), '%d-%b-%y %H:%M:%S').replace(tzinfo=D.timezone(D.timedelta(hours=int(re.search(r'-?\d+$', r['CZ_TIMEZONE'])[0]))))
def clean(t): return re.sub(r'\s+', ' ', t.replace('|', ' ')).strip()
# ---- the claims
def claims(first):
    k, out = D.date.fromisoformat(first), []
    for c in SET['counties']: out += json.loads(get('https://www.fema.gov/api/open/v3/NfipClaims?' + urllib.parse.urlencode({'$filter': f"countyCode eq '{c}' and dateOfLoss ge '{k}T00:00:00.000Z' and dateOfLoss lt '{k + DAYS * day}T00:00:00.000Z'", '$select': ','.join(('dateOfLoss', 'reportedZipCode', 'latitude', 'longitude', 'asOfDate') + PAID), '$top': '5000'})))['NfipClaims']
    return out
if __name__ == '__main__':
    os.makedirs(TO, exist_ok=True); [os.remove(f) for f in glob.glob(f'{TO}/*.*')]; g = json.load(open(f'{OUT}/flood/meta.json'))['grid']; lon, lat = np.meshgrid(g['w'] + np.arange(g['nx']) * g['d'], g['n'] - np.arange(g['ny']) * g['d'])
    L = storms(kept('gauge', gauge)); EV = kept('events', events); out = []; asof = None
    for first, inches in L:
        k = D.date.fromisoformat(first); R = [rain(k + (i + 1) * day) for i in range(DAYS)]; t, crs = R[0][1:]; A = [r[0] for r in R]; at = cells(lon, lat, t, crs); d = np.stack([map_coordinates(filled(a), at, order=1, mode='nearest') for a in A], 1)
        total = sum(A); J, I = np.indices(total.shape); X, Y = transform(crs, 'EPSG:4326', (t[2] + t[0] * (I + .5)).ravel(), (t[5] + t[4] * (J + .5)).ravel()); X, Y = np.array(X), np.array(Y); on = (X > W) & (X < E) & (Y > S) & (Y < N); top = np.nanargmax(np.where(on, total.ravel(), np.nan))
        a = D.datetime(k.year, k.month, k.day, 12, tzinfo=UTC); b = a + DAYS * day; ms = lambda q: int(q.timestamp() * 1000)
        rows = sorted((r for r in EV['rows'] if a <= when(r, 'BEGIN_DATE_TIME') < b and W <= float(r['BEGIN_LON']) <= E and S <= float(r['BEGIN_LAT']) <= N), key=lambda r: when(r, 'BEGIN_DATE_TIME')); rep = [dict(t=ms(when(r, 'BEGIN_DATE_TIME')), lat=round(float(r['BEGIN_LAT']), 4), lon=round(float(r['BEGIN_LON']), 4), mud=KINDS[r['EVENT_TYPE']], say=clean(r['EVENT_NARRATIVE'])) for r in rows]
        C = [c for c in kept(f'nfip-{first}', lambda: claims(first)) if c['latitude'] is not None and W - .05 <= c['longitude'] <= E + .05 and S - .05 <= c['latitude'] <= N + .05]; asof = max([asof or ''] + [c['asOfDate'][:10] for c in C]); z = collections.Counter(c['reportedZipCode'] for c in C); pay = [sum(c.get(p) or 0 for p in PAID) for c in C]
        codec.write(f'{TO}/{first}.bin', {'r': rep}, {'d': np.round(d * 254).astype('i2')}); miss = [q for q, n in z.items() if n >= 3 and q not in SET['zips']]
        out.append(dict(id=first, t=ms(a), to=ms(b), **({'name': SET['names'][first]} if first in SET['names'] else {}), gauge=round(inches * 25.4, 1), top=[round(float(total.ravel()[top]) * 25.4, 1), round(float(X[top]), 3), round(float(Y[top]), 3)], floods=sum(not r['mud'] for r in rep), mud=sum(r['mud'] for r in rep), claims=len(C), paid=sum(p > 0 for p in pay), sum=round(sum(pay)), zips=[[q, SET['zips'].get(q, ''), n] for q, n in sorted(z.items(), key=lambda q: (-q[1], q[0])) if n >= 3][:5], **({'more': 1} if sum(n >= 3 for n in z.values()) > 5 else {})))
        print(first, f'{inches:.2f} in at the gauge, {out[-1]["top"][0] / 25.4:.1f} at most, {len(rep)} reports ({out[-1]["mud"]} mud), {len(C)} claims, ${sum(pay):,.0f}', *(['no name for ZIP', *miss] if miss else []), flush=True)
    for s in out: # not out yet: no reports until about three months after, no claims after the day FEMA last counted
        if s['to'] > (D.datetime.strptime(EV['of'], '%Y%m%d').timestamp() - 90 * 86400) * 1000: s['noreports'] = 1
        if D.datetime.fromtimestamp(s['t'] / 1000, UTC).strftime('%Y-%m-%d') > asof: s['noclaims'] = 1
    meta = dict(since=SET['since'], days=DAYS, least=round(SET['least'] * 25.4, 1), gauge=SET['gauge'][1], **({'stands': SET['gauge'][2]} if len(SET['gauge']) > 2 else {}), reports=f"{EV['of'][:4]}-{EV['of'][4:6]}-{EV['of'][6:]}", claims=asof, grid=g, storms=out); h = hashlib.md5(json.dumps(meta).encode()); [h.update(open(f, 'rb').read()) for f in sorted(glob.glob(f'{TO}/*.gz'))]; meta['v'] = h.hexdigest()[:8]
    json.dump(meta, open(f'{TO}/meta.json', 'w'), separators=(',', ':'), ensure_ascii=False); print(len(out), 'storms,', round(sum(os.path.getsize(f) for f in glob.glob(f'{TO}/*')) / 1024), 'KB,', meta['v'])
