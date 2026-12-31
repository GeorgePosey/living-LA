"""The National Structure Inventory of the US Army Corps of Engineers, the list of buildings FEMA's Hazus starts from: what each is
used for, its size and floors, what it stands on, and how old its neighborhood is. Los Angeles County's Assessor knows more, the counties around publish less.
  nsi.py <G> <OUT>    writes <G>/quakes/nsi/<cell>.npz for each twentieth of a degree with 20 or more buildings (stock.py first);
                      goes on where it stopped"""
import json, os, ssl, sys, time, urllib.request
from concurrent.futures import ThreadPoolExecutor
import certifi, numpy as np
from geo import inv
G = sys.argv[1]; TO = f'{G}/quakes/nsi'; os.makedirs(TO, exist_ok=True); CTX = ssl.create_default_context(cafile=certifi.where()); D = .05; t0 = time.time()
d = np.load(f'{G}/quakes/stock.npz'); lon, lat = inv(d['x'].astype('f8'), d['n'].astype('f8')); i, j = np.floor(lon / D).astype(int), np.floor(lat / D).astype(int); C, c = np.unique(np.stack((i, j), 1), axis=0, return_counts=True); C = [tuple(k) for k, v in zip(C.tolist(), c) if v >= 20]; print(len(C), 'squares', flush=True)
def one(k):
    f = f'{TO}/{k[0]}_{k[1]}.npz'
    if os.path.exists(f): return 0
    w, s, e, n = k[0] * D, k[1] * D, (k[0] + 1) * D, (k[1] + 1) * D; u = 'https://nsi.sec.usace.army.mil/nsiapi/structures?fmt=fc&bbox=' + ','.join(f'{a:.4f},{b:.4f}' for a, b in ((w, s), (w, n), (e, n), (e, s), (w, s)))
    for q in range(4):
        try: r = json.load(urllib.request.urlopen(urllib.request.Request(u, headers={'user-agent': 'open-data-client/1.0'}), timeout=180, context=CTX)); break
        except Exception as x:
            if q == 3: print(k, repr(x)[:120], flush=True); return 0
            time.sleep(5 * (q + 1))
    P = [t['properties'] for t in r.get('features') or []]
    np.savez_compressed(f, x=np.array([p['x'] for p in P], 'f8'), y=np.array([p['y'] for p in P], 'f8'), kind=np.array([(p.get('bldgtype') or '')[:1] for p in P], 'U1'), occ=np.array([(p.get('occtype') or '')[:12] for p in P], 'U12'), year=np.array([p.get('med_yr_blt') or 0 for p in P], 'i2'), sqft=np.array([p.get('sqft') or 0 for p in P], 'f4'), floors=np.array([p.get('num_story') or 0 for p in P], 'f4'), base=np.array([(p.get('found_type') or '')[:1] for p in P], 'U1')); return len(P)
with ThreadPoolExecutor(3) as ex:
    n = 0
    for q, k in enumerate(ex.map(one, C)):
        n += k
        if q % 20 == 19: print(f'{q + 1} of {len(C)}, {n:,} buildings, {time.time() - t0:.0f} s', flush=True)
print('done', n)
