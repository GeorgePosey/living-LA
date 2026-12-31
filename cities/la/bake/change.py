"""The fire areas before the fires and as they are being rebuilt, as a layer of its own beside the tiles.
  change.py <G> <OUT> [--fresh] [--force]   asks the county and the city for their permits (once, or again with --fresh), writes
                                            <OUT>/change/meta.json and one <OUT>/change/<tx>_<ty>.bin.gz per kilometre
Needs the baked city in <OUT>, <G>/survey from the bake, and <G>/survey/<id>-tags.json from before.py.

  before    every building the inspectors found destroyed, and the few that a photo shows to be gone (checked.json), as OpenStreetMap had it on the day before: outline, measured height, year
  now       what is finished, under construction, or has its permit: from Los Angeles County's rebuilding records for the land it
            governs itself, and from the City of Los Angeles' permits and inspections in the city. The four smaller cities the
            fires reached (Malibu, Pasadena, Sierra Madre, Arcadia) publish no record by lot that could be found: what was lost
            there is said to have none, and nothing new is drawn

Neither publishes plans, so a new house is drawn on the outline of the one it replaces, as high as its permit says, or as the
floors the permit speaks of. Owners' names and mailing addresses are in the county's records; they are not asked for and not kept.
A refresh that finds far fewer homes on the way than the last one did stops without writing, unless told --force.

A tile is in the format of the others (tools/bake/codec.py), with four meshes in the layout of a building tile: p a i before,
np na ni finished (tint 9, white, so that they are told from what the fire left), cp ca ci under construction, qp qa qi with a permit and no more. Its head lists what can be picked:
  was, now: [x0, z0, x1, z1, base, top, stage, card]     in metres from the city's centre, z to the south; cards: what each says.
A card of before also says how its lot is doing: s, as in LOT below; o, the stage a second home or a small building has
reached where the main building is not as far, and m, the main building's own, if it has one (-1, an application); and c, the city, where no record was found. Its height is left out where
the map of before had none and one was assumed, and t says that its outline is from today's map."""
import collections, datetime, hashlib, json, os, re, shutil, ssl, sys, time, urllib.error, urllib.parse, urllib.request, zoneinfo
from concurrent.futures import ThreadPoolExecutor
import certifi, numpy as np, shapely
from shapely import STRtree
from shapely.geometry import Polygon
import codec, permits, surveys
from forms import BMesh, obb, rnd01, shape
from geo import CITY_DIR, TILE, fwd, inv

G, OUT = sys.argv[1], sys.argv[2]; FRESH = '--fresh' in sys.argv; SRC = f'{G}/rebuild'; os.makedirs(SRC, exist_ok=True)
log = lambda *a: print(time.strftime('%H:%M:%S'), *a, flush=True)
FIRES = [dict(id='eaton', fire='Eaton', name='Altadena', county=('Unincorporated',), view=dict(x=11350, z=-15900, dist=2100, az=20, tilt=42)),
         dict(id='palisades', fire='Palisades', name='Pacific Palisades', county=('Unincorporated',), view=dict(x=-25490, z=330, dist=2100, az=20, tilt=42))]
LOT = {3: 'finished', 2: 'under construction', 1: 'permit issued', -1: 'applied, no permit yet', 0: 'no application found', 8: 'shared lots', 9: 'no record found'}
BY_HAND = json.load(open(f'{CITY_DIR}/bake/checked.json', encoding='utf8')); MENDED = [shapely.Point(*np.ravel(fwd(*c['at']))) for c in BY_HAND['buildings'] if c['is'] == 'stands' and 'record' in c]; SIZE = {c['permit']: c['area'] for c in BY_HAND['areas']}; ONCE = {(c['lot'], c['kind']): (c['permits'], c['homes']) for c in BY_HAND['homes']}; BY_HAND = BY_HAND['permits']   # looked into one at a time
CHECKED = {c['permit']: c['lot'] for c in BY_HAND}; REBUILDS = {c['permit'] for c in BY_HAND if c.get('rebuilds')}; READ = {c['permit']: ({'House': 0, 'Second home on the lot': 1}.get(c['kind'], 2), c['kind']) for c in BY_HAND if 'kind' in c}   # None is not a rebuilding
SURVEYS = {s['id']: s for s in json.load(open(f'{CITY_DIR}/bake.json', encoding='utf8'))['surveys']}
KINDS = {v: k for s in SURVEYS.values() for k, v in s.get('say', {}).items()}   # the inspectors' own word for a kind of building

# ---------------------------------------------------------------- the county's records
TLS = ssl.create_default_context(cafile=certifi.where())   # the city's certificate is not in every system's own list
B = 'https://services.arcgis.com/RmCCgQtiZLDCtblq/arcgis/rest/services/'
def ask(url, **q):
    for k in range(4):
        try:
            with urllib.request.urlopen(url + '?' + urllib.parse.urlencode(dict(q, f='json')), timeout=60, context=TLS) as r: d = json.load(r)
            if 'error' not in d: return d
        except OSError: pass
        time.sleep(1 + 2 * k)
    raise SystemExit('no answer from ' + url)
def layer(name, fields, where, base=B, key='OBJECTID'):
    f = f'{SRC}/{name}.json'
    if os.path.exists(f) and not FRESH: return json.load(open(f))
    u = f'{base}{name}/FeatureServer/0'; n = ask(u + '/query', where=where, returnCountOnly='true')['count']; edited = ask(u)['editingInfo']['dataLastEditDate'] / 1000
    page = lambda o: ask(u + '/query', where=where, outFields=fields, outSR=4326, geometryPrecision=7, orderByFields=key, resultOffset=o, resultRecordCount=1000)['features']
    with ThreadPoolExecutor(5) as ex: got = [r for p in ex.map(page, range(0, n, 1000)) for r in p]
    assert len(got) == n, f'{name}: got {len(got)} of {n}'
    d = dict(edited=datetime.datetime.fromtimestamp(edited, zoneinfo.ZoneInfo('America/Los_Angeles')).strftime('%Y-%m-%d'), rows=got); json.dump(d, open(f + '.part', 'w')); os.replace(f + '.part', f); log(name, n, 'rows, as of', d['edited']); return d
