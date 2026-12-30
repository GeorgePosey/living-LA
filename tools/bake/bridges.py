"""Bridges as they stand: how high each deck runs, what holds it up, and the few that everyone knows by their shape.

Heights.  No worldwide source says how high a deck is, but the map says what each bridge crosses and which of two crossing
bridges is on top. A deck here is a string pulled tight between the places where it lands: it clears every road, railway and
lower deck it passes over, it climbs no steeper than such a road does, and where nothing pushes it up it runs straight.

Supports.  Columns stand under any deck with enough air below it, and never on a road, a railway or a lower deck.

Well-known bridges.  bake.json "bridges" lists them, with what a local or a reference book knows (all lengths in metres):
  { "name": "...", "kind": "suspension" | "stayed" | "arches" | "arch",
    "ways": [[ids], [ids]]   the OpenStreetMap ways of the deck in order, one list for each carriageway,
    "at": [lon, lat]         the middle of the main span,   "main", "side": span lengths,   "deck": width of the whole deck,
    "clear": air under the middle of the main span,   "tower": height of the towers above the water,
    "paint": "green" | "pale" | "concrete",   "closed": true when no traffic runs on it,
    "count": number of arches,   "joints": where one ends and the next begins, along the deck,   "rises": the height of each above the deck,
    "from", "to": for "arch", how far from either end of the way the arches begin; columns carry the rest,
    "over": [[lon, lat, height of the deck above the ground there]] }
"suspension" and "stayed" hang from towers, "arches" stand in pairs beside and above the deck, "arch" carries it from below.

Run by itself (python bridges.py <GEO>), it reads the ways of every bridge out of the OpenStreetMap extract."""
import sys, os, json, math, collections
import numpy as np, shapely
from shapely import STRtree
from shapely.geometry import LineString, Point

OVER_ROAD, OVER_LANE, OVER_PATH, OVER_RAIL, OVER_DECK, RUN = 6.3, 5.2, 3.4, 8.2, 6.4, 6.0    # top of the deck above what it passes
KEY = lambda q: (round(float(q[0]), 1), round(float(q[1]), 1))
def steep(cl, rail): return .03 if rail else .30 if cl >= 8 else .06 if cl <= 1 else .08

# ------------------------------------------------------------------ how high each deck runs
class Way:
    """One bridge way: its line, class (as ROADS), layer, whether it is a railway, and pins [(along, height)] that are known."""
    __slots__ = ('g', 'cl', 'ly', 'rail', 'pins', 'ch')
    def __init__(s, g, cl, ly, rail=False, pins=None): s.g, s.cl, s.ly, s.rail, s.pins, s.ch = g, cl, ly, rail, pins, []

