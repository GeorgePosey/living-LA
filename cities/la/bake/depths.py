"""How deep a flood would stand on each lot: UC Irvine's study of the Los Angeles metropolitan region, for the flood pages (tools/bake/flood.py).
  depths.py <G>     reads <G>/flood/primo_flooddepth_table.csv and parceldatatable.csv, and the outlines of the lots in <G>/quakes/parcels (parcels.py),
                    writes <G>/flood/lots.npz: h (metres, a flood to a column, the smaller first; NaN where the study has none), people,
                    and the outline of each lot as rings, metres east and north: p points, o where each ring starts, r where each lot does
The files: Schubert, Mach and Sanders 2024, doi.org/10.5061/dryad.kd51c5bcz, also at zenodo.org/records/12684707. The depths with street drains are used
(h_20_drain, h_100_drain): the mean over a lot, in metres, of the highest of three floods worked out one by one, from rain, from rivers and from the sea.
A lot number that comes up more than once gets the deepest of its depths and all of its people. The file does not say the unit; in metres it adds up to the people and the value the authors print for more than 30 cm."""
import glob, sys, duckdb, numpy as np
from geo import fwd
G = sys.argv[1]; c = duckdb.connect(); c.execute("set memory_limit='3GB'"); csv = lambda n, t='': f"read_csv('{G}/flood/{n}.csv',nullstr='NaN'{t})"
T = c.execute(f"select replace(d.apn,'-','') a, max(h_20_drain) s, max(h_100_drain) l, sum(coalesce(popda,0)) p, count(*) n from {csv('primo_flooddepth_table')} d join {csv('parceldatatable', chr(44) + 'types={' + chr(39) + 'apn' + chr(39) + ':' + chr(39) + 'VARCHAR' + chr(39) + '}')} q using(id) where d.apn<>'--' group by 1 order by 1").fetchnumpy()
A = T['a'].astype('U12'); H = np.ma.filled(np.ma.stack((T['s'], T['l']), 1).astype('f4'), np.nan); people = np.ma.filled(T['p'], 0).astype('f4'); got = np.zeros(len(A), bool)
P, O, R, K, end = [], [], [0], [], 0
for f in sorted(glob.glob(f'{G}/quakes/parcels/[0-9]*.npz'), key=lambda f: int(f.split('/')[-1][:-4])):
    d = np.load(f); a = np.char.decode(d['a'][:, 0]); k = np.minimum(np.searchsorted(A, a), len(A) - 1); p, o, r = d['p'], d['o'], d['r']
    for i in np.flatnonzero((A[k] == a) & (np.diff(r) > 0)):
        if got[k[i]]: continue
        got[k[i]] = True; K.append(k[i]); s = o[r[i]:r[i + 1] + 1]; P.append(p[s[0]:s[-1]]); O.append(s[:-1] - s[0] + end); end += s[-1] - s[0]; R.append(R[-1] + len(s) - 1)
P = np.concatenate(P); x, n = fwd(P[:, 0], P[:, 1]); K = np.array(K)
np.savez(f'{G}/flood/lots.npz', h=H[K], people=people[K], p=np.column_stack((x, n)).astype('f4'), o=np.append(np.concatenate(O), end).astype('i4'), r=np.array(R, 'i4'))
print(f"{len(A):,} lots in the study, {len(K):,} still on the county's list; {people.sum():,.0f} people, {people[K].sum():,.0f} on those; over 30 cm: " + ', '.join(f"{int((H[K][:, j] > .3).sum()):,} lots, {people[K][H[K][:, j] > .3].sum():,.0f} people" for j in (0, 1)))
