"""The fire areas before the fires and as they are being rebuilt, as a layer of its own beside the tiles.
  change.py <G> <OUT> [--fresh] [--force]   asks the county and the city for their permits (once, or again with --fresh), writes
                                            <OUT>/change/meta.json and one <OUT>/change/<tx>_<ty>.bin.gz per kilometre
Needs the baked city in <OUT>, <G>/survey from the bake, and <G>/survey/<id>-tags.json from before.py.

  before    every building the inspectors found destroyed, as OpenStreetMap had it on the day before: outline, measured height, year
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
A card of before also says how its lot is doing: s, as in LOT below, and c, the city, where no record was found."""
import collections, hashlib, json, os, re, shutil, ssl, sys, time, urllib.error, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
import certifi, numpy as np, shapely
from shapely import STRtree
from shapely.geometry import Polygon
import codec, surveys
from forms import BMesh, obb, rnd01, shape
from geo import CITY_DIR, TILE, fwd

G, OUT = sys.argv[1], sys.argv[2]; FRESH = '--fresh' in sys.argv; SRC = f'{G}/rebuild'; os.makedirs(SRC, exist_ok=True)
log = lambda *a: print(time.strftime('%H:%M:%S'), *a, flush=True)
FIRES = [dict(id='eaton', fire='Eaton', name='Altadena', county=('Unincorporated',), view=dict(x=11350, z=-15900, dist=2100, az=20, tilt=42)),
         dict(id='palisades', fire='Palisades', name='Pacific Palisades', county=('Unincorporated',), view=dict(x=-25490, z=330, dist=2100, az=20, tilt=42))]
LOT = {3: 'finished', 2: 'under construction', 1: 'permit issued', -1: 'applied, no permit yet', 0: 'nothing filed', 9: 'no record found'}
SURVEYS = {s['id']: s for s in json.load(open(f'{CITY_DIR}/bake.json', encoding='utf8'))['surveys']}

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
def layer(name, fields, where):
    f = f'{SRC}/{name}.json'
    if os.path.exists(f) and not FRESH: return json.load(open(f))
    u = f'{B}{name}/FeatureServer/0'; n = ask(u + '/query', where=where, returnCountOnly='true')['count']; edited = ask(u)['editingInfo']['dataLastEditDate'] / 1000
    page = lambda o: ask(u + '/query', where=where, outFields=fields, outSR=4326, geometryPrecision=7, orderByFields='OBJECTID', resultOffset=o, resultRecordCount=1000)['features']
    with ThreadPoolExecutor(5) as ex: got = [r for p in ex.map(page, range(0, n, 1000)) for r in p]
    assert len(got) == n, f'{name}: got {len(got)} of {n}'
    d = dict(edited=time.strftime('%Y-%m-%d', time.gmtime(edited)), rows=got); json.dump(d, open(f + '.part', 'w')); os.replace(f + '.part', f); log(name, n, 'rows, as of', d['edited']); return d
LOTS = layer('Parcels_Debris_Removal_Public', 'OBJECTID,AIN,FIRE_NAME,DAMAGE,LCITY,REBUILD_PROGRESS', "DAMAGE LIKE 'Destroyed%'")
CASES = layer('EPICLA_Eaton_Palisades', 'OBJECTID,CASENUMBER,DESCRIPTION,MAIN_AIN,ISSUANCE_DATE,COMPLETE_DATE,REBUILD_PROGRESS,STRUCT_TYPE_DISP', '1=1')
PLANS = ('Rebuild Applications Received', 'Building Plans Approved')
STAGE = {'Building Permits Issued': 1, 'Rebuild In Construction': 2, 'Construction Completed': 3}
KIND = {'SFR': (0, 'House'), 'MFR': (0, 'Homes'), 'Non-Residential': (0, 'Building'), 'ADU': (1, 'Second home on the lot'), 'Accessory Structure': (2, 'Garage or other small building'), 'Miscellaneous': (2, 'Other small building')}
NUM = {'ONE': 1, 'SINGLE': 1, '1': 1, 'TWO': 2, '2': 2, 'THREE': 3, '3': 3}
def floors(t): m = re.search(r'\b(ONE|TWO|THREE|SINGLE|1|2|3)\)?[\s-]*(?:\(\d\)\s*)?-?\s*STOR(?:Y|IES)', t); return NUM[m[1]] if m else None
def sqft(t): m = re.search(r'(\d{1,2},\d{3}|\d{3,5})\s*-?\s*(?:SF|SFD|SFR|SQ|S\.F)', t); return int(m[1].replace(',', '')) if m else None
day = lambda ms: time.strftime('%Y-%m-%d', time.gmtime(ms / 1000)) if ms else None

