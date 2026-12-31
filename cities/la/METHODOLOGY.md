# How the 2025 wildfire map was made

This explains, in plain words, where the wildfire part of Living Los Angeles comes from: what stood before the Eaton and Palisades
fires, what they destroyed, and what is being rebuilt. A short version is on the site: open **Analysis**, then **2025 Wildfires**,
then **Methodology**.

**This is a best-effort analysis, not an official record.** It combines damage inspections, permits and maps from several public sources. We compared
them with each other, looked at doubtful buildings on aerial photos and compared our totals with published ones. Some things are still unknown, and some
of what the map shows may be wrong or out of date. What we know to be missing or uncertain is listed near the end.

## In one minute

1. We take the **buildings that stood** on January 1, 2025 from OpenStreetMap, six days before the fires began.
2. We take what the fires **destroyed** from CAL FIRE's inspections. Those buildings become dark outlines.
3. We take what is being **rebuilt** from the permits of LA County, the City of Los Angeles and the City of Pasadena.
4. Where the records leave a building in doubt, we **look at it on an aerial photo**, and say so.
5. Where nobody published a record, we **say that there is none**. We do not guess.

## What each thing on the map means

| On the map | What it means | Who says so |
| --- | --- | --- |
| Dark outline, "Destroyed" | An inspector found more than half of the building destroyed | CAL FIRE |
| Dark outline, "No longer standing" | The building was on the map before the fires and is gone in a photo from April 2026. No inspector recorded it as destroyed | Aerial photo |
| Ordinary building | It stands on today's map. It is drawn without its damage; the damage found is on its card | Overture Maps, OpenStreetMap, CAL FIRE |
| Orange frame | Under construction, sometimes only the foundation | A visit by an inspector of the county or the city |
| White building | Finished | Final approval in the county's, Los Angeles' or Pasadena's records |
| Clear blue shape (only while the panel is open) | A permit is issued. The records show no work on the building itself yet | The same records |

New buildings are drawn on the outline of the old one, because the plans are not public. Their real shape will differ.

## Step by step

### 1. What stood here

OpenStreetMap keeps a copy of its map for the first of January of each year. We use the outlines, heights and years built in the copy of
January 1, 2025. Where that map lacks a building, we use today's outline and say so on the card (460 of 15,302 outlines).

### 2. What was lost

CAL FIRE inspectors placed a point at each building and wrote down what they found: 30,509 points for the two fires, of which 16,264 say
"Destroyed (>50%)".

- We match an inspection to the building it was made in. If it fell just outside a building's outline, we match it to the nearest one within
  **6 meters** (20 feet).
- A house is not removed because the shed beside it burned.
- A building that inspectors found standing is not removed for a burned one next to it.
- A shape of today's map that holds only destroyed buildings is removed, even where the older outline has another shape.
- Some outlines join several buildings, such as two homes or the wings of a school. Where some of them burned and some did not, we cut
  the shape by hand, as told in step 4. Where all of them stand but inspectors found different damage, the card gives the number of
  buildings with each finding (18 buildings on the map).

### 3. What is being rebuilt

We follow 12,026 lots. 11,964 of them are on the county's list of lots with a destroyed building. The other 62 hold a building that is gone
but are not on that list, so we asked the county which lots they are. One lot on the list is left out, because the only building lost on it
has been repaired. Each lot shows **the furthest step on record for it**:

| Step | LA County | City of Los Angeles | Pasadena |
| --- | --- | --- | --- |
| Finished | The permit is "Finaled", after a visit by an inspector | Certificate of occupancy, or permit marked final | "Finaled" |
| Under construction | An inspector has made a visit for this permit | An inspector has checked work on the building itself since the fire. Grading, shoring and garden walls alone do not count | Not recorded |
| Permit issued | The permit has a date of issue, no inspection yet | Permit issued, no such check yet | "Issued" |
| Applied, no permit yet | Plans or an application received | Application submitted | "In Review" or "Complete" |
| No application found | None in these records | None in these records | None in these records |

- "No application found" does **not** mean that nobody plans to rebuild.
- **The county's records are read by their facts.** The county also sums up each permit in one word for its progress. That word can be wrong:
  10 of 507 permits called "Construction Completed" have no final approval, and 6 of these were never issued. So we use the final approval, the
  last inspection and the date of issue. The list gives the date of the last visit, not what the inspector looked at.
- **A final approval without any visit** counts only beside another finished building on the same lot. Four garages are like that. One house has a
  final approval but no visit on record, while its garage and second home are still being built. We do not call it finished.
- For these two reasons, 12 lots are shown less far than the county's word.
- **"Complete" in Pasadena's list does not mean built.** The city's other public list has the same permits as "Approved", which is before a permit
  is issued. So they count as applied for (3 lots).