def heights(ways, ground, below):
    """-> for each way, (along, height) at the points where the string can bend.
    ground(x, n): height of the terrain.  below: (line, layer, metres to clear) of everything on the ground that may be crossed."""
    if not ways: return []
    G, LOW, FIX, node = [], [], [], {}
    def new(q, z=None): G.append(float(ground(q[0], q[1])) if z is None else z); LOW.append(G[-1]); FIX.append(False); return len(G) - 1
    lines = [w.g for w in ways]; deg = collections.Counter()
    ends = []
    for w in ways:
        c = shapely.get_coordinates(w.g)[:, :2]; e = []
        for q in (c[0], c[-1]):
            k = (w.rail, *KEY(q))
            if k not in node: node[k] = new(q)
            deg[node[k]] += 1; e.append(node[k])
        ends.append(e); w.ch = [(0.0, e[0]), (w.g.length, e[1])]
    tree = STRtree(lines)
    # a ramp may leave another deck partway along it: the two share that point
    pt = {k: v for k, v in node.items()}; keys = list(pt); P = shapely.points([[k[1], k[2]] for k in keys])
    for a, b in zip(*tree.query(P, predicate='dwithin', distance=.25)) if len(P) else ():
        k, w = keys[a], ways[b]; i = pt[k]
        if k[0] != w.rail or i in ends[b]: continue
        s = float(shapely.line_locate_point(w.g, P[a]))
        if 1 < s < w.g.length - 1: w.ch.append((s, i)); deg[i] += 1
    for k, i in node.items(): FIX[i] = deg[i] < 2                           # rests on the ground where it meets no other deck
    need = collections.defaultdict(float); over = []
    def at(w, s):
        for t, i in w.ch:
            if abs(t - s) < .5: return i
        q = shapely.get_coordinates(shapely.line_interpolate_point(w.g, s))[0]; i = new(q); w.ch.append((float(s), i)); return i
    def points(x):
        for p in shapely.get_parts(x):
            if p.geom_type == 'Point': yield p
    if below:
        bt = STRtree([b[0] for b in below]); ia, ib = bt.query(lines, predicate='crosses')
        X = shapely.intersection(np.array(lines, object)[ia], np.array([b[0] for b in below], object)[ib])
        for a, b, x in zip(ia, ib, X):
            w, (_, ly, clear) = ways[a], below[b]
            if ly > w.ly: continue
            for p in points(x):
                s = float(shapely.line_locate_point(w.g, p))
                if s < 1.5 or s > w.g.length - 1.5: continue
                i = at(w, s); need[i] = max(need[i], clear(p) if callable(clear) else float(ground(p.x, p.y)) + clear)
    ia, ib = tree.query(lines, predicate='crosses')
    for a, b in zip(ia, ib):
        u, v = ways[a], ways[b]
        if u.ly <= v.ly or v.cl >= 7: continue                              # a footbridge gives way; it does not lift a road
        for p in points(shapely.intersection(u.g, v.g)):
            s, t = float(shapely.line_locate_point(u.g, p)), float(shapely.line_locate_point(v.g, p))
            if 1.5 < s < u.g.length - 1.5: over.append((at(u, s), at(v, t) if 1.5 < t < v.g.length - 1.5 else ends[b][0 if t < 2 else 1]))
    for w in ways:                                                          # a long viaduct stands clear of the ground all along
        if w.g.length > 100 and w.cl < 8 and not w.pins:
            for s in np.arange(40, w.g.length - 20, 40): i = at(w, float(s)); need[i] = max(need[i], G[i] + RUN)
        for s, z in w.pins or (): i = at(w, float(s)); G[i] = LOW[i] = float(z); FIX[i] = True
    for w in ways: w.ch = sorted(w.ch)
    N = len(G); G = np.array(G); FIX = np.array(FIX); E = []
    for w in ways:
        for (s, i), (t, j) in zip(w.ch, w.ch[1:]):
            if i != j: E.append((i, j, max(t - s, .5), steep(w.cl, w.rail)))
    out = [None] * len(ways)
    if E:
        E = np.array(E); a, b = E[:, 0].astype(int), E[:, 1].astype(int); k = 1 / E[:, 2]; den = np.bincount(a, k, N) + np.bincount(b, k, N); den[den == 0] = 1
        # the highest a deck can be at each point, climbing from where it lands
        from scipy.sparse import coo_matrix
        from scipy.sparse.csgraph import dijkstra
        f = np.nonzero(FIX)[0]; g0 = G.min() - 1
        cap = dijkstra(coo_matrix((np.r_[E[:, 2] * E[:, 3], G[f] - g0], (np.r_[a, np.full(len(f), N)], np.r_[b, f])), shape=(N + 1, N + 1)).tocsr(), directed=False, indices=N)[:N] + g0
        LOW = G + np.where(FIX, 0, .6); q = np.fromiter(need, int, len(need)); LOW[q] = np.maximum(LOW[q], np.minimum(np.fromiter(need.values(), float, len(need)), cap[q])); LOW[FIX] = G[FIX]
        z = LOW.copy(); up = np.array([o[0] for o in over], int); dn = np.array([o[1] for o in over], int)
        for turn in range(6 if len(over) else 1):
            for _ in range(6000):
                y = np.where(FIX, z, np.maximum(LOW, (np.bincount(a, k * z[b], N) + np.bincount(b, k * z[a], N)) / den)); d = np.abs(y - z).max(); z = y
                if d < .002: break
            if len(over): L2 = LOW.copy(); np.maximum.at(L2, up, np.minimum(z[dn] + OVER_DECK, cap[up])); L2[FIX] = G[FIX]; done = np.abs(L2 - LOW).max() < .05; LOW = L2
            if len(over) and done: break
        for j, w in enumerate(ways): out[j] = (np.array([s for s, _ in w.ch]), z[[i for _, i in w.ch]])
    return out

def profile(w, st, ground, step=8.0):
    """The drawn deck of one way from its string: a point every `step`, corners rounded as a road's are."""
    ll = w.g.length; m = max(2, int(math.ceil(ll / step)) + 1); s = np.linspace(0, ll, m); p = shapely.get_coordinates(shapely.line_interpolate_point(w.g, s))[:, :2]
    h = ground(p[:, 0], p[:, 1]); t, y = st
    if w.pins: z = np.interp(s, t, y)
    else:
        r = np.minimum(np.minimum(s, ll - s), 24.0); z = np.mean([np.interp(s + r * k, t, y) for k in np.linspace(-1, 1, 9)], axis=0)
        z = np.maximum(z, h + np.sin(s / max(ll, 1e-6) * math.pi) * min(2.2, max(.8, ll * .04)))
    z = np.maximum(z, h + .05); z[1:-1] = np.maximum(z[1:-1], h[1:-1] + .4)
    return s, p, z

def riders(feet, decks, step=8.0):
    """Paths that are part of a road bridge, though the map draws them beside it: for each of `feet`, its pins on that deck and
    whether it runs within the deck, whose sidewalk it then is, or None.   decks: (line, half the width of what is drawn, how far from it a path may run, height at a point)"""
    t = STRtree([d[0] for d in decks]); out = []
    for w in feet:
        g = w.g; n = max(3, int(g.length / step) + 1); s = np.linspace(0, g.length, n); P = shapely.line_interpolate_point(g, s); c = shapely.get_coordinates(P); d = np.gradient(c, axis=0); pin = []; on = 0
        for k in range(n):
            best = None
            for j in t.query(P[k], predicate='dwithin', distance=40):
                L, half, far, z = decks[j]; e = L.distance(P[k])
                if e > far or best and e >= best[0]: continue
                a = L.project(P[k]); q = shapely.get_coordinates(shapely.line_interpolate_point(L, [max(0, a - 3), min(L.length, a + 3)])); v = q[1] - q[0]
                if abs(v @ d[k]) > .93 * np.hypot(*v) * np.hypot(*d[k]): best = (e, z(P[k]), e < half + .6)
            if best: pin.append((float(s[k]), best[1])); on += best[2]
        out.append((pin, on >= .5 * n) if len(pin) >= .6 * n else None)
    return out

