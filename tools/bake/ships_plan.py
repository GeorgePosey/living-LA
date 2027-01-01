"""Simulated ships from a recorded week: cities/<CITY>/ships.json.

  CITY=la python tools/bake/ships_plan.py .geo/la .geo/la/ships-week.json        (the week comes from tools/bake/ships.ts)

Every large ship that sails here follows a trip that it really made in the recorded week: its own route, at its own speed,
with its bow where its compass said. Two things are not real: when it starts, and how long it stays at its dock. The stays
are cut short and the trips put closer together, so that a few large ships are under way in the harbor at any time. The
plan is a loop of some hours that is played over and over.

What is seen to:
 - A position is that of the ship's GPS antenna, and the record does not say where on the ship that is. It is taken for
   the middle, and moved where the hull would lie in the land, a dock included.
 - No two large ships come closer than a few metres at the dock, or a few more under way. A trip without room is left out.
 - Smaller boats keep the times they had to each other on one day. One that would touch a large ship goes a little earlier
   or later, or stays at its dock, or is left out.
 - Nothing jumps when the loop starts over: a ship is then at the same place, or not on the map."""
import sys, os, json, math, pickle, heapq, numpy as np, duckdb, shapely
from rasterio.features import rasterize
from rasterio.transform import Affine
from scipy import ndimage
sys.path.insert(0, __file__.rsplit('/', 1)[0])
from geo import *
GEO, WEEK = sys.argv[1], sys.argv[2]; OUT = sys.argv[3] if len(sys.argv) > 3 else os.path.join(CITY_DIR, 'ships.json')
LARGE, FAR = 100, 9000                         # metres; seconds of sailing between the dock and where a ship comes into being at sea
STEP, GRID = 20, 300                           # seconds between the moments looked at, and between the times a trip may start
GAP_DOCK, GAP_MOVE, GAP_SEA, GAP_BOAT = 8, 15, 60, 6     # metres to keep free: two at the dock, one under way, out at sea, a boat and a large ship
WIDTH = {'cargo': .15, 'container': .15, 'tanker': .16, 'cruise': .13, 'tug': .36, 'passenger': .30, 'ferry': .30, 'sailing': .29, 'fishing': .30, 'research': .30}   # of the models the page draws, by length
DRAWN = {'tug': 45}                            # the page draws no tug longer than this
def log(*a): print(*a, flush=True)
d = json.load(open(WEEK)); END = d['days'] * 86400; rng = np.random.default_rng(7)

# ---- the record, in metres east and north of the city's centre
class Ship: pass
def dims(s): L = min(s.get('l') or 20, DRAWN.get(s['k'], 420 if s['k'] in WIDTH else 110)); L = max(8, L); return L, L * WIDTH.get(s['k'], .30)
def track(q):
    a = np.array(q, float); x, n = fwd(a[:, 2] / 1e5, a[:, 1] / 1e5); h = a[:, 4].copy(); k = np.where(h >= 0)[0]
    if len(k): h = np.interp(a[:, 0], a[k, 0], np.degrees(np.unwrap(np.radians(h[k]))))
    else: dx, dn = np.gradient(x), np.gradient(n); h = np.degrees(np.unwrap(np.arctan2(dx, dn)))
    return np.column_stack([a[:, 0], x, n, h, a[:, 3], a[:, 5]])              # time, east, north, bow, speed in tenths of a knot, status
ships = []
for s in d['ships']:
    o = Ship(); o.s = s; o.L, o.W = dims(s); o.runs = [track(q) for q in s['r']]; o.large = (s.get('l') or 0) >= LARGE and s['k'] != 'tug'; ships.append(o)
def stops(a, r=90, least=1200):
    """the spells in which a ship stays at one place, as first and last row"""
    out, i, n = [], 0, len(a)
    while i < n:
        j = i
        while j + 1 < n and math.hypot(a[j + 1, 1] - a[i, 1], a[j + 1, 2] - a[i, 2]) < r: j += 1
        if a[j, 0] - a[i, 0] >= least: out.append([i, j]); i = j
        i += 1
    m = []
    for s in out:
        if m and a[s[0], 0] - a[m[-1][1], 0] < 900 and math.hypot(*(a[s[0], 1:3] - a[m[-1][1], 1:3])) < 250: m[-1][1] = s[1]
        else: m.append(s)
    return m
