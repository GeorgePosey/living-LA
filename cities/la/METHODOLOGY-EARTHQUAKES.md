# How the earthquake pages work

Best effort, not a forecast. Nothing here says whether one building is safe.

## Looking back

- **Which ones:** magnitude 4.0 and up as the USGS writes it (3.95 rounds to 4.0), the past five years, within 100 miles of the middle of the map, and felt at level 3 ("weak") or more somewhere on it. Added by hand: Long Beach 1933, San Fernando 1971, Whittier Narrows 1987, Northridge 1994.
- **Shaking:** the USGS ShakeMap of each one, on its scale of 1 to 10. It is worked out from instruments and people's reports, and filled in between them.
- **Levels:** the names and the damage to expect are the ones on the USGS's own ShakeMap legend (the Modified Mercalli scale). The colors keep the order of the USGS, but are set further apart, with one flat color for each level. As on the USGS maps, water has no color.
- **Damage:** what the USGS or a named news report says. Nobody publishes a list of damaged buildings for these, so none are marked. FEMA's Hazus is not used here, only under What if.
- **Refresh:** `quakes.py --fresh`, by hand. A new earthquake does not appear by itself yet.

## What if

1. **Shaking.** The ten USGS scenarios use the USGS's own maps, for the whole fault breaking. One of your own is worked out the way the USGS works out its scenarios (`shared/ground.ts`), with the USGS's newer map of how soft the ground is.
   - **The formulas:** four published in 2014, each counting the same: Abrahamson, Silva and Kamai; Boore, Stewart, Seyhan and Atkinson; Campbell and Bozorgnia; Chiou and Youngs. They go by the magnitude, how far the place is from the break, how deep and how steep the fault is, which way it slips, whether the place is above the slant, and the ground. They are for the average direction. The USGS maps show the stronger of two, so the USGS multiplies by 1.1 for peak acceleration and speed, 1.14 at 0.3 seconds and 1.2 at 1 second (Beyer and Bommer 2006), and so do we.
   - **The scale of 1 to 10:** by the peak speed of the ground and the magnitude (Worden and others 2012), as on the USGS scenario maps.
   - **Checked:** on eleven USGS scenario maps, at 1,728 places, with the ground at each place worked back from the maps themselves, what is left over is about 2%. With Boore's formula alone it is 7%. No number here is ours.
   - **What still differs from the USGS maps:** they use an older map of the ground, which is softer in the hills. Terms for deep basins are left at what the formulas expect for the ground, as in the USGS scenarios.
   - **Where it can start:** on 13 faults, the ten of the scenarios plus Northridge, San Gabriel and Malibu Coast. Their shapes, with slant and depth, are the ones the USGS uses for its scenarios. The zone on the map is the ground above the fault and 1.6 km (a mile) around it. The magnitude stops at that of the USGS scenario.
   - **What breaks:** a piece 10^(0.59 M − 2.44) km long and 10^(0.32 M − 1.01) km wide down the slope (Wells and Coppersmith 1994), around the place picked, and never more than the fault itself. The formulas go by the distance to that piece.
   - **What this leaves out:** smaller faults, and faults nobody knows about yet. Northridge in 1994 was on one of those.
   - **Where a scenario starts:** where the USGS puts it, mostly halfway along the fault and about 60% of the way down. Most faults here slant, so the star can lie up to 8 km (5 miles) from the fault's upper edge.
2. **Buildings.** Sorted the way FEMA sorts California's (`cities/la/bake/kinds.py`, table below). One for each property in Los Angeles County, the largest; elsewhere, every building of the national inventory. About 4,000 properties have no usable record and are left out.
3. **Damage.** FEMA's Hazus 6.1 (`tools/bake/hazus.py`).
   - Each type of building has a strength, by the code it was built to: how far it bends for how hard it is pushed, where it yields, and where it has nothing left to give.
   - The shaking comes in as two numbers: how the ground moves at 0.3 seconds, which is what bends low buildings, and at 1 second, for taller ones. Longer shaking in a bigger earthquake wears a building down more.
   - Where the two meet is how far that type bends. FEMA's tables say how far is slight, moderate, heavy and complete damage. The odds spread out around that, as widely as FEMA prints for each type.
   - The USGS maps go in as published, which is how FEMA says to use the method.
   - The odds are worked out beforehand for six magnitudes from 5 to 7.8, and the page goes evenly between those that shake for as long.

