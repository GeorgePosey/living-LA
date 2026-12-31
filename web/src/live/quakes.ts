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
}
interface Meta { of: string; since: string; least: number; km: number; here: number; grid: { w: number; n: number; d: number; nx: number; ny: number }; quakes: Quake[] }
/** How fast the shaking is drawn to spread, m/s: about six times as fast as the waves that do the damage. */
const FAST = 21000;

export class Quakes {
  meta: Meta | null = null; current: Quake | null = null; onShow: (() => void)[] = []; private grid: Int16Array | null = null; private tex: THREE.DataTexture | null = null; private asked = 0; private on = 0;
  constructor(private en: Engine) { en.onFrame.push((dt) => this.update(dt)); }
  /** Learn whether this city has any. */
  async load() { try { const r = await fetch('/city/quakes/meta.json', { cache: 'no-cache' }); if (r.ok) this.meta = (await r.json()) as Meta; } catch { /* a city without them */ } return !!this.meta; }
  get recent() { return this.meta?.quakes.filter((q) => !q.past) ?? []; }
  get past() { return this.meta?.quakes.filter((q) => q.past) ?? []; }
  /** Where one began, and whether that is on the map. */
  at(q: Quake) { const x = toX(q.lon), z = toZ(q.lat), b = U.uHeightBox.value; return { x, z, on: x > b.x && x < b.x + b.z && z > b.y && z < b.y + b.w }; }
  async show(q: Quake | null) {
    if (q === this.current) return; this.current = q; const n = ++this.asked; for (const f of this.onShow) f(); if (!q) { this.on = 0; return; }
    try {
      const { s } = await this.en.city.decode(`/city/quakes/${q.id}.bin?v=${q.v}`); if (n !== this.asked) return; const g = this.meta!.grid, m = s.m as Int16Array, half = new Uint16Array(m.length); for (let i = 0; i < m.length; i++) half[i] = THREE.DataUtils.toHalfFloat(m[i] / 100);
      this.tex?.dispose(); const t = (this.tex = new THREE.DataTexture(half, g.nx, g.ny, THREE.RedFormat, THREE.HalfFloatType)); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
      const x0 = toX(g.w - g.d / 2), z0 = toZ(g.n + g.d / 2), at = this.at(q); U.uQk.value = t; U.uQkBox.value.set(x0, z0, toX(g.w + (g.nx - 0.5) * g.d) - x0, toZ(g.n - (g.ny - 0.5) * g.d) - z0); U.uQkAt.value.set(at.x, at.z, matchMedia('(prefers-reduced-motion:reduce)').matches ? 1e6 : 0, 0); this.grid = m; this.on = 1;
    } catch { if (n === this.asked) { this.current = null; this.on = 0; for (const f of this.onShow) f(); } }
  }
  /** The shaking the chosen one gave a place, or null. */
  felt(x: number, z: number): number | null {
    if (!this.current || !this.grid || !this.on) return null; const g = this.meta!.grid, b = U.uQkBox.value, u = Math.min(g.nx - 1.001, Math.max(0, ((x - b.x) / b.z) * g.nx - 0.5)), v = Math.min(g.ny - 1.001, Math.max(0, ((z - b.y) / b.w) * g.ny - 0.5)), i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j, k = j * g.nx + i, a = this.grid;
    return ((a[k] * (1 - fu) + a[k + 1] * fu) * (1 - fv) + (a[k + g.nx] * (1 - fu) + a[k + g.nx + 1] * fu) * fv) / 100;
  }
  private update(dt: number) {
    const o = U.uQkOn, a = U.uQkAt.value; if (o.value !== this.on) { o.value += (this.on - o.value) * (1 - Math.exp(-dt * 6)); if (Math.abs(this.on - o.value) < 0.004) o.value = this.on; }
    if (o.value > 0 && a.z < 4e5) { a.z += FAST * Math.min(dt, 0.1); a.w = Math.max(0, 1 - a.z / 130000); }
  }
}
