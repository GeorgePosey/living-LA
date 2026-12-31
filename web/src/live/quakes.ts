import * as THREE from 'three';
import { toX, toZ } from '../../../shared/geo.ts';
import { U } from '../engine/env.ts';
import type { Engine } from '../engine/engine.ts';

/**
 * Earthquakes of the past and how hard each shook this place. A city may bake them beside its tiles (tools/bake/quakes.py), as
 * /city/quakes/meta.json and one /city/quakes/<id>.bin with the shaking, a grid of Modified Mercalli intensities. The one
 * that is chosen colors the ground and all that stands on it (shaken() in engine/env.ts), spreading from where it began.
 */
export interface Quake {
  id: string; /** magnitude */ m: number; /** when, ms */ t: number; lat: number; lon: number; /** km under the ground */ deep: number;
  /** the hardest shaking at a building on the map */ top: number; /** buildings on the map by the shaking where they stand, whole numbers of the scale from 0 */ by: number[]; v: string; url: string;
  /** km, compass point and place it began from */ from?: [number, string, string]; /** an earlier one, picked by hand: its name and where it began */ past?: 1; name?: string; near?: string;
  /** how many told the USGS they felt it */ felt?: number; /** how the USGS rated its harm */ alert?: string; /** what was damaged, and who says so */ note?: string; said?: [string, string];
  /** one that has not happened (live/whatif.ts) */ sim?: 1;
}
export interface Grid { w: number; n: number; d: number; nx: number; ny: number }
interface Meta { of: string; since: string; least: number; km: number; here: number; grid: Grid; quakes: Quake[] }
/** How fast the shaking is drawn to spread, m/s: about six times as fast as the waves that do the damage. */
const FAST = 21000;