# ---------------------------------------------------------------- the city's: permits issued, applied for, and the inspectors' visits
ZIPS = "zip_code in('90272','90049','90402','90290') and permit_group='Building' and permit_type='Bldg-New'"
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
ISSUED = city('pi9x-tg5x', 'city-issued', **{'$select': 'permit_nbr,apn,use_desc,issue_date,status_desc,cofo_date,status_date,square_footage,height,work_desc,refresh_time', '$where': ZIPS + " and issue_date>'2025-01-07'"})
ASKED = city('gwh9-jnip', 'city-applied', **{'$select': 'permit_nbr,apn,use_desc,status_desc', '$where': ZIPS + " and submitted_date>'2025-01-07'"})
_n = [c['permit_nbr'].replace('-', ' ') for c in ISSUED if c['apn'] in {r['attributes']['AIN'] for r in LOTS['rows']}]
# a visit that found work to look at; not one that was only booked, cancelled, or made before the work
WORK = "inspection_result in('Approved','Partial Approval','Conditional Approval','Corrections Issued','Partial Inspection','Completed') and inspection not in('Pre-Inspection','Public Counter','Special/Order Compliance','Inspection','Verify Sprinkler Sign Off')"
SEEN = {r['permit'].replace(' ', '-') for r in city('9w5z-rg2h', 'city-visits', parts=[{'$select': 'permit,max(inspection_date) as last', '$group': 'permit', '$where': 'permit in(' + ','.join(f"'{p}'" for p in _n[k:k + 80]) + ') and ' + WORK} for k in range(0, len(_n), 80)])}
def city_kind(u):
    if re.search('Patio|Temporary|Shade|Fence', u): return None
    if re.search('Dwelling - Single|Duplex|Apartment|Condo|Townho', u): return 0, 'House' if 'Single' in u else 'Homes'
    if re.search('Accessory Dwelling|Living Quarters|Guest', u): return 1, 'Second home on the lot'
    if re.search('Garage|Carport|Recreation|Storage|Workshop|Cabana|Miscellaneous', u): return 2, 'Garage or other small building'
    return 0, 'Building'
def city_stage(c): return 3 if re.match('CofO Issued|Permit Finaled', c['status_desc']) else None if re.match('Refund|.*Expired|.*Withdrawn|.*Revoked|.*Cancel', c['status_desc']) else 2 if c['permit_nbr'] in SEEN else 1
num = lambda v: float(v) if v and re.match(r'\d+(\.\d+)?$', str(v)) and float(v) > 0 else None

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

# ---------------------------------------------------------------- one fire at a time
TILES = {}; AREAS = []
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
def put(which, p, h, sty, tint, stage, card):
    o = obb(p)
    if o is None or not h: return False
    T, ox, on = tile(p.centroid); c = shapely.get_coordinates(p); z0 = float(height(c[:, 0], c[:, 1]).min()); r = rnd01(p.centroid.x, p.centroid.y)
    v, i = shape(p, o, z0, h, sty, r); T[which].add(v, z0, sty, r, i, z0 + h, ox, on, tint)
    x0, n0, x1, n1 = p.bounds; T['cards'].append(card); T['w' if which == 'was' else 'n'].append([round(x0, 1), round(-n1, 1), round(x1, 1), round(-n0, 1), round(z0, 1), round(z0 + h, 1), stage, len(T['cards']) - 1]); return True

