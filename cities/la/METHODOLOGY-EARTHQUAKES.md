# How the earthquake pages work

Best effort, not a forecast. Nothing here says whether one building is safe.

## Looking back

- **Which ones:** magnitude 4.0 and up, the past five years, within 100 miles of the middle of the map, and felt at level 3 ("weak") or more somewhere on it. Added by hand: Long Beach 1933, San Fernando 1971, Whittier Narrows 1987, Northridge 1994.
- **Shaking:** the USGS ShakeMap of each one, on its scale of 1 to 10. It is worked out from instruments and people's reports, and filled in between them.
- **Levels:** the names and the damage to expect are the ones on the USGS's own ShakeMap legend (the Modified Mercalli scale). The colors keep the order of the USGS, but are set further apart, with one flat color for each level. As on the USGS maps, water has no color.
- **Damage:** what the USGS or a named news report says. Nobody publishes a list of damaged buildings for these, so none are marked. FEMA's Hazus is not used here, only under What if.
- **Refresh:** `quakes.py --fresh`, by hand. A new earthquake does not appear by itself yet.

## What if

1. **Shaking.** The ten USGS scenarios use the USGS's own maps, for the whole fault breaking. One of your own uses the formula of Boore, Stewart, Seyhan and Atkinson (2014), with the USGS's map of how soft the ground is.
   - **Where it can start:** on 13 faults, the ten of the scenarios plus Northridge, San Gabriel and Malibu Coast. Their shapes, with slant and depth, are the ones the USGS uses for its scenarios. The zone on the map is the ground above the fault and 1.6 km (a mile) around it. The magnitude stops at that of the USGS scenario.
   - **What breaks:** a piece 10^(0.59 M − 2.44) km long and 10^(0.32 M − 1.01) km wide down the slope (Wells and Coppersmith 1994), around the place picked, and never more than the fault itself. The formula goes by the distance to the ground above that piece.
   - **What this leaves out:** smaller faults, and faults nobody knows about yet. Northridge in 1994 was on one of those.
   - **Where a scenario starts:** where the USGS puts it, mostly halfway along the fault and about 60% of the way down. Most faults here slant, so the star can lie up to 8 km (5 miles) from the fault's upper edge.
2. **Buildings.** Sorted the way FEMA sorts California's (`cities/la/bake/kinds.py`, table below). One for each property in Los Angeles County, the largest; elsewhere, every building of the national inventory. About 4,000 properties have no usable record and are left out.
3. **Damage.** FEMA's Hazus 6.1 (`tools/bake/hazus.py`).
   - Each type of building has a strength, by the code it was built to: how far it bends for how hard it is pushed, where it yields, and where it has nothing left to give.
   - The shaking comes in as two numbers: how the ground moves at 0.3 seconds, which is what bends low buildings, and at 1 second, for taller ones. Longer shaking in a bigger earthquake wears a building down more.
   - Where the two meet is how far that type bends. FEMA's tables say how far is slight, moderate, heavy and complete damage. The odds spread out around that.
   - The USGS maps go in as published, which is how FEMA says to use the method.
   - For a place of your own, the shaking comes from the formula. Near a fault the USGS scenario maps come out stronger than it, by 31% at 0.3 seconds and 45% at 1 second over twelve of them. Part of that is that the maps show the stronger of two directions. So the formula is raised by that much, to agree with the named faults.

4. **Colors.** Five flat bands, by the share of buildings with heavy or complete damage: under 1%, 1 to 2%, 3 to 9%, 10 to 29%, and 30% or more. From above it is the share of all buildings in an area of about a kilometer (0.6 miles); close by, the share for that type of building in that place. Under 0.1%, or without a record, there is no color. The bands begin where rounding brings the next whole percent, so the color and the number on the card always agree.

## FEMA's recipe, step by step

