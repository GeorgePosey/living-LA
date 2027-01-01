/** Simulated ships: real trips from a recorded week, put closer together (tools/bake/ships.ts and ships_plan.py make them, server/src/adapters/sea/simulated.ts plays them). */

/** seconds, latitude and longitude in 1e-5 degrees, speed in tenths of a knot (-1 unknown), heading (-1 unknown), the status a crew sets (-1 unknown) */
export type Fix = [t: number, lat: number, lon: number, sog: number, hdg: number, nav: number];
/** n its name, k its class and y that class in words, l length, b beam and d draft in metres, r its runs: unbroken stretches in which it is on the map */
export interface Ship { n?: string; k: string; y: string; l?: number; b?: number; d?: number; r: Fix[][]; /** for each run, the trips in it: when one starts, and when the ship really made it (s after the recording starts). None for a ship that stays where it is */ g?: [t: number, real: number][][] }
/** A recorded week (tools/bake/ships.ts), or the plan made of it, which has a `loop`: it is played over and over, this many seconds long. A run starts within the loop and may go past its end, into the next round. */
export interface Ships { source: string; /** when the recording starts (epoch ms) */ start: number; days: number; loop?: number; ships: Ship[] }

/** A ship nobody hears for this long (s) is gone, unless it is where it was. */
export const GAP = 12 * 60;
/** One that is where it was is taken to have stayed, for up to this long (s). */
export const HOLD = 6 * 3600;