# ------------------------------------------------------------------ shapes, as (points, triangles)
def box3(p, q, w, h):
    """A straight member from p to q, w across and h deep."""
    p, q = np.asarray(p, float), np.asarray(q, float); d = q - p; L = max(np.linalg.norm(d), 1e-6); d = d / L
    a = np.array([-d[1], d[0], 0.0]); n = np.linalg.norm(a); a = a / n if n > 1e-3 else np.array([1.0, 0, 0]); u = np.cross(d, a)
    c = [a * w / 2 + u * h / 2, -a * w / 2 + u * h / 2, -a * w / 2 - u * h / 2, a * w / 2 - u * h / 2]
    v = np.array([p + x for x in c] + [q + x for x in c]); i = []
    for k in range(4): j = (k + 1) % 4; i += [k, j, 4 + k, j, 4 + j, 4 + k]
    return v, np.array(i + [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7])
class Wire:
    """A cable: a line of radius r, drawn by the shader at the width it has or that of a pixel, whichever is more."""
    def __init__(s, p, q, r):
        p, q = np.asarray(p, float), np.asarray(q, float); d = (q - p) / max(np.linalg.norm(q - p), 1e-6); a = np.array([-d[1], d[0], 0.0]); n = np.linalg.norm(a); a = a / n if n > 1e-3 else np.array([1.0, 0, 0]); u = np.cross(d, a)
        w = [(a + u) / math.sqrt(2), (u - a) / math.sqrt(2), -(a + u) / math.sqrt(2), (a - u) / math.sqrt(2)]; s.v = np.array([p] * 4 + [q] * 4); s.r = r; i = []
        for k in range(4): j = (k + 1) % 4; i += [k, j, 4 + k, j, 4 + j, 4 + k]
        s.i = np.array(i); s.o = np.array([octo(x) for x in w] * 2, 'u1')
def octo(n):
    """A direction (east, north, up) as two bytes, in the axes of the page (east, up, south)."""
    x, y, z = n[0], n[2], -n[1]; m = abs(x) + abs(y) + abs(z); x, y, z = x / m, y / m, z / m
    if y < 0: x, z = (1 - abs(z)) * (1 if x >= 0 else -1), (1 - abs(x)) * (1 if z >= 0 else -1)
    return [int(round(x * 127 + 128)), int(round(z * 127 + 128))]
def shaft(rings):
    """A solid from outlines stacked one over another: [(z, [[x, n], ...])], all with the same number of corners."""
    m = len(rings[0][1]); v = np.concatenate([np.column_stack([np.asarray(r), np.full(m, z)]) for z, r in rings]); i = []
    for k in range(len(rings) - 1):
        for a in range(m): b = (a + 1) % m; i += [k * m + a, k * m + b, k * m + m + a, k * m + b, k * m + m + b, k * m + m + a]
    t = (len(rings) - 1) * m
    for a in range(1, m - 1): i += [t, t + a, t + a + 1]
    return v, np.array(i)
def ring(c, r, sides, turn=0.0): t = np.arange(sides) / sides * 2 * math.pi + turn; return np.column_stack([c[0] + r * np.cos(t), c[1] + r * np.sin(t)])
def rect(c, u, along, across):
    """Corners of a rectangle about c, `along` in the direction u."""
    u = np.asarray(u); n = np.array([-u[1], u[0]]); c = np.asarray(c)
    return np.array([c - u * along / 2 - n * across / 2, c + u * along / 2 - n * across / 2, c + u * along / 2 + n * across / 2, c - u * along / 2 + n * across / 2])
def sweep(P, side, w, h):
    """A bent member through the points P; `side` is the direction across it at each point, w its width that way, h its depth."""
    P = np.asarray(P, float); d = np.gradient(P, axis=0); d /= np.maximum(np.linalg.norm(d, axis=1), 1e-6)[:, None]; a = np.asarray(side, float); a = a / np.maximum(np.linalg.norm(a, axis=1), 1e-6)[:, None]
    u = np.cross(d, a); u *= np.where(u[:, 2] < 0, -1, 1)[:, None]; v = np.concatenate([P + a * w / 2 + u * h / 2, P - a * w / 2 + u * h / 2, P - a * w / 2 - u * h / 2, P + a * w / 2 - u * h / 2]); N = len(P); i = []
    for k in range(4):
        j = (k + 1) % 4
        for s in range(N - 1): i += [k * N + s, j * N + s, k * N + s + 1, j * N + s, j * N + s + 1, k * N + s + 1]
    i += [0, 2 * N, N, 0, 3 * N, 2 * N, N - 1, 2 * N - 1, 3 * N - 1, N - 1, 3 * N - 1, 4 * N - 1]
    return v, np.array(i)

# ------------------------------------------------------------------ what stands under a deck
class Below:
    """Everything a column may not stand on: roads and railways on the ground, and lower decks."""
    def __init__(s, lines): s.L = lines; s.t = STRtree([l[0] for l in lines]) if lines else None      # (line, half width, deck height function or None)
    def free(s, p, r, z):
        if s.t is None: return True
        q = Point(p)
        for j in s.t.query(q, predicate='dwithin', distance=22):
            g, hw, f = s.L[j]
            if g.distance(q) > hw + r + .5: continue
            if f is None or f(q) < z - 2.5: return False
        return True