LOTS = layer('Parcels_Debris_Removal_Public', 'OBJECTID,AIN,FIRE_NAME,DAMAGE,LCITY,REBUILD_PROGRESS', "DAMAGE LIKE 'Destroyed%'")
CASES = layer('EPICLA_Eaton_Palisades', 'OBJECTID,CASENUMBER,DESCRIPTION,MAIN_AIN,ISSUANCE_DATE,LAST_INSPECTION_DATE,COMPLETE_DATE,STATUS,REBUILD_PROGRESS,STRUCT_TYPE_DISP', '1=1')
PLANS = ('Rebuild Applications Received', 'Building Plans Approved', 'Zoning Reviews Cleared', 'Full Building Plans Received')
# ---------------------------------------------------------------- today's footprints there: some of what was lost is only on them
def standing(i):
    f = f'{SRC}/today-{i}.npz'
    if not os.path.exists(f):
        import duckdb
        P = json.load(open(f'{G}/survey/{i}.json'))['points']; w, s, e, n = min(p[0] for p in P) - .001, min(p[1] for p in P) - .001, max(p[0] for p in P) + .001, max(p[1] for p in P) + .001; g, h = [], []
        q = duckdb.connect().execute(f"select wkb, height from '{G}/overture/building.parquet'")
        while r := q.fetchmany(200000):
            a = shapely.from_wkb([bytes(x[0]) for x in r]); b = shapely.bounds(a); k = np.where((b[:, 2] > w) & (b[:, 0] < e) & (b[:, 3] > s) & (b[:, 1] < n))[0]; g += list(shapely.to_wkb(a[k])); h += [r[j][1] or 0 for j in k]
        np.savez(f, g=np.array(g, dtype=object), h=np.array(h, 'f4')); log(i, len(g), "of today's footprints")
    d = np.load(f, allow_pickle=True); return shapely.transform(shapely.from_wkb(d['g']), lambda c: np.column_stack(fwd(c[:, 0], c[:, 1]))), d['h']
def lost_in(F):
    """(today's footprints, their heights, those that are gone, the outlines of what was lost), as the bake has them."""
    p, h = standing(F['id']); x, hx, k = surveys.extra(G, [SURVEYS[F['id']]], p); p = np.concatenate([p, x]); h = np.r_[h, [h[j] if j >= 0 else v or 0 for v, j in zip(hx, k)]]
    gone, _, lost, _ = surveys.match(G, [SURVEYS[F['id']]], p); return p, h, gone, lost
LOST = {F['id']: lost_in(F) for F in FIRES}

# ---------------------------------------------------------------- the lots they stood on
# The county's list is asked for the lots where inspectors found a building destroyed. A photo shows some to be gone on other lots:
# those are asked for by place. What the county says there of the lot as a whole may be about the house that stands, so it is not used.
def ground_of(f): return shapely.make_valid(shapely.union_all([Polygon(np.column_stack(fwd(*np.array(r).T))) for r in f['geometry']['rings'] if len(r) > 3]))
def others():
    P = [ground_of(f) for f in LOTS['rows'] if f.get('geometry')]; T = STRtree(P)
    on = lambda q: sum(q.intersection(P[k]).area for k in T.query(q, predicate='intersects')) >= .5 * q.area
    c = [q.representative_point() for *_, l in LOST.values() for q, _ in l if not on(q)]; at = sorted([round(float(v), 6) for v in inv(p.x, p.y)] for p in c); f = f'{SRC}/lots-by-place.json'
    if os.path.exists(f) and not FRESH and (d := json.load(open(f)))['at'] == at: return d['rows']
    got = {}
    for k in range(0, len(at), 25):
        for r in ask(B + 'Parcels_Debris_Removal_Public/FeatureServer/0/query', where="DAMAGE NOT LIKE 'Destroyed%' OR DAMAGE IS NULL", geometry=json.dumps(dict(points=at[k:k + 25], spatialReference=dict(wkid=4326))), geometryType='esriGeometryMultipoint', inSR=4326, spatialRel='esriSpatialRelIntersects', outFields='OBJECTID,AIN,FIRE_NAME,DAMAGE,LCITY', outSR=4326, geometryPrecision=7)['features']: got[r['attributes']['AIN']] = r
    json.dump(dict(at=at, rows=list(got.values())), open(f, 'w')); log(len(got), 'other lots under', len(at), 'outlines'); return list(got.values())
OTHER = others(); BESIDE = {r['attributes']['AIN'] for r in OTHER}
for r in OTHER: r['attributes']['REBUILD_PROGRESS'] = None
LOTS['rows'] = LOTS['rows'] + OTHER

STAGE = {'Building Permits Issued': 1, 'Rebuild In Construction': 2, 'Construction Completed': 3}
# lots where a building has its final approval after a visit. A final approval that no visit led to counts only beside such a one, as
# that of the garage of a finished house; by itself it is more likely a slip
SURE = {a['MAIN_AIN'] for a in (c['attributes'] for c in CASES['rows']) if a['STATUS'] == 'Finaled' and a['LAST_INSPECTION_DATE']}
def step(a):
    """How far a county permit has come, from the facts in its record: its final approval, a visit by an inspector, the day it was
    issued. The county's one word for it, REBUILD_PROGRESS, says "completed" of some that are still being reviewed."""
    return 0 if a['STATUS'] == 'Withdrawn' else 3 if a['STATUS'] == 'Finaled' and a['MAIN_AIN'] in SURE else 2 if a['LAST_INSPECTION_DATE'] else 1 if a['ISSUANCE_DATE'] else -1
