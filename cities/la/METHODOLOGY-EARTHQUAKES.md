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
   - USGS maps show the stronger of two directions and the method wants the average, so the maps are divided by 1.141 at 0.3 seconds and by 1.2 at 1 second. Those are the factors the USGS itself uses to go the other way (Beyer and Bommer 2006).
   - For a place of your own, the formula gives the average direction already. Near a fault the USGS scenarios come out stronger than this formula, by 15% at 0.3 seconds and 21% at 1 second over twelve of them, so it is raised by that much to agree with the named faults.
4. **Soft-story apartments.** 12,380 were listed on December 30, 2026, of which 10,977 were finished. 11,878 were placed, through the City's permits. Our assumption: one not yet strengthened is as weak as one built to no code, and one that is strengthened is as strong as other apartments of its age.

## Tried on real earthquakes

Nothing was moved to match these. Ours counts buildings that stand today and were there at the time.

| | Heavy or complete, ours | Reported | Complete, ours | Reported |
| --- | --- | --- | --- | --- |
| Northridge 1994, whole map | 19,083 | 13,162 red and yellow tags, whole region | 3,056 | 2,657 red tags |
| of these, City of Los Angeles | 16,270 | about 10,900 | 2,579 | 2,076 |
| San Fernando 1971, whole map | 4,388 | 1,381 vacated as unsafe, and 5,405 with major damage in the City of Los Angeles alone | 631 | 1,381 vacated as unsafe |
| Whittier Narrows 1987, whole map | 406 | 636 houses and 3,387 apartments destroyed or with major damage | 17 | 123 houses and 1,347 apartments destroyed |
| Manhattan Beach, November 2026 | 0 | 13 tags, most for chimneys | 0 | 0 |
| Highland Park, August 2024 | 0 | 0 | 0 | 0 |

- **Northridge** comes out about half again too high.
- **San Fernando and Whittier Narrows** come out too low, Whittier Narrows by more than half. Some reported numbers count apartments, not buildings. Much of the damage was to old brick buildings that have since been torn down or strengthened, and those are not in today's records.
- **The least certain choice is the direction.** Without the division above, Northridge would come out at 30,640. With the factors of a FEMA-method study of 2003 (0.75 and 0.8), at about 12,000. That study, on the same earthquake, got 5,587 to 14,748 depending on which map of the shaking it used.
- **A shorter table of FEMA's**, meant for power plants and pipelines, was used here at first by mistake and had to be adjusted by 1.65 to 1.78. It takes only the strongest jolt and supposes the rest. Fed the shaking it supposes, the full method agrees with it to within about 10% for the typical type.

So a total can easily be half or double.

The formula for shaking was compared with twelve USGS scenario maps: 86 to 91% of places are within half a level.

## Left out

Fires, landslides, ground that sinks, strengthening of single buildings (other than the City's soft-story list), and the slow sway that very large, distant earthquakes give tall buildings.

## Sources

USGS ShakeMap and BSSC 2014 scenarios; Los Angeles County Assessor parcels; National Structure Inventory; City of Los Angeles Building and Safety lists; FEMA Hazus 6.1 tables as collected by the NHERI SimCenter; tags of 1994: [NISTIR 5396](https://nvlpubs.nist.gov/nistpubs/Legacy/IR/nistir5396.pdf) for the City of Los Angeles, and the state emergency office's count in [Kircher 2003](https://www.conservation.ca.gov/cgs/documents/program-smi/seminar/smip03/Paper5_Kircher.pdf), the study named above; 1971: [National Bureau of Standards, Building Science Series 40](https://nvlpubs.nist.gov/nistpubs/Legacy/BSS/nbsbuildingscience40.pdf), table 1.4; 1987: [USGS](https://web.archive.org/web/20080916024702/http://earthquake.usgs.gov/regional/states/events/1987_10_01.php).