for F in FIRES:
    today = standing(F['id']); lost = surveys.match(G, [SURVEYS[F['id']]], today[0])[2]
    tags = [(Polygon(np.column_stack(fwd(*np.array(c).T))), t) for c, t in json.load(open(f"{G}/survey/{F['id']}-tags.json"))]; tt = STRtree([p for p, _ in tags])
    own = STRtree(today[0])
    def said(q):
        best = min((k for k in tt.query(q.centroid, predicate='dwithin', distance=3)), key=lambda k: abs(tags[k][0].area - q.area) + tags[k][0].centroid.distance(q.centroid), default=None); return tags[best][1] if best is not None else {}
    lots = [(shapely.make_valid(shapely.union_all([Polygon(np.column_stack(fwd(*np.array(r).T))) for r in f['geometry']['rings'] if len(r) > 3])), f['attributes']) for f in LOTS['rows'] if f['attributes']['FIRE_NAME'] == F['fire'] and f.get('geometry')]
    lt = STRtree([p for p, _ in lots]); on = collections.defaultdict(list); tall = 0; B_ = []
    for q, what in lost:
        t = said(q); h = float(t['height']) if re.match(r'\d+(\.\d+)?$', t.get('height', '')) else None; tall += h is not None
        if not t: h = next((float(today[1][k]) for k in own.query(q.representative_point(), predicate='intersects') if today[1][k] > 2), None)
        h = float(np.clip(h if h else 3.4 if q.area < 45 else 4.8, 2.6, 60)); y = t.get('start_date', '')[:4]; b = dict(p=q, h=h, what=what, y=int(y) if y.isdigit() else None); B_.append(b)
        hit = lt.query(q.representative_point(), predicate='intersects')
        if len(hit): b['lot'] = lots[hit[0]][1]; on[b['lot']['AIN']].append(b)
    # ---- how each lot is doing: the county's own word where it keeps one (a finished garage does not make a finished lot), the city's by its houses
    by = collections.defaultdict(list); ours = {a['AIN'] for _, a in lots}; inla = {a['AIN'] for _, a in lots if a['LCITY'] == 'Los Angeles'}; asked = {c['apn'] for c in ASKED}
    for c in CASES['rows']:
        a = c['attributes']; s = STAGE.get(a['REBUILD_PROGRESS']); k = next((v for n, v in KIND.items() if (a['STRUCT_TYPE_DISP'] or '').startswith(n)), None)
        if s and k and a['MAIN_AIN'] in ours - inla: t = (a['DESCRIPTION'] or '').upper(); by[a['MAIN_AIN']].append(dict(s=s, r=k[0], k=k[1], f=floors(t), a=sqft(t), h=None, src=0, i=day(a['ISSUANCE_DATE']), d=day(a['COMPLETE_DATE']) if s == 3 else None))
    for c in ISSUED:
        s, k = city_stage(c), city_kind(c['use_desc'])
        if s and k and c['apn'] in inla: h = num(c.get('height')); by[c['apn']].append(dict(s=s, r=k[0], k=k[1], f=floors(c['work_desc'].upper()), a=round(num(c.get('square_footage')) or 0) or None, h=h * .3048 if h and 6 < h < 80 else None, src=1, i=c['issue_date'][:10], d=(c.get('cofo_date') or c['status_date'])[:10] if s == 3 else None))
    def lot(a):
        if a['LCITY'] in F['county']: return STAGE.get(a['REBUILD_PROGRESS'], -1 if a['REBUILD_PROGRESS'] in PLANS else 0)
        if a['LCITY'] != 'Los Angeles': return 9
        cs = by.get(a['AIN'], []); return max((c['s'] for c in [c for c in cs if c['r'] == 0] or cs), default=-1 if a['AIN'] in asked else 0)
    for b in B_:
        r = rnd01(b['p'].centroid.x, b['p'].centroid.y); put('was', b['p'], b['h'], style(b['what'][3] or '', b['h'], b['p'].area, r), 0, 0, {k: v for k, v in dict(k=b['what'][3], y=b['y'], h=round(b['h'], 1)).items() if v} | (dict(s=lot(b['lot'])) if b.get('lot') else {}) | (dict(c=b['lot']['LCITY']) if b.get('lot') and lot(b['lot']) == 9 else {}))
    log(F['id'], len(B_), 'buildings stood,', tall, 'with a measured height,', sum(b['y'] is not None for b in B_), 'with a year;', len(lots), 'lots lost one')
    # ---- now: each permit is given one of the outlines on its lot, the house the largest
    drawn, left, nowhere = collections.Counter(), collections.Counter(), 0
    for ain, cs in by.items():
        free = sorted(on.get(ain, []), key=lambda b: -b['p'].area); nowhere += not free
        for c in sorted(cs, key=lambda c: (c['r'], -(c['a'] or 0), -c['s'])):
            need = c['a'] * .0929 / (c['f'] or 1) if c['a'] else None
            if not free: left[c['k']] += 1; continue
            b = free[0] if c['r'] == 0 or not need else min(free, key=lambda b: abs(np.log(b['p'].area / need)))
            if c['r'] == 0 and b['p'].area < 45: left[c['k']] += 1; continue                       # a shed's outline is no place for a house
            free.remove(b); p = b['p']
            # a second home or a garage is not as large as the house whose outline is all there is to put it on
            if c['r'] and need and p.area > 1.6 * need: k = (need / p.area) ** .5; p = shapely.affinity.scale(p, k, k, origin='centroid')
            h = c['h'] or {1: 4.8, 2: 7.8, 3: 10.8}.get(c['f']) or (min(b['h'], 8.5) if c['r'] == 0 else 4.2); r = rnd01(p.centroid.x, p.centroid.y)
            if put({3: 'done', 2: 'way', 1: 'may'}[c['s']], p, h, 0, 9 if c['s'] == 3 else 0, c['s'], {k: v for k, v in dict(k=c['k'], h=c['h'] and round(c['h'], 1), f=c['f'], a=c['a'], i=c['i'], d=c['d'], r=c['src']).items() if v}): drawn[c['s']] += 1
    st = collections.Counter(lot(a) for _, a in lots)
    log('  drawn: finished', drawn[3], 'under construction', drawn[2], 'permit issued', drawn[1], '| permits without a place', dict(left), '| lots without an outline', nowhere); log('  lots by stage', {LOT[k]: v for k, v in st.most_common()})
    X = np.array([b['p'].bounds for b in B_]); AREAS.append(dict(id=F['id'], name=F['name'], view=F['view'], box=[round(X[:, 0].min() - 150), round(-X[:, 3].max() - 150), round(X[:, 2].max() + 150), round(-X[:, 1].min() + 150)], lots=dict(all=len(lots), done=st[3], rising=st[2], permit=st[1], plans=st[-1], none=st[0], unknown=st[9]), silent=sorted({a['LCITY'] for _, a in lots if lot(a) == 9})))