far = lambda s: (0, -1, 1, 2, 3).index(s)
KIND = {'SFR': (0, 'House'), 'MFR': (0, 'Homes'), 'Non-Residential': (0, 'Building'), 'ADU': (1, 'Second home on the lot'), 'Accessory Structure': (2, 'Garage or other small building'), 'Miscellaneous': (2, 'Other small building')}
NUM = {'ONE': 1, 'SINGLE': 1, '1': 1, 'TWO': 2, '2': 2, 'THREE': 3, '3': 3}
def floors(t): m = re.search(r'\b(ONE|TWO|THREE|SINGLE|1|2|3)\)?[\s-]*(?:\(\d\)\s*)?-?\s*STOR(?:Y|IES)', t); return NUM[m[1]] if m else None
day = lambda ms: time.strftime('%Y-%m-%d', time.gmtime(ms / 1000)) if ms else None

# ---------------------------------------------------------------- the city's: permits issued, applied for, and the inspectors' visits
# A house that is put back on its old foundation is filed as an addition or an alteration; the description says that it is rebuilt.
ZIPS = "zip_code in('90272','90049','90402','90290') and permit_group='Building' and permit_type in('Bldg-New','Bldg-Addition','Bldg-Alter/Repair')"
# Where it does not say so, somebody has to look: what is marked as a wildfire project and was not read is told of at the end.
told = lambda c: c['permit_type'] == 'Bldg-New' or 'REBUIL' in c['work_desc'].upper() or c['permit_nbr'] in REBUILDS
UNREAD = []; unread = lambda v: UNREAD.extend(c for c in v if re.search('WILD ?FIRE|PALISADES FIRE', c['work_desc'].upper()))
def city(i, name, **q):
    f = f'{SRC}/{name}.json'
    if os.path.exists(f) and not FRESH: return json.load(open(f))
    u = f'https://data.lacity.org/resource/{i}.json'
    def get(p):
        for k in range(4):
            try:
                with urllib.request.urlopen(u + '?' + urllib.parse.urlencode(p), timeout=60, context=TLS) as r: return json.load(r)
            except urllib.error.HTTPError as e:
                if e.code < 429: raise SystemExit(f'{name}: {e.read()[:300]}')
                time.sleep(1 + 2 * k)
            except OSError: time.sleep(1 + 2 * k)
        raise SystemExit('no answer from ' + u)
    ps = q.pop('parts', [q]); got = []
    with ThreadPoolExecutor(5) as ex:
        for r in ex.map(lambda p: get({**p, '$limit': 50000}), ps): assert len(r) < 50000, name + ': more rows than were asked for'; got += r
    json.dump(got, open(f + '.part', 'w')); os.replace(f + '.part', f); log(name, len(got), 'rows'); return got
COLS = 'permit_nbr,permit_type,apn,use_desc,issue_date,status_desc,cofo_date,status_date,square_footage,height,work_desc,lat,lon,refresh_time'
ASKS = 'permit_nbr,permit_type,apn,use_desc,status_desc,work_desc,lat,lon'
def tidy(l):
    for c in l: c['apn'] = CHECKED.get(c['permit_nbr'], c.get('apn') or ''); c['work_desc'] = c.get('work_desc') or ''; c['use_desc'] = c.get('use_desc') or ''
    return [c for c in l if c['apn']]
ISSUED = tidy(city('pi9x-tg5x', 'la-permits', **{'$select': COLS, '$where': ZIPS + " and issue_date>'2025-01-07'"}))
ASKED = tidy(city('gwh9-jnip', 'la-asked', **{'$select': ASKS, '$where': ZIPS + " and submitted_date>'2025-01-07'"}))
# A change to a permit has a number of its own, 25010-30001-01631 or, from another office, 25010-20001-01631 to 25010-30000-01631. They
# are one building, and it is finished when the first is: a change that is closed says only that the change was looked at. The first may
# be from before the fire, and a change to it need not say that a house is rebuilt: a change to a new building is enough.
AT = {r['attributes']['AIN'] for r in LOTS['rows']}; is_first = lambda n: n[7:11] == '0000'
def families(l):
    d = collections.defaultdict(list)
    for c in l:
        if c['apn'] in AT or '*' in c['apn']: d[c['permit_nbr'][:5], c['permit_nbr'][12:], c['apn']].append(c)
    return d
def firsts(d, i, name, cols):
    """The first permit of each family that lacks it: of the same lot, or else of the same office."""
    miss = [k for k, v in d.items() if not any(is_first(c['permit_nbr']) for c in v)]; ask_ = sorted({f'{y}-{o}0000-{n}' for y, n, _ in miss for o in range(1, 7)})
    got = collections.defaultdict(list)
    for c in tidy(city(i, name, parts=[{'$select': cols, '$where': 'permit_nbr in(' + ','.join(f"'{x}'" for x in ask_[k:k + 80]) + ')'} for k in range(0, len(ask_), 80)])): got[c['permit_nbr'][:5], c['permit_nbr'][12:]].append(c)
    return {k: next((c for c in got[k[:2]] if c['apn'] == k[2]), None) or next((c for c in got[k[:2]] if c['permit_nbr'][6] in {x['permit_nbr'][6] for x in d[k]}), None) for k in miss}
