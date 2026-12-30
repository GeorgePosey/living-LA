import { radarUS, weatherGrid, weatherStations } from '../../../../server/src/adapters/env/_weathermap.ts';

/** The county runs from the beach to 3,000 m and into the desert: its weather is asked for all over the map, not only downtown. */
export default [weatherGrid(), weatherStations(), radarUS()];
