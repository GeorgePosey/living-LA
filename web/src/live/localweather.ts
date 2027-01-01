import * as THREE from 'three';
import { CITY } from '../../../shared/city.ts';
import { toLat, toLon, toX, toZ } from '../../../shared/geo.ts';
import { Field, snowCover, wetness, type RainMap, type Spot, type WeatherGrid, type WeatherStation } from '../../../shared/weather.ts';
import { U } from '../engine/env.ts';

/** The weather of the view: of its middle, with the sky and the air as they are over the whole of it. */
export interface Near extends Spot { /** °C, coldest and warmest ground in view, on a view wide enough to hold more than one weather */ range?: [number, number]; /** what falls somewhere in it */ falls?: 'rain' | 'snow' | 'both' }
const N = 96, ROWS = 2;
/** From this far off a view holds many places, and one of them cannot speak for it. */
export const WIDE = 45000;

/**
 * Weather that differs across the map, for a city whose feeds bring it (server/src/adapters/env/_weathermap.ts). It
 * answers for the place in view, which the sky, the rain and the masthead follow, and it paints cloud, snow, wet ground
 * and rain for the whole map into one small texture the ground, buildings, trees and clouds read (wxAt in engine/env.ts).
 * Without those feeds, or when they have gone quiet, it says nothing and the city's one reading holds everywhere.
 */