export class Quakes {
  meta: Meta | null = null; current: Quake | null = null; onShow: (() => void)[] = []; private grid: Int16Array | null = null; private g: Grid | null = null; private tex: THREE.DataTexture | null = null; private asked = 0; private on = 0; /** how the one chosen is drawn, and what is drawn in its place */ private face: { t: THREE.Texture; harm: number; box: THREE.Vector4 } | null = null; private over: THREE.Texture | null = null;
  constructor(private en: Engine) { en.onFrame.push((dt) => this.update(dt)); }
  /** Learn whether this city has any. */
  async load() { try { const r = await fetch('/city/quakes/meta.json', { cache: 'no-cache' }); if (r.ok) this.meta = (await r.json()) as Meta; } catch { /* a city without them */ } return !!this.meta; }
  get recent() { return this.meta?.quakes.filter((q) => !q.past) ?? []; }
  get past() { return this.meta?.quakes.filter((q) => q.past) ?? []; }
  /** Where one began, whether that is on the map, and if not how far past its edge, m. */
  at(q: Quake) { const x = toX(q.lon), z = toZ(q.lat), b = U.uHeightBox.value, past = Math.hypot(Math.max(b.x - x, 0, x - b.x - b.z), Math.max(b.y - z, 0, z - b.y - b.w)); return { x, z, on: !past, past }; }
  /** Draw something else over the map in place of the shaking: the zones of live/whatif.ts, a picture of the whole map, or a flood (live/flood.ts), which says how it is colored and over what box. Null puts the shaking back. */
  mask(t: THREE.Texture | null, how = 2, box: THREE.Vector4 = U.uHeightBox.value) { const was = this.over; this.over = t; if (t) { if (!was && how > 2) U.uQkOn.value = 0; U.uQk.value = t; U.uQkHarm.value = how; U.uQkBox.value.copy(box); U.uQkAt.value.set(0, 0, 1e6, 0); } else if (this.face && this.on) { this.wear(); U.uQkAt.value.z = 1e6; U.uQkOn.value = 0; } }
  private wear() { const f = this.face!; U.uQk.value = f.t; U.uQkHarm.value = f.harm; U.uQkBox.value.copy(f.box); }
  async show(q: Quake | null) {
    if (q === this.current) return; this.current = q; const n = ++this.asked; for (const f of this.onShow) f(); if (!q) { this.on = 0; return; }
    try {
      const { s } = await this.en.city.decode(`/city/quakes/${q.id}.bin?v=${q.v}`); if (n !== this.asked) return; this.color(q, s.m as Int16Array, this.meta!.grid);
    } catch { if (n === this.asked) { this.current = null; this.on = 0; for (const f of this.onShow) f(); } }
  }
  /** Show one worked out here, with its shaking. One in the same place as before does not spread anew. */
  lay(q: Quake, m: Int16Array, g: Grid, color?: Int16Array) { const o = this.current, same = !!o?.sim && o.lat === q.lat && o.lon === q.lon && U.uQkAt.value.z > 0 ? U.uQkAt.value.clone() : null; this.asked++; this.current = q; this.color(q, color ?? m, g, !!color); this.grid = m; if (same) U.uQkAt.value.copy(same); for (const f of this.onShow) f(); }
  private color(q: Quake, m: Int16Array, g: Grid, harm = false) {
    // the color of a cell, and whether it has one: where nothing stands (0) it is taken from the cells around, so that an edge fades in its own color
    // half a step of the file is added to the shaking: a level begins at .5, and none of the cells may lie right on that line
    const step = harm ? 0 : q.id === 'own' ? 0.005 : 0.05, v = Float32Array.from(m), N = m.length, half = new Uint16Array(N * 2); if (harm) for (let n = 0; n < 4; n++) { const w = v.slice(); for (let i = g.nx + 1; i < N - g.nx - 1; i++) if (!w[i]) { let t = 0, c = 0; for (const o of [-1, 1, -g.nx, g.nx, -g.nx - 1, 1 - g.nx, g.nx - 1, g.nx + 1]) if (w[i + o]) { t += w[i + o]; c++; } if (c) v[i] = t / c; } }
    for (let i = 0; i < N; i++) { half[i * 2] = THREE.DataUtils.toHalfFloat(v[i] / 100 + step); half[i * 2 + 1] = m[i] ? 0x3c00 : 0; }
    this.tex?.dispose(); const t = (this.tex = new THREE.DataTexture(half, g.nx, g.ny, THREE.RGFormat, THREE.HalfFloatType)); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
    const x0 = toX(g.w - g.d / 2), z0 = toZ(g.n + g.d / 2), at = this.at(q); this.face = { t, harm: harm ? 1 : 0, box: new THREE.Vector4(x0, z0, toX(g.w + (g.nx - 0.5) * g.d) - x0, toZ(g.n - (g.ny - 0.5) * g.d) - z0) }; this.on = 1; this.grid = m; this.g = g; if (this.over) return; this.wear(); U.uQkAt.value.set(at.x, at.z, matchMedia('(prefers-reduced-motion:reduce)').matches ? 1e6 : 0, 0);
  }
  /** The shaking the chosen one gave a place, or null. */
  felt(x: number, z: number): number | null {
    if (!this.current || !this.grid || !this.on) return null; const g = this.g!, b = this.face!.box, u = Math.min(g.nx - 1.001, Math.max(0, ((x - b.x) / b.z) * g.nx - 0.5)), v = Math.min(g.ny - 1.001, Math.max(0, ((z - b.y) / b.w) * g.ny - 0.5)), i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j, k = j * g.nx + i, a = this.grid;
    return ((a[k] * (1 - fu) + a[k + 1] * fu) * (1 - fv) + (a[k + g.nx] * (1 - fu) + a[k + g.nx + 1] * fu) * fv) / 100;
  }
  private update(dt: number) {
    const o = U.uQkOn, a = U.uQkAt.value, to = this.over ? 1 : this.on; if (o.value !== to) { o.value += (to - o.value) * (1 - Math.exp(-dt * 6)); if (Math.abs(to - o.value) < 0.004) o.value = to; }
    if (o.value > 0 && a.z < 4e5) { a.z += FAST * Math.min(dt, 0.1); a.w = Math.max(0, 1 - a.z / 130000); }
  }
}
