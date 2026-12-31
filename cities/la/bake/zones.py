"""FEMA's flood zones for this map, from its National Flood Hazard Layer: the areas with at least a 1 in 100 chance of flooding in any year,
which FEMA calls Special Flood Hazard Areas. For the flood pages (tools/bake/flood.py).
  zones.py <G>     writes <G>/flood/fema/<n>.json, 200 zones each; goes on where it stopped; and towns.json, the outline of each community and the
                   year it joined the National Flood Insurance Program, from its Community Status Book: FEMA's floors are higher after it"""
import json, os, ssl, sys, time, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
import certifi
from geo import CITY
U = 'https://hazards.fema.gov/arcgis/rest/services/public/NFHL/MapServer/'; BOOK = 'https://www.fema.gov/api/open/v1/NfipCommunityStatusBook?'; TO = sys.argv[1] + '/flood/fema'; PER = 200; b = CITY['bounds']; CTX = ssl.create_default_context(cafile=certifi.where()); os.makedirs(TO, exist_ok=True)
Q = dict(where="SFHA_TF='T'", geometry=f"{b['west']},{b['south']},{b['east']},{b['north']}", geometryType='esriGeometryEnvelope', inSR=4326, spatialRel='esriSpatialRelIntersects')
def get(layer=28, **k):
    for n in range(5):
        try:
            d = json.load(urllib.request.urlopen(urllib.request.Request(f'{U}{layer}/query?' + urllib.parse.urlencode({**Q, 'f': 'json', **k}), headers={'user-agent': 'open-data-client/1.0'}), timeout=110, context=CTX))
            if 'error' in d: raise OSError(str(d['error'])[:200])
            return d
        except Exception:
            if n == 4: raise
            time.sleep(4 * (n + 1))
def page(i):
    f = f'{TO}/{i}.json'
    if os.path.exists(f): return 0
    d = get(outFields='OBJECTID,DFIRM_ID,FLD_ZONE,ZONE_SUBTY', orderByFields='OBJECTID', resultOffset=i * PER, resultRecordCount=PER, outSR=4326, geometryPrecision=6, maxAllowableOffset=.00003)
    json.dump(d['features'], open(f, 'w')); return len(d['features'])
n = get(returnCountOnly='true')['count']
with ThreadPoolExecutor(3) as ex: print('zones', n, 'new', sum(ex.map(page, range(-(-n // PER)))))
T = get(22, where='1=1', outFields='CID,POL_NAME1', outSR=4326, geometryPrecision=5, maxAllowableOffset=.0001)['features']
B = {r['communityIdNumber']: r for r in json.load(urllib.request.urlopen(urllib.request.Request(BOOK + urllib.parse.urlencode({'$filter': "state eq 'CA'", '$top': 1000}), headers={'user-agent': 'open-data-client/1.0'}), timeout=60, context=CTX))['NfipCommunityStatusBook']}
def since(r):
    """The year it joined, which is what FEMA goes by (inventory manual 7.0, 5.5.2). Its first maps can be years older, and the book's originalEntryDate is for the discount program."""
    d = r.get('regularEmergencyProgramDate') or ''; return (1900 if int(d[6:8]) > 60 else 2000) + int(d[6:8]) if len(d) == 8 else 0
out = [dict(name=t['attributes']['POL_NAME1'], id=t['attributes']['CID'], since=since(B.get(t['attributes']['CID'], {})), rings=t['geometry']['rings']) for t in T if t.get('geometry')]; json.dump(out, open(TO + '/towns.json', 'w'))
print(len(out), 'communities;', 'without a year:', sorted({t['name'] for t in out if not t['since']}), '; years', sorted({(t['since'], t['name']) for t in out if t['since']})[::12])
