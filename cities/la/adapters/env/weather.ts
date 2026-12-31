import { floodWarningsUS } from '../../../../server/src/adapters/env/_warnings.ts';
import { radarUS, rainAhead, weatherGrid, weatherStations } from '../../../../server/src/adapters/env/_weathermap.ts';

/** The Weather Service's forecast areas that lie on this map, by code. */
const AREAS: Record<string, string> = {
  CAZ366: 'Los Angeles County Beaches',
  CAZ552: 'Orange County Coastal',
  CAZ554: 'Orange County Inland',
  CAZ368: 'Los Angeles County Inland Coast',
  CAZ548: 'San Gabriel Valley',
  CAZ048: 'the Inland Empire',
  CAZ362: 'Malibu Coast',
  CAZ367: 'Palos Verdes Hills',
  CAZ369: 'Western Santa Monica Mountains',
  CAZ370: 'Eastern Santa Monica Mountains',
  CAZ371: 'Calabasas and Agoura Hills',
  CAZ372: 'Western San Fernando Valley',
  CAZ373: 'Eastern San Fernando Valley',
  CAZ374: 'Southeastern Ventura County Valleys',
  CAZ375: 'Santa Susana Mountains',
  CAZ376: 'Southern Ventura County Mountains',
  CAZ358: 'Central Ventura County Valleys',
  CAZ377: 'Northern Ventura County Mountains',
  CAZ378: 'Interstate 5 Corridor',
  CAZ379: 'Western San Gabriel Mountains',
  CAZ380: 'Eastern San Gabriel Mountains',
  CAZ381: 'Western Antelope Valley Foothills',
  CAZ382: 'Eastern Antelope Valley Foothills',
  CAZ383: 'Antelope Valley',
  CAZ088: 'Santa Clarita Valley',
  CAZ057: 'Santa Ana Mountains and Foothills',
};
/** The county runs from the beach to 3,000 m and into the desert: its weather is asked for all over the map, not only downtown. */
export default [weatherGrid(), weatherStations(), radarUS(), rainAhead(), floodWarningsUS('CA', AREAS)];