_f = families(ISSUED); _b = firsts(_f, 'pi9x-tg5x', 'la-bases', COLS); DONE = re.compile('CofO Issued|CofO Corrected|CofC Issued|Permit Finaled')
FAMILY, BASE = {}, {}
for k, v in _f.items():
    b = next((c for c in v if is_first(c['permit_nbr'])), None) or _b.get(k)
    if not any(told(c) for c in v) and not (b and b['permit_type'] == 'Bldg-New' and not DONE.match(b['status_desc'])): unread(v); continue
    n = b['permit_nbr'] if b else f"{v[0]['permit_nbr'][:7]}0000{v[0]['permit_nbr'][11:]}"; FAMILY[n] = v; BASE[n] = b
_f = families(ASKED); _b = firsts(_f, 'gwh9-jnip', 'la-asked-bases', ASKS); ASKED = []
for k, v in _f.items():
    b = _b.get(k); l = [c for c in v if told(c) or b and b['permit_type'] == 'Bldg-New' and not DONE.match(b['status_desc'])]; ASKED += l
    if not l: unread(v)
# a visit since the fire that found work to look at; not one that was only booked, cancelled, or made before the work
_n = sorted({c['permit_nbr'].replace('-', ' ') for v in FAMILY.values() for c in v} | {k.replace('-', ' ') for k in FAMILY})
WORK = "inspection_date>'2025-01-07' and inspection_result in('Approved','Partial Approval','Conditional Approval','Corrections Issued','Partial Inspection','Completed') and inspection not in('Pre-Inspection','Grading Pre-Inspection','Public Counter','Special/Order Compliance','Inspection','Verify Sprinkler Sign Off')"
SEEN = {r['permit'].replace(' ', '-') for r in city('9w5z-rg2h', 'la-seen', parts=[{'$select': 'permit,max(inspection_date) as last', '$group': 'permit', '$where': 'permit in(' + ','.join(f"'{p}'" for p in _n[k:k + 80]) + ') and ' + WORK} for k in range(0, len(_n), 80)])}
def city_kind(u):
    if re.search('Patio|Temporary|Shade|Fence', u): return None
    if re.search('Dwelling - Single|Duplex|Apartment|Condo|Townho', u): return 0, 'House' if 'Single' in u else 'Homes'
    if re.search('Accessory Dwelling|Living Quarters|Guest', u): return 1, 'Second home on the lot'
    if re.search('Garage|Carport|Recreation|Storage|Workshop|Cabana|Miscellaneous', u): return 2, 'Garage or other small building'
    return 0, 'Building'
DEAD = re.compile('Refund|.*Expired|.*Withdrawn|.*Revoke|.*Cancel')
def city_building(n, v):
    """One building of the city's, from its permit and the changes to it: its lot, stage, kind and what its card says; or None."""
    v = sorted((c for c in v if not DEAD.match(c['status_desc'])), key=lambda c: c['permit_nbr']); b = BASE.get(n)
    if not v or b and b['status_desc'] == 'Permit Closed': return None          # closed without a certificate: another permit took its place
    c = b if b and (b in v or b['permit_type'] == 'Bldg-New') else next((c for c in v if c['permit_type'] == 'Bldg-New'), v[0]); new = c['permit_type'] == 'Bldg-New'
    # a new house with a second home or a garage attached is often filed under the smaller of the two: the description has both. Of a
    # change to work on a house, the first permit may say what the change does not
    def read(c): k = city_kind(c['use_desc']); return permits.built(c['work_desc'], k) if k and (k[0] or c['permit_type'] != 'Bldg-New') else k
    k = min(filter(None, (read(c), b and not new and read(b))), default=None, key=lambda k: k[0])
    if not k: return None
    done = b and DONE.match(b['status_desc']) and (b.get('cofo_date') or b['status_date'])[:10] > '2025-01-07'; s = 3 if done else 2 if n in SEEN or any(x['permit_nbr'] in SEEN for x in v) else 1
    old = b and b['issue_date'][:10] < '2025-01-08'; own = new and not old      # of an addition the figures are the part's, not the whole's; those of a permit from before the fire may be out of date
    h = num(c.get('height')) if own else None; first = b if own and b else min(v, key=lambda x: x['issue_date'])
    return dict(n=n, apn=c['apn'], at=(float(c['lon']), float(c['lat'])) if c.get('lat') else None, s=s, r=k[0], k=k[1], f=None if old else floors(c['work_desc'].upper()), a=round(num(c.get('square_footage')) or 0) or None if own else None, h=h * .3048 if h and 6 < h < 80 else None, src=1, i=first['issue_date'][:10], e=1 if old else None, d=(b.get('cofo_date') or b['status_date'])[:10] if s == 3 else None)
num = lambda v: float(v) if v and re.match(r'\d+(\.\d+)?$', str(v)) and float(v) > 0 else None

CITY = [b for b in (city_building(n, v) for n, v in FAMILY.items()) if b]

# ---------------------------------------------------------------- Pasadena's: a list of its own, which does not say whether work has begun
PASADENA = layer('Eaton_Fire_Rebuild_Permits', 'ID,PARCEL_NUMBER,PERMIT_STATUS,WORK_CLASS,PERMIT_TYPE,DESCRIPTION', '1=1', 'https://services2.arcgis.com/zNjnZafDYCAJAbN0/arcgis/rest/services/', 'ID')
# "Complete" is said of applications: the city's other list, Red_Tagged_Permit_Status, has the same permits as approved and not yet issued
PAS = {'Issued': 1, 'In Review': -1, 'Complete': -1, 'Finaled': 3}

