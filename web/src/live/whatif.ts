import * as THREE from 'three';
import { M_LAT, M_LON, toLat, toLon, toX, toZ } from '../../../shared/geo.ts';
import { harmAt } from '../../../shared/shaking.ts';
import { blend, breakLength, type Class, mercalli, odds, type Odds, place, shake } from '../../../shared/whatif.ts';
import type { Engine } from '../engine/engine.ts';
import { U } from '../engine/env.ts';
import { drawn } from './overlays.ts';
import type { Grid, Quake, Quakes } from './quakes.ts';

/**
 * Earthquakes that have not happened, for a city that baked what it takes (tools/bake/whatif.py): scenarios of the USGS with
 * their own shaking maps, or any place and size, worked out here (shared/whatif.ts). Either way the damage is worked out here,
 * from how many buildings of which class stand in each cell of the grid. The one shown colors the map as a past one does.
 */
type Line = [number, number][];
export interface Scenario { id: string; name: string; m: number; lon: number; lat: number; line: Line[]; v: string }
interface Meta { grid: Grid; types: string[]; names: string[]; classes: Class[]; s: Odds['s']; l: Odds['l']; count: number; none: number; scenarios: Scenario[]; faults: [string, Line][]; v: string; kv: string }
/** What it would do: buildings with no, slight, moderate, heavy and complete damage; then by kind, and by town, how many with heavy damage or worse. */
export interface Harm { by: number[]; kinds: { name: string; n: number; heavy: number }[]; places: { name: string; n: number; heavy: number }[] }
export interface Shown { q: Quake; scenario?: Scenario; /** the nearest fault, and km to it */ fault?: [string, number]; /** km that break */ length?: number; harm: Harm }
export type Town = { n: string; x: number; z: number };
const TOP = 7.8, LOW = 5;

