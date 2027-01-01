# How the flood pages work

Best effort, not a forecast of flooding and not an official map. For safety, go by the National Weather Service. For insurance, go by FEMA's official maps.

## In short

**Looking back** shows 12 storms since October 2021: the rain that was measured, the floods that were reported and the insurance claims. See "Past storms".

**Forecast** shows the National Weather Service's own warnings, its flood risk map and its rain forecast. The study's floods are not shown there: most storms bring more common rain than it covers, and an empty map looked as if nothing could flood.

**What if** works in four steps:

1. **How much rain.** An amount you choose.
2. **How rare that is at each place.** NOAA's tables.
3. **Which flood goes with it.** A study by the University of California, Irvine, worked out two floods for the Los Angeles basin: a smaller one with a 5% chance in any year (1-in-20) and a bigger one with a 1% chance (1-in-100). Where the rain is as rare as the smaller flood, we show that one. Where it is as rare as the bigger one or rarer, we show the bigger one.
4. **What it does to buildings.** FEMA's damage curves, from Hazus 7.0.

**Step 3 is partly our own link,** and the weakest part of the chain. The study's flood from rain is driven by the same NOAA tables, so there it holds. Its floods from rivers and from the sea are not driven by rain, see "What is ours".

## Past storms

Built by `tools/bake/storms.py` from `cities/la/storms.json`. Nothing here is modeled by us.

