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
3. **Damage.** FEMA's Hazus tables say how hard the ground must shake for half the buildings of a type to be damaged slightly, moderately, heavily or completely. The odds spread out around that. The spread is 0.64, wider than for a measured earthquake, because the shaking is itself a guess.
4. **Soft-story apartments.** 12,380 were listed on December 30, 2026, of which 10,977 were finished. 11,878 were placed, through the City's permits. Our assumption: one not yet strengthened is as weak as one built to no code, and one that is strengthened is as strong as other apartments of its age.

## Tried on real earthquakes

FEMA's tables as published gave several times too much heavy damage for Northridge. They were moved until they matched: the ground must shake 1.78 times harder for wood buildings and 1.65 times for others.

| | Heavy or worse, ours | Reported | Complete, ours | Reported |
| --- | --- | --- | --- | --- |
| Northridge 1994, City of Los Angeles (**fitted to this**) | 10,900 | about 10,900 red and yellow tags | 1,836 | 2,076 red tags |
| Northridge 1994, rest of the map | 2,032 | about 6,000 tags, some in towns our records lack | 338 | about 1,000 red tags |
| Whittier Narrows 1987 | 1,355 | 636 houses and 3,387 apartments destroyed or with major damage | 150 | 123 houses and 1,347 apartments destroyed |
| Manhattan Beach, November 2026 | 2 | 13 tags, most for chimneys | 0 | 0 |

So a total can be half or double. Heavy damage outside the City of Los Angeles in 1994 comes out at about a third of what was reported, beyond that margin; part of the reason is that Simi Valley has no records here.

The formula for shaking was compared with twelve USGS scenario maps: 86 to 91% of places are within half a level.

## Left out

Fires, landslides, ground that sinks, strengthening of single buildings (other than the City's soft-story list), and the slow sway that very large, distant earthquakes give tall buildings.

## Sources

USGS ShakeMap and BSSC 2014 scenarios; Los Angeles County Assessor parcels; National Structure Inventory; City of Los Angeles Building and Safety lists; FEMA Hazus 6.1 tables as collected by the NHERI SimCenter; tags of 1994: [NISTIR 5396](https://nvlpubs.nist.gov/nistpubs/Legacy/IR/nistir5396.pdf) and the [California Seismic Safety Commission](https://ssc.ca.gov/wp-content/uploads/sites/9/2020/08/cssc95-01c-ch1.pdf); 1987: [USGS](https://web.archive.org/web/20080916024702/http://earthquake.usgs.gov/regional/states/events/1987_10_01.php).