def bents(s, p, z, w, ground, below, wet, rail=False, gap=0, legs=0, lift=1.2):
    """Where the supports of one deck stand: [(centre, direction, [(x, n)], radius, foot, top, in water)]"""
    ll = s[-1]; out = []; h = ground(p[:, 0], p[:, 1]); air = z - lift - h
    if ll < 24 or air.max() < 2.2: return out
    gap = gap or float(np.clip(np.median(air[air > 2.2]) * 1.5, 24 if rail or w < 9 else 32, 62)); n = max(2 if ll < gap * 1.5 else 1, int(round(ll / gap))); legs = legs or (1 if w <= 13.5 else max(2, int(round(w / 8.5))))
    at = lambda t: (np.array([np.interp(t, s, p[:, 0]), np.interp(t, s, p[:, 1])]), float(np.interp(t, s, z)))
    for k in range(1, n):
        for off in (0, 2.5, -2.5, 5, -5, 7.5, -7.5, 10, -10, 13, -13):
            t = ll * k / n + off
            if not 6 < t < ll - 6: continue
            c, zz = at(t); a, b = at(max(0, t - 4))[0], at(min(ll, t + 4))[0]; u = (b - a) / max(np.hypot(*(b - a)), 1e-6); nr = np.array([-u[1], u[0]]); hc = float(ground(*c)); hi = zz - lift - hc
            if hi < 2.2: continue
            r = (.35 if w < 4 else .62 if rail or w < 7 else .85) + min(hi, 60) * .018; spread = w - 2 * r - 1.6
            feet = [c + nr * (0 if legs == 1 else spread * (j / (legs - 1) - .5)) for j in range(legs)]; W = wet(c)
            if not W and not all(below.free(q, r, zz) for q in feet): continue
            out.append((c, u, feet, r, hc, zz - lift, W)); break
    return out
def columns(b, w, sides=8):
    """The solids of one support: round columns that open out under the deck, or a wall where it stands in water."""
    c, u, feet, r, foot, top, W = b; n = np.array([-u[1], u[0]]); turn = math.atan2(u[1], u[0]) + math.pi / sides; out = []
    if W:
        k = max(w * .72, 2.4) / 2; pts = lambda f: np.array([c - n * k * f - u * r * .7, c - n * k * f + u * r * .7, c + n * k * f + u * r * .7, c + n * k * f - u * r * .7, ])
        return [shaft([(min(foot, 1.0) - 9, pts(1.0)), (top - 1.6, pts(1.0)), (top + .1, pts(1.15))])]
    for q in feet:
        fl = min(3.0, (top - foot) * .4); R = [(foot - 2, ring(q, r, sides, turn)), (top - fl, ring(q, r, sides, turn)), (top - fl * .35, ring(q, r * 1.22, sides, turn)), (top + .1, ring(q, min(r * 1.75, max(w / 2 - .3, r)), sides, turn))]
        out.append(shaft(R))
    return out

