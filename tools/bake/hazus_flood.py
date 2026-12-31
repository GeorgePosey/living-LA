"""How much of a building's value a flood damages, by FEMA's Hazus 7.0 flood method (hazus_flood.json has its tables and where they are printed).
The curves give the damage as a share of what it costs to repair or replace the building, from the depth of the water above the top of its first floor:
the depth on the ground less how high that floor stands, which goes by the foundation, and by whether the building is from before its community
joined the National Flood Insurance Program. Between whole feet the curve is a straight line; under it there is no damage."""
import json, os, numpy as np
D = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'hazus_flood.json'), encoding='utf8'))
FEET = np.arange(D['depth'][0], D['depth'][1] + 1); FLOOR = D['floor']; NAMES = D['names']; BASE = 'SCBPIWF'
def curve(occ, floors, base):
    """The number of FEMA's curve for a use (RES1), floors and foundation (S slab, C crawlspace, B basement ...); None for a use it does not know."""
    o = D['of'].get(occ); return None if o is None else (o[str(min(3, max(1, int(floors))))] if occ == 'RES1' else o)[1 if base == 'B' else 0]
def damage(k, feet, floor):
    """Percent of the building's value, for curve k, water so many feet deep on the ground and a first floor so many feet above it."""
    return np.interp(np.asarray(feet, 'f8') - floor, FEET, D['curves'][str(k)], left=0.)