| Step | What FEMA does | Here |
| --- | --- | --- |
| List of buildings | The National Structure Inventory, improved with county Assessor records where a county gives them out: Los Angeles, San Bernardino and Riverside do, Orange and Ventura do not | The same for Los Angeles, Orange and Ventura. For the small part of San Bernardino County we use the inventory alone |
| What each is made of | The Assessor's material if known, then shares of the types within it, by use, height and age. If not known, shares over all materials | The same tables |
| Not allowed | No brick that carries its own weight, or as fill in a frame, once there was a code. No wood over 3 floors (5 from 2015). Over 13 floors before 1976, only steel | The same |
| Height | A building counts as tall only if a second source says so. Otherwise it is low | The same: measured from the air, and 4 to 7 floors need a record that agrees |
| Code it was built to | By year: before 1941 none, 1941 to 1975 moderate, 1976 to 1996 high. Wood houses before 1941 count as moderate. From 1997, by what the code of the time asked for at that place, its soil and, from 2000 to 2008, its distance to a fault | The same rules, with the USGS design maps. Which faults count as near, and as the fastest, is our reading of the code of 1997 |
| Hospitals, schools, emergency services | A stronger grade from 1976 | The same |
| Shaking | A USGS ShakeMap is "strongly recommended". For a place of one's own the program has formulas from 2008 | USGS maps for the named faults. For a place of your own, the 2014 edition of one of those formulas, raised to agree with the USGS maps |
| Damage | Strength against shaking, by its tables | The same tables, step by step |
| Spread of the odds | One set is printed in the manual. For USGS maps the program uses smaller ones, which the manual says are only in the software | 0.4 for all types: what the manual gives for the damage thresholds alone. **This is our inference**, tested below |
| Ground that sinks or slides | Optional, needs extra maps | Left out, as in the State's own runs |
| Soft-story buildings | No rating of their own. A weak ground floor is one of the ways ordinary wood buildings are damaged. Separate curves are for expert users | None, in any city |
| Brick strengthened later | In the guidance for expert users only | Not counted, in any city |

## Against the State's own runs

The state geological survey ran FEMA's program, Hazus 6.1, on 87 USGS scenarios. Two of them break under the middle of this map. Heavy or complete damage:

| Type | Puente Hills 7.1, State | Ours | Compton 7.5, State | Ours |
| --- | --- | --- | --- | --- |
| Wood | 11,508 | 13,006 | 28,823 | 30,849 |
| Reinforced masonry | 9,707 | 10,644 | 28,913 | 32,988 |
| Precast concrete | 2,227 | 1,173 | 6,095 | 7,030 |
| Steel | 13,670 | 6,876 | 27,492 | 18,625 |
| Concrete | 11,203 | 1,843 | 22,421 | 9,454 |
| Old brick | 17,615 | 6,670 | 21,742 | 7,266 |
| Mobile homes | 7,721 | 2,731 | 19,908 | 6,854 |
| **All** | **73,652** | **42,943** | **155,394** | **113,067** |

- The State's runs cover 9 and 13 counties, with 6.6 million buildings in the first. This map has 2.6 million, so ours should be lower, and for wood and reinforced masonry it is not quite.
- Steel, concrete, old brick and mobile homes come out much lower. We count the largest building of a property, the State counts them all, and our records hold fewer of these.
- With the spreads printed in the manual, ours would be 160,513 and 300,276: about twice the State's from well under half the buildings, and ten times too many wood ones. That is why we take the State's runs to have used the smaller ones. FEMA's user guide says the program does so for a map loaded as this one was.
- How the 0.4 was found: several spreads were tried against the wood buildings of the State's Puente Hills run, and 0.4 came closest. It is also the figure the manual gives for the damage thresholds. Compton, tried next, agreed. It was not moved to fit any earthquake that happened. San Andreas cannot be compared: most of its damage is off this map.

## Tried on real earthquakes

Nothing was moved to match these. Run `cities/la/bake/hindcast.py`. It counts buildings that stand today and were there at the time.