- **Which storms:** every one since October 1, 2021 with at least 2.5 inches in three days at the official gauge for Downtown Los Angeles (station CQT, at USC), from the Regional Climate Centers. Each is shown by its three wettest days in a row; two storms are at least a day apart. The start date and the 2.5 inches are our choices. A storm that was heavy only in the mountains or only in Orange County is not listed.
- **The rain:** NOAA's Stage IV, one day at a time, in squares of 4.8 km (3 miles), from the [National Water Prediction Service](https://water.noaa.gov/about/precipitation-data-access). Between the squares we take the rain to change evenly. A day runs from 12:00 to 12:00 UTC, which is 4 AM to 4 AM here, 5 AM in summer.
  - *How NOAA draws it:* in the mountains west of the Continental Divide it goes by rain gauges, and between them by the long-term pattern of rain (PRISM). Its [guide](https://www.weather.gov/media/owp/operations/nwps_user_guide.pdf) warns that a place can be up to 5 km (3 miles) off, so a peak may have been miles away.
  - *Held against gauges:* 57 to 74 per storm. In the middle case the map shows 0.90 to 1.07 times the gauge, and about half of the gauges are within 20%. At the Downtown gauge itself, February 4 to 6, 2024 was 8.5 inches and the map shows 8.1.
  - *The highest value* of a storm is the map's, not a gauge's. The 15.3 inches near Newbury Park in the storm of November 30 to December 2, 2026 is one: gauges within about 4 miles had 8 to 10 inches. Its neighbors on the map climb evenly toward it, so it is not a broken square, but no gauge confirms it.
- **The floods:** NOAA's [Storm Events Database](https://www.ncei.noaa.gov/stormevents/), floods, flash floods and debris flows that began in those days: 137 reports over the 12 storms. Coastal floods are not shown, because NOAA lists them without an exact place. They are shown as NOAA words them, mistakes included. 103 of the 137 came from law enforcement, and 128 mention a road or a vehicle. An empty place is not proof that nothing flooded. Our copy is of November 19, 2026; reports come out about three months after a storm.
- **The claims:** FEMA's [National Flood Insurance Program claims](https://www.fema.gov/openfema-data-page/fima-nfip-redacted-claims-v2), by the day of the loss, in the four counties that make up nearly all of this map, for the three days shown. Our copy goes up to November 16, 2026. FEMA gives places only to about 11 km (0.1 degree), so a claim counts when its square reaches into this map: 26 of the 317 claims are in squares that also reach past the edge, and may lie just outside. For the same reason we list ZIP codes, and only those with three claims or more. The names of the ZIP codes are ours. Paid is buildings, contents and the cost of meeting today's rules together. Claims can still be added or paid later.
- **How it is kept up to date:** by hand. Nothing here refreshes by itself.

## The flood risk map

The National Weather Service's [Excessive Rainfall Outlook](https://mapservices.weather.noaa.gov/vector/rest/services/hazards/wpc_precip_hazards/MapServer), from its Weather Prediction Center, as published.

- **What it says:** the chance that rain will exceed flash flood guidance within 40 km (25 miles) of a place. Guidance is the rain in 1, 3 or 6 hours that is estimated to fill rivers and streams to their banks.
- **Levels:** Marginal 5% or more (isolated flash floods possible), Slight 15% (scattered, possible), Moderate 40% (numerous, likely), High 70% (widespread, expected). The names and percentages are the service's, and so are the colors, except that Moderate is orange here and red on the service's own map. On the map the colors are mixed with the ground so that the place stays readable.
- **Days:** the first three of its five, like the rain forecast. Each ends at 12:00 UTC, which is 4 AM here, 5 AM in summer. Forecast opens on the rain; the flood risk is one click away and opens on the day with the most risk over this map. If no rain can be shown and there is a risk, Forecast opens on the risk.
- **How old it may be:** we ask every 20 minutes. The service redraws the first day at least three times a day and the next two twice. If a day that had risk areas suddenly comes back empty, we keep the earlier map until the next answer says the same. A day that is over is not shown, and after six hours without an answer the page says the map could not be loaded.
- **What it is not:** a map of streets or buildings. Its outlines are drawn for wide areas.

## The rain

- **Forecast:** the National Weather Service's own (its National Digital Forecast Database, which its forecasters edit by hand), for the next three days in steps of six hours. That is as far ahead as it gives amounts of rain. We ask every hour for 650 places on this map, 5 km (3 miles) apart, and fill in between them.
  - *The colors* show how much rain is forecast, over all the days together or on the one that is picked. They do not show how rare it is: until January 1, 2027, those for all the days did, and with an inch or two still to come in a heavy storm the map stayed empty, because its first color began at rain that falls once in 2 years. The colors are those of past storms, with smaller steps.
  - *How unusual it is* stands below in words, by the wettest 24 hours at each place out of the three days. Each step's rain is spread evenly over its six hours, so a wettest 24 hours that does not start with a step can be a little off.
  - *One day:* a day is the service's own, from 12:00 to 12:00 UTC like its flood risk map: 4 AM to 4 AM here, 5 AM in summer. So it is always whole steps of the forecast. The first runs from now on, and the last ends with the forecast.
  - *Two storms:* the colors add them up. How unusual the rain is goes by the wetter one, even though ground that is already wet floods sooner.
  - *Rain already fallen* is not counted. In the middle of a storm the map shows only what is still to come.
  - *No rain:* under 0.1 inch everywhere, the page says so and colors nothing.
- **What if:** the same amount everywhere. In a real storm the mountains get several times as much as the coast.
- **How rare:** NOAA Atlas 14, volume 6, rain of 24 hours, for once in 2, 5, 10, 25, 50, 100, 200, 500 and 1,000 years, in cells of about 0.8 km (half a mile). Between two of those we go by the logarithm of the years. These tables are averages: a 5% chance in any year is once in 19.5 years on average, and a 1% chance once in 99.5.
- **What it takes here:** over the buildings of the study, a 1-in-20 day is 5.3 inches in the middle case (4.2 to 8.4 for most) and a 1-in-100 day 7.2 inches (5.7 to 12).
- **How old it may be:** the page says when the forecast is from, and shows none that is more than six hours old. It can change a good deal from one hour to the next.
- **Warnings:** the National Weather Service's, every two minutes, as it words them, for all 34 of its forecast areas and the six counties that reach into this map. One that it has cancelled or replaced is left out, and so is one that reaches less than about a mile over the edge of this map. After 30 minutes without an answer the page says it has none.

## The water

The depths are from Schubert, Mach and Sanders (2024), [National-Scale Flood Hazard Data Unfit for Urban Risk Management](https://doi.org/10.1029/2024EF004549), Earth's Future 12. The model behind them is described in Sanders and others (2022), [Large and inequitable flood risks in Los Angeles, California](https://doi.org/10.1038/s41893-022-00977-7), Nature Sustainability. The files are on [Zenodo](https://zenodo.org/records/12684707), in the public domain. What the papers and the notes with the files say:

- **It is the highest of three floods,** each worked out by itself:
  - *from rain:* the 24-hour rain of NOAA Atlas 14 for that chance, falling at an even rate for 24 hours. A real storm has harder bursts.
  - *from rivers:* the flow at 51 gauges that has that chance.
  - *from the sea:* the storm tide at the Los Angeles gauge that has that chance, held for 12 hours. Waves are left out, so the open coast, Malibu for one, may be worse.

  The file does not say which of the three a lot's depth is.
- **Deep water is mainly from rivers.** The authors write that water over 3 cm is mainly from rain, and water over 1 m mainly from rivers that rise over their levees and flood walls. The file agrees: storm drains change only the flood from rain, and 87% of the people with over 1 m in the 1-in-100 flood have the same depth with and without them. 70,600 of those 93,800 people are in Long Beach.
- **Those river floods are uncertain.** They hang on how high the river would rise and on the exact height of each levee (the heights they had are typically off by 19 cm). The study assumes that no levee or dam breaks and that no debris blocks a channel, which could make it worse.
- **It is the average over a lot.** Not the depth at the door, and not in the street. Streets have no depth in the file.
- **It is the middle estimate.** For the 1-in-100 flood without storm drains, between 197,000 and 874,000 people could have more than a foot of water, with 425,000 in the middle. No such range is printed for the version with drains, which we show.
- **No rain soaks into the ground** in the model, because the great floods here came after weeks of rain.
- **Storm drains:** we use the version with them. The places of 153,280 street drains are the County's. How much each one takes in is set so that in the 1-in-20 flood at least 90% of the flooding stays within the curbs, which is what the County designs for. What goes down a drain is not added to the rivers. Without them the authors say the flood from rain may be too high in some places.
- **How it was checked:** by comparison with other local models and with people who know the area. The authors write that "the degree of validation could be improved".
- The model has the ground in squares of 3 meters (10 feet).
- The file does not name the unit of depth. In meters it adds up to what the paper reports, see below.
- Depths under 3 cm (about an inch) count as dry. It is the lowest depth the authors report on.

**With drains or without makes a big difference.** People with more than a foot of water:

| Flood | Without storm drains | With them (shown here) |
| --- | --- | --- |
| 1-in-100 | 425,086 ($55.8 billion of property) | 288,884 ($35.3 billion) |
| 1-in-20 | | 91,494 ($18.7 billion) |

The paper prints 425,000 people and $56 billion for the first, so we read the file the way its authors do.

**Oddities in the file:** 60 lots have no depth, 34 have a number that is not a lot number, and 90 numbers are used more than once, 8 of them with depths more than 3 cm apart. Those lots get the deepest of their depths and all of their people. With drains, 725 lots have a deeper 1-in-20 flood than 1-in-100, 12 of them by more than 3 cm. We left them as they are. The people in the file add up to 9,253,059, where the paper prints 9,105,286. Of its 1,767,464 lots, 1,756,508 (99.4%) are still on the county's list and are on this map, with 9.19 of its 9.25 million people.

**Where there is no study:** Santa Clarita (43 lots), Palmdale (1), Lancaster, most of Malibu, and all of Orange, Ventura, San Bernardino, Riverside and Kern counties. Those areas get stripes and no numbers. FEMA has no depths for them in a form that would match, so nothing was filled in.

## The damage

FEMA's Hazus 7.0, technical manual for floods, step by step:

| Step | What FEMA does | Here |
| --- | --- | --- |
| Buildings | The National Structure Inventory | The same, in every county: 2,002,351 of its buildings stand on a lot of the study |
| Use, floors, foundation | From the inventory; for California also the foundation (page 5-24) | The same. The inventory estimates many of these |
| Height of the ground floor | By foundation, and by whether the building is from before the place joined the flood insurance program (inventory manual, table 5-13) | The same: 1 foot on a slab, 3 or 4 over a crawlspace, 4 with a basement, 5 or 6 on piers, 7 or 8 on piles. The year each city joined is from FEMA's Community Status Book, and the decade it falls in counts as after, as in Hazus. 10% of the buildings are from after it. 12,416 stand where the book has no year, such as Vernon and Temple City, and count as before |
| Depth at the building | Water at the building, less the height of the ground floor | The average depth on its lot, less the height of the ground floor |
| Curve | By use, floors and basement, with one set for river floods and others for the coast (table 5-2). The manual names the curves, and their values are in FEMA's own tool, FAST | The set for rivers, everywhere: the study does not say which kind of flood it is. Near the beach the coastal curves would give more damage |
| Result | Share of the cost to repair or replace the building. Over 50% is "substantial damage" | The same ranges |

- FEMA says the method is meant for many buildings together. For one building it can be far off (page 5-2, footnote 1), and it says to read counts of damaged buildings with care (page 5-22, footnote 7).
- FEMA's program changes the use of some dormitories and the like before it picks a curve. The manual does not say how, so we do not.
- **Not counted:** what is inside a building, days out of use, and force from fast water.

| Buildings with damage, whole study area | 1-in-20 flood | 1-in-100 flood |
| --- | --- | --- |
| 1 to 10% | 62,915 | 80,717 |
| 11 to 20% | 9,754 | 23,427 |
| 21 to 30% | 1,755 | 9,030 |
| 31 to 50% | 875 | 8,017 |
| Over 50% | 326 | 3,672 |

We found no published count of damaged buildings from a flood here to hold these against.

## FEMA's flood zones

The white areas are FEMA's Special Flood Hazard Area, a 1% chance or more in any year, from its National Flood Hazard Layer: about 710 square kilometers on this map. Zones that touch are drawn as one, and the line is smoothed by up to 5 meters. FEMA's maps leave out rain that cannot drain away, and show most areas behind levees as having a lower risk. The study counts both.

## What is ours

- **The link from rain to flood.** For the flood from rain it is the study's own: the same NOAA tables, at the same place. For rivers and the sea it is a shortcut of ours. A river floods from rain over its whole basin, and the sea from a storm tide, not from rain over one lot. So a wet Long Beach can show a river flood that only rain over the whole basin would bring. A real flood also depends on how fast the rain falls and on what the dams let out.
- **Nothing between the two floods.** Rain between 1-in-20 and 1-in-100 shows the smaller one. Rain rarer than 1-in-100 shows the 1-in-100 flood, and the real one could be worse. For rain more common than 1-in-20 the study has no flood, though streets can still flood.
- **Which lot a building is on,** and which record of the inventory belongs to which building on the map: the nearest record on the same lot. 2,680,652 of the map's 3,755,714 buildings are on a lot of the study, and 2,624,421 of those have a record.
- **The edge of the area the study covers:** its lots, with the streets, parks and rivers between them.
- **Two of FEMA's ranges,** 31 to 40% and 41 to 50%, share a color.

## Left out

Mudflows and debris below burned hills, dams that fail, damage inside buildings, flooded streets and freeways, rising seas.

## Rebuild it

```
CITY=la PYTHONPATH=tools/bake python tools/bake/storms.py .geo .geo/analysis/city --fresh   # past storms; about 280 MB from NOAA and FEMA, needs flood.py first
CITY=la PYTHONPATH=tools/bake python cities/la/bake/nsi.py .geo      # National Structure Inventory
CITY=la PYTHONPATH=tools/bake python cities/la/bake/depths.py .geo   # needs the two tables from Zenodo in .geo/flood
CITY=la PYTHONPATH=tools/bake python cities/la/bake/zones.py .geo    # FEMA's zones and the year each city joined
CITY=la PYTHONPATH=tools/bake python tools/bake/flood.py .geo .geo/analysis/city   # needs NOAA's grids in .geo/flood/noaa
```
