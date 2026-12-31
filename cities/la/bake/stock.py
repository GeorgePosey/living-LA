"""What each building on the map is made of and how old, as far as public records say: the ground for the earthquake what-if.
  stock.py <G> <OUT>     reads <G>/quakes/parcels (parcels.py) and the tiles of <OUT>, writes <G>/quakes/stock.npz:
                         for every building, in the order of the tiles and of their `info`: x, n (metres), high, foot (m2),
                         year (0 unknown), units (homes on its parcel), kind (the letter of the Assessor's construction class,
                         D wood, C masonry, B concrete, A steel frame, S all metal, blank unknown), use (Assessor's use code),
                         floor (the Assessor's floor area for the parcel, m2), lot (which parcel, -1 none), main (the largest on its lot)
A parcel's records are for up to three buildings, and do not say which is which: the largest building gets the largest record,
the next the next, and what is left the first one's. Condominiums are many records on one outline: their homes are added up."""
import concurrent.futures as cf, glob, json, sys, time
import numpy as np, shapely
import codec
from geo import inv
G, OUT = sys.argv[1], sys.argv[2]; t0 = time.time(); say = lambda *a: print(f'{time.time() - t0:5.0f} s ', *a, flush=True)
T = json.load(open(f'{OUT}/meta.json'))['tiles']['b']
def one(t):
    h, s = codec.read(f'{OUT}/b/{t[0]}_{t[1]}.bin.gz'); i = s.get('info')
    if i is None or not len(i): return None
    i = i.astype('f4'); return np.column_stack(((i[:, 0] + i[:, 2]) / 8 + t[0] * 1000 + 500, (i[:, 1] + i[:, 3]) / 8 + t[1] * 1000 + 500, (i[:, 5] - i[:, 4]) / 4, (i[:, 2] - i[:, 0]) * (i[:, 3] - i[:, 1]) / 16))
with cf.ThreadPoolExecutor(8) as ex: L = list(ex.map(one, T))
cnt = np.array([0 if a is None else len(a) for a in L]); B = np.concatenate([a for a in L if a is not None]); n = len(B); say(f'{n:,} buildings'); lon, lat = inv(B[:, 0].astype('f8'), B[:, 1].astype('f8'))
tree = shapely.STRtree(shapely.points(lon, lat)); say('tree')
lot = np.full(n, -1, 'i4'); FL = sorted(glob.glob(f'{G}/quakes/parcels/[0-9]*.npz'), key=lambda f: int(f.split('/')[-1][:-4])); base = 0; rec = []
num = lambda a: np.array([int(float(v)) if v.strip() else 0 for v in a.astype('U12')], 'i8')
for f in FL:
    d = np.load(f); a, p, o, r = d['a'], d['p'], d['o'], d['r']; k = np.diff(o); ok = k >= 4
    ring = shapely.linearrings(p, indices=np.repeat(np.arange(len(k)), k)) if ok.all() else shapely.linearrings(p[np.repeat(ok, k)], indices=np.repeat(np.arange(ok.sum()), k[ok]))
    own = np.repeat(np.arange(len(a)), np.diff(r))[ok] if len(k) else np.zeros(0, int); area = np.abs(shapely.area(shapely.polygons(ring)))
    q, b = tree.query(shapely.polygons(ring), predicate='contains'); rec.append((a, own, q, b, area))
say('parcels matched')
A = np.concatenate([r[0] for r in rec]); off = np.cumsum([0] + [len(r[0]) for r in rec]); P = np.concatenate([r[1][r[2]] + off[i] for i, r in enumerate(rec)]); BB = np.concatenate([r[3] for r in rec]); AR = np.concatenate([r[4][r[2]] for r in rec])
C = {c: j for j, c in enumerate('AIN UseCode DesignType1 YearBuilt1 Units1 SQFTmain1 QualityClass1 YearBuilt2 Units2 SQFTmain2 QualityClass2 YearBuilt3 Units3 SQFTmain3 QualityClass3'.split())}
Y, U, Q = (np.stack([num(A[:, C[f'{w}{j}']]) for j in (1, 2, 3)], 1) for w in ('YearBuilt', 'Units', 'SQFTmain')); K = np.stack([A[:, C[f'QualityClass{j}']].astype('S1') for j in (1, 2, 3)], 1); use = A[:, C['UseCode']]
say(f'{len(A):,} parcels, {(Y[:, 0] > 0).sum():,} with a year')
# the smallest parcel a building lies in is its own; the homes of all the records on that same outline are added
s = np.lexsort((-(Y[P, 0] > 0).astype(int), np.round(AR * 1e12), BB)); BB, P, AR = BB[s], P[s], AR[s]; first = np.r_[True, BB[1:] != BB[:-1]]; lot[BB[first]] = P[first]
lead = np.maximum.accumulate(np.where(first, np.arange(len(BB)), 0)); same = np.abs(AR - AR[lead]) <= AR[lead] * 1e-3; homes = np.bincount(BB[same], np.where(U[P[same], :].sum(1) > 0, U[P[same], :].sum(1), 0), n).astype('i4'); floor = np.bincount(BB[same], Q[P[same], :].sum(1) * .0929, n); many = np.bincount(BB[same], None, n)
year, kind, us = np.zeros(n, 'i2'), np.zeros(n, 'S1'), np.zeros(n, 'S4'); i = np.flatnonzero(lot >= 0); us[i] = use[lot[i]]
# largest building, largest record
o = i[np.lexsort((-B[i, 3] * np.maximum(B[i, 2], 3), lot[i]))]; st = np.r_[True, lot[o][1:] != lot[o][:-1]]; rank = np.arange(len(o)) - np.maximum.accumulate(np.where(st, np.arange(len(o)), 0))
big = np.argsort(-np.where(Y > 0, Q, -1), 1, kind='stable'); have = (Y > 0).sum(1); j = np.where(rank < have[lot[o]], big[lot[o], np.minimum(rank, 2)], big[lot[o], 0]); year[o] = np.clip(Y[lot[o], j], 0, 2100); kind[o] = K[lot[o], j]; main = np.zeros(n, bool); main[o[st]] = True
np.savez_compressed(f'{G}/quakes/stock.npz', x=B[:, 0], n=B[:, 1], high=B[:, 2], foot=B[:, 3], year=year, units=np.clip(homes, 0, 32000).astype('i2'), kind=kind, use=us, floor=floor.astype('f4'), lot=lot, main=main, many=np.clip(many, 0, 32000).astype('i2'), tiles=np.array([t[:2] for t in T]), cnt=cnt)
say(f'{(lot >= 0).mean():.1%} on a parcel, {(year > 0).mean():.1%} with a year, {main.sum():,} main ones'); print({k.decode() or '-': int((kind == k).sum()) for k in np.unique(kind)})