| Heavy or complete damage, whole map | Ours | Reported |
| --- | --- | --- |
| Northridge 1994 | 6,310 | 13,162 red and yellow tags, whole region |
| of these, City of Los Angeles | 4,454 | about 10,900 |
| San Fernando 1971 | 1,430 | 1,381 vacated as unsafe, and 5,405 with major damage in the City of Los Angeles alone |
| Whittier Narrows 1987 | 49 | 636 houses and 3,387 apartments destroyed or with major damage |
| Highland Park 2024 | 0 | 0 |
| Manhattan Beach 2026 | 0 | 13 tags, most for chimneys |

- **Too low for all three big ones:** about half of what was reported for Northridge, and far less for Whittier Narrows. Complete damage for Northridge is 486, against 2,657 red tags.
- **Some of that is the record.** Tags only arguably stand for heavy damage, some reports count apartments and not buildings, and much of the damage of 1971 and 1987 was to old brick buildings that have since been torn down.
- With the spreads printed in the manual Northridge would come out at 38,060, three times what was reported. The truth lies between the two.

So the real totals could be less than half of what the page says, or double.

**Earlier versions, all replaced.** The first used a shorter FEMA table, meant for power plants and pipelines, and had to be adjusted. The second divided the USGS maps first, which FEMA does not ask for. The third had the full damage step, but its own sorting of buildings, and rated soft-story apartments and old brick in the City of Los Angeles from the City's lists, which no other city here had.

FEMA means the method for a city, a county or a region. It judges single buildings only for places like hospitals, or with an engineer's details of the building. So a building's color here is the odds for its kind in that place.

The formula for shaking, as the page uses it, was run on the ten USGS scenarios. Between 84 and 94% of places are within half a level of the USGS map, 91% on average. It gives 3 to 36% more buildings with heavy or complete damage than the USGS maps do, 19% on average.

## Left out

Fires, landslides, ground that sinks, strengthening of single buildings, and the slow sway that very large, distant earthquakes give tall buildings.

## Sources

FEMA's method: [earthquake technical manual, Hazus 6.1](https://www.fema.gov/sites/default/files/documents/fema_hazus-earthquake-model-technical-manual-6-1.pdf) (damage: chapter 5; spreads: 5.4.2.3 and 5.4.3), [inventory manual 6.1](https://www.fema.gov/sites/default/files/documents/fema_hazus-inventory-technical-manual-6.1.pdf) (sorting buildings: 5.5, appendices A and C), [user guidance 6.1](https://www.fema.gov/sites/default/files/documents/fema-hazus-6.1-earthquake-model-user-guidance.pdf), and the study its newest code grades rest on, [Building Codes Save, appendices](https://www.fema.gov/sites/default/files/2020-11/fema_building-codes-save_study-appendices.pdf) (F). All of FEMA's: [documentation](https://www.fema.gov/flood-maps/tools-resources/flood-map-products/hazus/documentation).

The State's runs: [report on the 87 scenarios](https://www.caloes.ca.gov/wp-content/uploads/Earthquake-Tsunami-Volcano/Hazus/HAZUS-Scenario-Loss-Estimation-Final-Report.pdf), [Puente Hills](https://www.caloes.ca.gov/wp-content/uploads/Earthquake-Tsunami-Volcano/Hazus/Puente-Hills_combined.pdf), [Compton](https://www.caloes.ca.gov/wp-content/uploads/Earthquake-Tsunami-Volcano/Hazards/Compton/Compton_RPT_global-summary-report.pdf).

USGS ShakeMap, BSSC 2014 scenarios and design maps; Los Angeles County Assessor parcels; National Structure Inventory; the City's outline from the US Census. Tags of 1994: [NISTIR 5396](https://nvlpubs.nist.gov/nistpubs/Legacy/IR/nistir5396.pdf) for the City of Los Angeles, and the state emergency office's count in [Kircher 2003](https://www.conservation.ca.gov/cgs/documents/program-smi/seminar/smip03/Paper5_Kircher.pdf); 1971: [National Bureau of Standards, Building Science Series 40](https://nvlpubs.nist.gov/nistpubs/Legacy/BSS/nbsbuildingscience40.pdf), table 1.4; 1987: [USGS](https://web.archive.org/web/20080916024702/http://earthquake.usgs.gov/regional/states/events/1987_10_01.php).