big = [o for o in ships if o.large]
for o in big:                                  # a ship out of hearing for hours between two visits: one of them, the one with the longest stay that has a way in and a way out
    parts = [[o.runs[0]]]
    for q in o.runs[1:]: parts.append([q]) if q[0, 0] - parts[-1][-1][-1, 0] > 7200 else parts[-1].append(q)
    def worth(z): a = np.vstack(z); st = stops(a); return (bool(st) and a[0, 0] > 600 and a[-1, 0] < END - 600, max([a[j, 0] - a[i, 0] for i, j in st], default=0))
    o.a = np.vstack(max(parts, key=worth)); o.st = stops(o.a)

# ---- land and water, as the map draws them
con = duckdb.connect(); W = [(r[0], to_local(shapely.from_wkb(bytes(r[1])))) for r in con.execute(f"select subtype, wkb from '{GEO}/overture/water.parquet' where subtype not in ('physical','human_made','wastewater')").fetchall()]
W = [(k, g if g.is_valid else g.buffer(0)) for k, g in W]; sea = shapely.union_all([g for k, g in W if k == 'ocean']); shapely.prepare(sea)
pts = np.array([[*np.median(o.a[i:j + 1, 1:3], axis=0)] for o in big for i, j in o.st]); shore = shapely.boundary(sea); near = shapely.distance(shapely.points(pts), shore) < 400
HB = [pts[near, 0].min() - 2500, pts[near, 1].min() - 2500, pts[near, 0].max() + 2500, pts[near, 1].max() + 2500]; hb = shapely.box(*HB); R = 3
wet = shapely.union_all([shapely.intersection(sea, hb)] + [shapely.intersection(g, hb).buffer(1) for k, g in W if k != 'ocean' and g.intersects(hb) and g.distance(sea) < 15])
# the file is our own, written by osm_extract.py and read the same way by bake.py
piers = [g for g, k, fl in pickle.load(open(f'{GEO}/osm/layers.pkl', 'rb'))['pier'] if fl != 'yes' and g.area > 20 and g.intersects(hb)]; wet = wet.difference(shapely.union_all(piers))
w, h = int((HB[2] - HB[0]) / R), int((HB[3] - HB[1]) / R); M = rasterize([(wet, 1)], out_shape=(h, w), transform=Affine(R, 0, HB[0], 0, -R, HB[3]), dtype='u1'); DEEP = (ndimage.distance_transform_edt(M == 0) * R).astype('f4')
def inland(x, n):
    """how far inside the land a point lies, 0 on the water"""
    c, r = ((x - HB[0]) / R).astype(int), ((HB[3] - n) / R).astype(int); ok = (c >= 0) & (c < w) & (r >= 0) & (r < h); return np.where(ok, DEEP[np.clip(r, 0, h - 1), np.clip(c, 0, w - 1)], 0)
inharbor = lambda x, n: (x > HB[0]) & (x < HB[2]) & (n > HB[1]) & (n < HB[3])
log(f'harbor {HB[2] - HB[0]:.0f} x {HB[3] - HB[1]:.0f} m, {M.mean() * 100:.0f}% water, {len(piers)} piers')
U, V = np.meshgrid(np.linspace(-.5, .5, 21), np.linspace(-.5, .5, 5)); U, V = U.ravel(), V.ravel(); V = V * np.sqrt(np.clip(1 - np.clip((U - .22) / .28, 0, 1) ** 2, .05, 1))      # the hull, narrower at the bow
def aground(x, n, hd, L, W):
    """how deep the hull lies in the land at each pose: the mean over the hull and the deepest point, in metres"""
    s, c = np.sin(np.radians(hd))[:, None], np.cos(np.radians(hd))[:, None]; p = inland(x[:, None] + U * L * s + V * W * c, n[:, None] + U * L * c - V * W * s); return np.minimum(p, 30).mean(1), p.max(1)
def at(a, t): return np.column_stack([np.interp(t, a[:, 0], a[:, k]) for k in (1, 2, 3)])

