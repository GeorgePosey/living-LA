"""The City of Los Angeles' own lists of buildings that must be strengthened: wood apartments over parking ("soft-story") and older
concrete buildings. For the earthquake what-if (kinds.py). The lists place a building by its address only; each also gives the permit for
the work, and the City's permits say which parcel that is. So no address is asked for, and none is kept.
  weak.py <G>     writes <G>/quakes/weak.npz: list (S soft-story, C concrete), done (year the work was approved, 0 not yet), apn, lon, lat"""
import json, ssl, sys, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
import certifi, numpy as np
CTX = ssl.create_default_context(cafile=certifi.where())
def get(d, **q): return json.load(urllib.request.urlopen(urllib.request.Request(f'https://data.lacity.org/resource/{d}.json?' + urllib.parse.urlencode({'$' + k: v for k, v in q.items()}), headers={'user-agent': 'open-data-client/1.0'}), timeout=60, context=CTX))
soft = get('dqq4-799r', select='permit,cofc_issued,permit_finaled', limit=50000); conc = get('ke3z-xgni', select='phase_3_permit,phase_2_permit,work_completion', limit=50000)
L = [('S', r.get('permit', ''), r.get('cofc_issued') or r.get('permit_finaled') or '') for r in soft] + [('C', r.get('phase_3_permit') or r.get('phase_2_permit') or '', r.get('work_completion') or '') for r in conc]
P = sorted({p for _, p, _ in L if p}); jobs = [(d, P[i:i + 150]) for d in ('n3xg-rixm', 'gwh9-jnip', 'b6ii-mhed') for i in range(0, len(P), 150)]
ask = lambda j: get(j[0], select='permit_nbr,apn,lat,lon', where='permit_nbr in(' + ','.join(f"'{p}'" for p in j[1]) + ')', limit=5000)
with ThreadPoolExecutor(6) as ex: at = {r['permit_nbr']: r for g in ex.map(ask, jobs) for r in g}
R = [(k, int(d[:4]) if d else 0, at.get(p, {}).get('apn', ''), float(at.get(p, {}).get('lon', 0) or 0), float(at.get(p, {}).get('lat', 0) or 0)) for k, p, d in L]
np.savez_compressed(f'{sys.argv[1]}/quakes/weak.npz', list=np.array([r[0] for r in R], 'S1'), done=np.array([r[1] for r in R], 'i2'), apn=np.array([r[2] for r in R], 'S12'), lon=np.array([r[3] for r in R]), lat=np.array([r[4] for r in R]))
for k, n in (('S', 'soft-story'), ('C', 'concrete')): q = [r for r in R if r[0] == k]; print(f"{n}: {len(q):,} listed, {sum(r[1] > 0 for r in q):,} finished, {sum(bool(r[2]) for r in q):,} placed")