4. **Colors.** Five flat bands, by the share of buildings with heavy or complete damage: under 1%, 1 to 2%, 3 to 9%, 10 to 29%, and 30% or more. From above it is the share of all buildings in an area of about a kilometer (0.6 miles); close by, the share for that type of building in that place. Under 0.1%, or without a record, there is no color. The bands begin where rounding brings the next whole percent, so the color and the number on the card always agree.

## FEMA's recipe, step by step

| Step | What FEMA does | Here |
| --- | --- | --- |
| List of buildings | The National Structure Inventory, improved with county Assessor records where a county gives them out: Los Angeles, San Bernardino and Riverside do, Orange and Ventura do not | The same for Los Angeles, Orange and Ventura. For the parts of San Bernardino (150,000 buildings), Riverside (8,500) and Kern (3,400) on this map we use the inventory alone |
| What each is made of | The Assessor's material if known, then shares of the types within it, by use, height and age. If not known, shares over all materials | The same tables; the shares over all materials are the ones printed for Hazus 6.0, since the manual of 6.1 does not print its own |
| Not allowed | No brick that carries its own weight, or as fill in a frame, once there was a code. No wood over 3 floors (5 from 2015). Over 13 floors before 1976, only steel | The same |
| Height | A building counts as tall only if a second source says so. Otherwise it is low | The same: measured from the air, and 4 to 7 floors need a record that agrees |
| Code it was built to | By year: before 1941 none, 1941 to 1975 moderate, 1976 to 1996 high. Wood houses before 1941 count as moderate. From 1997, by what the code of the time asked for at that place, its soil and, from 2000 to 2008, its distance to a fault | The same rules, with the USGS design maps. Which faults count as near, and as the fastest, is our reading of the code of 1997 |
| Hospitals, schools, emergency services | A stronger grade from 1976 | The same |
| Shaking | A USGS ShakeMap is "strongly recommended". For a place of one's own the program has formulas from 2008 | USGS maps for the named faults. For a place of your own, the 2014 editions of those formulas, put together the way the USGS does for its scenarios |
| Damage | Strength against shaking, by its tables | The same tables, step by step |
| Spread of the odds | Two sets. The one in the manual is for "typical scenario earthquakes" and is "highly recommended" (user guidance 7.1.2.1). A smaller one, only in the program, is for USGS maps "for actual earthquakes", whose shaking was recorded (technical manual 5.4.2.3) | The one in the manual, type by type: these earthquakes have not happened |
| Ground that sinks or slides | Optional, needs extra maps | Left out, as in the State's own runs |
| Soft-story buildings | No rating of their own. A weak ground floor is one of the ways ordinary wood buildings are damaged. Separate curves are for expert users | None, in any city |
| Brick strengthened later | In the guidance for expert users only | Not counted, in any city |

## Where FEMA's manual does not print a value

The strengths, the damage steps, the spreads, the wear by length of shaking and the formulas are the manual's. Four things it leaves open:

- **How much a building damps its own swinging before it gives way.** The manual names the idea, not the numbers. We use those in the public code of the NHERI SimCenter, which follows Hazus.
- **The curve of strength between the point where a building yields and its last.** The manual says it "transitions". We use an ellipse, as the SimCenter does and as Cao and Petersen (2006) describe Hazus.
- **How much energy a building takes out as it bends.** The manual points to a paper. Another fair reading moves single types a good deal: at one strength of shaking old mobile homes went from 18% to 31% heavy damage, and one type of masonry from 26% to 21% or 36%.
- **The design level of each place in California.** FEMA has it in a table by census tract that is not in the manual. We work it out from the USGS design maps by the rules behind that table.

## Against the State's own runs

The state geological survey ran FEMA's program, Hazus 6.1, on 87 USGS scenarios. Two of them break under the middle of this map. Heavy or complete damage:

| Type | Puente Hills 7.1, State | Ours | Compton 7.5, State | Ours |
| --- | --- | --- | --- | --- |
| Wood | 11,508 | 117,239 | 28,823 | 218,202 |
| Reinforced masonry | 9,707 | 17,319 | 28,913 | 33,369 |
| Precast concrete | 2,227 | 3,088 | 6,095 | 7,514 |
| Steel | 13,670 | 9,181 | 27,492 | 18,055 |
| Concrete | 11,203 | 4,036 | 22,421 | 9,942 |
| Old brick | 17,615 | 5,797 | 21,742 | 6,555 |
| Mobile homes | 7,721 | 3,897 | 19,908 | 6,707 |
| **All** | **73,652** | **160,556** | **155,394** | **300,344** |