export class LocalWeather {
  field: Field | null = null; /** something falls somewhere on the map */ falling = false; private tex: THREE.DataTexture; private cur = new Float32Array(N * N * 4); private goal = new Float32Array(N * N * 4); /** °C on land (NaN at sea, whose air is often the warmest there is), and what falls (1 rain, 2 snow, 3 both), cell by cell */ private temp = new Float32Array(N * N).fill(NaN); private wet = new Uint8Array(N * N); private refs: unknown[] = []; private row = N; private drawn = false; private settled = true; private at = 0; private near: Near | null = null; private seen = { x: 1e9, z: 0, d: 0 }; private checked = 0;
  private box = { x0: toX(CITY.bounds.west), z0: toZ(CITY.bounds.north), w: toX(CITY.bounds.east) - toX(CITY.bounds.west), h: toZ(CITY.bounds.south) - toZ(CITY.bounds.north) };
  constructor(private env: (k: string) => any, private now: () => number, /** metres above the sea; 0 is the sea itself, and all land is higher */ private height: (x: number, z: number) => number) {
    this.tex = new THREE.DataTexture(new Uint8Array(N * N * 4), N, N, THREE.RGBAFormat); this.tex.magFilter = this.tex.minFilter = THREE.LinearFilter; this.tex.needsUpdate = true;
    U.uWxT.value = this.tex; U.uWxBox.value.set(this.box.x0, this.box.z0, this.box.w, this.box.h);
  }
  /** Each frame. `on` is false while a season or a storm is being tried out, which holds for the whole map. */
  update(dt: number, on: boolean, hurry = 1) {
    const t = performance.now(); if (t - this.checked > 500) { this.checked = t; this.learn(); }
    if (this.field && this.row < N) { for (let k = 0; k < ROWS && this.row < N; k++) this.paint(this.row++); if (this.row >= N) { if (!this.drawn) this.cur.set(this.goal); this.drawn = true; this.falling = false; for (let i = 3; i < this.goal.length; i += 4) if (this.goal[i] > 0.02) { this.falling = true; break; } this.settled = false; this.near = null; } }
    if (!this.settled && this.row >= N) { const e = 1 - Math.exp(-dt * 0.9), d = this.tex.image.data as unknown as Uint8Array; let far = 0; for (let i = 0; i < this.cur.length; i++) { const g = this.goal[i] - this.cur[i]; this.cur[i] += g * e; if (Math.abs(g) > far) far = Math.abs(g); d[i] = this.cur[i] * 255 + 0.5; } this.tex.needsUpdate = true; if (far < 0.004) this.settled = true; }
    const to = on && this.field && this.drawn ? 1 : 0; U.uWxOn.value += (to - U.uWxOn.value) * (1 - Math.exp(-dt * 1.2 * hurry)); if (Math.abs(to - U.uWxOn.value) < 0.004) U.uWxOn.value = to;
  }
  /** New readings: the map is painted again a few rows a frame, so no frame waits for it. */
  private learn() {
    const g = this.env('weather-grid') as WeatherGrid | undefined, s = this.env('weather-stations') as { list: WeatherStation[] } | undefined, /* what was recorded before 2027 has it with the radar picture */ r = (this.env('rain-now') as RainMap | undefined) ?? (this.env('radar') as { rain?: RainMap } | undefined)?.rain, now = this.now(), hour = Math.floor(now / 9e5), next = [g, s, r, hour];
    if (next.every((v, i) => v === this.refs[i])) return; this.refs = next;
    // the clock is a visitor's own when nothing has been heard yet, and readings can be a minute ahead of it
    const f = g && Array.isArray(g.temp) && now - g.t < 3 * 3600e3 ? new Field(g, s?.list ?? [], r ?? null, now) : null; this.field = f?.ok ? f : null; this.near = null; this.row = this.field ? 0 : N;
  }
  private paint(j: number) {
    const b = this.box, z = b.z0 + ((j + 0.5) / N) * b.h, lat = toLat(z);
    for (let i = 0; i < N; i++) { const x = b.x0 + ((i + 0.5) / N) * b.w, g = this.height(x, z), w = this.field!.at(lat, toLon(x), g), k = (j * N + i) * 4; this.temp[k / 4] = g > 0.5 ? w.tempC : NaN; this.wet[k / 4] = (w.rainMmH > 0.2 ? 1 : 0) | (w.snowMmH > 1 ? 2 : 0); this.goal[k] = w.cloud; this.goal[k + 1] = snowCover(w); this.goal[k + 2] = wetness(w); this.goal[k + 3] = Math.min(1, w.precipMmH / 6 + (w.precipMmH > 0 ? 0.25 : 0)); }
  }
  spot(x: number, z: number): Spot | null { return this.field?.at(toLat(z), toLon(x), this.height(x, z)) ?? null; }
  /** The weather of a view: `x`, `z` its middle, `d` how far off the eye is. Asked every frame, worked out a few times a second. */
  view(x: number, z: number, d: number): Near | null {
    if (!this.field || (d > WIDE && !this.drawn)) return null; const t = performance.now(), s = this.seen, moved = Math.hypot(x - s.x, z - s.z) > s.d * 0.02 || Math.abs(d - s.d) > s.d * 0.03;
    if (this.near && (!moved || t - this.at < 200)) return this.near; this.at = t; this.seen = { x, z, d };
    const b = this.box, mid = this.spot(x, z)!, r = Math.min(d * 0.33, 42000); if (d < 2500) return (this.near = mid);
    let cloud = mid.cloud * 2, vis = Math.log(mid.visibilityM) * 2, n = 2;
    for (const [k, m] of d > WIDE ? [[0.5, 6], [1, 10]] as const : [[1, 6]] as const) for (let i = 0; i < m; i++) { const a = (i / m) * 2 * Math.PI + k, px = x + Math.sin(a) * r * k, pz = z + Math.cos(a) * r * k; if (px < b.x0 || px > b.x0 + b.w || pz < b.z0 || pz > b.z0 + b.h) continue; const w = this.spot(px, pz)!; cloud += w.cloud; vis += Math.log(w.visibilityM); n++; }
    const near: Near = { ...mid, cloud: cloud / n, visibilityM: Math.exp(vis / n) };
    // the painted map knows the coldest summit and the last shower in view, which a few samples would miss
    if (d > WIDE && this.drawn) { let lo = Infinity, hi = -Infinity, f = 0; const R = d * 0.42, cx = b.w / N, cz = b.h / N; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const c = this.temp[j * N + i]; if (Math.hypot(b.x0 + (i + 0.5) * cx - x, b.z0 + (j + 0.5) * cz - z) > R) continue; if (c < lo) lo = c; if (c > hi) hi = c; f |= this.wet[j * N + i]; } if (lo <= hi) near.range = [lo, hi]; near.falls = ([undefined, 'rain', 'snow', 'both'] as const)[f]; }
    return (this.near = near);
  }
}