# a source that answers with half of what it had is a fault there, not news from here
try: OLD = json.load(open(f'{OUT}/change/meta.json'))['areas']
except OSError: OLD = []
for a in AREAS:
    o = next((o for o in OLD if o['id'] == a['id']), None); n = lambda x: sum(x['lots'][k] for k in ('done', 'rising', 'permit'))
    if o and (n(a) < .95 * n(o) or abs(a['lots']['all'] - o['lots']['all']) > .02 * o['lots']['all']) and '--force' not in sys.argv: raise SystemExit(f"{a['name']}: {n(a)} lots with a permit or more, {n(o)} the last time. Nothing was written; look into it, or say --force")
NEW = f'{OUT}/change.new'; shutil.rmtree(NEW, ignore_errors=True); os.makedirs(NEW); H = hashlib.sha256(); size = 0
for (tx, ty), T in sorted(TILES.items()):
    f = f'{NEW}/{tx}_{ty}.bin'; codec.write(f, dict(**(dict(y0=T['y0']) if T['y0'] else {}), was=T['w'], now=T['n'], cards=T['cards']), {**T['was'].secs(), **T['done'].secs('n'), **T['way'].secs('c'), **T['may'].secs('q')}); b = open(f + '.gz', 'rb').read(); H.update(b); size += len(b)
M = dict(name='The 2025 fires', records=[dict(name='Los Angeles County permits', of=CASES['edited']), dict(name='City of Los Angeles permits and inspections', of=max(c['refresh_time'] for c in ISSUED)[:10])], areas=AREAS, tiles=sorted(TILES), credit='Buildings before the fires: OpenStreetMap on January 1, 2025, with heights measured by the county')
M['v'] = hashlib.sha256(H.digest() + json.dumps(M).encode()).hexdigest()[:10]; json.dump(M, open(f'{NEW}/meta.json', 'w'), separators=(',', ':'))
for a in AREAS:
    o = next((o['lots'] for o in OLD if o['id'] == a['id']), None); L = a['lots']
    log(' ', a['name'] + ':', ', '.join(f"{w} {L[k]}" + (f" ({L[k] - o[k]:+d})" if o and L[k] != o[k] else '') for k, w in dict(done='finished', rising='under construction', permit='permit issued', plans='applied', none='nothing filed', unknown='no record').items()))
shutil.rmtree(f'{OUT}/change', ignore_errors=True); os.rename(NEW, f'{OUT}/change'); log('change layer', M['v'], len(TILES), 'tiles', f'{size / 1e6:.1f} MB')