- **Only a building counts.** A garden wall, a pool, a deck, a trellis or a pergola is not rebuilding, and neither is a new roof, new windows or a new
  bathroom in a house that stands. The county's list counts them. Where its word for a lot rests on nothing else, we leave it out and show
  what remains (17 lots).
- **Only the lot's own permits count.** The county puts each permit on its map with a pin, and a few pins sit on the wrong lot, mostly the one next door. The county's word for
  that lot then comes from another lot's permit. The house number shows whose permit it is, so we leave such a word out (5 lots).
- Otherwise the county's own word for the lot comes first on county land. It can rest on a second home or a garage. Where the permit for the main
  building is further than that word, the permit counts.
- In the two cities the main building counts first. A second home counts only where there is no permit for a main building. A garage alone never puts a lot further than "Permit issued" where a house was lost.
- About 250 lots are counted for a second home or a garage because nothing further is on record for a main house. Their cards say so. 29 of them are among the finished ones. Where the main building has its own application (27 lots), the card says that too.
- **The table in the Analysis panel counts homes** once there is a permit, as the county and the news do, and lots where there is none yet.
  A house and a second home on one lot are two homes. A duplex or an apartment building is one, because the permits do not reliably say how many homes
  are in it. Some homes have two permits with the same text. We read those one by one and count such a home once (17 lots). The 133 lots whose permits are all for a garage or another building that is not a home are named below the table. Homes on shared
  lots count as homes too, so the parts of the table do not add up to the number of lots.
- **Other totals can differ from ours.** Some count permits, or repairs, garages and lots that lost no building. And homes are finished every week,
  so two totals can only be compared for the same day.
- The city gives each change to a permit a number of its own, sometimes from another office. We read all of them as one building.
- **Shared lots** (849) are homes that stand on the same piece of land: condominiums mostly, and a mobile home park of 29. A permit there can be for one building or for many, and the records do not always say which. The card gives the furthest step of any building on that land and says that it may be another one.
- Several houses can also stand on one ordinary lot. A visit to one of them makes the whole lot "Under construction", and the map picks an outline for each permit by its size. So a card can show the permit of the house next to it.
- **Malibu, Sierra Madre and Arcadia**: we found no official list of rebuilding permits, and say so on the card.
- What a permit is for is read from its own description. The floor area comes from there too, or from the city's own field for it. Where that is unclear, the card leaves it out. Some projects repeat one text on every permit, for the house, the garage and the second home. There the agency's own field says which building a permit is for.
- **When the field is the same on all of them** (98 lots), neither the text nor the field says which permit is for the house. We take the one filed first. Where
  the field does tell them apart, the first is the house in 109 of 113 projects, so this can be wrong for a few lots. No house is called finished for this
  reason alone.
- 15 floor areas are set by hand. In most of these the text gives the size of the house that burned before the size of the new one, or only one floor of it.
- Where a building already had a permit from before the fire, the card says "Permit changed", with the date of the first change to it after the fire, and no floor area.

### 4. What we checked one by one

Two kinds of doubt were left after the steps above. Every decision that changes the map is written down in
[`bake/checked.json`](bake/checked.json) with its reason and date.

**Permits.** 18 permits were filed under a different lot number from the lot they are for. We compared house numbers and streets to place
them. 10 more put back something that was lost, though they are filed as an addition, a repair or a conversion. 17 are
filed or worded as the wrong kind of building: 8 are for a house, 7 for a garage or a recreation room, 2 for a second home. 33 are not counted: they are for repairs,
additions, landscaping, a wall, a temporary power pole or office, or for another building than the one that was lost.

**Buildings.** 1,719 buildings, each looked at on an aerial photo taken on April 9, 2026 (Esri World Imagery):

- **No inspection on record.** 825 of them had none and are within 60 meters (200 feet) of a building that is gone. We looked at every one
  of that kind that the map draws. Further out, up to 150 meters, we looked at 52 picked at random, to learn what we could still be
  missing. None of them looked like a lost building. 42 stand, 6 were hidden by trees or shade, and 4 were a slope, a terrace or a lawn.
- **Found standing, but perhaps taken down since.** We looked at every drawn building rated "Major" or "Minor" that was not
  checked yet, 408 in all. 14 were gone. So were 5 small buildings at a school. Of 204 others picked at random, 1 was gone. All of these
  are listed in [`bake/standing-check.json`](bake/standing-check.json).
- **Recorded as destroyed, but perhaps repaired.** We looked at all 166 "Destroyed" outlines on lots with a permit for repairs. One small home
  stands again: a photo from soon after the fire shows its roof under a tarp, and the repair has its final approval. It is drawn, its card
  says that inspectors found it destroyed and that it has been repaired, and it is counted below. The other 165 are not in the table.
- **Other doubts**, such as an outline that joins several buildings, or an inspection that fits no building.

