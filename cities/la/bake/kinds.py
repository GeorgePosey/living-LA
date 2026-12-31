"""Which of the building types of FEMA's Hazus each building is, from what the records say (stock.py, nsi.py).
  kinds.py <G>     writes <G>/quakes/types.npz: names; of (type of every building on the map, in the order of the tiles, 0 where
                   no record says); one (the largest on its property, which stands for it in the counts); and x, n, extra: the
                   buildings of the counties around, which are counted but not told apart one by one, and made, their years
Year decides the code it was built to, as Hazus has it for California: after 1975 high, 1941 to 1975 moderate, before that none
(for wood houses moderate). Brick from before 1934: in the City of Los Angeles nearly all that carries its own weight and still stands
was strengthened under its ordinance (6,133, with 4 left to do: state Seismic Safety Commission, 2006), and FEMA says to count such
brick as Special Low-Code masonry (LS). Elsewhere it is brick with some strengthening (LC), which state law has asked for since 1986.
lacity.json: the outline of the City, place 0644000 of the Census (TIGERweb).
Wood apartments over parking that the City of Los Angeles lists (weak.py) are told apart (SOFT): one not yet strengthened counts as
built to no code, one that is as an ordinary apartment building of its age."""
import glob, json, sys, numpy as np, shapely
from geo import fwd, inv
G = sys.argv[1]; J = np.char.add
def types(kind, year, floors, big, home, trade, mobile):
    """kind A steel, B concrete, C masonry, D wood, S all metal; big: a wood building of 5 homes, or over 465 m2 and no house"""
    t = np.full(len(kind), '', 'U9'); era = np.where(year > 1975, '.HC', np.where(year >= 1941, '.MC', '.PC')); k = year > 0; size = np.where(floors <= 3, '.L', np.where(floors <= 7, '.M', '.H')); two = np.where(floors <= 3, '.L', '.M')
    def put(m, v): m = m & k; t[m] = v[m]
    put(kind == 'D', J('W1', np.where(era == '.PC', '.MC', era))); put((kind == 'D') & big, J('W2', era)); put(kind == 'C', J(J('RM1', two), era)); put((kind == 'C') & (year >= 1950) & trade & (floors <= 3), J('PC1', era)); put((kind == 'C') & (year < 1934), J(J('URM', two), np.full(len(t), '.LC')))
    put(kind == 'B', J(J('C2', size), era)); put(kind == 'A', J(J('S1', size), era)); put(kind == 'S', J('S3', era)); put(mobile, J('MH', era)); return t
d = np.load(f'{G}/quakes/stock.npz'); use = np.char.ljust(d['use'].astype('U4'), 4, '0'); u1, u2 = use.astype('U1'), use.astype('U2'); floors = np.maximum(1, np.round(d['high'] / 3.4))
t = types(d['kind'].astype('U1'), d['year'], floors, (u2 != '01') & ((d['units'] >= 5) | (d['floor'] > 465)), u1 == '0', np.isin(u1, ['1', '2', '3']) & (d['foot'] > 900), u2 == '09')
# old brick in the City of Los Angeles
city = shapely.build_area(shapely.multilinestrings([shapely.linearrings(r) for r in json.load(open(f'{G}/quakes/lacity.json'))['features'][0]['geometry']['rings']])); shapely.prepare(city)
q = np.flatnonzero(np.char.startswith(t, 'URM')); q = q[shapely.contains_xy(city, *inv(d['x'][q].astype('f8'), d['n'][q].astype('f8')))]; t[q] = np.where(np.char.startswith(t[q], 'URM.L'), 'RM1.L.LS', 'RM1.M.LS'); print(f'old brick: {len(q):,} in the City of Los Angeles, {np.char.startswith(t, "URM").sum():,} elsewhere')
# the listed ones: the largest buildings of the parcel, one for each time it is listed; or by place, where the City gives no parcel
w = np.load(f'{G}/quakes/weak.npz'); s = w['list'] == b'S'; apn, done, lat = w['apn'][s], w['done'][s], w['lat'][s]; wx, wn = fwd(w['lon'][s], lat)
FL = sorted(glob.glob(f'{G}/quakes/parcels/[0-9]*.npz'), key=lambda f: int(f.split('/')[-1][:-4])); lots = {a: i for i, a in enumerate(np.concatenate([np.load(f)['a'][:, 0] for f in FL]).tolist())}
by = np.argsort(d['lot'], kind='stable'); L = d['lot'][by]; soft = np.zeros(len(t), 'i1'); foot = d['foot']; size = foot * np.maximum(d['high'], 3); lost = 0
from scipy.spatial import cKDTree
near = cKDTree(np.column_stack((d['x'], d['n'])))
for i in np.argsort(done == 0): # those not finished last, so that one of each on a parcel leaves the later word with the later building
    if not lat[i]: lost += 1; continue
    k = lots.get(apn[i], -1); q = by[np.searchsorted(L, k):np.searchsorted(L, k, 'right')] if k >= 0 else np.zeros(0, int); q = q[(soft[q] == 0) & (foot[q] > 80)]
    if not len(q): q = np.array(near.query_ball_point((wx[i], wn[i]), 45), int); q = q[(soft[q] == 0) & (foot[q] > 80)] if len(q) else q
    if not len(q): lost += 1; continue
    soft[q[np.argmax(size[q])]] = 2 if done[i] else 1
t = np.where(soft == 1, 'W2.SOFT.PC', np.where(soft == 2, 'W2.SOFT.MC', t)); print(f'soft-story: {(soft == 2).sum():,} strengthened, {(soft == 1).sum():,} not yet, {lost} without a place')
X, Y, O, Z = [], [], [], []
for f in glob.glob(f'{G}/quakes/nsi/*.npz'):
    z = np.load(f); 
    if not len(z['x']): continue
    o, s = z['occ'], z['sqft'] * .0929; res = np.char.startswith(o, 'RES'); one = np.char.startswith(o, 'RES1'); many = np.isin(o.astype('U5'), ['RES3C', 'RES3D', 'RES3E', 'RES3F'])
    X.append(z['x']); Y.append(z['y']); Z.append(z['year']); O.append(types(np.array([{'W': 'D', 'M': 'C', 'C': 'B', 'S': 'A', 'H': 'D'}.get(q, '-') for q in z['kind']]), z['year'], z['floors'], ~one & (many | (s > 465)), res, ~res & (s > 900), (z['kind'] == 'H') | np.char.startswith(o, 'RES2')))
x, n = fwd(np.concatenate(X), np.concatenate(Y)); e = np.concatenate(O)
# only where the county's parcels do not reach: farther than 150 m from any building that has one
have = d['lot'] >= 0; far = cKDTree(np.column_stack((d['x'][have], d['n'][have]))).query(np.column_stack((x, n)), distance_upper_bound=150, workers=4)[0] == np.inf; x, n, e, made = x[far], n[far], e[far], np.concatenate(Z)[far]
names = np.array(['', *sorted((set(t.tolist()) | set(e.tolist())) - {''})]); ix = {q: i for i, q in enumerate(names)}
of = np.vectorize(ix.get, otypes=['u1'])(t); ex = np.vectorize(ix.get, otypes=['u1'])(e)
np.savez_compressed(f'{G}/quakes/types.npz', names=names, of=of, one=(d['main'] & (d['foot'] > 30)) | (soft > 0), x=x, n=n, extra=ex, made=made)
print(f'{len(names) - 1} types; {(of > 0).mean():.0%} of the buildings on the map have one; {(d["main"] & (of > 0)).sum():,} properties and {len(x):,} buildings in the counties around ({(ex > 0).mean():.0%} with a type)')
