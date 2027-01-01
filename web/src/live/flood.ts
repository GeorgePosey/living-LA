import * as THREE from 'three';
import { toLat, toLon, toX, toZ } from '../../../shared/geo.ts';
import { aheadAt, bandOf, DEEP, FALL, floodAt, HURT, RARE, rainAll, rainOf, rareAt, riskAt, riskGrid, soakAt, yearsOf, type RainDay } from '../../../shared/flood.ts';
import type { FloodRisk, RainAhead, RiskDay } from '../../../shared/weather.ts';
import type { Engine } from '../engine/engine.ts';
import { U } from '../engine/env.ts';
import { isPhone } from '../engine/device.ts';
import { drawn } from './overlays.ts';
import type { Grid, Quakes } from './quakes.ts';

/**
 * Floods for a day's rain: what is forecast, or as much as one likes, for a city that baked them (tools/bake/flood.py). How rare that rain is
 * at each place follows from NOAA's tables; where it is as rare as one of the floods a study has worked out, that flood is shown, with how deep the water
 * stands on each lot and what it would do to the buildings. Where no study was made nothing is shown, and the map says so.
 * The study has no flood for the rain of most storms, so what is forecast is shown as the rain, or as the Weather Service's own map of the risk of flash floods.
 * A storm that is over (tools/bake/storms.py) is shown as the rain that was measured and the floods that were reported.
 */
interface Meta { grid: Grid; years: number[]; floods: { name: string; chance: number; years: number }[]; bands: number[]; far: { x: number; z: number; w: number; h: number; m: number }; names: string[]; buildings: number; people: number; lots: number; v: string }
export type Town = { n: string; x: number; z: number };
/** A storm of the past: its first and last moment, ms; what fell at the gauge and in the wettest place, mm; reports of floods and of mud; insurance claims, how many were paid and how much, and the ZIP codes with most; and whether the reports or the claims do not reach it yet. */
export interface Storm { id: string; t: number; to: number; name?: string; gauge: number; top: [number, number, number]; floods: number; mud: number; claims: number; paid: number; sum: number; zips: [string, string, number][]; noreports?: 1; noclaims?: 1 }
export interface Report { t: number; lat: number; lon: number; mud: 0 | 1; say: string }
interface Storms { since: string; days: number; least: number; gauge: string; /** where that gauge stands */ stands?: string; /** the day the reports and the claims go up to */ reports: string; claims: string; grid: Grid; storms: Storm[]; v: string }
/** What is shown: the same rain everywhere (mm), the forecast, one of the study's floods everywhere, or a storm that is over. */
export type Scene = { kind: 'rain'; mm: number } | { kind: 'ahead' } | { kind: 'study'; flood: number } | { kind: 'past'; id: string };
/** Buildings and people on lots of the study by the band of depth (0 dry), buildings by the band of damage (0 none), how much of the study gets no flood and each of its floods, by its buildings, and the same by town. */
export interface Sum { deep: number[]; people: number[]; hurt: number[]; reach: number[]; towns: { t: Town; n: number; wet: number; bad: number }[] }
/** The rain at a place, and how rare that much is in a day there; of a forecast of several days, how rare its wettest 24 hours are, and how much falls in them (`day`). */
export interface Place { mm: number; years: number; rare: number; day: number }
/** The forecast goes with 'risk' and 'rain', a storm that is over with 'storm', the rest with 'rain', 'water' and 'damage'. */
export type View = 'rain' | 'water' | 'damage' | 'risk' | 'storm';
const kin = (s: Scene | null) => (!s ? '' : s.kind === 'ahead' || s.kind === 'past' ? s.kind : 'if');
/** The grid of the rain is drawn this many times finer, so that the edge of what the study covers is where it is. */
const FINE = 4;
interface Tables { r: Int16Array; c: Int32Array; b: Int32Array; d: Int32Array; p: Int32Array }