| Result | Buildings | What the map does |
| --- | ---: | --- |
| Gone, and a CAL FIRE "Destroyed" record close by fits no other building | 8 | "Destroyed" |
| Gone, no such record. Inspectors had found 27 of these standing | 421 | "No longer standing", never "Destroyed", with what inspectors found if they looked |
| Standing, and on today's map already | 965 | Left as it is. One is the repaired home |
| Standing, but missing from today's map | 66 | Drawn, with what inspectors found |
| Standing, but joined to a burned building in one shape | 11 | 10 shapes are cut: the part that stands is drawn, the part that burned is an outline. The other is drawn whole, because only a small part at its end burned |
| No building there, and no sign of a lost one: a pool, a court, a lawn, a patio | 42 | Taken off the map |
| Cannot tell: trees, shade, a new building going up, or something else there | 206 | Left as today's map has it |

The 66 are drawn because inspectors found them standing. The photo agreed wherever it could be read. For 8 of them it could not.

**Who read the photos.** An AI model (Claude, by Anthropic) did, not a surveyor. Its reading was tested in two ways:

- It was shown 96 buildings with a clear CAL FIRE record, shuffled, without being told the record. Its reading matched the record for
  93. It could not tell for 1. The other 2 had changed since the inspection, and one of those was still drawn at the time. It is an outline now. Those 96 were easier than the doubtful ones, because
  small sheds and buildings under trees are harder to read. The whole test is in [`bake/photo-test.json`](bake/photo-test.json).
- A second AI model read some of the same photos on its own. Of 49 buildings it called gone or probably gone, the first had called 45
  gone. After a closer look at the other 4, both agreed.

**What a photo cannot show.** It shows that a building is gone, not why. It could have burned, or been taken down later. That is why a photo
alone never leads to the word "Destroyed".

## What is missing or uncertain

- About 3 in 100 destroyed buildings (536 of 16,264) have no outline. For all but one of them, no map we use had one within 6 meters. The
  other is the repaired home.
- About 200 homes and other main buildings that survived are not drawn, for the same reason. About 500 garages and sheds are missing too.
- About 1 in 20 inspected buildings that stand have no finding on a card, nearly always because the building is not drawn.
- 40 buildings were inaccessible to inspectors, so nothing is said of them.
- Inspectors did not record every building. One that they missed can still be drawn although it is gone, if it is more than 60 meters
  from a building that is gone, or if the photo could not be read.
- Today's map can also show a building where there is only a terrace or a lawn. We took off the ones we found.
- A building that inspectors found standing can have been taken down since. We found 27 and marked them. We did not look at about 12,000
  buildings with little or no damage. If our sample of 204 is typical, about 60 of them are gone but still drawn. The sample is small, so
  the true number could be a few or a few hundred.
- Seven garages and sheds that inspectors found standing share one outline with a burned building, so they are drawn as lost with it.
  In the photo six of them are gone, and one could not be told.
- Buildings finished after the fires can also appear in "Before" and "Aftermath", where today's map already has them.
- Some homes go up without a visit in the city's or the county's list. Their lots say "Permit issued" although the work may be further along.
- Heights that no source gives are estimated.
- All records can be late or wrong. The Analysis panel gives the date of each.

## What we left out on purpose

- Owners' names and mailing addresses are in some of the county's records. We never ask for those fields.
- Street addresses are not published. House numbers were compared to place 18 permits, and not written down.
- The aerial photos are not stored, shown or traced.

## Sources

| What | Source |
| --- | --- |
| Damage | [CAL FIRE damage inspections, Eaton](https://www.arcgis.com/home/item.html?id=6254ba9f9c4f4b0f886f24c902c8eda3) and [Palisades](https://www.arcgis.com/home/item.html?id=c336759e45764c45861a1e62c4c5e2db), last updated in June 2025 |
| Outlines before the fires | [OpenStreetMap, January 1, 2025](https://download.geofabrik.de/north-america/us/california/socal.html), © OpenStreetMap contributors |
| Lots and county rebuilding | County of Los Angeles: [lots](https://www.arcgis.com/home/item.html?id=34502c8345fd43e7bf37a5cbc694e047) and [cases](https://www.arcgis.com/home/item.html?id=e87c8fcf5a2c4f7e87198b0c208d3d9f) |
| City rebuilding | City of Los Angeles, Department of Building and Safety: [permits](https://data.lacity.org/d/pi9x-tg5x) ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), sorted and simplified for this map) and [inspections](https://data.lacity.org/d/9w5z-rg2h) |
| Pasadena rebuilding | [City of Pasadena, Eaton Fire rebuild permits](https://www.arcgis.com/home/item.html?id=b1840f1074e1482a9d81b852cd925f59) |
| Photos looked at | Esri, Vantor, Earthstar Geographics, and the GIS User Community |

## For developers

The rules are in three files: `tools/bake/surveys.py` (what stands and what is lost), `cities/la/bake/change.py` (rebuilding) and
`cities/la/bake/permits.py` (what a permit is for). The two fires are listed in `cities/la/bake.json` under `surveys`.