# ---- a large ship's visit: trips, and the stays between them
def visit(o):
    a, L, W = o.a.copy(), o.L, o.W; o.stay = []
    for i, j in o.st:
        k = a[i:j + 1]; p = np.median(k[len(k) // 4:] if len(k) > 8 else k, axis=0); spread = np.hypot(k[:, 1] - p[1], k[:, 2] - p[2]); fast = spread < 15; i2, j2 = i + int(np.argmax(fast)), j - int(np.argmax(fast[::-1]))
        if not fast.any() or a[j2, 0] - a[i2, 0] < 600: i2, j2 = i, j
        tied = np.median(spread) < 20; o.stay.append([i2, j2, p if tied else None])
    # where the middle of the ship lies from its antenna
    t = np.arange(a[0, 0], a[-1, 0], 60.); q = at(a, t); v = np.hypot(np.gradient(q[:, 0]), np.gradient(q[:, 1])) / 60; m = inharbor(q[:, 0], q[:, 1]) & (v > .5); pose, wt = [q[m]], [np.ones(m.sum())]
    for i, j, p in o.stay:
        if p is not None and inharbor(p[1], p[2]): pose.append(p[None, 1:4]); wt.append(np.array([max(20, m.sum() / 2)]))
    pose, wt = np.vstack(pose), np.concatenate(wt); best = (1e9, 0, 0)
    if len(pose):
        s, c = np.sin(np.radians(pose[:, 2])), np.cos(np.radians(pose[:, 2]))
        for f in np.linspace(-.42, .42, 29):
            for g in np.linspace(-.5, .5, 5): cost = (aground(pose[:, 0] + f * L * s + g * W * c, pose[:, 1] + f * L * c - g * W * s, pose[:, 2], L, W)[0] * wt).sum() / wt.sum() + .6 * abs(f) + .3 * abs(g); best = min(best, (cost, f, g))
    o.fore, o.side = best[1:]; s, c = np.sin(np.radians(a[:, 3])), np.cos(np.radians(a[:, 3])); a[:, 1] += o.fore * L * s + o.side * W * c; a[:, 2] += o.fore * L * c - o.side * W * s
    # a dock drawn a little too far out: the ship lies 8 metres off it, since the map draws the shore more roughly from afar, and leaves and comes alongside from there
    o.pose = []
    for k, (i, j, p) in enumerate(o.stay):
        if p is None: o.pose.append((a[i, 1:4].copy(), a[j, 1:4].copy())); continue
        s, c = math.sin(math.radians(p[3])), math.cos(math.radians(p[3])); P = np.array([p[1] + o.fore * L * s + o.side * W * c, p[2] + o.fore * L * c - o.side * W * s, p[3]]); best = (1e9, 0, 0)
        for g in np.arange(-60, 61, 3.):
            for f in (0, -20, 20, -40, 40): cost = aground(np.array([P[0] + g * c + f * s]), np.array([P[1] - g * s + f * c]), np.array([P[2]]), L, W + 16)[0][0] * 20 + .2 * abs(g) + .15 * abs(f); best = min(best, (cost, g, f))
        D = np.array([best[1] * c + best[2] * s, -best[1] * s + best[2] * c]); far = np.hypot(a[:, 1] - P[0], a[:, 2] - P[1]); near = np.clip(1 - far / 800, 0, 1); lo = o.stay[k - 1][1] if k else 0; hi = o.stay[k + 1][0] if k + 1 < len(o.stay) else len(a) - 1; r = np.arange(lo, hi + 1); a[r, 1] += near[r] * D[0]; a[r, 2] += near[r] * D[1]
        P[:2] += D; o.pose.append((P, P)); turn = round((a[i, 3] - P[2]) / 360) * 360; a[i, 1:3] = P[:2]; a[i, 3] = P[2] + turn; turn = round((a[j, 3] - P[2]) / 360) * 360; a[j, 1:3] = P[:2]; a[j, 3] = P[2] + turn
    cut = [0] + [v for i, j, _ in o.stay for v in (i, j)] + [len(a) - 1]; o.legs = [a[cut[k]:cut[k + 1] + 1] for k in range(0, len(cut), 2)]; o.b = a
    # a ship comes into being at sea, no more than some hours from its dock, and goes the same way
    F = o.legs[0]; Z = o.legs[-1]; o.legs[0] = F[F[:, 0] >= F[-1, 0] - FAR]; o.legs[-1] = Z[Z[:, 0] <= Z[0, 0] + FAR]; return o
def whole(o):
    """came from the sea, stopped in the harbor and left again, all within the week"""
    a = o.a; return bool(o.st) and a[0, 0] > 600 and a[-1, 0] < END - 600 and not inharbor(*a[0, 1:3]) and not inharbor(*a[-1, 1:3]) and any(inharbor(*a[i, 1:3]) for i, _ in o.st)
for o in big: visit(o)
V_ = [o for o in big if whole(o)]
def sampled(a): t = np.arange(a[0, 0], a[-1, 0] + STEP, STEP); t[-1] = a[-1, 0]; return at(a, t)
for o in V_:
    o.q = [sampled(l) if len(l) > 1 else None for l in o.legs]; o.ok = all(q is not None for q in o.q) and not inharbor(*o.legs[0][0, 1:3]) and not inharbor(*o.legs[-1][-1, 1:3]); o.hm = [np.zeros(0, bool)] * len(o.q)
    if not o.ok: continue
    o.hm = [inharbor(q[:, 0], q[:, 1]) & (np.hypot(np.gradient(q[:, 0]), np.gradient(q[:, 1])) / STEP > 1) for q in o.q]; z = np.vstack(o.q); g = aground(z[:, 0], z[:, 1], z[:, 2], o.L, o.W); o.land = float(g[0].max()); o.deep = float(g[1].max())
V_ = [o for o in V_ if o.ok]; bad = [o for o in V_ if o.land > 2.5]; log(f'{len(V_)} whole visits of large ships; left out because the hull would cross the land:', [(o.s.get('n'), round(o.land, 1), round(o.deep)) for o in bad]); V_ = [o for o in V_ if o.land <= 2.5]
log('the middle of the ship from its antenna, as a share of its length (+ is towards the bow):', {k: [round(float(o.fore), 2) for o in V_ if o.s['k'] == k] for k in sorted({o.s['k'] for o in V_})})
mins = sum(m.sum() for o in V_ for m in o.hm) * STEP / 60; T = int(float(os.environ.get('HOURS') or 8.5) * 3600); N = T // STEP; log(f'{mins:.0f} minutes under way in the harbor, a loop of {T / 3600:.1f} hours')

# ---- the plan
def touch(x1, n1, h1, L1, W1, x2, n2, h2, L2, W2, gap):
    """do two hulls come closer than `gap`? Boxes, one against the other along the four directions of their sides"""
    s1, c1, s2, c2 = np.sin(np.radians(h1)), np.cos(np.radians(h1)), np.sin(np.radians(h2)), np.cos(np.radians(h2)); dx, dn = x2 - x1, n2 - n1; C, S = np.abs(s1 * s2 + c1 * c2), np.abs(s1 * c2 - c1 * s2)
    return (np.abs(dx * s1 + dn * c1) < (L1 + L2 * C + W2 * S) / 2 + gap) & (np.abs(dx * c1 - dn * s1) < (W1 + L2 * S + W2 * C) / 2 + gap) & (np.abs(dx * s2 + dn * c2) < (L2 + L1 * C + W1 * S) / 2 + gap) & (np.abs(dx * c2 - dn * s2) < (W2 + L1 * S + W1 * C) / 2 + gap)
class Plan:
    def __init__(s): s.P = np.full((140, N, 3), np.nan, 'f4'); s.L = np.zeros(140); s.W = np.zeros(140); s.mv = np.zeros((140, N), bool); s.n = 0; s.C = np.zeros(N, int)
    def hits(s, q, steps, L, W, gap, still=False, every=1):
        """which of the poses q, at these steps of the loop, come too close to a ship already placed"""
        k = s.n; P = s.P[:k][:, steps % N]; dx, dn = P[..., 0] - q[None, :, 0], P[..., 1] - q[None, :, 1]; r = (s.L[:k, None] + L) / 2 + 80; c = np.where(dx * dx + dn * dn < r * r); out = np.zeros(len(q), bool)
        if len(c[0]): i, j = c; p = P[i, j]; g = gap[j] if isinstance(gap, np.ndarray) else gap; g = np.where(still & ~s.mv[i, steps[j] % N], GAP_DOCK, g); np.logical_or.at(out, j, touch(q[j, 0], q[j, 1], q[j, 2], L, W, p[:, 0], p[:, 1], p[:, 2], s.L[i], s.W[i], g))
        return out
    def put(s, o, parts):
        k = s.n; s.n += 1; s.L[k], s.W[k] = o.L, o.W
        for q, t0, moving in parts: z = (t0 + np.arange(len(q))) % N; s.P[k, z] = q; s.mv[k, z] = moving
        return k
def plan(seed):
    r = np.random.default_rng(seed); p = Plan(); out = []; order = sorted(V_, key=lambda o: -(sum(m.sum() for m in o.hm) + 400 * len(o.q)) * r.uniform(.7, 1.3)); G = GRID // STEP; starts = np.arange(0, N, G)
    for o in order:
        n = [len(q) for q in o.q]; free = N - sum(n) - 15; real = [max(1, int((o.stay[k][1] and o.b[o.stay[k][1], 0] - o.b[o.stay[k][0], 0]) / STEP)) for k in range(len(o.stay))]; least = [min(v, 9000 // STEP if v > 10800 // STEP else 1200 // STEP) for v in real]
        if sum(least) > free: continue
        gap = [np.where(inharbor(q[:, 0], q[:, 1]), GAP_MOVE, GAP_SEA) for q in o.q]; ok = [np.array([not p.hits(q, t + np.arange(len(q)), o.L, o.W, g).any() for t in starts]) for q, g in zip(o.q, gap)]
        if not all(k.any() for k in ok): continue
        bad = [np.concatenate([[0], np.cumsum(np.tile(p.hits(np.repeat((P[0][None] + P[1][None]) / 2, N, 0), np.arange(N), o.L + math.hypot(*(P[0] - P[1])[:2]), o.W, GAP_MOVE, True), 3))]) for P in o.pose]; best = None
        C3 = np.concatenate([[0], np.cumsum(np.tile(p.C, 3))]); hm = [np.where(m)[0] for m in o.hm]
        for _ in range(2500):
            t = int(r.choice(starts[ok[0]])); t0 = [t]; left = free; good = True; cost = 0.
            for k in range(len(n)):
                if len(hm[k]): cost += p.C[(t0[k] + hm[k]) % N].sum()
                if k == len(n) - 1: break
                e = t0[k] + n[k]; top = min(real[k], left - sum(least[k + 1:])); stay = int(r.integers(least[k], max(least[k], top) + 1)); nx = -(-(e + stay) // G) * G; stay = nx - e
                if stay > left or not ok[k + 1][(nx % N) // G]: good = False; break
                if bad[k][e % N + stay] - bad[k][e % N]: good = False; break
                left -= stay; t0.append(nx)
            if good:
                cost -= .08 * sum(t0[k + 1] - t0[k] - n[k] for k in range(len(n) - 1))
                if best is None or cost < best[0]: best = (cost, t0)
        if best is None: continue
        t0 = best[1]; parts = [(q, t, True) for q, t in zip(o.q, t0)]
        for k, (A, B) in enumerate(o.pose): e = t0[k] + n[k]; m = t0[k + 1] - e; f = np.linspace(0, 1, max(m, 1))[:, None]; parts.append((A[None] * (1 - f) + B[None] * f, e, False))
        p.put(o, parts); out.append((o, t0))
        for q, t, m in zip(o.q, t0, o.hm): np.add.at(p.C, (t + np.where(m)[0]) % N, 1)
    return p, out
runs = [plan(k) for k in range(int(os.environ.get('SEEDS', 4)))]; score = lambda r: len(r[1]) * 2 + 20 * (r[0].C > 0).mean() + 10 * (r[0].C > 1).mean() - r[0].C.std() * 3
for p, o in runs: log(f'  plan: {len(o)} visits, under way in the harbor {p.C.mean():.1f} on average, {p.C.min()} to {p.C.max()}, none {100 * (p.C == 0).mean():.0f}% of the time')
p, sail = max(runs, key=score); log('left out for want of room:', [o.s.get('n') for o in V_ if not any(o is q for q, _ in sail)])

# ---- large ships that lie at a dock or at anchor the whole time, as many as there really were at once
there = np.array([sum(any(q[0, 0] <= t <= q[-1, 0] for q in o.runs) for o in big) for t in np.arange(0, END, 3600)]).mean(); now = (~np.isnan(p.P[:p.n, :, 0])).sum(0).mean(); rest = []
for o in sorted([o for o in big if o.stay and not any(o is q for q, _ in sail)], key=lambda o: -max(o.b[j, 0] - o.b[i, 0] for i, j, _ in o.stay)):
    if now >= there: break
    if 'not reported' in o.s['y']: continue                                 # such a length is often that of a tug and its barge together
    k = int(np.argmax([o.b[j, 0] - o.b[i, 0] for i, j, _ in o.stay])); P = o.pose[k][0][None]
    if aground(P[:, 0], P[:, 1], P[:, 2], o.L, o.W)[0][0] > 1 or p.hits(np.repeat(P, N, 0), np.arange(N), o.L, o.W, GAP_MOVE, True).any(): continue
    p.put(o, [(np.repeat(P, N, 0), 0, False)]); rest.append((o, P[0], o.b[o.stay[k][0], 5])); now += 1
log(f'{len(rest)} more large ships lie still; {now:.0f} large ships on the map at once, {there:.0f} in the record')

# ---- the smaller boats, as they were on one day
far_ = shapely.STRtree([g for _, g in W if g.area > 0]); EX = sea.bounds
def dry(x, n):
    """metres to the nearest water, 0 on it, and 0 past the edge of our water map"""
    x, n = np.atleast_1d(x), np.atleast_1d(n); out = np.zeros(len(x)); i, v = far_.query_nearest(shapely.points(x, n), return_distance=True, all_matches=False); out[i[0]] = v; return np.where((x > EX[0] + 300) & (x < EX[2] - 300) & (n > EX[1] + 300) & (n < EX[3] - 300), out, 0)
def along(a, b, step=6): k = np.linspace(0, 1, max(2, int(math.hypot(*(b - a)) / step))); return dry(a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k).max()
def around(a, b):
    """the shortest way by water between two places, as points, or None"""
    C, pad = 5, 900; x0, n0, x1, n1 = min(a[0], b[0]) - pad, min(a[1], b[1]) - pad, max(a[0], b[0]) + pad, max(a[1], b[1]) + pad; wd, ht = int((x1 - x0) / C), int((n1 - n0) / C)
    g = [W[i][1] for i in range(len(W)) if W[i][1].intersects(shapely.box(x0, n0, x1, n1))]; m = rasterize([(v, 1) for v in g], out_shape=(ht, wd), transform=Affine(C, 0, x0, 0, -C, n1), dtype='u1', all_touched=True) > 0
    cell = lambda q: (int((n1 - q[1]) / C), int((q[0] - x0) / C)); s, e = cell(a), cell(b); m[s] = m[e] = True; best = {s: 0.}; back = {}; heap = [(0., s)]
    while heap:
        f, c = heapq.heappop(heap)
        if c == e: break
        for dr, dc in ((0, 1), (1, 0), (0, -1), (-1, 0), (1, 1), (1, -1), (-1, 1), (-1, -1)):
            q = (c[0] + dr, c[1] + dc)
            if not (0 <= q[0] < ht and 0 <= q[1] < wd and m[q]): continue
            w = best[c] + math.hypot(dr, dc)
            if w < best.get(q, 1e9): best[q] = w; back[q] = c; heapq.heappush(heap, (w + math.hypot(q[0] - e[0], q[1] - e[1]), q))
    if e not in back: return None
    way = [e]
    while way[-1] != s: way.append(back[way[-1]])
    way = [np.array(a)] + [np.array([x0 + (c + .5) * C, n1 - (r + .5) * C]) for r, c in way[::-1][1:-1]] + [np.array(b)]; out = [way[0]]; i = 0
    while i < len(way) - 1:                                                    # straight where the water allows it
        j = next((j for j in range(len(way) - 1, i + 1, -1) if along(way[i], way[j]) < 4), i + 1); out.append(way[j]); i = j
    return np.array(out)
def afloat(q):
    """a run whose straight lines between two positions stay on the water: around a pier or a point, or cut there"""
    parts, cur = [], [q[0]]; top = max(4., np.percentile(q[:, 4], 95) * .0514 * 1.5)
    for a, b in zip(q[:-1], q[1:]):
        d_ = math.hypot(*(b[1:3] - a[1:3]))
        if d_ > 15 and along(a[1:3], b[1:3]) > max(6, dry(a[1], a[2])[0] + 4, dry(b[1], b[2])[0] + 4):
            way = around(a[1:3], b[1:3]); z = None if way is None else np.concatenate([[0], np.cumsum(np.hypot(*np.diff(way, axis=0).T))])
            if z is None or z[-1] / (b[0] - a[0]) > top: fixed['cut'] += 1; parts.append(cur); cur = [b]; continue
            fixed['around'] += 1
            for k in range(1, len(way) - 1): h = math.degrees(math.atan2(*(way[k + 1] - way[k - 1]))); h += round((a[3] - h) / 360) * 360; cur.append(np.array([a[0] + (b[0] - a[0]) * z[k] / z[-1], *way[k], h, a[4], a[5]]))
        cur.append(b)
    parts.append(cur); return [np.vstack(v) for v in parts if len(v) > 1]
fixed = {'around': 0, 'cut': 0}; road = []
for o in [o for o in ships if not o.large]:
    if max(dry(q[:, 1], q[:, 2]).max() for q in o.runs) > 150: road.append(o); continue
ships = [o for o in ships if not any(o is r for r in road)]; log(f'{len(road)} small boats left out: their record goes more than 150 m inland, as on a trailer by road')
small = [o for o in ships if not o.large]; tz = (os.environ.get('UTC_OFFSET') and float(os.environ['UTC_OFFSET'])) or -7
def state(o, t):
    for q in o.runs:
        if q[0, 0] <= t <= q[-1, 0]: a, b = at(q, np.array([t - 30., t + 30.])); return ((a + b) / 2, math.hypot(*(a - b)[:2]) < 20)
    return None
def closes(o, t):
    a, b = state(o, t), state(o, t + T); return a is b is None or (a and b and a[1] and b[1] and math.hypot(*(a[0] - b[0])[:2]) < 60)
def moving(o, t):
    """minutes under way in the harbor between t and t + T"""
    n = 0
    for q in o.runs:
        u = np.arange(max(t, q[0, 0]), min(t + T, q[-1, 0]), 60.)
        if len(u) > 2: z = at(q, u); n += (inharbor(z[:, 0], z[:, 1]) & (np.hypot(np.gradient(z[:, 0]), np.gradient(z[:, 1])) > 60)).sum()
    return n
days = [t for t in (np.arange(d['days'] + 1) * 86400 + (5 - tz) * 3600 - 86400) if t > 4 * 3600 and t + T < END - 4 * 3600]; tot = [sum(moving(o, t) for o in small) for t in days]; W0 = days[int(np.argmax(tot))]; log('small boats, minutes under way in the harbor from 5 AM, by day:', tot)
boats, moved, tied, gone = [], 0, 0, 0
def clash(o, pts, t0):
    """pts: the boat's run as rows of time and pose, put t0 seconds after the loop starts"""
    far = np.hypot(np.diff(pts[:, 1]), np.diff(pts[:, 2])); m = np.maximum(np.ceil(far / 20), np.ceil(np.diff(pts[:, 0]) / 60)).astype(int).clip(1)      # every 20 metres, and every minute
    u = np.concatenate([np.linspace(a, b, k, endpoint=False) for a, b, k in zip(pts[:-1, 0], pts[1:, 0], m)] + [pts[-1:, 0]]); z = at(pts, u); return p.hits(z, ((u + t0) / STEP).astype(int), o.L, o.W, GAP_BOAT).any()
for o in small:
    done = False
    for off in [0] + [s * k * 1800 for k in range(1, 9) for s in (1, -1)]:
        w0 = W0 + off
        if not closes(o, w0): continue
        cuts = []
        for q in o.runs:
            if q[-1, 0] <= w0 or q[0, 0] >= w0 + T: continue
            lo, hi = max(w0, q[0, 0]), min(w0 + T, q[-1, 0]); z = q[(q[:, 0] > lo) & (q[:, 0] < hi)]; e = [np.array([t, *at(q, np.array([t]))[0], *q[np.argmin(abs(q[:, 0] - t)), 4:]]) for t in (lo, hi)]; cuts.append(np.vstack([e[0][None], z, e[1][None]]))
        if not cuts: done = True; break
        cuts = [v for c in cuts for v in afloat(c)]
        if not cuts: continue
        ends = state(o, w0)
        if ends: cuts[-1][-1, 1:3] = cuts[0][0, 1:3]                       # the same dock: to the metre
        for late in [0] + [s * k * 600 for k in range(1, 13) for s in (1, -1)]:
            if not any(clash(o, c, late - W0) for c in cuts): boats.append((o, cuts, late - W0, off == 0 and late == 0)); moved += late != 0; done = True; break
        if done: break
    if done: continue
    st = [(q[j, 0] - q[i, 0], q, i, j) for q in o.runs for i, j in stops(q, 60) if q[j, 0] > W0 and q[i, 0] < W0 + T]
    if st:
        _, q, i, j = max(st, key=lambda v: v[0]); P = np.median(q[i:j + 1], axis=0)
        if not p.hits(np.repeat(P[None, 1:4], N, 0), np.arange(N), o.L, o.W, GAP_BOAT, False).any(): boats.append((o, P, None, True)); tied += 1; continue
    gone += 1
log('straight lines over land:', fixed); log(f'{len(boats)} smaller boats, {moved} of them earlier or later for room, {tied} kept at their dock, {gone} left out')

# ---- written: seconds into the loop, as in the record. A run that goes past the loop's end is the one that starts before it
def thin(f, tol):
    keep = np.zeros(len(f), bool); keep[[0, -1]] = True; todo = [(0, len(f) - 1)]
    while todo:
        a, b = todo.pop()
        if b - a < 2: continue
        m = np.arange(a + 1, b); k = ((f[m, 0] - f[a, 0]) / (f[b, 0] - f[a, 0]))[:, None]; e = np.maximum(np.hypot(*(f[a, 1:3] + (f[b, 1:3] - f[a, 1:3]) * k - f[m, 1:3]).T) / tol, abs(f[a, 3] + (f[b, 3] - f[a, 3]) * k[:, 0] - f[m, 3]) / 8); i = int(np.argmax(e))
        if e[i] > 1: keep[m[i]] = True; todo += [(a, m[i]), (m[i], b)]
    return f[keep]
def fixes(a, shift):
    lon, lat = inv(a[:, 1], a[:, 2]); return [[int(round(t)), int(round(y * 1e5)), int(round(x * 1e5)), int(v), int(round(h)) % 360, int(c)] for t, y, x, v, h, c in zip(a[:, 0] + shift, lat, lon, a[:, 4], a[:, 3], a[:, 5])]
def entry(o, runs, trips):
    def start(r, g): k = (r[0][0] // T) * T; return [[t - k, *v] for t, *v in r], [[t - k, v] for t, v in g]
    s = {k: o.s.get(k) for k in 'nkylbd'}; z = [start(r, g) for r, g in zip(runs, trips)]; s['r'] = [r for r, _ in z]; s['g'] = [g for _, g in z]; return {k: v for k, v in s.items() if v is not None and not (k == 'g' and not any(v))}
out = []
for o, t0 in sail:
    f, g = [], []
    for k, l in enumerate(o.legs):
        q = fixes(thin(l, 4), t0[k] * STEP - l[0, 0]); g.append([q[0][0], int(l[0, 0])])
        if k: q[0][5] = f[-1][5] if q[0][5] < 0 else q[0][5]; f[-1][3] = 0; q[0][3] = 0
        f += [v for v in q if not f or v[0] > f[-1][0]]
    out.append(entry(o, [f], [g]))
for o, P, nav in rest: out.append(entry(o, [fixes(np.array([[0, *P, 0, nav], [T, *P, 0, nav]]), 0)], [[]]))
for o, c, shift, _ in boats:
    if shift is None: out.append(entry(o, [fixes(np.array([[0, *c[1:4], 0, c[5]], [T, *c[1:4], 0, c[5]]]), 0)], [[]])); continue
    r, g = [], []
    for z in c: far = np.hypot(z[:, 1] - z[0, 1], z[:, 2] - z[0, 2]).max() > 120; q = fixes(thin(z, 8 if far else 40), shift); r.append([v for i, v in enumerate(q) if not i or v[0] > q[i - 1][0]]); g.append([[q[0][0], int(z[0, 0])]] if far else [])
    k = [i for i in range(len(r)) if len(r[i]) > 1]
    if k: out.append(entry(o, [r[i] for i in k], [g[i] for i in k]))
SKIP = {'AVALON EXPRESS'}                      # in this plan it would lie in the Super Express at their landing: looked at by hand, to be looked at again with a new week
out = [s for s in out if s.get('n') not in SKIP]; out.sort(key=lambda s: -(s.get('l') or 0))
json.dump({'source': d['source'], 'start': d['start'], 'days': d['days'], 'loop': T, 'ships': out}, open(OUT, 'w'), separators=(',', ':'), ensure_ascii=False); open(OUT, 'a').write('\n')
# the credits name the month of the record
import re, datetime
f = os.path.join(CITY_DIR, 'city.json'); old = open(f, encoding='utf8').read(); new = re.sub(r'Ships of \w+ \d{4}', 'Ships of ' + datetime.datetime.fromtimestamp(d['start'] / 1000 + 86400, datetime.timezone.utc).strftime('%B %Y'), old)
if new != old and len(sys.argv) < 4: open(f, 'w', encoding='utf8').write(new); log('the credits now name the new month; cities/<CITY>/registry/ships.json names the days and is changed by hand')
log(f'{len(out)} ships, {sum(len(r) for s in out for r in s["r"])} positions, {os.path.getsize(OUT) / 1e6:.1f} MB → {OUT}')