# ------------------------------------------------------------------ the well-known ones
PAINT = dict(concrete=10, green=11, pale=12)
NEAR, MID, FAR = 1, 2, 4                                                    # which levels of the buildings a part is drawn in
class Known:
    """One bridge out of bake.json, laid along its real deck. Fills s.parts with (points, triangles, tint, levels) and s.clear
    with the ground on which no building of the map is drawn (its own towers are often mapped as buildings)."""
    def __init__(s, spec, chains, fwd, ground):
        s.k = spec; s.parts = []; s.clear = []; s.ground = ground; s.tint = PAINT[spec.get('paint', 'concrete')]; s.fwd = fwd
        s.lines = [LineString(join(c)) for c in chains]; s.A = s.lines[0]; s.pin = {}
        s.at = float(s.A.project(Point(*fwd(*spec['at'])))) if 'at' in spec else s.A.length / 2; s.zz = None
    def lay(s):
        """The height of the deck along the first carriageway, where the air under the main span is known: level at the middle,
        an even curve either side, then a straight fall to where the bridge lands."""
        if 'clear' not in s.k: return None
        top = s.k['clear'] + s.k.get('depth', 4.0); L = s.A.length; e = [float(s.ground(*s.A.coords[0][:2])), float(s.ground(*s.A.coords[-1][:2]))]; c = s.k.get('main', 100) / 2 + s.k.get('side', 0) * .8
        def z(t):
            t = np.asarray(t, float); d = t - s.at; o = np.empty_like(d)
            for side, ze, D in ((d < 0, e[0], s.at), (d >= 0, e[1], L - s.at)):
                cc = min(c, D * .8); g = (top - ze) / (D - cc / 2); a = np.abs(d[side]); o[side] = np.where(a < cc, top - g * a * a / (2 * cc), top - g * cc / 2 - g * (a - cc))
            return o
        return z
    def pins(s, g):
        """Known heights along one of its ways: [(along, height)], or None."""
        z = s.lay()
        if z is not None: t = np.linspace(0, g.length, max(2, int(g.length / 10) + 1)); return list(zip(t, z(shapely.line_locate_point(s.A, shapely.line_interpolate_point(g, t)))))
        r = []
        for lon, lat, up in s.k.get('over', []):
            q = Point(*s.fwd(lon, lat))
            if g.distance(q) < 12: r.append((float(g.project(q)), float(s.ground(q.x, q.y)) + up))
        return r or None
    def alone(s, j, zf):
        """The same bridge seen along one carriageway only."""
        k = Known.__new__(Known); k.__dict__.update(s.__dict__); k.lines = [s.lines[j]]; k.A = s.lines[j]; k.axis(zf); return k
    # ---- along the middle of the whole deck
    def axis(s, zf):
        """zf(point) -> height of the drawn deck. Sets up c(t), across(t), z(t) on the line midway between the carriageways."""
        t = np.arange(0, s.A.length + 5, 5.0); a = shapely.get_coordinates(shapely.line_interpolate_point(s.A, t))[:, :2]
        if len(s.lines) > 1:
            b = shapely.get_coordinates(shapely.line_interpolate_point(s.lines[1], shapely.line_locate_point(s.lines[1], shapely.points(a))))[:, :2]; d = np.hypot(*(a - b).T); near = d < 45
            s.apart = float(np.interp(s.at, t, d)); m = np.where(near[:, None], (a + b) / 2, np.nan); ok = ~np.isnan(m[:, 0]); m = np.column_stack([np.interp(t, t[ok], m[ok, 0]), np.interp(t, t[ok], m[ok, 1])])
        else: m = a; s.apart = 0.0
        s.t = t; s.m = m; s.d = np.gradient(m, axis=0); s.d /= np.maximum(np.hypot(*s.d.T), 1e-6)[:, None]; s.zm = np.array([zf(q) for q in shapely.points(a)])
    def c(s, t): return np.array([np.interp(t, s.t, s.m[:, 0]), np.interp(t, s.t, s.m[:, 1])])
    def u(s, t): d = np.array([np.interp(t, s.t, s.d[:, 0]), np.interp(t, s.t, s.d[:, 1])]); return d / np.hypot(*d)
    def z(s, t): return float(np.interp(t, s.t, s.zm))
    def off(s, t, o, h=0.0): u = s.u(t); q = s.c(t); return np.array([q[0] - u[1] * o, q[1] + u[0] * o, s.z(t) + h])
    def add(s, part, lod=7, tint=None): s.parts.append((*part, s.tint if tint is None else tint, lod))
    def cut(s, P, side, w, h, lod=7, tint=None, most=60.0):
        """A long bent member in short pieces, since a tile reaches only a little past its edge."""
        P = np.asarray(P); L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]; a = 0
        while a < len(P) - 1: b = max(a + 1, int(np.searchsorted(L, L[a] + most, 'right')) - 1); s.add(sweep(P[a:b + 1], np.asarray(side)[a:b + 1], w, h), lod, tint); a = b
    def wire(s, p, q, r, lod=7, tint=None):
        p, q = np.asarray(p, float), np.asarray(q, float); n = max(1, int(math.ceil(np.linalg.norm(q - p) / 60)))
        for k in range(n): s.parts.append((Wire(p + (q - p) * k / n, p + (q - p) * (k + 1) / n, r), None, (s.tint if tint is None else tint) + 3, lod))
    def bar(s, p, q, w, h, lod=7, tint=None):
        n = max(1, int(math.ceil(np.linalg.norm(np.asarray(q) - p) / 60))); P = [np.asarray(p) + (np.asarray(q) - p) * k / n for k in range(n + 1)]
        for a, b in zip(P, P[1:]): s.add(box3(a, b, w, h), lod, tint)
    def build(s, zf, below, wet): s.zf = zf; s.axis(zf); getattr(s, s.k['kind'])(below, wet); return s
    def side(s, T): return np.array([[-s.u(t)[1], s.u(t)[0], 0] for t in T])
    def piers(s, ranges, W, below, wet, gap, legs, tint=10):
        for a, b in ranges:
            if b - a < 20: continue
            T = np.linspace(a, b, max(2, int((b - a) / 8) + 1)); p = np.array([s.c(t) for t in T]); z = np.array([s.z(t) for t in T])
            for x in bents(T - a, p, z, W, s.ground, below, wet, gap=gap, legs=legs, lift=2.6):
                c, u, feet, r, foot, top, w = x; n = np.array([-u[1], u[0]]); base = (min(foot, 1.0) - 9) if w else foot - 2
                for q in feet:                                              # tall legs, wider at the foot
                    k = 1 + (top - foot) * .012; s.add(shaft([(base, rect(q, u, r * 2.1 * k, r * 2.3 * k)), (top, rect(q, u, r * 2.1, r * 2.3))]), 7, tint)
                if len(feet) > 1: s.add(shaft([(top - 2.4, rect(c, u, r * 2.4, W * .92)), (top + .4, rect(c, u, r * 2.4, W * .97))]), 7, tint)

    def suspension(s, below, wet):
        k = s.k; W = k['deck']; h2, sd = k['main'] / 2, k['side']; T0, T1 = s.at - h2, s.at + h2; E0, E1 = T0 - sd, T1 + sd; H = k['tower']; g = W / 2 + 1.3; sag = 3.2
        T = np.arange(E0, E1 + 1, 7.0); T[-1] = E1; S = s.side(T)
        # the stiffening truss: two chords either side, with a zigzag between them close up and a plain band from afar
        for o in (-g, g):
            P = np.array([s.off(t, o, -.9) for t in T]); Q = P - [0, 0, 4.3]
            s.cut(P, S, .7, .9); s.cut(Q, S, .7, .8)
            for a in range(len(T) - 1): s.add(box3(P[a] if a % 2 else Q[a], Q[a + 1] if a % 2 else P[a + 1], .42, .42), NEAR); s.add(box3(P[a], Q[a], .34, .34), NEAR)
            s.cut((P + Q) / 2, S, .25, 2.2, MID | FAR)
        for a in range(0, len(T), 2): s.add(box3(s.off(T[a], -g, -5.0), s.off(T[a], g, -5.0), .5, .6), NEAR)
        s.cut(np.array([s.off(t, 0, -2.6) for t in T]), S, W * .8, 1.6)
        # towers: two legs, crossed bracing above the deck and below it
        for t in (T0, T1):
            u = s.u(t); base = float(min(s.ground(*s.c(t)), 3.0)) if wet(s.c(t)) else float(s.ground(*s.c(t))); zd = s.z(t); foot = {}
            for o in (-g, g):
                q = s.off(t, o)[:2]; s.add(shaft([(base - 8, rect(q, u, 9.5, 7.5)), (base + 3.5, rect(q, u, 9.5, 7.5)), (base + 3.6, rect(q, u, 7, 6))]), 7, 10)
                s.add(shaft([(base + 3, rect(q, u, 5.2, 3.3)), (H - 1, rect(q, u, 3.7, 2.7)), (H, rect(q, u, 4.8, 3.4))]), 7)
            L = lambda o, z: np.array([*s.off(t, o)[:2], z]); panels = [(H - 13, H - 2.5), (zd + 17, zd + 27), (zd - 21, zd - 8.5)]
            for lo, hi in panels:
                for z in (lo, hi): s.bar(L(-g, z), L(g, z), 2.0, 2.0)
                m = (hi - lo) / 2 + lo; n = 2
                for j in range(n):
                    a, b = -g + 2 * g * j / n, -g + 2 * g * (j + 1) / n; s.add(box3(L(a, lo), L(b, hi), 1.0, 1.0), NEAR | MID); s.add(box3(L(a, hi), L(b, lo), 1.0, 1.0), NEAR | MID)
        # the two main cables and what hangs from them
        def cable(t, o):
            d = t - s.at
            if abs(d) <= h2: lo = s.z(s.at) + sag; return np.array([*s.off(t, o)[:2], lo + (H - lo) * (d / h2) ** 2])
            f = (abs(d) - h2) / sd; e = s.z(E0 if d < 0 else E1) + .6; return np.array([*s.off(t, o)[:2], H + (e - H) * f - 4 * 6.0 * f * (1 - f)])
        for o in (-g, g):
            for a, b, n in ((E0, T0, 14), (T0, T1, 40), (T1, E1, 14)):
                P = [cable(t, o) for t in np.linspace(a, b, n + 1)]
                for p, q in zip(P, P[1:]): s.wire(p, q, .32)
            for t in np.arange(E0 + 10, E1 - 9, 10.0):
                c = cable(t, o); d = s.off(t, o, -.6)
                if c[2] - d[2] > 1.6 and min(abs(t - T0), abs(t - T1)) > 5: s.wire(d, c, .09, NEAR | MID)
        for t, e in ((E0, -1), (E1, 1)):                                    # where the cables come down
            p, u = s.c(t), s.u(t); hh = float(s.ground(*p))
            for o in (-g, g): q = s.off(t, o)[:2]; s.add(shaft([(hh - 3, rect(q, u, 7.5, 5.0)), (s.z(t) - 6, rect(q, u, 5.0, 3.6)), (s.z(t) + 1.2, rect(q, u, 5.0, 3.6))]), 7, 10)
        s.piers([(s.first(), E0), (E1, s.last())], W, below, wet, k.get('approach', 54), 2); s.girder([(s.first(), E0), (E1, s.last())], W)
        for t in (T0, T1): s.clear.append(Point(*s.c(t)).buffer(W / 2 + 14))
    def first(s): return s.lands()[0]
    def last(s): return s.lands()[1]
    def lands(s):
        a = s.zm - np.array([float(s.ground(*q)) for q in s.m]); i = np.nonzero(a > 4.5)[0]; return (float(s.t[i[0]]), float(s.t[i[-1]])) if len(i) else (0.0, 0.0)
    def girder(s, ranges, W, tint=10, o=0.0):
        for a, b in ranges:
            if b - a < 10: continue
            T = np.linspace(a, b, max(2, int((b - a) / 10) + 1)); s.cut(np.array([s.off(t, o, -1.9) for t in T]), s.side(T), W * .72, 2.0, 7, tint)

    def stayed(s, below, wet):
        k = s.k; h2, sd = k['main'] / 2, k['side']; T0, T1 = s.at - h2, s.at + h2; E0, E1 = T0 - sd, T1 + sd; H = k['tower']; W = k['deck']; e = W / 2; n = k.get('stays', 10)
        T = np.arange(E0, E1 + 1, 8.0); T[-1] = E1; S = s.side(T)
        for o in (-e, e): s.cut(np.array([s.off(t, o, -1.3) for t in T]), S, 1.5, 2.6)          # edge girders
        for t in T[::1]: s.add(box3(s.off(t, -e, -1.6), s.off(t, e, -1.6), .7, 1.5), NEAR)
        for o in (-1, 1): s.cut(np.array([s.off(t, o * (e / 2 + s.apart / 8), -1.5) for t in T]), S, e * .55, 1.0, MID | FAR)
        for t in (T0, T1):
            c = s.c(t); u = s.u(t); a = math.atan2(u[1], u[0]) + math.pi / 8; base = float(s.ground(*c)); w = wet(c); zd = s.z(t); lo = (min(base, 1.0) - 9) if w else base - 3
            s.add(shaft([(lo, rect(c, u, 17, 21)), (max(base, 2.0) + 1.5, rect(c, u, 17, 21))]), 7, 10)
            r = lambda z: 5.0 + (2.5 - 5.0) * (z - base) / (H - base)       # one slim mast, eight-sided, between the two decks
            Z = [lo, base + 1, zd, zd + (H - zd) * .55, H - 9, H - 2.5]
            for z0, z1 in zip(Z, Z[1:]): s.add(shaft([(z0, ring(c, r(z0), 8, a)), (z1, ring(c, r(z1), 8, a))]), 7)
            s.add(shaft([(H - 2.5, ring(c, r(H - 2.5), 8, a)), (H, ring(c, 1.1, 8, a))]), 7)
            for o in (-1, 1): s.add(box3(np.array([*c, zd - 3.2]), s.off(t, o * e, -3.2), 3.4, 2.2), 7)
            for way, far in ((-1, sd if t == T0 else h2), (1, h2 if t == T0 else sd)):
                for j in range(n):
                    d = 14 + (far - 18) * j / (n - 1); up = H - 7 - (n - 1 - j) * (H - zd) * .021
                    for o in (-e, e):
                        q = s.off(t + way * d, o, .2); p = np.array([*c, up]); s.wire(q, p, .17)
            s.clear.append(Point(*c).buffer(24))
        for j in range(len(s.lines)):                                       # the viaducts that lead up to it
            k = s.alone(j, s.zf); x = sorted(k.A.project(Point(*s.c(t))) for t in (E0, E1)); r = [(k.first(), x[0]), (x[1], k.last())]; w = s.k.get('lane', 15.0); k.piers(r, w, below, wet, s.k.get('approach', 0), 1); k.girder(r, w)
        for t in (E0, E1):
            for o in (-1, 1): q = s.off(t, o * e * .62)[:2]; u = s.u(t); hh = float(s.ground(*q)); s.add(shaft([(hh - 3, rect(q, u, 4.6, 7.5)), (s.z(t) - 2.4, rect(q, u, 3.8, 6.5))]), 7, 10)

    def arches(s, below, wet):
        """Pairs of arches, one either side, leaning out and passing through the deck down to the ground."""
        k = s.k; W = k['deck']; n = k['count']; L = s.A.length; a0, a1 = k.get('from', 0), L - k.get('to', 0); step = (a1 - a0) / n; lean = math.tan(math.radians(k.get('lean', 9)))
        J = k.get('joints') or [a0 + step * i for i in range(n + 1)]; rise = k.get('rises') or [k['rise']] * n; a0, a1 = J[0], J[-1]
        T = np.linspace(a0, a1, int((a1 - a0) / 10) + 1); s.cut(np.array([s.off(t, 0, -1.7) for t in T]), s.side(T), W * .9, 1.6)
        for i in range(n):
            m = (J[i] + J[i + 1]) / 2; sp = J[i + 1] - J[i]; H = rise[i]; half = sp * (.40 if H > 15 else .36); X = np.linspace(-sp / 2, sp / 2, 25)
            for o in (-1, 1):
                P, S = [], []
                for x in X:
                    h = H * (1 - (x / half) ** 2); q = s.off(m + x, o * (W / 2 + 1.0 + lean * h), h); g = float(s.ground(q[0], q[1])); q[2] = max(q[2], g - 1.5); P.append(q); u = s.u(m + x); S.append([-u[1] * o, u[0] * o, lean])
                P, S = np.array(P), np.array(S); s.cut(P, S, 2.9, 2.2, NEAR | MID); s.cut(P[::2], S[::2], 3.1, 2.4, FAR)
                for x in np.arange(-half + 7, half - 6, 6.0):
                    h = H * (1 - (x / half) ** 2)
                    if h > 2: s.wire(s.off(m + x, o * (W / 2 - .2), .3), s.off(m + x, o * (W / 2 + 1.0 + lean * h), h), .06, NEAR | MID)
        for i in range(n + 1):
            t = J[i]; q = s.c(t); u = s.u(t); h = float(s.ground(*q))
            if s.z(t) - h < 4: continue
            for o in (-1, 1): p = s.off(t, o * (W / 2 - 3.5))[:2]; s.add(shaft([(h - 2, rect(p, u, 4.2, 3.6)), (s.z(t) - 2.2, rect(p, u, 2.8, 3.0))]), 7)

    def arch(s, below, wet):
        """Arches under the deck: two ribs, posts from the ribs to the deck, and a solid pier between one arch and the next."""
        k = s.k; W = k.get('deck') or 12.0; L = s.A.length; h = np.array([float(s.ground(*q)) for q in s.m]); air = s.zm - h
        ok = np.nonzero(air > k.get('air', 3.5))[0]
        if len(ok) < 2: return
        a0, a1 = float(s.t[ok[0]]), min(float(s.t[ok[-1]]), L); a0, a1 = k.get('from', a0), L - k['to'] if 'to' in k else a1; n = k['count']
        if 'main' in k and n > 1:                                           # one long span over the lowest ground, the rest alike
            low = s.t[ok][np.argmin(h[ok])] if 'at' not in k else s.at; M = k['main']; b0, b1 = max(a0, low - M / 2), min(a1, low + M / 2); w = (a1 - a0 - M) / (n - 1); l = int(round((b0 - a0) / w)); l = min(max(l, 0), n - 1)
            J = [a0 + (b0 - a0) * i / l for i in range(l)] if l else []; r = n - 1 - l; J += [b0, b1] + [b1 + (a1 - b1) * (i + 1) / r for i in range(r)]
        else: J = list(np.linspace(a0, a1, n + 1))
        def clear(x): c, w = s.c(x), s.u(x); w = np.array([-w[1], w[0]]) * W * .42; return all(below.free(c + w * o, 2.0, s.z(x)) for o in (-1, -.5, 0, .5, 1))
        for i, x in enumerate(J):                                           # no pier in the middle of a road
            most = .3 * min([b - a for a, b in zip(J, J[1:])][max(0, i - 1):i + 1]); J[i] = next((x + o for o in sorted(np.arange(-most, most + .1, 2.0), key=abs) if clear(x + o)), x)
        a0, a1 = J[0], J[-1]; lo, hi = s.lands()
        if 'from' in k or 'to' in k: r = [(lo, a0), (a1, hi)]; s.piers(r, W, below, wet, k.get('approach', 15), max(2, int(W / 9)), s.tint); s.girder(r, W, s.tint)
        g = W / 2 - 1.1; ribs = [-g, g] if W < 30 else [-g, -g / 3, g / 3, g]
        for x0, x1 in zip(J, J[1:]):
            sp = x1 - x0; m = (x0 + x1) / 2; crown = s.z(m) - 2.6; X = np.linspace(x0 + 1.2, x1 - 1.2, 19); foot = max(float(s.ground(*s.c(x0))), float(s.ground(*s.c(x1)))) + .5; low = max(foot, crown - sp * .46); f = np.sqrt(np.maximum(0, 1 - ((X - m) / (sp / 2)) ** 2)) * .55 + .45 * (1 - ((X - m) / (sp / 2)) ** 2)
            zc = low + (crown - low) * f
            for o in ribs:
                P = np.array([[*s.off(t, o)[:2], zz] for t, zz in zip(X, zc)]); S = s.side(X); s.cut(P, S, 2.0, 1.5, NEAR | MID); s.cut(P[::2], S[::2], 2.2, 1.8, FAR)
                q = max(2, int(round(sp / 5.2)))
                for j in range(1, q):
                    t = x0 + sp * j / q; zz = float(np.interp(t, X, zc)); top = s.z(t) - 1.2
                    if top - zz > 1.2: s.add(shaft([(zz - .3, rect(s.off(t, o)[:2], s.u(t), .75, 1.1)), (top, rect(s.off(t, o)[:2], s.u(t), .75, 1.1))]), NEAR if j % 2 else NEAR | MID)
        for i, x in enumerate(J):
            q = s.c(x); u = s.u(x); hh = float(s.ground(*q)); tall = s.z(x) - hh
            if tall < 2: continue
            b = min(6.0, 2.6 + tall * .075); base = (min(hh, 1.0) - 8) if wet(q) else hh - 3; s.add(shaft([(base, rect(q, u, b, W + .8)), (hh + tall * .45, rect(q, u, b * .72, W - .2)), (s.z(x) - 1.1, rect(q, u, b * .6, W - .4))]), 7)
        T = np.linspace(a0, a1, int((a1 - a0) / 8) + 2); s.cut(np.array([s.off(t, 0, -1.5) for t in T]), s.side(T), W * .94, .9); s.span = (a0, a1)