/** What the loader says of a file that is not there: a tile without lots, which is no fault. */
const NONE = /\b404\b/;
export class Flood {
  meta: Meta | null = null; /** files the page cannot do without did not come */ lost = false; scene: Scene | null = null; view: View = 'rain'; /** what each was left at; the forecast has none until one is picked */ private kept: { ahead: View | null; if: View } = { ahead: null, if: 'water' }; /** what the forecast opens with */ opens: () => View = () => 'rain'; sum: Sum | null = null; mm = 177.8; onShow: (() => void)[] = []; ahead: () => RainAhead | undefined = () => undefined; risk: () => FloodRisk | undefined = () => undefined; towns: () => Town[] = () => [];
  private data: Tables | null = null; private asked = 0; private tex: THREE.DataTexture | null = null; private box = new THREE.Vector4(); private covers: Float32Array | null = null; private fresh = false; private study: Uint8Array | null = null; /** at each cell of the grid: the rain, and how rare it is */ private rain = new Float32Array(0); private rare = new Float32Array(0); private town: Int16Array | null = null; private wait: Promise<Tables> | null = null;
  constructor(private en: Engine, private quakes: Quakes) { en.onFrame.push(() => { this.follow(); this.zoned(); }); }
  async load() { try { const r = await fetch('/city/flood/meta.json', { cache: 'no-cache' }); if (r.ok) { this.meta = (await r.json()) as Meta; const q = await fetch('/city/storms/meta.json', { cache: 'no-cache' }); if (q.ok) this.storms = (await q.json()) as Storms; } } catch { /* a city without */ } return !!this.meta; }
  // ---- storms that are over
  storms: Storms | null = null; /** the one shown: the rain of each of its days in every cell, tenths of a millimetre, and its reports */ private was: { id: string; d: Int16Array; r: Report[] } | null = null; private files = new Map<string, Promise<{ id: string; d: Int16Array; r: Report[] }>>();
  private storm(id: string) { let p = this.files.get(id); if (!p) this.files.set(id, (p = this.en.city.decode(`/city/storms/${id}.bin?v=${this.storms!.v}`).then((f) => ({ id, d: f.s.d as Int16Array, r: (f.head.r ?? []) as Report[] }), (e) => { this.files.delete(id); throw e; }))); return p; }
  get past(): Storm | null { const s = this.scene; return s?.kind === 'past' ? this.storms!.storms.find((q) => q.id === s.id) ?? null : null; }
  get reports(): Report[] { return this.past && this.was?.id === this.past.id ? this.was.r : []; }
  /** What fell at a place on each day of the storm shown, mm. */
  each3(x: number, z: number): number[] { const w = this.was, G = this.meta!.grid, n = this.storms?.days ?? 0; if (!w || !this.past) return []; const u = (toLon(x) - G.w) / G.d, v = (G.n - toLat(z)) / G.d; return Array.from({ length: n }, (_, k) => this.mix((i) => w.d[i * n + k] / 10, u, v)); }
  private get(f: string) { return this.en.city.decode(`/city/flood/${f}.bin?v=${this.meta!.v}`).then((d) => d.s as any); }
  private ready() { return (this.wait ??= Promise.all([this.get('rain'), this.get('base')]).then(([a, b]) => (this.data = { r: a.r, ...b } as Tables), (e) => { this.wait = null; throw e; })); }
  get on() { return !!this.scene; }
  /** Show one, or with null nothing. */
  async show(s: Scene | null) {
    const n = ++this.asked; if (!s) { if (this.scene) { this.scene = null; this.sum = null; this.quakes.mask(null); this.en.city.paint(null); this.drop(); } for (const f of this.onShow) f(); return; }
    let w: typeof this.was = null; try { if (s.kind === 'past') w = await this.storm(s.id); else await this.ready(); } catch { if (n === this.asked) { this.miss(() => n === this.asked && void this.show(s)); } return; } if (n !== this.asked) return; this.lost = false; if (!this.scene) void this.quakes.show(null);
    const other = kin(s) !== kin(this.scene); if (s.kind === 'ahead') this.view = this.kept.ahead ?? this.opens(); else if (other) this.view = s.kind === 'past' ? 'storm' : this.kept.if; if (other) this.drop();
    this.was = w; this.scene = s; this.work(); this.lay(); if (this.view === 'water' || this.view === 'damage') this.wear(); this.paint(); for (const f of this.onShow) f();
  }
  setView(v: View) { this.view = v; this.kept[v === 'risk' || (v === 'rain' && this.scene?.kind === 'ahead') ? 'ahead' : 'if'] = v; if (this.scene) { this.lay(); if (v === 'rain' || v === 'risk') this.drop(); else this.wear(); this.paint(); } for (const f of this.onShow) f(); }
  /** The rain and how rare it is in every cell, and what the study says for that. */
  private work() {
    const G = this.meta!.grid, N = G.nx * G.ny, s = this.scene!; if (this.rain.length !== N) { this.rain = new Float32Array(N); this.rare = new Float32Array(N); }
    if (s.kind === 'past') { const d = this.was!.d, n = this.storms!.days; for (let i = 0; i < N; i++) { let t = 0; for (let k = 0; k < n; k++) t += d[i * n + k]; this.rain[i] = t / 10; this.rare[i] = soakAt(t / 10); } this.sum = null; return; }
    const Y = this.meta!.years, F = this.meta!.floods, { r, c, b, d, p } = this.data!, k = Y.length, a = s.kind === 'ahead' ? this.ahead() : null, one = this.rainDay?.mm, all = one ?? this.rainSpan?.mm;
    for (let j = 0, i = 0; j < G.ny; j++) for (let q = 0; q < G.nx; q++, i++) { const mm = s.kind === 'rain' ? s.mm : s.kind === 'study' ? rainOf(F[s.flood].years, r, Y, i * k) / 10 + 0.05 : a ? aheadAt(a, G.w + q * G.d, G.n - j * G.d, all) : 0; this.rain[i] = mm; this.rare[i] = s.kind === 'study' ? bandOf(F[s.flood].years, RARE) + 0.02 : rareAt((a && !one ? aheadAt(a, G.w + q * G.d, G.n - j * G.d) : mm) * 10, r, Y, i * k); }
    const B = DEEP.length + 1, H = HURT.length + 1, S: Sum = { deep: Array(B).fill(0), people: Array(B).fill(0), hurt: Array(H).fill(0), reach: Array(F.length + 1).fill(0), towns: [] }, T = this.towns(), near = this.nearest(T), by = new Map<number, [number, number, number]>();
    for (let i = 0; i < c.length; i++) {
      const f = floodAt(this.rare[c[i]], F), o = (i * F.length + Math.max(0, f)), t = near ? by.get(near[i]) ?? [0, 0, 0] : null; let n = 0, wet = 0, bad = 0;
      for (let q = 0; q < B; q++) { const v = b[o * B + q], z = f < 0 ? 0 : q; n += v; S.deep[z] += v; S.people[z] += p[o * B + q]; if (z >= 3) wet += v; } for (let q = 0; q < H; q++) { const v = d[o * H + q], z = f < 0 ? 0 : q; S.hurt[z] += v; if (z >= 2) bad += v; } S.reach[f + 1] += n; if (t) { t[0] += n; t[1] += wet; t[2] += bad; by.set(near![i], t); }
    }
    S.towns = [...by].map(([i, [n, wet, bad]]) => ({ t: T[i], n, wet, bad })); this.sum = S;
  }
  /** Which town each cell of the tables is nearest to, worked out once. */
  private nearest(T: Town[]) { const G = this.meta!.grid; if (!this.town && T.length) this.town = Int16Array.from(this.data!.c, (k) => { const x = toX(G.w + (k % G.nx) * G.d), z = toZ(G.n - Math.floor(k / G.nx) * G.d); let b = -1, bd = 1e12; T.forEach((t, i) => { const e = (t.x - x) ** 2 + (t.z - z) ** 2; if (e < bd) { bd = e; b = i; } }); return b; }); return this.town; }
  /** Between the cells, as the map shows it: what a place gets. */
  private mix(A: Float32Array | ((i: number) => number), u: number, v: number) { const G = this.meta!.grid, x = Math.min(G.nx - 1.001, Math.max(0, u)), y = Math.min(G.ny - 1.001, Math.max(0, v)), i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, k = j * G.nx + i, g = typeof A === 'function' ? A : (q: number) => A[q]; return (g(k) * (1 - a) + g(k + 1) * a) * (1 - b) + (g(k + G.nx) * (1 - a) + g(k + G.nx + 1) * a) * b; }
  at(x: number, z: number): Place | null { if (!this.scene || (!this.data && !this.past)) return null; const G = this.meta!.grid, u = (toLon(x) - G.w) / G.d, v = (G.n - toLat(z)) / G.d, mm = this.mix(this.rain, u, v), i = Math.min(G.ny - 1, Math.max(0, Math.round(v))) * G.nx + Math.min(G.nx - 1, Math.max(0, Math.round(u))), s = this.scene, a = s.kind === 'ahead' && !this.rainDay ? this.ahead() : undefined, day = a ? aheadAt(a, toLon(x), toLat(z)) : mm; return { mm, day, rare: this.mix(this.rare, u, v), years: s.kind === 'past' ? 0 : s.kind === 'study' ? this.meta!.floods[s.flood].years : yearsOf(day * 10, this.data!.r, this.meta!.years, i * this.meta!.years.length) }; }
  // ---- the Weather Service's map of the risk, a day at a time
  /** The day looked at, by when it ends, for the rain and the risk alike; 0 until one is chosen. Then the map shows the rain of all the days together, and the risk that of the day with the most of it over the map, the first of them if two are alike. */
  private chosen = 0; private grids = new Map<RiskDay, Uint8Array>();
  private risks(d: RiskDay, nx: number, ny: number) { let g = this.grids.get(d); if (!g) { const G = this.meta!.grid, days = this.risk()?.days ?? []; for (const k of this.grids.keys()) if (!days.includes(k)) this.grids.delete(k); this.grids.set(d, (g = riskGrid(d, G.w - G.d * (0.5 - 0.5 / FINE), G.n + G.d * (0.5 - 0.5 / FINE), G.d / FINE, nx, ny))); } return g; }
  get day(): RiskDay | undefined { const D = this.risk()?.days ?? [], c = D.find((d) => d.to === this.chosen); if (c || !this.meta) return c ?? D[0]; const G = this.meta.grid, sum = (d: RiskDay) => this.risks(d, G.nx * FINE, G.ny * FINE).reduce((a, b) => a + b, 0); let top: RiskDay | undefined, most = -1; for (const d of D) { const v = sum(d); if (v > most) { most = v; top = d; } } return top; }
  /** The days of the rain forecast, and the one chosen. */ rains: () => RainDay[] = () => []; get rainDay(): RainDay | undefined { return this.chosen ? this.rains().find((d) => d.to === this.chosen) : undefined; }
  /** What the map of the rain shows: that day, or all of them together. */ get rainSpan(): RainDay | undefined { return this.rainDay ?? rainAll(this.rains()); }
  setDay(to: number) { this.chosen = to; if (this.scene?.kind === 'ahead') { this.work(); this.lay(); } for (const f of this.onShow) f(); }
  /** The highest risk of a day anywhere on the map, 0 to 4. */
  highest(d: RiskDay) { const G = this.meta?.grid; return G ? this.risks(d, G.nx * FINE, G.ny * FINE).reduce((a, b) => Math.max(a, b), 0) : Math.max(0, ...d.areas.map((a) => a.level)); }
  /** Whether the day asked for comes after the last one of the risk map. */
  get beyond() { return this.chosen > (this.risk()?.days.at(-1)?.to ?? Infinity); }
  riskOf(d: RiskDay, x: number, z: number) { return riskAt(d, toLon(x), toLat(z)); }
  /** The picture of how rare the rain is, with what the study covers beside it; or of how much of it is forecast, for how rare that is would leave most storms without a color; or of the risk. */
  private lay() {
    const G = this.meta!.grid, nx = G.nx * FINE, ny = G.ny * FINE, at = (i: number) => (i + 0.5) / FINE - 0.5, half = THREE.DataUtils.toHalfFloat; this.covers ?? (this.fresh = true); this.covers ??= this.coverage(nx, ny); const first = this.fresh; this.fresh = false;
    const o = (this.tex?.image.data as unknown as Uint16Array) ?? new Uint16Array(nx * ny * 2); const one = this.view === 'rain' && this.scene?.kind === 'ahead', day = this.view === 'risk' ? this.day : undefined, g = day && this.risks(day, nx, ny); for (let j = 0, k = 0; j < ny; j++) for (let i = 0; i < nx; i++, k++) { o[k * 2] = half(this.view === 'risk' ? g?.[k] ?? 0 : one ? soakAt(this.mix(this.rain, at(i), at(j)), FALL) : this.mix(this.rare, at(i), at(j))); if (first) o[k * 2 + 1] = half(this.covers[k]); }
    if (!this.tex) { this.tex = new THREE.DataTexture(o, nx, ny, THREE.RGFormat, THREE.HalfFloatType); this.tex.magFilter = this.tex.minFilter = THREE.NearestFilter; const x0 = toX(G.w - G.d / 2), z0 = toZ(G.n + G.d / 2); this.box.set(x0, z0, toX(G.w + (G.nx - 0.5) * G.d) - x0, toZ(G.n - (G.ny - 0.5) * G.d) - z0); }
    this.tex.needsUpdate = true; this.quakes.mask(this.tex, 3 + ['rain', 'water', 'damage', 'risk', 'storm'].indexOf(one ? 'storm' : this.view), this.box);
  }
  private coverage(nx: number, ny: number) { const out = new Float32Array(nx * ny); if (!this.study) return out.fill(1); /* not known yet: no stripes */ const G = this.meta!.grid, F = this.meta!.far, w = F.w / 4, h = F.h / 4, m = F.m * 4, s = this.study; for (let j = 0, k = 0; j < ny; j++) { const y = Math.floor((toZ(G.n - ((j + 0.5) / FINE - 0.5) * G.d) - F.z) / m); for (let i = 0; i < nx; i++, k++) { const x = Math.floor((toX(G.w + ((i + 0.5) / FINE - 0.5) * G.d) - F.x) / m); if (x >= 0 && y >= 0 && x < w && y < h) out[k] = s[y * w + x] / 255; } } return out; }
  /** Whether the study covers a place. */
  covered(x: number, z: number) { const F = this.meta?.far, s = this.study; if (!F || !s) return false; const w = F.w / 4, i = Math.floor((x - F.x) / F.m / 4), j = Math.floor((z - F.z) / F.m / 4); return i >= 0 && j >= 0 && i < w && j < F.h / 4 && s[j * w + i] > 127; }
  // ---- the water or the damage over the whole of the study. On a phone in squares twice as large
  private far: { v: View; t: THREE.DataTexture } | null = null; private getting: View | null = null;
  private wear() {
    const v = this.view; if (this.far?.v === v || this.getting === v) return; this.getting = v; if (this.far) { U.uFl.value = null; this.far.t.dispose(); this.far = null; } const F = this.meta!.far;
    void this.get(v === 'water' ? 'water' : 'harm').then(async (s) => ({ s, on: (this.study ?? s.s ?? (await this.get('water')).s) as Uint8Array })).then(({ s, on }) => {
      if (this.getting !== v) return; this.getting = null; if (!this.study) { this.study = on; this.covers = null; if (this.scene) { this.lay(); for (const f of this.onShow) f(); /* what the study covers is now known to the panel too */ } } if (!this.scene || this.view !== v) return;
      const by = isPhone() ? 2 : 1, w = F.w / by, h = F.h / by, o = new Uint8Array(w * h * 4); [s.w0, s.v0, s.w1, s.v1].forEach((a: Uint8Array, c) => { if (by === 1) for (let i = 0; i < a.length; i++) o[i * 4 + c] = a[i]; else for (let j = 0, k = 0; j < h; j++) for (let i = 0; i < w; i++, k++) { const q = j * 2 * F.w + i * 2; o[k * 4 + c] = (a[q] + a[q + 1] + a[q + F.w] + a[q + F.w + 1] + 2) >> 2; } });
      const t = new THREE.DataTexture(o, w, h, THREE.RGBAFormat); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; t.onUpdate = () => { (t.image as any).data = null; }; this.far = { v, t }; U.uFl.value = t; U.uFlBox.value.set(F.x, F.z, F.w * F.m, F.h * F.m); U.uFlAt.value.x = F.m * by;
      if (this.lost) { this.lost = false; for (const f of this.onShow) f(); }
    }, () => { if (this.getting !== v) return; this.getting = null; this.miss(() => this.scene && this.view === v && this.wear()); });
  }
  /** A file did not come: say so, and ask for it again in a while. */
  private miss(again: () => void) { this.lost = true; clearTimeout(this.anew); this.anew = setTimeout(again, 5000); for (const f of this.onShow) f(); } private anew: any;
  private drop() { this.getting = null; this.lost = false; if (this.far) { this.far.t.dispose(); this.far = null; } U.uFl.value = null; U.uFlAt.value.z = 0; this.near?.t.dispose(); this.near = null; U.uFlN.value = null; }
  // ---- the lots themselves around the view: a window that moves by whole tiles
  private near: { t: THREE.DataTexture; d: Uint8Array; tx: number; ty: number; n: number; got: Set<string>; sent: number; new: boolean } | null = null; /** null: no lots there; a number: it did not come, and when to ask again */ private lots = new Map<string, Uint8Array | null | 'asked' | number>();
  private follow() {
    if (!this.scene || this.view !== 'water' || !this.meta) { if (this.near) U.uFlAt.value.z = 0; return; } const p = this.en.rig.focus, n = isPhone() ? 4 : 8; U.uFlAt.value.z = this.near ? 1 : 0; if (this.en.mpp > 12) return;
    const tx = Math.round(p.x / 1000) - n / 2, ty = Math.round(-p.z / 1000) - n / 2; let w = this.near;
    if (!w) { const d = new Uint8Array((n * 256) ** 2 * 4), t = new THREE.DataTexture(d, n * 256, n * 256, THREE.RGBAFormat); t.magFilter = t.minFilter = THREE.LinearFilter; w = this.near = { t, d, tx: 1e6, ty: 1e6, n, got: new Set(), sent: 0, new: false }; U.uFlN.value = t; }
    // not at every kilometre: only once the view nears the edge of the window
    if (Math.max(Math.abs(tx - w.tx), Math.abs(ty - w.ty)) >= (n > 4 ? 2 : 1)) { w.tx = tx; w.ty = ty; w.got.clear(); for (let i = 0; i < w.d.length; i += 4) { w.d[i] = w.d[i + 2] = 0; w.d[i + 1] = w.d[i + 3] = 255; } U.uFlNBox.value.set(tx * 1000, -(ty + n) * 1000, n * 1000, n * 1000); U.uFlAt.value.y = 1000 / 256; w.new = true; }
    const now = performance.now(); if (w.got.size < n * n) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = `${w.tx + i}_${w.ty + j}`; if (w.got.has(k)) continue; const a = this.lots.get(k); if (a === 'asked') continue; if (a === undefined || typeof a === 'number') { if (a === undefined || now > a) this.ask(k); continue; } this.fill(w, i, n - 1 - j, a); w.got.add(k); w.new = true; }
    // the picture is large, so tiles that come in one by one go to the graphics card together
    if (w.new && (w.got.size === n * n || now - w.sent > 250)) { w.new = false; w.sent = now; w.t.needsUpdate = true; }
  }
  private ask(k: string) { if (this.lots.size > 400) for (const q of this.lots.keys()) { if (this.lots.size < 300) break; if (this.lots.get(q) !== 'asked') this.lots.delete(q); } this.lots.set(k, 'asked'); void this.get('n/' + k).then((s) => this.lots.set(k, s.a as Uint8Array), (e) => this.lots.set(k, NONE.test(e) ? null : performance.now() + 15000)); }
  /** One tile of lots into its place in the window, as share wet and share times band for both floods. None there: dry. */
  private fill(w: NonNullable<Flood['near']>, i: number, j: number, a: Uint8Array | null) { const W = w.n * 256; for (let y = 0; y < 256; y++) for (let x = 0, o = ((j * 256 + y) * W + i * 256) * 4, k = y * 256; x < 256; x++, o += 4, k++) { const v = a ? a[k] : 0, p = v ? (v - 1) % 5 : 0, q = v ? Math.floor((v - 1) / 5) : 0; w.d[o] = p ? 255 : 0; w.d[o + 1] = Math.round((p * 255) / 4); w.d[o + 2] = q ? 255 : 0; w.d[o + 3] = Math.round((q * 255) / 4); } }
  // ---- the buildings one by one
  private kinds = new Map<string, Promise<{ d: Int16Array; p: Int16Array | Uint8Array; t: Int16Array | Uint8Array } | null | 'lost'>>(); /** when what did not come is asked for again */ private again: any;
  private tile(key: string) { let p = this.kinds.get(key); if (!p) { if (this.kinds.size > 160) this.kinds.delete(this.kinds.keys().next().value!); this.kinds.set(key, (p = this.get('k/' + key).then((s) => s, (e) => { if (NONE.test(e)) return null; this.kinds.delete(key); clearTimeout(this.again); this.again = setTimeout(() => { if (this.scene) for (const f of this.onShow) f(); this.paint(); }, 15000); return 'lost' as const; }))); } return p; }
  private paint() { clearTimeout(this.late); this.late = setTimeout(() => this.en.city.paint(this.view === 'damage' && this.scene ? (key) => this.each(key) : null), 120); } private late: any;
  private async each(key: string): Promise<Float32Array | null> {
    const I = this.en.city.boxes(key); if (!I) return null; const n = I.length / 7, K = await this.tile(key), F = this.meta!.floods, out = new Float32Array(n).fill(-1); if (K === 'lost') return null; if (!K) return out; const [tx, ty] = key.split('_').map(Number);
    for (let i = 0; i < n; i++) { if (!K.t[i] || K.d[i * F.length] < 0) continue; const f = floodAt(this.at((tx + 0.5) * 1000 + (I[i * 7] + I[i * 7 + 2]) / 8, -((ty + 0.5) * 1000) - (I[i * 7 + 1] + I[i * 7 + 3]) / 8)?.rare ?? 0, F); out[i] = f < 0 ? 1 : 1 + bandOf(K.p[i * F.length + f] / 10, HURT); } return out;
  }
  /** For one building: which flood its place gets (-1 none), the water on its lot in metres, what it is, and the damage in percent. d is null where the study has no lot, name where no record says what stands there; 'lost' if the file did not come. */
  async building(id: string, x: number, z: number): Promise<{ flood: number; d: number | null; name: string | null; p: number } | 'lost' | null> {
    const m = /(-?\d+_-?\d+):(\d+)$/.exec(id); if (!m || !this.scene) return null; const K = await this.tile(m[1]), a = this.at(x, z); if (!a) return null; if (K === 'lost') return K; const F = this.meta!.floods, f = floodAt(a.rare, F), i = +m[2]; if (!K || !(K.d[i * F.length] >= 0)) return { flood: f, d: null, name: null, p: 0 };
    return { flood: f, d: f < 0 ? 0 : K.d[i * F.length + f] / 100, name: this.meta!.names[K.t[i]] || null, p: f < 0 ? 0 : K.p[i * F.length + f] / 10 };
  }
  /** The least rain in a day, mm, that brings each of the study's floods to a place, as the map shows it. */
  turns(x: number, z: number): number[] { const D = this.data, M = this.meta; if (!D || !M) return []; const G = M.grid, Y = M.years, u = (toLon(x) - G.w) / G.d, v = (G.n - toLat(z)) / G.d; return M.floods.map((_, f) => { let a = 0, b = 2000; for (let i = 0; i < 16; i++) { const m = (a + b) / 2; if (floodAt(this.mix((q) => rareAt(m * 10, D.r, Y, q * Y.length), u, v), M.floods) >= f) b = m; else a = m; } return b; }); }
  // ---- FEMA's own zones: their area in white, which the map is seen through, and a thin line around it
  zones = false; private line: THREE.Group | null = null; private lining = false; private area: Path2D | null = null; private wide: THREE.CanvasTexture | null = null; private close: { t: THREE.CanvasTexture; side: number; x: number; z: number } | null = null; private still = { x: 0, z: 0, dist: 0, since: 0 };
  async outline(on: boolean) {
    this.zones = on; if (!on || this.area || this.lining) return; this.lining = true;
    try {
      const { x, n, k } = await this.get('zones'), P = new Path2D(), L: number[][] = [], X = x as Int32Array, N = n as Int32Array, edge = [Infinity, -Infinity, Infinity, -Infinity]; for (let i = 0; i < X.length; i++) { const e = X[i] | 0, q = N[i] | 0; /* the reader knows whole numbers of four bytes without a sign only */ if (e < edge[0]) edge[0] = e; if (e > edge[1]) edge[1] = e; if (q < edge[2]) edge[2] = q; if (q > edge[3]) edge[3] = q; }
      for (let i = 0, a = 0; i < k.length; a += k[i++]) { let l: number[] = []; for (let q = a; q < a + k[i]; q++) { const e = X[q] | 0, m = N[q] | 0; if (q === a) P.moveTo(e, -m); else { P.lineTo(e, -m); const e0 = X[q - 1] | 0, m0 = N[q - 1] | 0; /* no line where the map itself ends */ if ((e === e0 && (e === edge[0] || e === edge[1])) || (m === m0 && (m === edge[2] || m === edge[3]))) { if (l.length > 2) L.push(l); l = []; } } l.push(e, m); } P.closePath(); if (l.length > 2) L.push(l); }
      this.line = drawn(L, [], '#ffffff', (a, b) => this.en.city.height(a, b), [[1.3, 0.98]], 150); this.line.visible = false; this.en.scene.add(this.line); this.area = P;
      const b = U.uHeightBox.value, w = isPhone() ? 2048 : 4096, c = this.picture(null, b.x, b.y, b.z, w, Math.round((w * b.w) / b.z)); this.wide = c; U.uZn.value = c; U.uZnBox.value.copy(b); U.uZnAt.value.x = b.z / w;
    } catch (e) { console.warn('flood zones', e); this.zones = false; for (const f of this.onShow) f(); } this.lining = false;
  }
  /** The zones within a part of the map as a picture: red inside, black outside. */
  private picture(t: THREE.CanvasTexture | null, x: number, z: number, side: number, w: number, h: number) {
    const c = (t?.image as HTMLCanvasElement | undefined) ?? Object.assign(document.createElement('canvas'), { width: w, height: h }), g = c.getContext('2d')!, k = w / side; g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.setTransform(k, 0, 0, k, -x * k, -z * k); g.fillStyle = '#f00'; g.fill(this.area!, 'evenodd');
    if (!t) { t = new THREE.CanvasTexture(c); t.format = THREE.RedFormat; t.flipY = false; t.minFilter = THREE.LinearMipmapLinearFilter; } t.needsUpdate = true; return t;
  }
  /** Seen with the forecast and with any rain one picks, not with a storm that is over nor once the flood is cleared from the map. Near the ground a finer picture follows the view, redrawn when it comes to rest or nears the edge of the last. */
  private zoned() {
    const on = this.zones && !!this.area && !!this.scene && this.scene.kind !== 'past'; if (this.line) { this.line.visible = on; if (on) for (const m of this.line.children) ((m as THREE.Mesh).material as THREE.LineBasicMaterial).color.setScalar(1 + 2 * (1 - U.uNight.value)); /* by day white needs more light than the ground has */ } U.uZnAt.value.z = on ? 1 : 0; if (!on) return;
    const p = this.en.rig.focus, d = this.en.rig.pose.dist, s = this.still, now = performance.now(), side = 1000 * 2 ** Math.max(1, Math.round(Math.log2(d / 450))), c = this.close; if (Math.hypot(p.x - s.x, p.z - s.z) > d * 0.01 || Math.abs(d - s.dist) > d * 0.01) { s.x = p.x; s.z = p.z; s.dist = d; s.since = now; }
    const w = isPhone() ? 1024 : 2048; if (side / w > U.uZnAt.value.x * 0.7) { U.uZnAt.value.y = 0; return; } const off = c ? Math.max(Math.abs(p.x - c.x), Math.abs(p.z - c.z)) / c.side : 1, far = !c || c.side !== side || off > 0.12; if (!far || (now - s.since < 150 && c && off < 0.3 && c.side >= side / 2 && c.side <= side * 4)) { if (c) U.uZnAt.value.y = c.side / w; return; }
    const t = this.picture(c?.t ?? null, p.x - side / 2, p.z - side / 2, side, w, w); this.close = { t, side, x: p.x, z: p.z }; U.uZnN.value = t; U.uZnNBox.value.set(p.x - side / 2, p.z - side / 2, side, side); U.uZnAt.value.y = side / w;
  }
}
