import * as THREE from 'three';
import { toLat, toLon, toX, toZ } from '../../../shared/geo.ts';
import { mercalli, shakes } from '../../../shared/ground.ts';
import { harmAt, LEVELS } from '../../../shared/shaking.ts';
import { blend, breaks, type Class, odds, type Odds, place, type Plane, spot, type Spot, unpack } from '../../../shared/whatif.ts';
import type { Engine } from '../engine/engine.ts';
import { U } from '../engine/env.ts';
import { drawn } from './overlays.ts';
import type { Grid, Quake, Quakes } from './quakes.ts';

/**
 * Earthquakes that have not happened, for a city that baked what it takes (tools/bake/whatif.py): scenarios of the USGS with
 * their own shaking maps, or a place on one of the main faults and a size, worked out here (shared/ground.ts). Either way the damage is worked out here,
 * from how many buildings of which class stand in each cell of the grid. The one shown colors the map as a past one does.
 */
type Line = [number, number][];
/** One of the faults; m is the size of the scenario of the USGS for it, rake which way it slips. In the file its edges are lon and lat, here metres. */
export interface Fault extends Plane { name: string; m: number; rake: number }
/** One of the USGS's own. It breaks the whole of its fault, which stands in the same place among the faults. */
export interface Scenario { id: string; name: string; m: number; lon: number; lat: number; deep: number; v: string }
/** A place on a fault. */
export interface Hit { f: Fault; at: Spot }
interface Meta { grid: Grid; types: string[]; names: string[]; classes: Class[]; m: Odds['m']; s: Odds['s']; l: Odds['l']; count: number; none: number; scenarios: Scenario[]; faults: { name: string; m: number; rake: number; z: [number, number]; top: Line; low: Line }[]; v: string; kv: string }
/** What it would do: buildings by the shaking where they stand, whole numbers of the scale from 0; those with no, slight, moderate, heavy and complete damage; then by kind, and by town, how many with heavy damage or worse. */
export interface Harm { felt: number[]; by: number[]; kinds: { name: string; n: number; heavy: number }[]; places: { name: string; n: number; heavy: number }[] }
export interface Shown { q: Quake; scenario?: Scenario; fault: Fault; /** what of the fault breaks, and for one's own how long that is, km */ piece: Plane & { long?: number }; /** where one's own starts */ hit?: Hit; harm: Harm }
export type Town = { n: string; x: number; z: number };
const TOP = 7.8, LOW = 5, /** how far around a fault its zone on the map reaches, m */ EDGE = 1600;
/** Whether a fault slants enough that its lower edge lies elsewhere than its upper one. */
export const slants = (f: Plane) => Math.hypot(f.low[0][0] - f.top[0][0], f.low[0][1] - f.top[0][1]) > 1000;

