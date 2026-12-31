"""Which building types of FEMA's Hazus each building may be, the way FEMA sorts California's (Inventory manual 6.1, 5.5 and
appendices A and C; the code study it rests on, "Building Codes Save", 2020, appendix F). The same rules for every county.
  kinds.py <G>     writes <G>/quakes/types.npz: names (a class of buildings, in plain words), mix (its types and their shares, JSON);
                   of (class of every building on the map, in the order of the tiles, 0 where nothing says); one (the largest on its
                   property, which stands for it in the counts); and x, n, extra, made: the buildings of the counties around, from the
                   national inventory, which are counted there, and the years they were built
Needs stock.py, nsi.py and design.py. In Los Angeles County use, material, year and size come from the Assessor, as in FEMA's own
inventory; what is missing there, and all of it in the counties around, from the National Structure Inventory, whose year is that of
the middle home of the neighborhood. Material known: the shares of the types within wood, steel, concrete or masonry for that
use, height and age. Not known: the shares over all of them.
What FEMA's basic method leaves out is left out here too: brick strengthened under a city's ordinance and soft-story buildings have no
rating of their own."""
import glob, json, sys, numpy as np
from scipy.spatial import cKDTree
import design, hazus
from geo import fwd, inv
WITHIN, ALL = hazus.T['within'], hazus.T['mix']; GROUP = lambda t: 'M' if t[:2] in ('RM', 'UR') else 'H' if t == 'MH' else 'C' if t[0] in 'CP' else t[0]
USE = {**{f'0{i}': o for i, o in enumerate(('', 'RES1', 'RES3A', 'RES3B', 'RES3B', 'RES3C', 'RES1', 'RES2', 'RES5', 'RES2'))}, '10': 'COM1', '11': 'COM1', '12': 'COM1', '13': 'COM1', '14': 'COM1', '15': 'COM1', '16': 'COM1', '17': 'COM4', '18': 'RES4', '19': 'COM7',
       '21': 'COM8', '22': 'COM2', '23': 'COM5', '24': 'COM3', '25': 'COM3', '26': 'COM3', '27': 'COM10', '28': 'COM3', '29': 'COM1', '30': 'IND2', '31': 'IND2', '32': 'IND1', '33': 'COM2', '34': 'IND3', '35': 'COM4', '36': 'COM2', '37': 'IND4', '38': 'COM10', '39': 'COM2',
       **{f'{i}': 'AGR1' for i in range(40, 60)}, **{f'{i}': 'COM8' for i in range(60, 70)}, '61': 'COM9', '71': 'REL1', '72': 'EDU1', '73': 'EDU2', '74': 'COM6', '75': 'RES6', '76': 'COM8', '77': 'COM3'}  # the Assessor's use codes; public land and utilities are not in it
