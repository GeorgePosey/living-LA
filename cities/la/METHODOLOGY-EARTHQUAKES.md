# How the earthquake pages work

Best effort, not a forecast. Nothing here says whether one building is safe.

## Looking back

- **Which ones:** magnitude 4.0 and up, the past five years, within 100 miles of the middle of the map, and felt at level 3 ("weak") or more somewhere on it. Added by hand: Long Beach 1933, San Fernando 1971, Whittier Narrows 1987, Northridge 1994.
- **Shaking:** the USGS ShakeMap of each one, on its scale of 1 to 10. It is worked out from instruments and people's reports, and filled in between them.
- **Damage:** what the USGS or a named news report says. Nobody publishes a list of damaged buildings for these, so none are marked.
- **Refresh:** `quakes.py --fresh`, by hand. A new earthquake does not appear by itself yet.

## What if

1. **Shaking.** Ten faults use the USGS's own scenario maps. A place of your own uses the formula of Boore, Stewart, Seyhan and Atkinson (2014), with the USGS's map of how soft the ground is. The length that breaks is 10^(0.59 M − 2.44) km. It is a straight line through the place picked, running as the nearest known fault does if one is within 15 km, and otherwise as most faults here do.
2. **Buildings.** One for each property, the largest, plus each soft-story building the City of Los Angeles lists. Type and age come from the County Assessor; for the parts of the counties around, from the Army Corps' National Structure Inventory, which estimates many of them. About 53,000 properties have no usable record and are left out.
3. **Damage.** FEMA's Hazus 6.1, the full method, not adjusted (`tools/bake/hazus.py`).
   - Each type of building has a strength, by the code it was built to: how far it bends for how hard it is pushed, where it yields, and where it has nothing left to give.
   - The shaking comes in as two numbers: how the ground moves at 0.3 seconds, which is what bends low buildings, and at 1 second, for taller ones. Longer shaking in a bigger earthquake wears a building down more.
   - Where the two meet is how far that type bends. FEMA's tables say how far is slight, moderate, heavy and complete damage. The odds spread out around that, because buildings, ground and shaking all vary.
   - The USGS maps go in as published, which is how FEMA says to use the method: its figures are set for them.
   - For a place of your own, the shaking comes from the formula. Near a fault the USGS scenario maps come out stronger than it, by 31% at 0.3 seconds and 45% at 1 second over twelve of them. Part of that is that the maps show the stronger of two directions. So the formula is raised by that much, to agree with the named faults.
   - Brick from before 1934 in the City of Los Angeles counts as strengthened masonry (FEMA's Special Low-Code), as its manual advises for brick strengthened under the City's ordinance. The state counted 6,133 strengthened, 1,942 demolished and 4 left to do; our records have 5,885. About 1,100 more, where brick only fills in a frame, were not strengthened by then, and our records cannot tell which those are. Such brick elsewhere is rated weaker, though other cities had programs too.
4. **Soft-story apartments.** 12,380 were listed on December 30, 2026, of which 10,977 were finished. 11,878 were placed, through the City's permits. Our assumption: one not yet strengthened is as weak as one built to no code, and one that is strengthened is as strong as other apartments of its age.

## Tried on real earthquakes

Nothing was moved to match these. Run `cities/la/bake/hindcast.py`. It counts buildings that stand today and were there at the time, without the strengthening that came later.

For an earthquake that was measured, FEMA has the shaking vary less than for one that is imagined. It keeps those figures in its software, so two likely ones were tried, a spread of 0.2 and of 0.3. The third column is the same earthquake treated as a scenario, the way the What if page works.

| Heavy or complete damage, whole map | Ours, as measured | Ours, as a scenario | Reported |
| --- | --- | --- | --- |
| Northridge 1994 | 11,740 to 18,172 | 34,165 | 13,162 red and yellow tags, whole region |
| of these, City of Los Angeles | 9,682 to 14,997 | 27,522 | about 10,900 |
| San Fernando 1971 | 2,513 to 3,904 | 8,254 | 1,381 vacated as unsafe, and 5,405 with major damage in the City of Los Angeles alone |
| Whittier Narrows 1987 | 94 to 209 | 1,103 | 636 houses and 3,387 apartments destroyed or with major damage |
| Highland Park 2024 | 0 | 0 | 0 |
| Manhattan Beach 2026 | 0 | 0 | 13 tags, most for chimneys |

| Complete damage, whole map | Ours, as measured | Ours, as a scenario | Reported |
| --- | --- | --- | --- |
| Northridge 1994 | 971 to 1,932 | 7,001 | 2,657 red tags |
| San Fernando 1971 | 238 to 426 | 1,549 | 1,381 vacated as unsafe |
| Whittier Narrows 1987 | 1 to 4 | 64 | 123 houses and 1,347 apartments destroyed |

- **Northridge, as measured,** agrees with the tags for heavy or complete damage, and is too low for complete damage alone. A red tag is not quite the same thing.
- **San Fernando and Whittier Narrows, as measured,** come out too low. Some reported numbers count apartments, not buildings. Much of the damage was to old brick buildings that have since been torn down, and those are not in today's records.
- **As a scenario** the totals are higher, because the shaking could turn out stronger than the middle guess, and damage climbs faster than shaking. That is how FEMA has it done. For Northridge it gives 2.6 times what was reported; for the other two it is closer to the reports than the measured way.
- **The record is rough too.** A 2003 study with FEMA's own software points out that only about 100,000 of 3 million buildings were inspected after Northridge, and that tags only arguably stand for heavy damage. It got 14,748 with the maps as published.

So the real totals could be less than half of what the page says, or double.

**Earlier versions, both replaced.** The first used a shorter FEMA table, meant for power plants and pipelines, and had to be adjusted by 1.65 to 1.78. The second used the full method but divided the USGS maps by 1.141 and 1.2 first, which FEMA does not ask for. Fed the shaking that the shorter table supposes, the full method agrees with it to within about 10% for the typical type.

FEMA means the method for a city, a county or a region. It judges single buildings only for places like hospitals, or with an engineer's details of the building. So a building's color here is the odds for its kind in that place.

The formula for shaking was compared with twelve USGS scenario maps: 86 to 91% of places are within half a level.

## Left out

Fires, landslides, ground that sinks, strengthening of single buildings (other than old brick and the soft-story list in the City of Los Angeles), and the slow sway that very large, distant earthquakes give tall buildings.

## Sources

How to use the method: FEMA's [Hazus 6.1 user guidance](https://www.fema.gov/sites/default/files/documents/fema-hazus-6.1-earthquake-model-user-guidance.pdf) and [4.2 technical manual](https://www.fema.gov/sites/default/files/2020-10/fema_hazus_earthquake_technical_manual_4-2.pdf). Old brick: [state Seismic Safety Commission, 2006](https://demo2.parks.ca.gov/pages/1054/files/StatusUnreinforcedMasonryLaw2006.pdf). The City's outline: US Census.

USGS ShakeMap and BSSC 2014 scenarios; Los Angeles County Assessor parcels; National Structure Inventory; City of Los Angeles Building and Safety lists; FEMA Hazus 6.1 tables as collected by the NHERI SimCenter; tags of 1994: [NISTIR 5396](https://nvlpubs.nist.gov/nistpubs/Legacy/IR/nistir5396.pdf) for the City of Los Angeles, and the state emergency office's count in [Kircher 2003](https://www.conservation.ca.gov/cgs/documents/program-smi/seminar/smip03/Paper5_Kircher.pdf), the study named above; 1971: [National Bureau of Standards, Building Science Series 40](https://nvlpubs.nist.gov/nistpubs/Legacy/BSS/nbsbuildingscience40.pdf), table 1.4; 1987: [USGS](https://web.archive.org/web/20080916024702/http://earthquake.usgs.gov/regional/states/events/1987_10_01.php).