- **Ours are about twice the State's, and nearly all of that is wood: ten and eight times as many.** The State's runs cover 9 and 13 counties, with 6.6 million buildings in the first. This map has 2.6 million, so if everything else were the same ours would be lower.
- **The reason is the spread.** The State loaded each scenario as a "user-defined hazard", and FEMA's program uses its smaller set for any ShakeMap that is loaded, for a scenario as well (user guidance 10.3.2). FEMA does not print that set. So its own program, on the same USGS maps, would show much less damage than this page does. With a spread of 0.4 for all types, our wood comes out within 15% of the State's in both.
- Steel, concrete, old brick and mobile homes come out lower than the State's. We count the largest building of a property, the State counts them all, and our records hold fewer of these. A mobile home park is one property, so in Los Angeles County it counts as one building.

## Tried on real earthquakes

Nothing was moved to match these. Run `cities/la/bake/hindcast.py`. It counts buildings that stand today and were there at the time. For earthquakes that did happen FEMA's program would use its smaller spreads, so these come out higher than its own would.

| Heavy or complete damage, whole map | Ours | Reported |
| --- | --- | --- |
| Northridge 1994 | 38,060 | 13,162 red and yellow tags, whole region |
| of these, City of Los Angeles | 27,227 | about 9,100 (2,076 red, over 7,000 yellow, early March 1994) |
| San Fernando 1971 | 10,383 | 1,381 vacated as unsafe |
| of these, City of Los Angeles | 5,721 | 5,405 with major damage |
| Whittier Narrows 1987 | 5,646 | 636 houses and 3,387 apartments destroyed or with major damage |
| Highland Park 2024 | 23 | 0 |
| Manhattan Beach 2026 | 19 | 13 tags, most for chimneys |

- **High for Northridge, about three times what was reported, and for Whittier Narrows, perhaps five times.** Apartments are not buildings, so that total is a guess of about 1,000. About right for San Fernando.
- FEMA's own program, with the USGS map of Northridge and its smaller spreads, came to 14,748 (Kircher 2003, table 2), close to the 13,162 tagged.
- Complete damage for Northridge is 9,126, against 2,657 red tags.
- For San Fernando the City of Los Angeles counted another 851 as vacated because unsafe. If those come on top of the 5,405, it is about 6,250, not all of them whole buildings.
- **Some of that is the record.** Tags only arguably stand for heavy damage, and much of the damage of 1971 and 1987 was to old brick buildings that have since been torn down.

So the page says that its numbers are estimates and can run high.

## Against the USGS's San Andreas study

The ShakeOut study (USGS, 2008) looked at a magnitude 7.8 on the southern San Andreas, over eight counties: about 100,000 buildings with heavy or complete damage from shaking, 71% of them mobile homes, out of 4.9 million. Our estimate is 18,364 on this map, most of which lies farther from the fault. The study has no count for each county, but in Los Angeles County it has 1,059 of the 1,782 deaths, 27,339 households put out by shaking and 94,000 by fire.

- It used a computer model of the waves, in which some were funneled into the basin. The USGS scenario map used here is made with formulas and does not have that. A later study (Yeh and Olsen 2024) brings those waves down a great deal. A correction to it came out in August 2026, which we have not been able to read.
- The USGS's present map of the same earthquake gives the basin about the same shaking as the map used here.
- It assumed the collapse of five steel towers from before 1994. Hazus does not show that, and neither does this page.

**Earlier versions, all replaced.** The first used a shorter FEMA table, meant for power plants and pipelines, and had to be adjusted. The second divided the USGS maps first, which FEMA does not ask for. The third had the full damage step, but its own sorting of buildings, and rated soft-story apartments and old brick in the City of Los Angeles from the City's lists, which no other city here had. The fourth used one spread of 0.4 for all types, our own estimate of FEMA's smaller set, which is not meant for scenarios. It gave a fifth to two fifths as much heavy damage, and almost none in the Los Angeles basin for San Andreas.

FEMA means the method for a city, a county or a region. It judges single buildings only for places like hospitals, or with an engineer's details of the building. So a building's color here is the odds for its kind in that place.