export class WhatIf {
  meta: Meta | null = null; shown: Shown | null = null; view: 'shaking' | 'damage' = 'shaking'; /** waiting for a click on one of the zones */ placing = false; m = 6.7; towns: () => Town[] = () => []; readonly low = LOW; readonly top = TOP;
  private base: { g: Int16Array; c: Int16Array; t: Int16Array; n: Int16Array } | null = null; private mmi: Int16Array = new Int16Array(0); private s = new Float32Array(0); private l = new Float32Array(0); private table: Odds | null = null; private line: THREE.Group | null = null; private kinds = new Map<string, Promise<Int16Array | null>>(); private town: Int16Array | null = null; private asked = 0; private zones: THREE.CanvasTexture | null = null; faults: Fault[] = [];
  constructor(private en: Engine, private quakes: Quakes) { quakes.onShow.push(() => { if (!quakes.current?.sim) this.drop(); }); }
  async load() { try { const r = await fetch('/city/whatif/meta.json', { cache: 'no-cache' }); if (r.ok) { this.meta = (await r.json()) as Meta; const m = (l: Line): [number, number][] => l.map(([a, b]) => [toX(a), -toZ(b)]); this.faults = this.meta.faults.map((f) => ({ ...f, top: m(f.top), low: m(f.low) })); } } catch { /* a city without */ } return !!this.meta; }
  private async ready() { if (!this.base) { const M = this.meta!, [a, b] = await Promise.all(['base', 'odds'].map((f) => this.en.city.decode(`/city/whatif/${f}.bin?v=${M.v}`))); this.table = unpack({ z: b.s.z as Int16Array, m: M.m, s: M.s, l: M.l }); this.base = a.s as any; } return this.base!; }
  private drop() { if (this.shown) { this.shown = null; this.paint(); } this.aim(false); this.asked++; this.draw(null); }
  /** One the USGS worked out. */
  async scenario(c: Scenario) {
    const n = ++this.asked, [{ s }] = await Promise.all([this.en.city.decode(`/city/whatif/${c.id}.bin?v=${c.v}`), this.ready()]); if (n !== this.asked) return; this.aim(false); this.mmi = s.m as Int16Array; this.s = Float32Array.from(s.s as Int16Array, (v) => v / 1000); this.l = Float32Array.from(s.l as Int16Array, (v) => v / 1000);
    const f = this.faults[this.meta!.scenarios.indexOf(c)]; this.put({ q: { id: c.id, m: c.m, lat: c.lat, lon: c.lon, deep: c.deep, name: c.name } as Quake, scenario: c, fault: f, piece: f, harm: this.harm(c.m) });
  }
  /** The largest one's own can be: on a fault, the size of the scenario the USGS has for it. */
  get limit() { const s = this.shown; return s && !s.scenario && !this.placing ? s.fault.m : TOP; }
  /** One of your own: the fault breaks to both sides of this place, as far as one of this size does. */
  async own(h: Hit, m = this.m) {
    const n = ++this.asked, { g } = await this.ready(); if (n !== this.asked) return; this.aim(false); this.m = m = Math.min(m, h.f.m); const G = this.meta!.grid, piece = breaks(h.f, m, h.at), deep = h.f.z[0] + (h.f.z[1] - h.f.z[0]) * h.at.v, at = shakes(m, { ...piece, rake: h.f.rake, deep });
    this.mmi = new Int16Array(G.nx * G.ny); this.s = new Float32Array(G.nx * G.ny); this.l = new Float32Array(G.nx * G.ny);
    for (let j = 0, k = 0; j < G.ny; j++) for (let i = 0; i < G.nx; i++, k++) { const s = at(toX(G.w + i * G.d), -toZ(G.n - j * G.d), Math.max(150, g[k])); this.mmi[k] = Math.round(mercalli(m, s.pgv) * 100); this.s[k] = s.s; this.l[k] = s.l; }
    this.put({ q: { id: 'own', m, lat: toLat(-h.at.n), lon: toLon(h.at.x), deep, name: h.f.name } as Quake, fault: h.f, piece, hit: h, harm: this.harm(m) });
  }
  /** Ask for a place: the ground above each fault is shown as a zone to click, in place of the colors of an earthquake. */
  aim(on: boolean) { if (this.placing === on) return; this.placing = on; this.quakes.mask(on ? (this.zones ??= this.paintZones()) : null); }
  /** The fault under a place, with a little to spare (m). Where zones lie over each other, the smallest. */
  hit(x: number, z: number, spare = 0): Hit | null {
    const b = U.uHeightBox.value; let r: Hit | null = null, least = Infinity; for (const f of this.faults) { const at = spot(f, x, -z), size = at.d > EDGE ? 1e9 + at.d : f.top.reduce((q, p, i) => (i ? q + Math.hypot(p[0] - f.top[i - 1][0], p[1] - f.top[i - 1][1]) * (Math.hypot(p[0] - f.low[i][0], p[1] - f.low[i][1]) + 2 * EDGE) : 0), 0) / 1e6; if (at.d <= EDGE + spare && size < least && at.x > b.x && at.x < b.x + b.z && -at.n > b.y && -at.n < b.y + b.w) { least = size; r = { f, at }; } } return r;
  }
  /** The zones as a picture of the map: red how many lie over a place, green their edges, blue the upper edge of each fault. */
  private paintZones() {
    const b = U.uHeightBox.value, w = 1536, k = w / b.z, make = () => { const c = document.createElement('canvas'); c.width = w; c.height = Math.round(b.w * k); const g = c.getContext('2d')!; g.lineJoin = g.lineCap = 'round'; return g; }, all = make(), one = make(), W = one.canvas.width, H = one.canvas.height; all.fillRect(0, 0, W, H); all.globalCompositeOperation = 'lighter';
    for (const f of this.faults) {
      const way = (l: Plane['top'], shut = false) => { const p = new Path2D(); l.forEach((q, i) => p[i ? 'lineTo' : 'moveTo']((q[0] - b.x) * k, (-q[1] - b.y) * k)); if (shut) p.closePath(); return p; }, area = slants(f) ? way([...f.top, ...[...f.low].reverse()], true) : null, line = way(f.top);
      const lay = (color: string, more: number) => { one.globalCompositeOperation = more ? 'destination-out' : 'source-over'; one.fillStyle = one.strokeStyle = color; one.lineWidth = 2 * (EDGE * k - more); one.stroke(area ?? line); if (area) one.fill(area); };
      one.clearRect(0, 0, W, H); lay('#6e0000', 0); all.drawImage(one.canvas, 0, 0); one.globalCompositeOperation = 'source-over'; one.clearRect(0, 0, W, H); lay('#00ff00', 0); lay('#000', 2.4); all.drawImage(one.canvas, 0, 0); all.strokeStyle = '#0000ff'; all.lineWidth = 3; all.stroke(line);
    }
    const t = new THREE.CanvasTexture(all.canvas); t.flipY = false; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; return t;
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
  private put(s: Shown) { Object.assign(s.q, { sim: 1, t: 0, top: 0, by: s.harm.felt }); this.shown = s; this.draw(s); this.lay(); }
  /** The towns are known now: sort the damage by them. */
  placed() { if (this.shown) { this.shown.harm = this.harm(this.shown.q.m); this.lay(); } }
  private lay() { this.quakes.lay(this.shown!.q, this.mmi, this.meta!.grid, this.view === 'damage' ? this.share : undefined); this.paint(); }
  /** Which town each cell is nearest to, worked out once. */
  private nearestTowns(T: Town[]) { const G = this.meta!.grid; if (!this.town && T.length) this.town = Int16Array.from({ length: G.nx * G.ny }, (_, k) => { const x = toX(G.w + (k % G.nx) * G.d), z = toZ(G.n - Math.floor(k / G.nx) * G.d); let b = -1, bd = 1e9; T.forEach((t, i) => { const d = (t.x - x) ** 2 + (t.z - z) ** 2; if (d < bd) { bd = d; b = i; } }); return b; }); return this.town; }
  private share: Int16Array = new Int16Array(0);
  private harm(M: number): Harm {
    const { c, t, n } = this.base!, { names, classes, types } = this.meta!, by = [0, 0, 0, 0, 0], felt = Array(LEVELS.length + 1).fill(0) as number[], kinds = new Map<number, [number, number]>(), towns = this.towns(), at = this.nearestTowns(towns), places = new Map<number, [number, number]>(), all = new Float32Array(this.s.length), bad = new Float32Array(this.s.length); let last = -1, here = place(this.table!, 0, 0); const known: (readonly number[] | undefined)[] = Array(types.length + 1), one = (q: number) => (known[q] ??= odds(this.table!, q, M, here));  // classes of one cell share their types
    for (let i = 0; i < c.length; i++) {
      const k = c[i] + 32768; if (k !== last) { last = k; here = place(this.table!, this.s[k], this.l[k]); known.fill(undefined); } const p = blend(classes[t[i]], one), w = n[i], h = w * p[2]; by[0] += w * (1 - p[0]); by[1] += w * (p[0] - p[1]); by[2] += w * (p[1] - p[2]); by[3] += w * (p[2] - p[3]); by[4] += w * p[3]; felt[Math.floor(this.mmi[k] / 100 + 0.5)] += w; all[k] += w; bad[k] += h;
      for (const [m, id] of [[kinds, classes[t[i]][0]], [places, at ? at[k] : -1]] as const) { const o = m.get(id) ?? [0, 0]; o[0] += w; o[1] += h; m.set(id, o); }
    }
    this.share = Int16Array.from(all, (v, k) => (v >= 3 ? Math.round(harmAt(bad[k] / v) * 100) : 0));
    return { felt, by, kinds: [...kinds].map(([k, [m, h]]) => ({ name: names[k], n: m, heavy: h })), places: [...places].filter(([k]) => k >= 0).map(([k, [m, h]]) => ({ name: towns[k].n, n: m, heavy: h })) };
  }
  /** The break: a thick line along its upper edge, and where it slants a thin one around the rest. If it starts past the edge of the map, on to there. */
  private draw(s: Shown | null) {
    if (this.line) { this.en.scene.remove(this.line); this.line.traverse((o: any) => { o.geometry?.dispose(); o.material?.dispose(); }); this.line = null; } if (!s) return; const b = U.uHeightBox.value, more = this.quakes.at(s.q).past + 1500, pad = more > 1500 ? more : 0, { top, low } = s.piece, n = top.length - 1;
    const cut = (l: Plane['top']) => { const out: number[][] = []; for (let i = 1; i < l.length; i++) { const [x0, n0] = l[i - 1], dx = l[i][0] - x0, dn = l[i][1] - n0, k = Math.max(1, Math.ceil(Math.hypot(dx, dn) / 400)); for (let j = 0; j < k; j++) { const p = [x0 + (dx * j) / k, n0 + (dn * j) / k, x0 + (dx * (j + 1)) / k, n0 + (dn * (j + 1)) / k]; if ([0, 2].every((q) => p[q] > b.x - pad && p[q] < b.x + b.z + pad && -p[q + 1] > b.y - pad && -p[q + 1] < b.y + b.w + pad)) out.push(p); } } return out; };
    const up = (x: number, z: number) => this.en.city.height(x, z), g = drawn(cut(top), [], '#e0252d', up); if (slants(s.piece)) g.add(drawn(cut([top[0], ...low, top[n]]), [], '#e0252d', up, [[1.6, 0.95]])); this.en.scene.add((this.line = g));
  }
  /** For one building: its kind, and the odds of heavy damage or worse if this happened. Null where no record says what it is. */
  async building(id: string, x: number, z: number): Promise<{ name: string; heavy: number } | null> {
    const m = /(-?\d+_-?\d+):(\d+)$/.exec(id); if (!m || !this.shown) return null; const k = await this.classes(m[1]), t = k?.[+m[2]] ?? 0; return t && this.shown ? { name: this.meta!.names[this.meta!.classes[t][0]], heavy: this.odds(t, this.shown.q.m, this.at(x, z))[2] } : null;
  }
}