def join(parts):
    """The lines of one carriageway, in order and head to tail."""
    C = [shapely.get_coordinates(g)[:, :2] for g in parts]
    if len(C) > 1 and min(np.hypot(*(C[0][0] - C[1][0])), np.hypot(*(C[0][0] - C[1][-1]))) < min(np.hypot(*(C[0][-1] - C[1][0])), np.hypot(*(C[0][-1] - C[1][-1]))): C[0] = C[0][::-1]
    out = C[0]
    for c in C[1:]:
        if np.hypot(*(out[-1] - c[-1])) < np.hypot(*(out[-1] - c[0])): c = c[::-1]
        out = np.vstack([out, c[1:] if np.hypot(*(out[-1] - c[0])) < .5 else c])
    return out

if __name__ == '__main__':
    import osmium
    GEO = sys.argv[1]; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    from geo import W, S, E, N
    out = {}
    for o in osmium.FileProcessor(GEO + '/osm/region.osm.pbf', osmium.osm.NODE | osmium.osm.WAY).with_locations().with_filter(osmium.filter.EntityFilter(osmium.osm.WAY)).with_filter(osmium.filter.KeyFilter('bridge')):
        t = o.tags
        if t.get('bridge') == 'no' or not (t.get('highway') or t.get('railway')): continue
        try: c = [[round(n.lon, 7), round(n.lat, 7)] for n in o.nodes]
        except Exception: continue
        if len(c) < 2 or not (W < c[0][0] < E and S < c[0][1] < N or W < c[-1][0] < E and S < c[-1][1] < N): continue
        out[o.id] = dict(c=c, **{k: t[k] for k in ('highway', 'construction', 'railway', 'name', 'lanes', 'layer', 'oneway') if k in t})
    json.dump(out, open(GEO + '/osm/bridges.json', 'w')); print('bridge ways', len(out))