# ---------------------------------------------------------------- the ground, as the page has it
META = json.load(open(f'{OUT}/meta.json')); _sq = {}
def height(x, n):
    c = (np.asarray(x) - META['gx0']) / META['cell']; r = (np.asarray(n) - META['gn0']) / META['cell']; o = np.empty(len(c))
    for k, (u, v) in enumerate(zip(c, r)):
        i, j = int(u // 512), int(v // 512)
        if (i, j) not in _sq: _sq[i, j] = np.cumsum(codec.read(f'{OUT}/h/{i}_{j}.bin.gz')[1]['h'].reshape(515, 515).astype('i4'), axis=1).astype('u2') / 16
        q = _sq[i, j]; a, b = u - i * 512 + 1, v - j * 512 + 1; s, t = int(a), int(b); a -= s; b -= t
        o[k] = (q[t, s] * (1 - a) + q[t, s + 1] * a) * (1 - b) + (q[t + 1, s] * (1 - a) + q[t + 1, s + 1] * a) * b
    return o

# ---------------------------------------------------------------- one fire at a time
TILES = {}; AREAS = []; AUDIT = {}
def tile(c):
    k = (int(c.x // TILE), int(c.y // TILE))
    if k not in TILES:
        f = f'{OUT}/b/{k[0]}_{k[1]}.bin.gz'; y0 = codec.read(f)[0].get('y0', 0) if os.path.exists(f) else 0
        TILES[k] = dict(y0=y0, was=BMesh(y0), done=BMesh(y0), way=BMesh(y0), may=BMesh(y0), w=[], n=[], cards=[])
    return TILES[k], k[0] * TILE + 500, k[1] * TILE + 500
def style(kind, h, area, r):
    if re.search('school|church|hospital|college', kind, re.I): return 7
    if re.search('commercial|mixed', kind, re.I): return 3 if r < .5 else 9
    return 6 if area > 900 and h < 11 else (0 if r < .88 else 3)
def minor(kind): return kind is None or surveys.small(kind)   # an outbuilding, or a building nobody inspected
def ring(p):
    """The outline in decimetres from the north-west corner of its box: a click is tested against it, because the box of a house that stands at an angle covers part of its neighbors."""
    x0, _, _, n1 = p.bounds; c = shapely.get_coordinates(p.exterior.simplify(.3))[:-1]; return np.round(np.column_stack([c[:, 0] - x0, n1 - c[:, 1]]) * 10).astype(int).ravel().tolist()
def put(which, p, h, sty, tint, stage, card, exact=True):
    o = obb(p)
    if o is None or not h: return False
    T, ox, on = tile(p.centroid); c = shapely.get_coordinates(p); z0 = float(height(c[:, 0], c[:, 1]).min()); r = rnd01(p.centroid.x, p.centroid.y)
    v, i = shape(p, o, z0, h, sty, r); T[which].add(v, z0, sty, r, i, z0 + h, ox, on, tint)
    x0, n0, x1, n1 = p.bounds; T['cards'].append(card); T['w' if which == 'was' else 'n'].append([round(x0, 1), round(-n1, 1), round(x1, 1), round(-n0, 1), round(z0, 1), round(z0 + h, 1), stage, len(T['cards']) - 1, *([ring(p)] if exact else [])]); return True

for F in FIRES:
    *today, gone, lost = LOST[F['id']]
    tags = [(Polygon(np.column_stack(fwd(*np.array(c).T))), t) for c, t in json.load(open(f"{G}/survey/{F['id']}-tags.json"))]; tt = STRtree([p for p, _ in tags])
    own = STRtree(today[0])
    # where something of today's map still stands on an outline, a click is for what stands there
    up = [g for k, g in enumerate(today[0]) if k not in gone]; ut = STRtree(up); under = lambda q: sum(shapely.intersection(up[k], q).area for k in ut.query(q, predicate='intersects')) > .3 * q.area
    def said(q):
        """What the map of before says of this building: of the same outline, not of the one beside it."""
        like = lambda k: tags[k][0].intersection(q).area / tags[k][0].union(q).area
        best = max((k for k in tt.query(q, predicate='intersects')), key=like, default=None); return tags[best][1] if best is not None and like(best) > .5 else {}
    lots = [(ground_of(f), f['attributes']) for f in LOTS['rows'] if f['attributes']['FIRE_NAME'] == F['fire'] and f.get('geometry')]
    # a lot whose one lost building has been repaired has lost none
    lots = [(p, a) for p, a in lots if not any(p.contains(m) for m in MENDED) or any(p.contains(q.representative_point()) for q, _ in lost)]
    lt = STRtree([p for p, _ in lots]); on = collections.defaultdict(list); tall = 0; B_ = []
    # shared lots: condominiums mostly, and a mobile home park, many lots on one piece of ground. A permit there is for a building or for
    # all of them, and there may be several, so a card tells of the furthest of them and that it may be another building
    same = collections.defaultdict(list)
    for p, a in lots: same[p.normalize().wkb].append(a)
    CONDO = {a['AIN']: l[0]['AIN'] for l in same.values() if len(l) > 1 for a in l if a['LCITY'] in (*F['county'], 'Los Angeles', 'Pasadena')}; key = lambda ain: CONDO.get(ain, ain)
    for q, what in lost:
        t = said(q); h = float(t['height']) if re.match(r'\d+(\.\d+)?$', t.get('height', '')) else None; known = h is not None; tall += known
        if not t: h = next((float(today[1][k]) for k in own.query(q.representative_point(), predicate='intersects') if today[1][k] > 2), None)
        h = float(np.clip(h if h else 3.4 if q.area < 45 else 4.8, 2.6, 60)); y = t.get('start_date', '')[:4]; b = dict(p=q, h=h, known=known, what=what, kind=KINDS.get(what[3], what[3]), y=int(y) if y.isdigit() and not minor(KINDS.get(what[3], what[3])) else None); B_.append(b)
        hit = lt.query(q, predicate='intersects')                               # the lot that holds the most of it
        if len(hit): b['lot'] = lots[max(hit, key=lambda k: round(lots[k][0].intersection(q).area, 1))][1]; on[key(b['lot']['AIN'])].append(b)
    # ---- how each lot is doing: the furthest its main building has come, in the county's list of lots or of permits, the City of
    # Los Angeles' permits and visits, or Pasadena's list. A second home speaks for a lot without a main building, a garage does not
    by = collections.defaultdict(list); filed, chief_ = set(), set(); who = {a['AIN']: a for _, a in lots}; real, beside = collections.defaultdict(list), collections.defaultdict(list)
    field = lambda a: next((v for x, v in KIND.items() if (a['STRUCT_TYPE_DISP'] or '').startswith(x)), None)
    for a in (c['attributes'] for c in CASES['rows']):
        if a['MAIN_AIN'] and a['STATUS'] != 'Withdrawn': beside[a['MAIN_AIN']].append((a['CASENUMBER'], a['DESCRIPTION'], field(a)))
    # permits that repeat one text under one type: which is for the house, and which for the other building the text names
    same, twin = collections.defaultdict(list), {}
    for a in (c['attributes'] for c in CASES['rows']):
        if a['MAIN_AIN'] and step(a) and field(a) and a['CASENUMBER'] not in READ and a['REBUILD_PROGRESS'] in (*STAGE, *PLANS) and not permits.yard(a['DESCRIPTION']): same[a['MAIN_AIN'], permits.bare(a['DESCRIPTION'])].append(a)
    for l in same.values():
        for f in {field(a) for a in l}:
            m = sorted((a for a in l if field(a) == f), key=lambda a: a['CASENUMBER']); ks = len(m) > 1 and permits.split(m[0]['DESCRIPTION'], f, len(m), {field(a)[0] for a in l} - {f[0]})
            if not ks: continue
            # no house is finished by the order of filing alone
            if len({step(a) for a in m}) > 1 and step(m[[k[0] for k in ks].index(0)]) == 3: m.sort(key=lambda a: (0, -1, 1, 2, 3).index(step(a))); ks.sort(key=lambda k: k[0])
            twin |= {a['CASENUMBER']: (k, k not in ks[:i]) for i, (a, k) in enumerate(zip(m, ks))}
    for c in CASES['rows']:
        # what a permit is for decides what it says of a lot: a wall, a pool, or new windows in a house that stands put nothing back
        a = c['attributes']; n = a['CASENUMBER']; w = a['REBUILD_PROGRESS']; t = a['DESCRIPTION']; s = step(a)
        if w not in STAGE and w not in PLANS: continue                          # housing for the time being
        ain = key(CHECKED.get(n, a['MAIN_AIN']))
        if not s or not ain or permits.yard(t) or (a['STRUCT_TYPE_DISP'] or '').startswith('Repair') and n not in REBUILDS: continue
        if ain in BESIDE and n not in REBUILDS and permits.REPAIR.search(permits.clean(t)): continue
        real[ain].append(s)
        if ain not in who or who[ain]['LCITY'] == 'Los Angeles': continue
        k = READ.get(n) or permits.built(t, field(a)); given = field(a); filed.add(ain); say = lambda k: (floors((t or '').upper()), permits.area(t, k[1]))
        # the text may be the project's: which building of it the permit is for is in the county's field then, its size in what the text says of that one
        like = 0 if n in READ else permits.shared(t, given, [(u, f) for m, u, f in beside[a['MAIN_AIN']] if m != n])
        if n in READ and k[0] or k and (like == 2 or like and k[0] != given[0]):
            k = READ.get(n) or given; its = permits.part(t, k[1]); say = (lambda k: (floors(its or (t.upper() if n in READ else '')), permits.size(its or t, k[1]))) if k[0] else say
        if n in twin: k, one = twin[n]; its = permits.part(t, k[1]); say = lambda k: (floors(its or ''), permits.size(its or t, k[1]) if one else None) if k[0] else (floors(its or t.upper()) if permits.named(permits.clean(t))[0][2] == 0 else None, permits.area(t, k[1]))
        if s < 0 and k and k[0] == 0 and not permits.REPAIR.search(permits.clean(t)): chief_.add(ain)
        if s > 0 and k: f, sq = say(k); sq = SIZE.get(n, sq); by[ain].append(dict(n=n, s=s, r=k[0], k=k[1], f=f, a=sq, h=None, src=0, i=day(a['ISSUANCE_DATE']), d=day(a['COMPLETE_DATE']) if s == 3 else None))
    ground = {}
    for p, a in lots: ground.setdefault(CONDO.get(a['AIN']), p)
    ground.pop(None, None)
    def whole(apn, at):
        """The condominiums a permit for a whole building stands on: its lot number ends in stars, and its place is on their ground."""
        if '*' not in apn or not at: return None
        q = shapely.Point(*np.ravel(fwd(*at))); return next((k for k, p in ground.items() if k[:7] == apn[:7] and p.dwithin(q, 3)), None)
    for c in CITY:
        ain = whole(c['apn'], c['at']) or key(c['apn'])
        if ain in who and who[ain]['LCITY'] == 'Los Angeles': by[ain].append(dict(c))
    for c in ASKED:
        ain = whole(c['apn'], c.get('lat') and (float(c['lon']), float(c['lat']))) or key(c['apn'])
        if ain in who and who[ain]['LCITY'] == 'Los Angeles' and not DEAD.match(c['status_desc']) and not permits.yard(c['work_desc']):
            filed.add(ain); k = city_kind(c['use_desc'])
            if k and permits.built(c['work_desc'], k)[0] == 0: chief_.add(ain)
    for c in PASADENA['rows']:
        a = c['attributes']; ain = key(re.sub(r'\D', '', a['PARCEL_NUMBER'] or '')); t = a['DESCRIPTION'] or ''; s = PAS.get(a['PERMIT_STATUS'], -1)
        if ain not in who or who[ain]['LCITY'] != 'Pasadena': continue
        if permits.REPAIR.search(permits.clean(t)):                             # it can still name the application for what was lost: "(GARAGE ON BLD...)"
            if re.search(r'\((?:GARAGE|CAR ?PORT|ADU|SFR|HOUSE) ON BLD', t.upper()): filed.add(ain)
            continue
        if permits.yard(t): continue
        filed.add(ain); k = permits.built(t, (1, 'Second home on the lot') if 'ADU' in (a['WORK_CLASS'] or '') else (0, 'House') if '1 or 2' in (a['PERMIT_TYPE'] or '') else (0, 'Homes'))
        if s < 0 and k[0] == 0: chief_.add(ain)
        if s > 0: by[ain].append(dict(n=None, s=s, r=k[0], k=k[1], f=floors(t.upper()), a=permits.area(t, k[1]), h=None, src=2, i=None, d=None))
    def stage(ain):
        """The furthest that a home, or another main building, has come; a garage alone counts where no more than such a building was lost."""
        cs = by.get(ain, []); homes = [c for c in cs if c['r'] == 0] or [c for c in cs if c['r'] == 1]
        if cs and not homes and any(not minor(b['kind']) for b in on.get(ain, [])): return 1
        return max((c['s'] for c in homes or cs), default=-1 if ain in filed else 0)
    def lot(a):
        ain = a['AIN']; w = a['REBUILD_PROGRESS']; county = STAGE.get(w, -1) if w else 0
        # the county's word for a lot counts every permit whose pin is on it: walls and repairs too, by its one word for each, and a few of
        # the lot next door, where the pin is off. So it goes no further than what the records of the lot's own permits show
        county = min(county, max(real[ain], key=far, default=0), key=far)
        if ain in CONDO: return 8
        if a['LCITY'] in F['county']: return max([county, *([stage(ain)] if county < 1 else []), *(c['s'] for c in by.get(ain, []) if c['r'] == 0)], key=far)
        if a['LCITY'] in ('Los Angeles', 'Pasadena'): s = stage(ain); return s or county
        return county or 9
    def ahead(a):
        """Where a second home or a small building is further on than the main building: its stage, and the main building's."""
        if a['AIN'] in CONDO: return dict(u=stage(CONDO[a['AIN']]))
        cs = by.get(a['AIN'], []); x, m = (max((c['s'] for c in cs if c['r'] == 0 or not main), default=0) for main in (False, True))
        if not m and a['AIN'] in chief_ and any(not minor(b['kind']) for b in on.get(a['AIN'], [])): m = -1   # the main building that was lost has its application
        return dict(o=x, m=m) if x and x > m and lot(a) != 9 else {}
    for b in B_:
        r = rnd01(b['p'].centroid.x, b['p'].centroid.y); card = dict(k=b['what'][3], y=b['y'], h=b['known'] and round(b['h'], 1), t=any(b['what'][6:7]) and 1, **(ahead(b['lot']) if b.get('lot') else {})); card = {k: v for k, v in card.items() if v}
        # the city is named where its records are missing, or do not say whether work has begun
        if b.get('lot'): n = lot(b['lot']); card |= dict(s=n) | (dict(c=b['lot']['LCITY']) if n == 9 or n == 1 and b['lot']['LCITY'] == 'Pasadena' else {})
        put('was', b['p'], b['h'], style(b['what'][3] or '', b['h'], b['p'].area, r), 0, 0, card, not under(b['p']))
    log(F['id'], len(B_), 'buildings stood,', tall, 'with a measured height,', sum(b['y'] is not None for b in B_), 'with a year;', len(lots), 'lots lost one')
    # ---- now: each permit is given one of the outlines on its lot, the house the largest
    drawn, left, nowhere = collections.Counter(), collections.Counter(), 0
    for ain, cs in by.items():
        free = sorted(on.get(ain, []), key=lambda b: (b['kind'] is None, minor(b['kind']), -b['p'].area)); nowhere += not free; homes = 0
        for c in sorted(cs, key=lambda c: (c['r'], -(c['a'] or 0), -c['s'])):
            need = c['a'] * .0929 / (c['f'] or 1) if c['a'] and c['a'] >= 50 else None
            if not free: left[c['k']] += 1; continue
            if ain in CONDO and c.get('at'): at = shapely.Point(*np.ravel(fwd(*c['at']))); b = min(free, key=lambda b: b['p'].distance(at))
            else: b = free[0] if c['r'] == 0 or not need else min(free, key=lambda b: abs(np.log(b['p'].area / need)))
            # a shed's outline is no place for a house, nor a garage's for the second house of a lot
            if c['r'] == 0 and (b['p'].area < 45 or homes and minor(b['kind'])): left[c['k']] += 1; continue
            homes += c['r'] == 0
            free.remove(b); p = b['p']
            # what cannot be so is left unsaid: a house of 2 sq ft, a permit from after the building was finished
            if c['a'] and c['a'] < 50: c['a'] = None
            if c['d'] and c['i'] and c['i'] > c['d']: c['i'] = None
            # a second home or a garage is not as large as the house whose outline is all there is to put it on
            if c['r'] and need and p.area > 1.6 * need: k = (need / p.area) ** .5; p = shapely.affinity.scale(p, k, k, origin='centroid')
            h = c['h'] or {1: 4.8, 2: 7.8, 3: 10.8}.get(c['f']) or (min(b['h'], 8.5) if c['r'] == 0 else 4.2); r = rnd01(p.centroid.x, p.centroid.y)
            if put({3: 'done', 2: 'way', 1: 'may'}[c['s']], p, h, 0, 9 if c['s'] == 3 else 0, c['s'], {k: v for k, v in dict(k=c['k'], h=c['h'] and round(c['h'], 1), f=c['f'], a=c['a'], i=c['i'], e=c['i'] and c.get('e'), d=c['d'], r=c['src']).items() if v}): drawn[c['s']] += 1
    st = collections.Counter(lot(a) for _, a in lots); AUDIT[F['id']] = dict(lots={a['AIN']: dict(city=a['LCITY'], word=a['REBUILD_PROGRESS'], s=lot(a), **ahead(a)) for _, a in lots}, by=by, condo=CONDO)
    log('  drawn: finished', drawn[3], 'under construction', drawn[2], 'permit issued', drawn[1], '| permits without a place', dict(left), '| lots without an outline', nowhere); log('  lots by stage', {LOT[k]: v for k, v in st.most_common()})
    chief = lambda a: ahead(a).get('m', lot(a)); hand = sorted({(c['apn'], c['permit_nbr']) for c in UNREAD if c['apn'] in who and c['apn'] not in CONDO and not DEAD.match(c['status_desc']) and chief(who[c['apn']]) in ((0, -1) if 'issue_date' in c else (0,))})
    if hand: log('  marked as wildfire projects and not read as a rebuilding; look at them by hand (checked.json):', hand)
    # the table counts homes once there is a permit, as the county and the news do; a lot whose permits are all for a garage or a shop has none to count
    # permits that repeat one text for one kind of home can be for one home or for several: how many was looked into by hand (checked.json)
    HOME = ('House', 'Homes', 'Second home on the lot'); hs = collections.Counter(); again = []; TEXT = {c['attributes']['CASENUMBER']: permits.bare(c['attributes']['DESCRIPTION'] or '') for c in CASES['rows']}
    for ain, cs in by.items():
        for k in HOME:
            its = [c for c in cs if c['k'] == k]; n, m = ONCE.get((ain, k), (0, 0))
            if n == len(its): its = sorted(its, key=lambda c: -c['s'])[:m]
            elif max(collections.Counter(TEXT[c['n']] for c in its if c['n'] in TEXT).values(), default=0) > 1: again.append((ain, k, len(its)))
            hs.update(c['s'] for c in its)
    if again: log('  more than one permit with the same text for the same kind of home; one home or several? (checked.json):', again)
    other = sum(lot(a) in (1, 2, 3) and not any(c['k'] in HOME for c in by.get(a['AIN'], [])) for _, a in lots)
    X = np.array([b['p'].bounds for b in B_]); AREAS.append(dict(id=F['id'], name=F['name'], event=SURVEYS[F['id']]['name'], view=F['view'], box=[round(X[:, 0].min() - 150), round(-X[:, 3].max() - 150), round(X[:, 2].max() + 150), round(-X[:, 1].min() + 150)], lots=dict(all=len(lots), done=st[3], rising=st[2], permit=st[1], plans=st[-1], none=st[0], condos=st[8], unknown=st[9]), homes=dict(done=hs[3], rising=hs[2], permit=hs[1]), other=other, silent=sorted({a['LCITY'] for _, a in lots if lot(a) == 9})))

# a source that answers with half of what it had is a fault there, not news from here
try: OLD = json.load(open(f'{OUT}/change/meta.json'))['areas']
except OSError: OLD = []
for a in AREAS:
    o = next((o for o in OLD if o['id'] == a['id']), None); n = lambda x: sum(x['lots'][k] for k in ('done', 'rising', 'permit'))
    if o and (n(a) < .95 * n(o) or abs(a['lots']['all'] - o['lots']['all']) > .02 * o['lots']['all']) and '--force' not in sys.argv: raise SystemExit(f"{a['name']}: {n(a)} lots with a permit or more, {n(o)} the last time. Nothing was written; look into it, or say --force")
NEW = f'{OUT}/change.new'; shutil.rmtree(NEW, ignore_errors=True); os.makedirs(NEW); H = hashlib.sha256(); size = 0
for (tx, ty), T in sorted(TILES.items()):
    f = f'{NEW}/{tx}_{ty}.bin'; codec.write(f, dict(**(dict(y0=T['y0']) if T['y0'] else {}), was=T['w'], now=T['n'], cards=T['cards']), {**T['was'].secs(), **T['done'].secs('n'), **T['way'].secs('c'), **T['may'].secs('q')}); b = open(f + '.gz', 'rb').read(); H.update(b); size += len(b)
M = dict(name='The 2025 fires', records=[dict(name='Los Angeles County permits', of=CASES['edited']), dict(name='City of Los Angeles permits and inspections', of=max(c['refresh_time'] for c in ISSUED)[:10]), dict(name='City of Pasadena rebuilding permits', of=PASADENA['edited'], note='The list does not say whether work has begun.')], areas=AREAS, tiles=sorted(TILES), credit='Buildings before the fires: OpenStreetMap on January 1, 2025')
M['v'] = hashlib.sha256(H.digest() + json.dumps(M).encode()).hexdigest()[:10]; json.dump(M, open(f'{NEW}/meta.json', 'w'), separators=(',', ':'))
for a in AREAS:
    o = next((o['lots'] for o in OLD if o['id'] == a['id']), None); L = a['lots']
    log(' ', a['name'] + ':', ', '.join(f"{w} {L[k]}" + (f" ({L[k] - o.get(k, 0):+d})" if o and L[k] != o.get(k, 0) else '') for k, w in dict(done='finished', rising='under construction', permit='permit issued', plans='applied', none='no application', condos='condominiums', unknown='no record').items()), '| homes:', ', '.join(f'{w} {a["homes"][k]}' for k, w in dict(done='finished', rising='under construction', permit='permit issued').items()), '| lots with a permit for no home', a['other'])
shutil.rmtree(f'{OUT}/change', ignore_errors=True); os.rename(NEW, f'{OUT}/change'); log('change layer', M['v'], len(TILES), 'tiles', f'{size / 1e6:.1f} MB')
json.dump(AUDIT, open(f'{SRC}/audit.json', 'w'))   # every lot with what was made of it, for whoever checks this