The shaking as the page works it out for your own earthquake was compared with the ten USGS scenarios, each fault breaking as a whole (`tools/dev/own-vs-usgs.ts`). 96% of the buildings, and 88 to 91% of the built-up land, are within half a level of the USGS map. The estimates of heavy or complete damage are 2 to 8% lower than with the USGS maps, 6% on average. We leave that gap as it is. It comes mostly from the ground: the USGS's newer map has firmer ground in and near the hills than the one its scenarios were made with.

That is with the whole fault breaking. On the page an earthquake of your own breaks a piece of the usual size for its magnitude (see "What breaks"), also at the magnitude of the scenario, where the USGS has the whole fault break. Picked at the middle of each fault at that magnitude, the estimates are 4 to 16% lower than with the USGS maps, 9% on average (the same tool works this out). The furthest off is Hollywood (16%), then Raymond and Verdugo (12%). It also depends on the place you pick.

Until December 31, 2026 the page used Boore's formula alone and raised it by 31% and 45% to agree with the USGS maps. Those two numbers were ours, and they are gone.

## Left out

Fires, landslides, ground that sinks, strengthening of single buildings, and the slow sway that very large, distant earthquakes give tall buildings.

## Sources

FEMA's method: [earthquake technical manual, Hazus 6.1](https://www.fema.gov/sites/default/files/documents/fema_hazus-earthquake-model-technical-manual-6-1.pdf) (damage: chapter 5; spreads: tables 5-17 to 5-22, and 5.4.2.3), [inventory manual 6.1](https://www.fema.gov/sites/default/files/documents/fema_hazus-inventory-technical-manual-6.1.pdf) (sorting buildings: 5.5, appendices A and C), [user guidance 6.1](https://www.fema.gov/sites/default/files/documents/fema-hazus-6.1-earthquake-model-user-guidance.pdf), and the study its newest code grades rest on, [Building Codes Save, appendices](https://www.fema.gov/sites/default/files/2020-11/fema_building-codes-save_study-appendices.pdf) (F). All of FEMA's: [documentation](https://www.fema.gov/flood-maps/tools-resources/flood-map-products/hazus/documentation).

The San Andreas study: [The ShakeOut Scenario, USGS Open-File Report 2008-1150](https://nehrpsearch.nist.gov/static/files/USGS/PB2008110436.pdf) (damage: tables 4-10 and 4-11; households: table 6-8), and [Yeh and Olsen 2024](https://doi.org/10.1785/0220240242), with its [correction of 2026](https://doi.org/10.1785/0220260265).

The State's runs: [report on the 87 scenarios](https://www.caloes.ca.gov/wp-content/uploads/Earthquake-Tsunami-Volcano/Hazus/HAZUS-Scenario-Loss-Estimation-Final-Report.pdf), [Puente Hills](https://www.caloes.ca.gov/wp-content/uploads/Earthquake-Tsunami-Volcano/Hazus/Puente-Hills_combined.pdf), [Compton](https://www.caloes.ca.gov/wp-content/uploads/Earthquake-Tsunami-Volcano/Hazards/Compton/Compton_RPT_global-summary-report.pdf).

The shaking of your own earthquake: Abrahamson, Silva and Kamai ([2014](https://doi.org/10.1193/070913EQS198M)), Boore and others ([2014](https://doi.org/10.1193/070113EQS184M)), Campbell and Bozorgnia ([2014](https://doi.org/10.1193/062913EQS175M)), Chiou and Youngs ([2014](https://doi.org/10.1193/072813EQS219M)), with the numbers as kept in [pygmm](https://github.com/arkottke/pygmm); Beyer and Bommer ([2006](https://doi.org/10.1785/0120050210)) and Worden and others ([2012](https://doi.org/10.1785/0120110156)), as in the USGS's own [ShakeMap program](https://usgs.github.io/shakelib/).

USGS ShakeMap, BSSC 2014 scenarios and design maps; Los Angeles County Assessor parcels; National Structure Inventory; the City's outline from the US Census. Tags of 1994: [NISTIR 5396](https://nvlpubs.nist.gov/nistpubs/Legacy/IR/nistir5396.pdf) for the City of Los Angeles, and the state emergency office's count in [Kircher 2003](https://www.conservation.ca.gov/cgs/documents/program-smi/seminar/smip03/Paper5_Kircher.pdf); 1971: [National Bureau of Standards, Building Science Series 40](https://nvlpubs.nist.gov/nistpubs/Legacy/BSS/nbsbuildingscience40.pdf), table 1.4; 1987: [USGS](https://web.archive.org/web/20080916024702/http://earthquake.usgs.gov/regional/states/events/1987_10_01.php).