export class WhatIf {
  meta: Meta | null = null; shown: Shown | null = null; view: 'shaking' | 'damage' = 'shaking'; /** waiting for a click on the map */ placing = false; m = 6.7; towns: () => Town[] = () => []; readonly low = LOW; readonly top = TOP;
  private base: { g: Int16Array; c: Int16Array; t: Int16Array; n: Int16Array } | null = null; private mmi: Int16Array = new Int16Array(0); private s = new Float32Array(0); private l = new Float32Array(0); private table: Odds | null = null; private line: THREE.Group | null = null; private kinds = new Map<string, Promise<Int16Array | null>>(); private town: Int16Array | null = null; private asked = 0;
  constructor(private en: Engine, private quakes: Quakes) { quakes.onShow.push(() => { if (!quakes.current?.sim) this.drop(); }); }
  async load() { try { const r = await fetch('/city/whatif/meta.json', { cache: 'no-cache' }); if (r.ok) this.meta = (await r.json()) as Meta; } catch { /* a city without */ } return !!this.meta; }
  private async ready() { if (!this.base) { const M = this.meta!, [a, b] = await Promise.all(['base', 'odds'].map((f) => this.en.city.decode(`/city/whatif/${f}.bin?v=${M.v}`))); this.table = { z: b.s.z as Int16Array, s: M.s, l: M.l }; this.base = a.s as any; } return this.base!; }
  private drop() { if (this.shown) { this.shown = null; this.paint(); } this.placing = false; this.asked++; this.draw([]); }
  /** One the USGS worked out. */
  async scenario(c: Scenario) {
    const n = ++this.asked, [{ s }] = await Promise.all([this.en.city.decode(`/city/whatif/${c.id}.bin?v=${c.v}`), this.ready()]); if (n !== this.asked) return; this.placing = false; this.mmi = s.m as Int16Array; this.s = Float32Array.from(s.s as Int16Array, (v) => v / 1000); this.l = Float32Array.from(s.l as Int16Array, (v) => v / 1000);
    this.put({ q: { id: c.id, m: c.m, lat: c.lat, lon: c.lon, name: c.name } as Quake, scenario: c, harm: this.harm(c.m) }, c.line);
  }
  /** One of your own: it breaks along the nearest known fault, or as most faults here run, with this place in the middle. */
  async own(lat: number, lon: number, m = this.m) {
    const n = ++this.asked, { g } = await this.ready(); if (n !== this.asked) return; this.placing = false; this.m = m; const G = this.meta!.grid, near = this.nearest(lon, lat), a = near && near[1] < 15 ? near[2] : [-0.866, 0.5], L = breakLength(m), half = (L * 1000) / 2, x0 = toX(lon), n0 = -toZ(lat), ax = x0 - a[0] * half, an = n0 - a[1] * half, dx = a[0] * L * 1000, dn = a[1] * L * 1000, dd = dx * dx + dn * dn;
    this.mmi = new Int16Array(G.nx * G.ny); this.s = new Float32Array(G.nx * G.ny); this.l = new Float32Array(G.nx * G.ny);
    for (let j = 0, k = 0; j < G.ny; j++) for (let i = 0; i < G.nx; i++, k++) { const x = toX(G.w + i * G.d) - ax, y = -toZ(G.n - j * G.d) - an, t = Math.min(1, Math.max(0, (x * dx + y * dn) / dd)), s = shake(m, Math.hypot(x - t * dx, y - t * dn) / 1000, Math.max(150, g[k])); this.mmi[k] = Math.round(mercalli(s.pga, s.pgv) * 100); this.s[k] = s.s; this.l[k] = s.l; }
    this.put({ q: { id: 'own', m, lat, lon, name: 'Your own earthquake' } as Quake, fault: near ? [near[0], near[1]] : undefined, length: L, harm: this.harm(m) }, [[[toLon(ax), toLat(-an)], [toLon(ax + dx), toLat(-(an + dn))]]]);
  }
  setView(v: 'shaking' | 'damage') { this.view = v; if (this.shown) this.lay(); }
  /** Near enough to see buildings one by one, each takes the color of its own odds. A slider moves faster than that is worked out. */
  private paint() { clearTimeout(this.late); this.late = setTimeout(() => this.en.city.paint(this.view === 'damage' && this.shown ? (key) => this.each(key) : null), 120); } private late: any;
  private async each(key: string): Promise<Float32Array | null> {
    const K = await this.classes(key), I = this.en.city.boxes(key); if (!K || !I) return null; const M = this.shown?.q.m; if (!M) return null; const [tx, ty] = key.split('_').map(Number);
    return Float32Array.from(K, (k, i) => (k ? harmAt(this.odds(k, M, this.at((tx + 0.5) * 1000 + (I[i * 7] + I[i * 7 + 2]) / 8, -((ty + 0.5) * 1000) - (I[i * 7 + 1] + I[i * 7 + 3]) / 8))[2]) : -1));
  }
  /** The odds for a class of buildings at a place. */
  private odds(k: number, M: number, at: ReturnType<typeof place>) { return blend(this.meta!.classes[k], (t) => odds(this.table!, t, M, at)); }
  /** The shaking at a place, as odds() wants it. */
  private at(x: number, z: number) { const G = this.meta!.grid, i = Math.min(G.nx - 1, Math.max(0, Math.round((toLon(x) - G.w) / G.d))), j = Math.min(G.ny - 1, Math.max(0, Math.round((G.n - toLat(z)) / G.d))); return place(this.table!, this.s[j * G.nx + i], this.l[j * G.nx + i]); }
  /** Which class each building of a tile is, in the order of the tile. */
  private classes(key: string) { let p = this.kinds.get(key); if (!p) { if (this.kinds.size > 160) this.kinds.delete(this.kinds.keys().next().value!); this.kinds.set(key, (p = this.en.city.decode(`/city/whatif/k/${key}.bin?v=${this.meta!.kv}`).then(({ s }: any) => s.k as Int16Array, () => null))); } return p; }
  private put(s: Shown, line: Line[]) { Object.assign(s.q, { sim: 1, t: 0, deep: 0, top: 0, by: [] }); this.shown = s; this.draw(line); this.lay(); }
  private lay() { this.quakes.lay(this.shown!.q, this.mmi, this.meta!.grid, this.view === 'damage' ? this.share : undefined); this.paint(); }
  /** The nearest known fault: its name, km to it, and which way it runs there. */
  private nearest(lon: number, lat: number): [string, number, [number, number]] | null {
    let b: [string, number, [number, number]] | null = null; const kx = M_LON / 1000, ky = M_LAT / 1000;
    for (const [name, l] of this.meta!.faults) for (let i = 1; i < l.length; i++) { const x = (lon - l[i - 1][0]) * kx, y = (lat - l[i - 1][1]) * ky, dx = (l[i][0] - l[i - 1][0]) * kx, dy = (l[i][1] - l[i - 1][1]) * ky, dd = dx * dx + dy * dy || 1e-9, t = Math.min(1, Math.max(0, (x * dx + y * dy) / dd)), d = Math.hypot(x - t * dx, y - t * dy); if (!b || d < b[1]) { const r = Math.sqrt(dd); b = [name, d, [dx / r, dy / r]]; } }
    return b;
  }
  /** Which town each cell is nearest to, worked out once. */
  private nearestTowns(T: Town[]) { const G = this.meta!.grid; if (!this.town && T.length) this.town = Int16Array.from({ length: G.nx * G.ny }, (_, k) => { const x = toX(G.w + (k % G.nx) * G.d), z = toZ(G.n - Math.floor(k / G.nx) * G.d); let b = -1, bd = 1e9; T.forEach((t, i) => { const d = (t.x - x) ** 2 + (t.z - z) ** 2; if (d < bd) { bd = d; b = i; } }); return b; }); return this.town; }
  private share: Int16Array = new Int16Array(0);
  private harm(M: number): Harm {
    const { c, t, n } = this.base!, { names, classes, types } = this.meta!, by = [0, 0, 0, 0, 0], kinds = new Map<number, [number, number]>(), towns = this.towns(), at = this.nearestTowns(towns), places = new Map<number, [number, number]>(), all = new Float32Array(this.s.length), bad = new Float32Array(this.s.length); let last = -1, here = place(this.table!, 0, 0); const known: (readonly number[] | undefined)[] = Array(types.length + 1), one = (q: number) => (known[q] ??= odds(this.table!, q, M, here));  // classes of one cell share their types
    for (let i = 0; i < c.length; i++) {
      const k = c[i] + 32768; if (k !== last) { last = k; here = place(this.table!, this.s[k], this.l[k]); known.fill(undefined); } const p = blend(classes[t[i]], one), w = n[i], h = w * p[2]; by[0] += w * (1 - p[0]); by[1] += w * (p[0] - p[1]); by[2] += w * (p[1] - p[2]); by[3] += w * (p[2] - p[3]); by[4] += w * p[3]; all[k] += w; bad[k] += h;
      for (const [m, id] of [[kinds, classes[t[i]][0]], [places, at ? at[k] : -1]] as const) { const o = m.get(id) ?? [0, 0]; o[0] += w; o[1] += h; m.set(id, o); }
    }
    this.share = Int16Array.from(all, (v, k) => (v >= 3 ? Math.round(harmAt(bad[k] / v) * 100) : 0));
    return { by, kinds: [...kinds].map(([k, [m, h]]) => ({ name: names[k], n: m, heavy: h })), places: [...places].filter(([k]) => k >= 0).map(([k, [m, h]]) => ({ name: towns[k].n, n: m, heavy: h })) };
  }
  /** The break, where it is on the map. */
  private draw(line: Line[]) {
    if (this.line) { this.en.scene.remove(this.line); this.line.traverse((o: any) => { o.geometry?.dispose(); o.material?.dispose(); }); this.line = null; } if (!line.length) return; const b = U.uHeightBox.value, out: number[][] = [];
    for (const l of line) for (let i = 1; i < l.length; i++) { const x0 = toX(l[i - 1][0]), n0 = -toZ(l[i - 1][1]), dx = toX(l[i][0]) - x0, dn = -toZ(l[i][1]) - n0, k = Math.max(1, Math.ceil(Math.hypot(dx, dn) / 400)); for (let j = 0; j < k; j++) { const p = [x0 + (dx * j) / k, n0 + (dn * j) / k, x0 + (dx * (j + 1)) / k, n0 + (dn * (j + 1)) / k]; if ([0, 2].every((q) => p[q] > b.x && p[q] < b.x + b.z && -p[q + 1] > b.y && -p[q + 1] < b.y + b.w)) out.push(p); } }
    if (out.length) this.en.scene.add((this.line = drawn(out, [], '#e0252d', (x, z) => this.en.city.height(x, z))));
  }
  /** For one building: its kind, and the odds of heavy damage or worse if this happened. Null where no record says what it is. */
  async building(id: string, x: number, z: number): Promise<{ name: string; heavy: number } | null> {
    const m = /(-?\d+_-?\d+):(\d+)$/.exec(id); if (!m || !this.shown) return null; const k = await this.classes(m[1]), t = k?.[+m[2]] ?? 0; return t && this.shown ? { name: this.meta!.names[this.meta!.classes[t][0]], heavy: this.odds(t, this.shown.q.m, this.at(x, z))[2] } : null;
  }
}
