"""What the Los Angeles County Assessor says of each parcel's buildings: use, year built, units, floor area and kind of
construction, with the parcel's outline. For the earthquake what-if (stock.py).
  parcels.py <G>     writes <G>/quakes/parcels/<n>.npz, 20,000 parcels each; goes on where it stopped
Owners' names are not in this service; the addresses that are, are not asked for."""
import json, os, ssl, sys, time, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
import certifi, numpy as np
U = 'https://public.gis.lacounty.gov/public/rest/services/LACounty_Cache/LACounty_Parcel/MapServer/0/query?'; TO = sys.argv[1] + '/quakes/parcels'; STEP, PER = 1000, 20
F = 'AIN,UseCode,DesignType1,YearBuilt1,Units1,SQFTmain1,QualityClass1,YearBuilt2,Units2,SQFTmain2,QualityClass2,YearBuilt3,Units3,SQFTmain3,QualityClass3'.split(',')
CTX = ssl.create_default_context(cafile=certifi.where()); os.makedirs(TO, exist_ok=True)
def get(**k):
    for n in range(6):
        try:
            d = json.load(urllib.request.urlopen(urllib.request.Request(U + urllib.parse.urlencode(dict(k, f='json')), headers={'user-agent': 'open-data-client/1.0'}), timeout=120, context=CTX))
            if 'error' in d: raise OSError(str(d['error'])[:200])
            return d
        except Exception:
            if n == 5: raise
            time.sleep(4 * (n + 1))
def chunk(c):
    f = f'{TO}/{c}.npz'
    if os.path.exists(f): return 0
    A, P, O, R = [], [], [0], [0]
    for k in range(PER):
        a = 1 + (c * PER + k) * STEP; d = get(where=f'OBJECTID>={a} AND OBJECTID<{a + STEP}', outFields=','.join(F), returnGeometry='true', outSR='4326', geometryPrecision='6', maxAllowableOffset='0.00001')
        for t in d['features']:
            A.append([str(t['attributes'][q] or '').strip() for q in F])
            for r in (t.get('geometry') or {}).get('rings', []): P.append(np.array(r, 'f8')); O.append(O[-1] + len(r))
            R.append(len(O) - 1)
    np.savez_compressed(f + '.part.npz', a=np.array(A, 'S12'), p=np.concatenate(P) if P else np.zeros((0, 2)), o=np.array(O, 'i4'), r=np.array(R, 'i4'), f=F); os.rename(f + '.part.npz', f); return len(A)
n = get(where='1=1', returnCountOnly='true')['count']; N = -(-n // (STEP * PER)); t0 = time.time(); got = 0
with ThreadPoolExecutor(4) as ex:
    for i, k in enumerate(ex.map(chunk, range(N))):
        got += k
        if i % 10 == 9: print(f'{i + 1} of {N}, {got:,} parcels, {time.time() - t0:.0f} s', flush=True)
print('done', got, n)
