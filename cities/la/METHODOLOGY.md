# How the 2025 wildfire map was made

This explains, in plain words, where the wildfire part of Living Los Angeles comes from: what stood before the Eaton and Palisades
fires, what they destroyed, and what is being rebuilt. A short version is on the site: open **Analysis**, then **2025 Wildfires**,
then **How we know**.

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
| Orange frame | Under construction, sometimes only the foundation | The county's list, or a visit by a city inspector |
| White building | Finished | Final approval in the county's, Los Angeles' or Pasadena's records |
| Clear blue shape (only while the panel is open) | A permit is issued, no work is on record yet | The same records |

New buildings are drawn on the outline of the old one, because the plans are not public. Their real shape will differ.

## Step by step

### 1. What stood here

OpenStreetMap keeps a copy of its map for the first of January of each year. We use the outlines, heights and years built in the copy of
January 1, 2025. Where that map lacks a building that inspectors recorded, we use today's outline and say so on the card.

### 2. What was lost

CAL FIRE inspectors placed a point at each building and wrote down what they found: 30,509 points for the two fires, of which 16,264 say
"Destroyed (>50%)".

- A point inside an outline belongs to that building. Otherwise it belongs to the nearest building within **6 meters** (20 feet).
- A house is not removed because the shed beside it burned.
- Some outlines join several buildings, such as a school. The whole outline is removed only if more of its main buildings were
  destroyed than survived. The card then gives the count.

### 3. What is being rebuilt

Each of the 11,965 lots that lost a building shows **the furthest step its main building has reached**:

| Step | LA County | City of Los Angeles | Pasadena |
| --- | --- | --- | --- |
| Finished | "Construction Completed" | Certificate of occupancy, or permit closed after its final inspection | "Finaled" or "Complete" |
| Under construction | "Rebuild In Construction" | An inspector has visited the work since the fire | Not recorded |
| Permit issued | "Building Permits Issued" | Permit issued, no visit yet | "Issued" |
| Applied | Plans or an application received | Application submitted | "In Review" |
| No application found | None in these records | None in these records | None in these records |

- "No application found" does **not** mean that nobody plans to rebuild.
- A second home on the lot counts only when there is no permit for a main house. A garage does not count for a house.
- **Condominiums** (658 lots) are counted apart. The city files one permit for the whole building, so the card gives the building's step.
- **Malibu, Sierra Madre and Arcadia**: we found no official record lot by lot, and say so on the card.
- What a permit is for, and its floor area, are read from the permit's own description. Where that is unclear, the card leaves it out.

### 4. What we checked one by one

Two kinds of doubt were left after the steps above. Every decision is written down in [`bake/checked.json`](bake/checked.json) with its
reason and date.

**Permits.** 17 permits were filed under a different lot number from the lot they are for. We compared house numbers and streets to place
them. One more turned out not to be a rebuilding.

**Buildings.** 215 buildings, each looked at on an aerial photo taken on April 9, 2026 (Esri World Imagery):

| Result | Buildings | What the map does |
| --- | ---: | --- |
| Gone, and a CAL FIRE "Destroyed" record close by fits no other building | 11 | "Destroyed" |
| Gone, no such record. Inspectors had found 6 of these damaged but standing | 104 | "No longer standing", never "Destroyed", with what inspectors found if they looked |
| Standing, but missing from today's map or joined to a lost building in one outline | 71 | Drawn, with what inspectors found |
| Cannot tell: trees, shade, or something else stands there | 29 | Left as today's map has it |

**Who read the photos.** An AI model (Claude, by Anthropic) did, not a surveyor. To see how far that can be trusted, it was first shown 96
buildings with a clear CAL FIRE record, shuffled, without being told the record. Its reading matched the record for 93. It could not tell
for 1. The other 2 had changed since the inspection. Those 96 were easier than the doubtful ones, because small sheds and
buildings under trees are harder to read.

**What a photo cannot show.** It shows that a building is gone, not why. It could have burned, or been taken down later. That is why a photo
alone never leads to the word "Destroyed".

## What is missing or uncertain

- About 3 in 100 destroyed buildings (529 of 16,264) have no outline, because no map we use had one within 6 meters.
- About 200 homes and other main buildings that survived are not drawn, for the same reason. About 500 garages and sheds are missing too.
- About 1 in 20 inspected buildings that stand have no finding on a card, nearly always because the building is not drawn.
- 40 buildings were inaccessible to inspectors, so nothing is said of them.
- Buildings finished after the fires can also appear in "Before" and "Aftermath", where today's map already has them.
- The county calls some lots "in construction" that have no permit in its own list. We use the county's word.
- Heights that no source gives are estimated.
- All records can be late or wrong. The Analysis panel gives the date of each.

## What we left out on purpose

- Owners' names and mailing addresses are in some of the county's records. We never ask for those fields.
- Street addresses are not shown or stored. House numbers were compared to place 17 permits, and not written down.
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