CODES = ['PC', 'LC', 'MC', 'HC', 'VC', 'SC']  # none, low, moderate, high, very high, severe
# near a fault the code of 1997 asked for more: within 15 km of the fastest faults and 10 km of others that reach the ground (its tables 16-S and 16-T)
FAST = ('San Andreas', 'San Jacinto', 'Cucamonga'); BLIND = ('Puente Hills', 'Compton', 'Elysian Park', 'Northridge', 'San Joaquin Hills', 'Channel Islands', 'Pitas Point', 'Ventura-Pitas', 'Anaheim', 'Peralta', 'Fontana', 'Thirty Mile', 'Oceanside', 'Santa Cruz', 'San Diego Trough', 'San Pedro Basin', 'Mission Hills', 'Sisar', 'Oak Ridge (Offshore)', 'North Channel')
def near(x, n):
    """How much more the code of 1997 asked for close to a fault, for low and for taller buildings."""
    P = {0: [], 1: []}
    for f in glob.glob(f'{G}/quakes/faults/*.json'):
        e = json.load(open(f)); name = e['title'].split(' - ', 1)[-1].replace('S. San Andreas', 'San Andreas')
        if name.startswith(BLIND): continue
        for q in e['r']['features']:
            for poly in q['geometry']['coordinates']:
                for r in poly: r = np.array(r)[:-1]; r = r[:len(r) // 2]; a = np.column_stack(fwd(r[:, 0], r[:, 1])); P[name.startswith(FAST)] += [np.linspace(p, q, max(2, int(np.hypot(*(q - p)) / 200))) for p, q in zip(a, a[1:])]
    a, b = (cKDTree(np.concatenate(P[k])).query(np.column_stack((x, n)), workers=4)[0] / 1000 for k in (1, 0))
    return np.maximum(np.interp(a, [2, 5, 10], [1.5, 1.2, 1]), np.interp(b, [2, 5], [1.3, 1])), np.maximum(np.interp(a, [2, 5, 10, 15], [2, 1.6, 1.2, 1]), np.interp(b, [2, 5, 10], [1.6, 1.2, 1]))
def level(year, use, size, tall, lon, lat):
    """The code each was built to, as a number in CODES. year; use; size in square feet; tall: 4 floors or more."""
    v = design.soil(G)(lon, lat); g = np.digitize(v, [180, 360, 760, 1500])  # soft to rock, E to A
    c = np.where(year < 1941, 0, np.where(year < 1976, 2, 3)); house = np.isin(use, ['RES1', 'RES3A'])
    c = np.where((year >= 1997) & (year < 2000), np.where(house, np.where(size <= 2000, 2, 3), np.array([4, 3, 3, 2, 2])[g]), c)
    na, nv = near(*fwd(lon, lat)); ca, cv = np.array([.36, .44, .40, .40, .32])[g] * na, np.array([.96, .64, .56, .40, .32])[g] * nv; low, high = 2 + np.digitize(ca, [.33, .5, .75], right=True), 2 + np.digitize(cv, [.45, .65, .8], right=True)
    c = np.where((year >= 2000) & (year < 2009), np.where(house & (size <= 1500), 2, np.where(tall & ~house, high, low)), c)
    fa = lambda s: np.choose(g, [np.interp(s, [.25, .5, .75, 1], q) for q in ([2.5, 1.7, 1.2, .9], [1.6, 1.4, 1.2, 1.1], [1.2, 1.2, 1.1, 1], [1, 1, 1, 1], [.8, .8, .8, .8])]); fa_ = lambda s: np.where((g == 1) & (s > 1), np.interp(s, [1, 1.25], [1.1, 1]), fa(s))
    fv = lambda s: np.choose(g, [np.interp(s, [.1, .2, .3, .4, .5], q) for q in ([3.5, 3.2, 2.8, 2.4, 2.4], [2.4, 2, 1.8, 1.6, 1.5], [1.7, 1.6, 1.5, 1.4, 1.3], [1] * 5, [.8] * 5)])
    for a, b, e in ((2009, 2015, 'asce7-05'), (2012, 2021, 'asce7-10'), (2021, 9999, 'nehrp-2020')):
        s, l = design.at(G, e)(lon, lat); 
        if e != 'nehrp-2020': s, l = s * fa_(s) * 2 / 3, l * fv(l) * 2 / 3
        low, high, small = 1 + np.digitize(s, [.45, .9, 1.4, 1.75]), 1 + np.digitize(l, [.2, .4, .8, 1.15]), 1 + np.digitize(s, [.5, 1.17, 1.4, 1.75])
        c = np.where((year >= a) & (year < b), np.where(house & (size <= 1500), small, np.where(tall & ~house, high, low)), c)
    return c
def shares(mat, use, h, age, code, special):
    """The types and their shares: mat the material (W, S, C, M, or '' unknown, 3 a metal building), use, h height L M H, age 0 1 2."""
    u = use[:4] if use.startswith('RES3') else use; k = f'{h}.{age}'
    if u == 'RES2': q = {'MH': 1}
    elif mat == '3': q = {'S3': 1}
    else:
        o = next(a for a in (u, 'EDU2' if u == 'EDU1' else 'GOV1' if u == 'GOV2' else 'COM4', 'RES3' if u[:3] == 'RES' else 'COM4', 'RES3') if a in ALL[k] and (not mat or mat in WITHIN[k].get(a, {}))) if mat != 'W' else u
        if not mat: q = ALL[k][o]
        elif mat == 'W': q = {'W1': 1} if u in ('RES1', 'RES3', 'RES4', 'RES5', 'RES6', 'AGR1', 'REL1', 'GOV2', 'EDU1', 'EDU2') else {'W2': 1}
        else: q = WITHIN[k][o][mat]
    out = {}
    for g in 'WSCMH': # brick that carries its own weight, and frames filled with it, were not allowed once there was a code
        p = {t: w for t, w in q.items() if GROUP(t) == g}; tot = sum(p.values())
        if not tot: continue
        if code: p = {t: w for t, w in p.items() if t[:2] not in ('UR', 'S5', 'C3')} or {{'S': 'S1', 'C': 'C2', 'M': 'RM1' if h != 'H' else 'RM2'}[g] + h: 1}
        s = sum(p.values())
        for t, w in p.items(): out[f"{t}.{'MC' if t == 'W1' and not code else {'LC': 'LS', 'MC': 'MS', 'HC': 'HS'}.get(CODES[code], CODES[code]) if special else CODES[code]}"] = w / s * tot
    tot = sum(out.values()); return tuple(sorted((t, round(w / tot, 3)) for t, w in out.items()))
def called(mat, use, year):
    """In plain words: what it is and its age. Before and after 1941 only where that makes a difference."""
    if use == 'RES2': return 'Mobile homes'
    home = use[:3] == 'RES'; own = use in ('RES1', 'RES3A'); era = ', after 1975' if year > 1975 else ', 1975 and before' if (mat == 'W' or not mat) and (own or home and mat) else ', 1941 to 1975' if year > 1940 else ', before 1941'
    if mat: return {'W': 'Wood houses' if own else 'Wood apartments and hotels' if home else 'Other wood buildings', 'S': 'Steel-frame buildings', '3': 'Metal buildings', 'C': 'Concrete buildings', 'M': 'Brick and block buildings'}[mat] + era
    return ('Houses' if own else 'Apartments and hotels' if home else 'Schools, churches and public buildings' if use[:3] in ('REL', 'EDU', 'GOV') or use == 'COM6' else 'Stores, offices and other workplaces') + era + ', material not on record'
def classes(mat, use, year, size, floors, lon, lat):
    """For each building its class, from 1; 0 where use or year are not known."""
    ok = (use != '') & (year > 1800); h = np.where(floors > 7, 'H', np.where(floors > 3, 'M', 'L')); h = np.where(np.isin(use, ['RES1', 'RES2', 'RES3A']), 'L', h); f = np.where(h == 'L', 3, floors)
    mat = np.where((mat == 'W') & (f > np.where(year > 2015, 5, 3)), '', mat); steel = (year < 1976) & (f > 13); mat = np.where(steel, 'S', mat)  # tall ones were not allowed to be of wood; before 1976 only steel went over 13 floors
    mat = np.where(mat == '3', np.where((h == 'L') & np.isin(use, ['IND2', 'IND6', 'COM3', 'AGR1']), '3', 'S'), mat); no = (mat == '') & (h != 'L') & (floors > np.where(year > 2015, 5, 3))
    code = np.zeros(len(use), int); code[ok] = level(year[ok], use[ok], size[ok], h[ok] != 'L', lon[ok], lat[ok]); special = (year > 1975) & np.isin(use, ['COM6', 'GOV2', 'EDU1']); age = np.where(year < 1950, 0, np.where(year <= 1970, 1, 2)); band = np.where(year > 1975, 1976, np.where(year > 1940, 1941, 1900))
    key = np.char.add(np.char.add(np.char.add(np.char.add(mat.astype('U1'), '|'), use), np.char.add('|', h)), np.char.add(np.char.add('|', age.astype('U1')), np.char.add(np.char.add('|', code.astype('U1')), np.char.add(np.char.add('|', special.astype(int).astype('U1')), np.char.add('|', band.astype('U4')))))); key[~ok] = ''
    u, ix = np.unique(key, return_inverse=True); out = np.zeros(len(u), int)
    for i, k in enumerate(u):
        if not k: continue
        m, o, hh, a, c, s, y = k.split('|'); q = (called(m, o, int(y)), shares(m, o, hh, int(a), int(c), s == '1')); out[i] = SEEN.setdefault(q, len(SEEN) + 1)
    return out[ix]
if __name__ == '__main__':
    G = sys.argv[1]; SEEN = {}; d = np.load(f'{G}/quakes/stock.npz'); X, Y = d['x'].astype('f8'), d['n'].astype('f8'); lon, lat = inv(X, Y); lot = d['lot'] >= 0
    Z = [np.load(f) for f in glob.glob(f'{G}/quakes/nsi/*.npz')]; z = {k: np.concatenate([a[k] for a in Z]) for k in ('x', 'y', 'occ', 'year', 'sqft', 'floors')}; zu = z['occ'].astype('U5'); zu = np.where(np.char.startswith(zu, 'RES1'), 'RES1', zu); zx, zn = fwd(z['x'], z['y'])
    far, ix = cKDTree(np.column_stack((zx, zn))).query(np.column_stack((X, Y)), workers=4); by = np.maximum(15, np.sqrt(d['foot']) / 2 + 8); hit = far <= by  # the entry of the inventory that is this building, or beside it
    code = np.char.ljust(d['use'].astype('U4'), 4, '0').astype('U2'); use = np.where(lot, np.vectorize(lambda c: USE.get(c, ''), otypes=['U5'])(code), ''); homes = d['units']; use = np.where((use == 'RES1') & (homes > 1) & (code == '01'), np.where(homes > 4, 'RES3C', np.where(homes > 2, 'RES3B', 'RES3A')), use)
    use = np.where((use == '') & hit, zu[ix], use); year = np.where(lot & (d['year'] > 1800), d['year'], np.where(far < 150, z['year'][ix], 0)); year = np.where(lot | hit, year, 0)
    mat = np.where(lot, np.vectorize({'A': 'S', 'B': 'C', 'C': 'M', 'D': 'W', 'S': '3'}.get, otypes=['U1'])(d['kind'].astype('U1'), ''), ''); size = np.where(lot & (d['floor'] > 0), d['floor'], np.where(hit, z['sqft'][ix] * .0929, d['foot'])) / .0929;
    # floors: as measured from the air. Four to seven count only where a second record says more than three; without one a building is low
    up = np.maximum(1, np.round(d['high'] / 3.4)); told = np.maximum(np.where(lot, d['floor'] / np.maximum(d['foot'], 1), 0), np.where(hit, z['floors'][ix], 0)); floors = np.where((up > 7) | (told > 3), up, np.minimum(up, 3))
    t = classes(mat, use, year, size, floors, lon, lat)
    # the counties around: only where the parcels do not reach, farther than 150 m from any building that has one
    out = cKDTree(np.column_stack((X[lot], Y[lot]))).query(np.column_stack((zx, zn)), distance_upper_bound=150, workers=4)[0] == np.inf; b, jx = cKDTree(np.column_stack((X, Y))).query(np.column_stack((zx[out], zn[out])), workers=4); seen = np.where(b <= np.maximum(15, np.sqrt(d['foot'][jx]) / 2 + 8), up[jx], 0); fl = z['floors'][out]; fl = np.where((seen > 7) | (seen > 3) & (fl > 3), seen, np.minimum(np.maximum(fl, 1), 3))
    e = classes(np.full(out.sum(), '', 'U1'), zu[out], z['year'][out], z['sqft'][out], fl, z['x'][out], z['y'][out])
    names = [''] + [k[0] for k in SEEN]; mix = [[]] + [k[1] for k in SEEN]; one = d['main'] & (d['foot'] > 30)
    np.savez_compressed(f'{G}/quakes/types.npz', names=np.array(names), mix=json.dumps(mix), of=t.astype('i2'), one=one, x=zx[out], n=zn[out], extra=e.astype('i2'), made=z['year'][out])
    print(f'{len(names) - 1} classes of {len({q for m in mix for q, _ in m})} types; {(t > 0).mean():.0%} of the buildings on the map have one ({(t[lot] > 0).mean():.0%} in Los Angeles County, {(t[~lot] > 0).mean():.0%} elsewhere); {(one & (t > 0)).sum():,} properties and {(e > 0).sum():,} buildings in the counties around')
