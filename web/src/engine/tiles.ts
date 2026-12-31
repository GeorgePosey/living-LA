import { whose } from './whose.ts';
import * as THREE from 'three';
import { U } from './env.ts';
import { FARTHEST } from './camera.ts';
import { groundMaterial } from './ground.ts';
import { buildingMaterial, depthMaterial } from './buildings.ts';
import { waterMaterial, shore } from './water.ts';
import { castGround } from './cast.ts';
import { TRACE_PX, traceMaterial } from './trace.ts';
import { decodeHeight, type Sections } from './codec.ts';
import { lampMaterial, treeDepth, treeGeometry, treeMaterial, treeUniforms } from './trees.ts';

export interface CityMeta {
  lat0: number; lon0: number; /** the heights of the bridge decks are there too (decks.json) */ decks?: 1; tile: number; cell: number; gx0: number; gn0: number; gw: number; gh: number; built: string; v?: string;
  tiles: Record<'g' | 'f' | 'b' | 'm' | 'l' | 't', [number, number][]> & { x?: [number, number][]; h?: [number, number][]; w?: [number, number][] }; /** cells from one height in height.bin to the next, when a large map has its full heights in squares (h/) */ hs?: number; hoods: { n: string; x: number; y: number; a: number; r: [number, number][] }[]; styles: string[]; /** ground above 2,047 m: heights are unsigned */ high?: 1;
}
type Decoded = { head: any; s: Sections; bytes: number };
interface Tile { key: string; kind: string; tx: number; ty: number; cx: number; cz: number; state: 0 | 1 | 2 | 3; objs: THREE.Object3D[]; used: number; info?: Int16Array; names?: string[]; bytes: number; wantT: number; fails: number }

/** normalized int16 -> metres */
export const SC = 32767 / 16;
/** Free the CPU copy once the GPU has it; a lost context reloads the page. */
function once<T extends THREE.BufferAttribute>(a: T): T { a.onUpload(function (this: any) { this.array = null; } as any); return a; }
export function geom(p: Int16Array, a: Uint8Array, i: Uint16Array | Uint32Array, r: number, y = 0): THREE.BufferGeometry {
  // normalized formats only: SSCALED/USCALED have no native D3D/Metal equivalent and get converted on the CPU
  const g = new THREE.BufferGeometry();
  g.setAttribute('pos4', once(new THREE.BufferAttribute(p, 4, true)));
  g.setAttribute('attr', once(new THREE.BufferAttribute(a, 4, true))); g.setIndex(once(new THREE.BufferAttribute(i, 1)));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, (40 + y) / SC, 0), r / SC);
  return g;
}

type Heights = Uint16Array | Int16Array;
/** the height at a point between four of them, in metres */
function lerp4(H: Heights, w: number, x: number, y: number) { const i = x | 0, j = y | 0, a = x - i, b = y - j, o = j * w + i; return ((H[o] * (1 - a) + H[o + 1] * a) * (1 - b) + (H[o + w] * (1 - a) + H[o + w + 1] * a) * b) / 16; }
const ROOT = Array.from({ length: 2049 }, (_, i) => Math.sqrt(i / 2048) * 127), code = (d: number) => (d < 0 ? 128 - ROOT[Math.min(2048, -d | 0)] : 128 + ROOT[Math.min(2048, d | 0)]) + 0.5;
/**
 * The shader wants the slope, not the height, so the slope is what it gets, two bytes a point: the fall to the east and to the
 * south across 62.5 m, square-rooted so that flat ground is told apart finely. Heights in half floats step by half a metre
 * above 512 m. Row `r` of the heights goes to row `to(r)` of `out`; `k` brings heights set farther apart to the same measure.
 */
function slopes(H: Heights, w: number, h: number, out: Uint8Array, to: (r: number) => number, k = 1, edge = 0) {
  for (let r = edge; r < h - edge; r++) { const up = Math.min(h - 1, r + 1) * w, dn = Math.max(0, r - 1) * w; for (let c = edge, o = to(r), i = r * w + edge; c < w - edge; c++, i++, o += 2) { out[o] = code((H[c ? i - 1 : i] - H[c < w - 1 ? i + 1 : i]) * k); out[o + 1] = code((H[up + c] - H[dn + c]) * k); } }
}
const slopeTexture = (d: Uint8Array, w: number, h: number) => { const t = new THREE.DataTexture(d, w, h, THREE.RGFormat); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t; };
/** how many kilometres across the larger kinds of tile are; the rest are 1 */
const KM: Record<string, number> = { f: 4, l: 4, x: 4, w: 16 };
/** On a large map, ground farther off than this is drawn 16 km at a time, and past the second distance its buildings are left out: a pixel is some 50 m at the one and 80 m at the other. */
const WIDE = 70000, SKYLINE = 110000;

/** Streams and level-of-details the baked city. */
export class City {
  group = new THREE.Group();
  /** ground height in sixteenths of a metre, west to east from the south-west corner, a height every `hs` cells */
  heightData!: Heights; private hs = 1; private hw = 1;
  /** on a large map, the full heights near the visitor: each square of 16 km has one place of sixteen, the one its number falls on */
  private squares: ({ x: number; y: number; h: Heights } | null)[] = Array(16).fill(null);
  meta!: CityMeta; version = '';
  private have: Record<string, Set<string>> = {};
  private tiles = new Map<string, Tile>();
  private queue: Tile[] = []; private inflight = 0; private ready: (() => void)[] = [];
  private mats = { base: groundMaterial('base'), overlay: groundMaterial('overlay'), structure: groundMaterial('structure'), far: groundMaterial('far'), farov: groundMaterial('faroverlay'), bld: buildingMaterial(false), bldFar: buildingMaterial(true), water: waterMaterial('inland'), waterFar: waterMaterial('far'), sea: waterMaterial('sea'), trace: traceMaterial() };
  private treeGeo = [treeGeometry(1), treeGeometry(0)];
  quality = 1; showTrees = true; frame = 0; /** counts tiles built, so dependants know the city changed */ built = 0; sea!: THREE.Mesh; loadedOnce = false; pending = 0;
  casters: THREE.Object3D[] = []; /** street lamps, for the water to reflect */ lights: THREE.Object3D[] = [];
  /** how far off a kilometre's own buildings are drawn; beyond it only the skyline is */ homes = 0;
  /** boxes (x0, z0, x1, z1) in which the outlines of lost buildings are not drawn */ hidden: [number, number, number, number][] = [];
  /** bytes of decoded tiles kept on the GPU */
  budget = 260e6;

  private workers: Worker[] = []; private jobs = new Map<number, { ok: (d: Decoded) => void; no: (e: unknown) => void }>(); private jid = 0;
  decode(url: string): Promise<Decoded> {
    if (!this.workers.length) for (let i = 0; i < Math.min(3, Math.max(1, (navigator.hardwareConcurrency || 4) - 1)); i++) { const w = new Worker(new URL('./tile.worker.ts', import.meta.url), { type: 'module' }); w.onmessage = (e) => { const j = this.jobs.get(e.data.id); this.jobs.delete(e.data.id); if (e.data.error) j?.no(e.data.error); else j?.ok(e.data); }; this.workers.push(w); }
    return new Promise((ok, no) => { const id = ++this.jid; this.jobs.set(id, { ok, no }); this.workers[id % this.workers.length].postMessage({ id, url: new URL(url, location.href).href }); });
  }
  async init(onProgress: (s: string) => void) {
    this.meta = await (await fetch('/city/meta.json', { cache: 'no-cache' })).json(); this.version = this.meta.v ?? this.meta.built;
    for (const [k, v] of Object.entries(this.meta.tiles)) this.have[k] = new Set(v.map(([x, y]) => `${x}_${y}`));
    for (const [tx, ty] of this.meta.tiles.w ?? []) this.wides.set(`${tx}_${ty}`, { tx, ty, cx: tx * 16000 + 8000, cz: -(ty * 16000 + 8000), t: null, seen: false, far: false, d: 0, in: 0, gaps: false });
    this.farList = (['f', 'l'] as const).flatMap((kind) => (this.meta.tiles[kind] ?? []).map(([tx, ty]) => ({ kind, tx, ty, cx: tx * 4000 + 2000, cz: -(ty * 4000 + 2000) })));
    onProgress('terrain');
    const m = this.meta, hs = (this.hs = m.hs ?? 1), hw = (this.hw = (m.gw - 1) / hs + 1), hh = (m.gh - 1) / hs + 1, h = decodeHeight(await (await fetch('/city/height.bin?v=' + this.version)).arrayBuffer(), hw, hh);
    const H = (this.heightData = m.high ? new Uint16Array(h.buffer, h.byteOffset, h.length) : h), tex = new Uint8Array(hw * hh * 2); slopes(H, hw, hh, tex, (r) => (hh - 1 - r) * hw * 2, 1 / hs);
    if (hs > 1) { const t = slopeTexture(new Uint8Array(2056 * 2056 * 2), 2056, 2056); U.uFine.value = t; U.uFine0.value.set(m.gx0, m.gn0); }
    let sea = 0; for (let r = 0; r < hh; r++) if (H[r * hw + hw - 1] < 24) sea++; U.uEastSea.value = sea > hh / 2 ? 1 : 0;
    const ks = (m.gw - 1) / 32, kn = (m.gh - 1) / 32; this.low = new Float32Array(ks * kn).fill(1e9); this.top = new Float32Array(ks * kn).fill(-1e9); this.kmW = ks;
    for (let r = 0; r < m.gh; r += 2) for (let c = 0; c < m.gw; c += 2) { const v = H[(r / hs) * hw + c / hs] / 16, k = Math.min(kn - 1, r >> 5) * ks + Math.min(ks - 1, c >> 5); if (v < this.low[k]) this.low[k] = v; if (v > this.top[k]) this.top[k] = v; }
    const z0 = -(m.gn0 + (m.gh - 1) * m.cell), cell = m.cell * hs; U.uHeight.value = slopeTexture(tex, hw, hh); U.uHeightBox.value.set(m.gx0 - cell / 2, z0 - cell / 2, hw * cell, hh * cell);
    try {
      const b = await (await fetch('/city/shore.bin?v=' + this.version)).arrayBuffer(), dv = new Float32Array(b, 0, 6), [x, z, w, hh, nw, nh] = dv; this.shoreData = new Uint8Array(b, 24); this.shoreBox = [x, z, w, hh, nw, nh];
      const st = new THREE.DataTexture(new Uint8Array(b, 24), nw, nh, THREE.RedFormat); st.minFilter = st.magFilter = THREE.LinearFilter; st.wrapS = st.wrapT = THREE.ClampToEdgeWrapping; st.needsUpdate = true;
      shore.uShore.value = st; shore.uShoreBox.value.set(x, z, w, hh);
    } catch { /* sea still renders, without depth tint */ }
    const sg = new THREE.PlaneGeometry(2 * FARTHEST, 2 * FARTHEST, 1, 1); sg.rotateX(-Math.PI / 2); { const a = sg.getAttribute('position'), q = new Float32Array(a.count * 4); for (let i = 0; i < a.count; i++) q.set([a.getX(i), a.getY(i), a.getZ(i), 0], i * 4); sg.setAttribute('pos4', new THREE.BufferAttribute(q, 4)); }
    this.sea = new THREE.Mesh(sg, this.mats.sea); this.sea.frustumCulled = false; this.sea.renderOrder = 9; /* after the land, so hidden water costs nothing */ this.group.add(this.sea);
  }
  height(x: number, z: number): number {
    const m = this.meta, fx = Math.min(Math.max((x - m.gx0) / m.cell, 0), m.gw - 1.001), fn = Math.min(Math.max((-z - m.gn0) / m.cell, 0), m.gh - 1.001);
    if (this.hs > 1) { const sx = fx >> 9, sy = fn >> 9, q = this.squares[(sx & 3) + (sy & 3) * 4]; if (q && q.x === sx && q.y === sy) return lerp4(q.h, 515, fx - sx * 512 + 1, fn - sy * 512 + 1); }
    return lerp4(this.heightData, this.hw, fx / this.hs, fn / this.hs);
  }
  private low!: Float32Array; private top!: Float32Array; private kmW = 1; private band: [number, number] = [0, 0];
  /** The lowest and highest ground in a tile `n` km across, so that what is far and what is in view is told from the ground there and not from the sea. */
  private span(tx: number, ty: number, n: number): [number, number] {
    const x0 = tx * n - this.meta.gx0 / 1000, y0 = ty * n - this.meta.gn0 / 1000, W = this.kmW, H = this.low.length / W; let a = 1e9, b = -1e9;
    for (let y = Math.max(0, y0); y < Math.min(H, y0 + n); y++) for (let x = Math.max(0, x0); x < Math.min(W, x0 + n); x++) { const k = y * W + x; if (this.low[k] < a) a = this.low[k]; if (this.top[k] > b) b = this.top[k]; }
    this.band[0] = a > b ? 0 : a; this.band[1] = a > b ? 0 : b; return this.band;
  }
  waterInView = true; private shoreData: Uint8Array | null = null; private shoreBox = [0, 0, 1, 1, 1, 1]; private ray = new THREE.Raycaster();
  /** Is this place in open sea? By the shore raster: the height map gives the sea a few metres in places. */
  atSea(x: number, z: number) { const d = this.shoreData, [x0, z0, w, h, nw, nh] = this.shoreBox, i = Math.floor(((x - x0) / w) * nw), j = Math.floor(((z - z0) / h) * nh); return !!d && i >= 0 && j >= 0 && i < nw && j < nh && d[j * nw + i] > 2; }
  /** Is open sea on screen? Tested at a few points against the shore raster. */
  private seaInView(cam: THREE.PerspectiveCamera) {
    const d = this.shoreData; if (!d) return true; const [x0, z0, w, h, nw, nh] = this.shoreBox, v = new THREE.Vector2(), p = new THREE.Vector3();
    for (let j = 0; j < 4; j++) for (let i = 0; i < 6; i++) { this.ray.setFromCamera(v.set((i + 0.5) / 3 - 1, (j + 0.5) / 2 - 1), cam); const r = this.ray.ray; if (r.direction.y > -0.02) continue; p.copy(r.origin).addScaledVector(r.direction, -r.origin.y / r.direction.y); const u = Math.floor(((p.x - x0) / w) * nw), q = Math.floor(((p.z - z0) / h) * nh); if (u < 0 || q < 0 || u >= nw || q >= nh || d[q * nw + u] > 0) return true; }
    return false;
  }
  /** Scene objects for a loaded tile, hidden until chosen. */
  private build(t: Tile, d: Decoded) {
    const { head, s } = d; t.bytes = d.bytes;
    if (t.kind === 'h') { // a square of full heights, one cell wider than itself on every side
      const n = 515, h = s.h as Int16Array, x = t.tx & 3, y = t.ty & 3, k = x + y * 4, was = this.squares[k], tex = U.uFine.value as THREE.DataTexture; for (let r = 0; r < n; r++) for (let i = r * n + 1, e = r * n + n; i < e; i++) h[i] += h[i - 1];
      if (was && (was.x !== t.tx || was.y !== t.ty)) { const o = this.tiles.get(`h${was.x}_${was.y}`); if (o) o.state = 0; }
      const H = this.meta.high ? new Uint16Array(h.buffer, h.byteOffset, h.length) : h; this.squares[k] = { x: t.tx, y: t.ty, h: H }; slopes(H, n, n, tex.image.data as Uint8Array, (r) => ((y * 514 + r - 1) * 2056 + x * 514) * 2, 1, 1); tex.needsUpdate = true; U.uFineOf.value[k].set(t.tx, t.ty); return;
    }
    // the level its heights are counted from, the middle of its ground above that, and how far the ground reaches either side
    const km = KM[t.kind] ?? 1, k = t.kind === 'w' ? 4 : 1, y0 = (head.y0 as number) ?? 0, [lo, hi] = this.span(t.tx, t.ty, km), mid = (lo + hi) / 2 - y0, half = (hi - lo) / 2;
    const add = (o: THREE.Mesh, order: number, cast = false) => {
      o.position.set(t.cx, y0, t.cz); o.scale.setScalar(SC * k); o.renderOrder = order; o.matrixAutoUpdate = false; o.updateMatrix(); o.visible = false; if (cast) { o.userData.cast = true; o.userData.depth = depthMaterial; }
      this.group.add(o); t.objs.push(o); o.updateMatrixWorld(true);
    };
    const masked = (o: THREE.Mesh, which: 'gmask' | 'bmask') => { o.onBeforeRender = (_r, _s, _c, _g, mat: any) => { if (!mat.uniforms?.uMaskLo) return; mat.uniforms.uMaskLo.value = (t as any)[which] ?? 0; mat.uniformsNeedUpdate = true; }; };
    const R = Math.hypot(km > 1 ? km * 725 : 740, half);
    if (t.kind === 'g') {
      if (s.bp) add(new THREE.Mesh(geom(s.bp, s.ba, s.bi, R, mid), this.mats.base), 0);
      if (s.wp) { add(new THREE.Mesh(geom(s.wp, s.wa, s.wi, R, mid), this.mats.water), 4); (t as any).wet = Math.abs(this.height(t.cx, t.cz) - 2) < 6; }
      if (s.op) add(new THREE.Mesh(geom(s.op, s.oa, s.oi, R, mid), this.mats.overlay), 1);
      if (s.sp) add(new THREE.Mesh(geom(s.sp, s.sa, s.si, R + 500, mid), this.mats.structure), 6, true);
    } else if (t.kind === 'f' || t.kind === 'w') {
      if (s.bp) { const o = new THREE.Mesh(geom(s.bp, s.ba, s.bi, R / k, mid / k), this.mats.far); masked(o, 'gmask'); add(o, 0); }
      if (s.wp) { const o = new THREE.Mesh(geom(s.wp, s.wa, s.wi, R / k, mid / k), this.mats.waterFar); masked(o, 'gmask'); add(o, 4); }
      if (s.op) { const o = new THREE.Mesh(geom(s.op, s.oa, s.oi, R / k, mid / k), this.mats.farov); masked(o, 'gmask'); add(o, 1); }
    } else if (t.kind === 'b' && !s.p) { t.info = s.info.slice(); t.names = head.names; // nothing stands here, but what stood can still be picked
    } else if (t.kind === 'b' || t.kind === 'm') { if (t.kind === 'b' && s.info) (t as any).whose = whose(s.p, s.a, s.info);
      const o = new THREE.Mesh(geom(s.p, s.a, s.i, R + 200, mid), this.mats.bld); add(o, 7, true); if (t.kind === 'b' && s.info) { t.info = s.info.slice(); t.names = head.names; } (t as any).bmesh = o; (t as any).dated = false; if (this.yearOn) void this.dated(t); if (this.own) void this.painted(t);
    } else if (t.kind === 'l') { const o = new THREE.Mesh(geom(s.p, s.a, s.i, R, mid), this.mats.bldFar); masked(o, 'bmask'); add(o, 7, true); (t as any).bmesh = o; (t as any).dated = false; if (this.yearOn) void this.dated(t); }
    else if (t.kind === 'x') add(new THREE.Mesh(geom(s.xp, s.xa, s.xi, R + 200, mid), this.mats.trace), 3); // outlines where buildings stood
    else if (t.kind === 't') {
      if (s.t) {
        const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', this.treeGeo[0].getAttribute('position')); g.setAttribute('inst', once(new THREE.InstancedBufferAttribute(s.t, 4, true))); g.instanceCount = s.t.length / 4; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 20 + mid, 0), R);
        const o = new THREE.Mesh(g, treeMaterial); o.position.set(t.cx, y0, t.cz); o.renderOrder = 8; o.visible = false; o.matrixAutoUpdate = false; o.updateMatrix(); o.userData.cast = true; o.userData.depth = treeDepth; o.userData.n = s.t.length / 4; this.group.add(o); t.objs.push(o); o.updateMatrixWorld(true);
      }
      if (s.l) {
        const g = new THREE.BufferGeometry(); g.setAttribute('position', once(new THREE.BufferAttribute(s.l, 4, true))); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, (20 + mid) / SC, 0), R / SC);
        const o = new THREE.Points(g, lampMaterial); o.position.set(t.cx, y0, t.cz); o.scale.setScalar(SC); o.renderOrder = 30; o.visible = false; o.matrixAutoUpdate = false; o.updateMatrix(); o.userData.lamp = true; this.group.add(o); t.objs.push(o); o.updateMatrixWorld(true);
      }
    }
  }
  private get(kind: string, tx: number, ty: number): Tile | null {
    const k = `${tx}_${ty}`; if (!this.have[kind]?.has(k)) return null;
    const key = kind + k; let t = this.tiles.get(key);
    if (!t) { const S = (KM[kind] ?? 1) * 1000; t = { key, kind, tx, ty, cx: tx * S + S / 2, cz: -(ty * S + S / 2), state: 0, objs: [], used: 0, bytes: 0, wantT: 0, fails: 0 }; this.tiles.set(key, t); }
    return t;
  }
  private want(t: Tile | null, pri: number) { if (!t) return; t.used = this.frame; t.wantT = pri; if (t.state === 0) { t.state = 1; this.queue.push(t); } }
  private pump() {
    if (this.queue.length > 1) this.queue.sort((a, b) => a.wantT - b.wantT);
    while (this.inflight < 10 && this.queue.length) {
      const t = this.queue.shift()!;
      if (this.frame - t.used > 90) { t.state = 0; continue; }
      this.inflight++;
      this.decode(`/city/${t.kind}/${t.tx}_${t.ty}.bin?v=${this.version}`)
        .then((d) => this.ready.push(() => { this.build(t, d); t.state = 2; this.built++; }))
        .catch(() => { t.fails++; setTimeout(() => { t.state = 0; }, Math.min(30000, 1000 * 2 ** t.fails)); })
        .finally(() => { this.inflight--; });
    }
  }
  private show(t: Tile | null, on: boolean) { if (t && t.state === 2) for (const o of t.objs) o.visible = on; }

  /** Choose levels for this frame. `dist` is camera distance to each tile in metres. */
  update(cam: THREE.PerspectiveCamera, frustum: THREE.Frustum, focus: THREE.Vector3, budgetMs = 5) {
    this.frame++;
    const end = performance.now() + budgetMs; while (this.ready.length && performance.now() < end) this.ready.shift()!();
    const pxScale = Math.tan((cam.fov * Math.PI) / 360) * 2, q = this.quality, sph = new THREE.Sphere();
    const NEAR_G = (3300 * q) / pxScale, FULL = (2100 * q) / pxScale, MID = (6400 * q) / pxScale, TREE = (2700 * q) / pxScale, TREE1 = (1000 * q) / pxScale; let water = false; this.homes = MID; U.uFull.value = FULL;
    for (const t of this.tiles.values()) if (t.state === 2) for (const o of t.objs) o.visible = false;
    const gmask = new Map<string, number>(), bmask = new Map<string, number>(); this.casters.length = 0; this.lights.length = 0;
    const cp = cam.position; let miss = 0;
    const X0 = this.meta.gx0 / 1000, X1 = X0 + (this.meta.gw - 1) / 32, Y0 = this.meta.gn0 / 1000, Y1 = Y0 + (this.meta.gh - 1) / 32;
    // the full heights around the focus, on a map too large to have them all: from so far off that a cell is a few pixels, the coarse will do
    if (this.hs > 1 && cp.distanceTo(focus) < 60000) {
      const gx = (focus.x - this.meta.gx0) / 16000, gy = (-focus.z - this.meta.gn0) / 16000, n = q < 0.7 || !this.loadedOnce ? 1 : 2, x0 = Math.round(gx) - n, y0 = Math.round(gy) - n;
      for (let y = y0; y < y0 + 2 * n; y++) for (let x = x0; x < x0 + 2 * n; x++) { const t = this.get('h', x, y), here = Math.floor(gx) === x && Math.floor(gy) === y; this.want(t, here ? 0 : Math.hypot(x + 0.5 - gx, y + 0.5 - gy) * 16000); if (t && t.state !== 2 && here) miss++; }
    }
    // near tiles in a window around the focus
    const reach = Math.ceil(Math.min(MID, cp.distanceTo(focus) * 2.2) / 1000) + 1, fx = Math.floor(focus.x / 1000), fy = Math.floor(-focus.z / 1000), rr = Math.min(reach, 20);
    for (let ty = Math.max(Y0, fy - rr); ty <= Math.min(Y1 - 1, fy + rr); ty++) for (let tx = Math.max(X0, fx - rr); tx <= Math.min(X1 - 1, fx + rr); tx++) {
      const cx = tx * 1000 + 500, cz = -(ty * 1000 + 500), [lo, hi] = this.span(tx, ty, 1), cy = (lo + hi) / 2, half = (hi - lo) / 2, d = Math.max(1, Math.hypot(cp.x - cx, cp.y - cy, cp.z - cz) - 500);
      if (d > MID) continue;
      sph.center.set(cx, cy + 60, cz); sph.radius = 800 + half; const vis = frustum.intersectsSphere(sph); sph.radius = 1500 + half; const nearVis = vis || frustum.intersectsSphere(sph);
      if (!nearVis) continue;
      const pk = `${Math.floor(tx / 4)}_${Math.floor(ty / 4)}`, bit = 2 ** ((((ty % 4) + 4) % 4) * 4 + (((tx % 4) + 4) % 4)), pri = d + (vis ? 0 : 1e5);
      if (d < NEAR_G) { const g = this.get('g', tx, ty); if (g) { this.want(g, pri); if (g.state === 2) { if (vis) { this.show(g, true); if ((g as any).wet) water = true; } gmask.set(pk, (gmask.get(pk) ?? 0) + bit); } else if (vis) miss++; } }
      const full = d < FULL, b = full ? this.get('b', tx, ty) : null, m = this.get('m', tx, ty); this.want(b, pri + 50); let shown: Tile | null = null;
      if (b && b.state === 2) shown = b; else { this.want(m, pri + 20); if (m && m.state === 2) shown = m; else if (full === false) { const b2 = this.tiles.get(`b${tx}_${ty}`); if (b2?.state === 2) shown = b2; } if (vis && (full ? b : m && !shown)) miss++; }
      if (shown) { shown.used = this.frame; bmask.set(pk, (bmask.get(pk) ?? 0) + bit); for (const o of shown.objs) { o.visible = vis; this.casters.push(o); } }
      const gt = this.tiles.get(`g${tx}_${ty}`); if (gt?.state === 2 && d < NEAR_G) for (const o of gt.objs) if (o.userData.cast) this.casters.push(o);
      if (d < TREE && this.showTrees) { const t = this.get('t', tx, ty); this.want(t, pri + 400); if (t?.state === 2) for (const o of t.objs) { if (o.userData.lamp) { o.visible = vis && U.uLamps.value > 0.02; if (U.uLamps.value > 0.02) this.lights.push(o); } else { o.visible = vis; const g = (o as THREE.Mesh).geometry as THREE.InstancedBufferGeometry, src = this.treeGeo[d < TREE1 ? 0 : 1].getAttribute('position'); if (g.getAttribute('position') !== src) g.setAttribute('position', src); const k = Math.min(1, Math.max(0.22, 1.25 - d / TREE)); g.instanceCount = Math.round(o.userData.n * k * (0.4 + 0.6 * Math.min(1, q))); if (d < TREE * 0.6) this.casters.push(o); } } }
    }
    // the far side of a large map, 16 km at a time. Nearer by, such a tile stands in only where a tile inside it is not in yet.
    const wides = this.wides, near = q < 0.7 ? 0.6 : 1; if (wides.size) U.uSkyline.value = SKYLINE * near;
    for (const w of wides.values()) { const [lo, hi] = this.span(w.tx, w.ty, 16), cy = (lo + hi) / 2; sph.center.set(w.cx, cy, w.cz); sph.radius = 12000 + (hi - lo) / 2; w.seen = frustum.intersectsSphere(sph); w.d = Math.max(0, Math.hypot(cp.x - w.cx, cp.y - cy, cp.z - w.cz) - 11400); w.far = w.d > WIDE * near; w.in = 0; w.gaps = false; }
    for (const { kind, tx, ty, cx, cz } of this.farList) {
      const w = wides.get(`${Math.floor(tx / 4)}_${Math.floor(ty / 4)}`); if (w && (!w.seen || (kind === 'l' ? w.d > SKYLINE * near : w.far && w.t?.state === 2))) continue;
      const k = `${tx}_${ty}`, [lo, hi] = this.span(tx, ty, 4), cy = (lo + hi) / 2; sph.center.set(cx, cy + 60, cz); sph.radius = 3000 + (hi - lo) / 2;
      const full = (kind === 'f' ? gmask : bmask).get(k) ?? 0; if (!frustum.intersectsSphere(sph)) continue;
      const d = Math.hypot(cp.x - cx, cp.y - cy, cp.z - cz), t = this.get(kind, tx, ty)!; if (kind === 'l' || !w?.far) this.want(t, d * 0.5 + (kind === 'l' ? 3000 : 0)); (t as any).gmask = (t as any).bmask = full;
      if (t.state === 2 && full < 65535) { for (const o of t.objs) { o.visible = true; if (kind === 'l' && d < MID * 1.6) this.casters.push(o); } } else if (t.state !== 2 && !(w?.far && kind === 'f')) miss++;
      if (w && kind === 'f') { if (t.state === 2) w.in += 2 ** ((((ty % 4) + 4) % 4) * 4 + (((tx % 4) + 4) % 4)); else w.gaps = true; }
    }
    for (const w of wides.values()) {
      if (!w.seen || !(w.far || w.gaps)) continue; const t = (w.t = this.get('w', w.tx, w.ty)!); this.want(t, Math.min(900, w.d * 0.5)); /* they are few and cover much, so they come first */
      if (t.state === 2) { (t as any).gmask = w.in; this.show(t, true); } else if (w.far) miss++;
    }
    for (const k of this.have.x ?? []) {
      const [tx, ty] = k.split('_').map(Number), cx = tx * 4000 + 2000, cz = -(ty * 4000 + 2000), [lo, hi] = this.span(tx, ty, 4), cy = (lo + hi) / 2, d = Math.hypot(cp.x - cx, cp.y - cy, cp.z - cz) - 3000; sph.center.set(cx, cy + 60, cz); sph.radius = 3000 + (hi - lo) / 2;
      if (d * U.uPx.value > TRACE_PX || !frustum.intersectsSphere(sph) || this.hidden.some((b) => cx > b[0] - 2000 && cx < b[2] + 2000 && cz > b[1] - 2000 && cz < b[3] + 2000)) continue;
      const t = this.get('x', tx, ty)!; this.want(t, Math.max(1, d)); this.show(t, true); if (t.state !== 2) miss++;
    }
    // Distant terrain and skyline are small. Once the first view is in, fetch it, nearest first, so no flight outruns the
    // ground: all of it for a city, and as much as there is room for on a map the size of a county.
    if (this.loadedOnce && q >= 0.7) for (const w of wides.values()) this.want((w.t = this.get('w', w.tx, w.ty)!), w.far ? 900 : 5000);
    if (this.loadedOnce && q >= 0.7 && this.queue.length === 0 && this.inflight < 3) {
      if (Math.hypot(focus.x - this.farAt[0], focus.z - this.farAt[1]) > 2000) { this.farAt = [focus.x, focus.z]; this.farList.sort((a, b) => Math.hypot(a.cx - focus.x, a.cz - focus.z) - Math.hypot(b.cx - focus.x, b.cz - focus.z)); }
      let n = 0, room = this.farRoom() * 0.85;
      for (const e of this.farList) { const t = this.get(e.kind, e.tx, e.ty)!; room -= t.bytes || 300e3; if (room < 0) break; if (t.state !== 0) t.used = this.frame; else if (n++ < 4) this.want(t, 9e5); else break; }
    }
    this.waterInView = water || this.seaInView(cam);
    this.pending = miss + this.ready.length; shore.uBare.value = this.pending ? 1 : 0; if (!this.loadedOnce && miss === 0 && this.frame > 5) this.loadedOnce = true;
    this.pump(); if (this.frame % 120 === 0) this.evict();
    this.sea.position.set(0, U.uTide.value, 0);
    treeUniforms.uKeep.value = 1;
  }
  /** the 16 km tiles of a large map: whether each is in view, far enough off to be all there is, and which tiles inside it are in */
  private wides = new Map<string, { tx: number; ty: number; cx: number; cz: number; t: Tile | null; seen: boolean; far: boolean; d: number; in: number; gaps: boolean }>();
  /** every distant tile there is, nearest first */
  private farList: { kind: 'f' | 'l'; tx: number; ty: number; cx: number; cz: number }[] = []; private farAt = [1e9, 1e9];
  /** bytes of distant tiles to keep: room for a whole city on any device, and more where there is more to spare */
  private farRoom() { return Math.max(130e6, this.budget * 0.45); }
  private evict() {
    const far = (t: Tile) => t.kind === 'f' || t.kind === 'l'; this.trim((t) => !far(t) && t.kind !== 'h' && t.kind !== 'w', this.budget * Math.min(1, this.quality)); this.trim(far, this.farRoom());
  }
  private trim(which: (t: Tile) => boolean, cap: number) {
    const list = [...this.tiles.values()].filter((t) => t.state === 2 && which(t)).sort((a, b) => a.used - b.used); let bytes = list.reduce((s, t) => s + t.bytes, 0);
    for (const t of list) { if (bytes < cap || this.frame - t.used < 240) break; bytes -= t.bytes; for (const o of t.objs) { this.group.remove(o); (o as THREE.Mesh).geometry.dispose(); } t.objs = []; t.state = 0; t.info = undefined; }
  }
  /** March a ray through building boxes of loaded tiles. Returns the first building hit; its id is the tile and the record's place in it. */
  // ---- the city in a chosen year. A city may bake, beside its tiles, the year of the building each vertex belongs to
  // (years/meta.json and years/<kind>/<tx>_<ty>.bin, runs of [count, year] as uint16 pairs). Nothing is fetched until asked for.
  private yearOn = false; private yearMeta: { v: string; from: number; to: number; tiles: Record<string, string[]> } | null | undefined; private yearHas = new Set<string>();
  /** The span of years this city can show, or null when it has none baked. */
  async yearSpan(): Promise<{ from: number; to: number } | null> {
    if (this.yearMeta === undefined) { try { const r = await fetch('/city/years/meta.json', { priority: 'low' }); this.yearMeta = r.ok ? await r.json() : null; } catch { this.yearMeta = null; } for (const [k, l] of Object.entries(this.yearMeta?.tiles ?? {})) for (const key of l) this.yearHas.add(k + key); }
    return this.yearMeta ? { from: this.yearMeta.from, to: this.yearMeta.to } : null;
  }
  /** Show only what stood in a year; null for the city as it is. Buildings of unknown age always show. */
  async showYear(y: number | null) {
    if (y != null && !(await this.yearSpan())) return; U.uYear.value = y ?? 9999; if (y == null || this.yearOn) return;
    this.yearOn = true; for (const t of this.tiles.values()) if ((t as any).bmesh) void this.dated(t);
  }
  private async dated(t: Tile) {
    const m = (t as any).bmesh as THREE.Mesh | undefined, key = `${t.tx}_${t.ty}`; if (!m || (t as any).dated || !this.yearHas.has(t.kind + key)) return; (t as any).dated = true;
    try {
      const r = await fetch(`/city/years/${t.kind}/${key}.bin?v=${this.yearMeta!.v}`); if (!r.ok) return; const runs = new Uint16Array(await r.arrayBuffer()), n = m.geometry.getAttribute('pos4')?.count ?? 0, a = new Uint8Array(n * 4); let v = 0;
      for (let i = 0; i + 1 < runs.length && v < n; i += 2) { const y = runs[i + 1], end = Math.min(n, v + runs[i]); if (y) for (; v < end; v++) { a[v * 4] = y & 255; a[v * 4 + 1] = y >> 8; } else v = end; }
      if ((t as any).bmesh === m) m.geometry.setAttribute('yr4', once(new THREE.BufferAttribute(a, 4, true)));
    } catch { (t as any).dated = false; }
  }
  /** The boxes of a tile's buildings, as it lists them. */
  boxes(key: string) { return this.tiles.get('b' + key)?.info; }
  /** Give each building near enough to be drawn by itself a number of its own, which the shader takes as its color (env.ts): asked for by tile, in the order of its buildings. */
  private own: ((key: string) => Promise<Float32Array | null>) | null = null;
  paint(f: ((key: string) => Promise<Float32Array | null>) | null) { this.own = f; if (f) for (const t of this.tiles.values()) if (t.kind === 'b' && (t as any).bmesh) void this.painted(t); }
  private async painted(t: Tile) {
    const m = (t as any).bmesh as THREE.Mesh, W = (t as any).whose as Uint16Array | undefined, f = this.own!; if (!W) return; const v = await f(`${t.tx}_${t.ty}`); if (!v || this.own !== f || (t as any).bmesh !== m) return;
    const a = new Float32Array(m.geometry.getAttribute('pos4').count); let at = 0; for (let i = 0; i < W.length; i += 2) { a.fill(W[i + 1] ? v[W[i + 1] - 1] : -1, at, at + W[i]); at += W[i]; }
    m.geometry.setAttribute('own', once(new THREE.BufferAttribute(a, 1)));
  }
  /** real: told which box a ray meets, from where to where, and says how far off it meets the building itself, or Infinity if it goes past */
  pick(ray: THREE.Ray, real?: (box: [number, number, number, number], ray: THREE.Ray, lo: number, hi: number) => number): { id: string; name: string; x: number; z: number; base: number; top: number; box: [number, number, number, number]; point: THREE.Vector3 } | null {
    // A few models are whole complexes or bridges, with boxes hundreds of metres wide that a ray enters long before it
    // reaches anything. One of those is only the answer when no ordinary building is hit.
    let best: any = null, bt = Infinity, wide: any = null, wt = Infinity; const o = ray.origin, d = ray.direction;
    for (const t of this.tiles.values()) {
      if (!t.info || t.state !== 2 || this.frame - t.used > 5) continue;
      const [lo, hi] = this.span(t.tx, t.ty, 1), hit = new THREE.Sphere(new THREE.Vector3(t.cx, (lo + hi) / 2 + 60, t.cz), 820 + (hi - lo) / 2); if (!ray.intersectsSphere(hit)) continue;
      const I = t.info; for (let k = 0; k < I.length; k += 7) {
        const x0 = t.cx + I[k] / 4, z1 = t.cz - I[k + 1] / 4, x1 = t.cx + I[k + 2] / 4, z0 = t.cz - I[k + 3] / 4, y0 = I[k + 4] / 4, y1 = I[k + 5] / 4; const big = x1 - x0 > 250 || z0 - z1 > 250 || z1 - z0 > 250; let lo = 0, hi = big ? wt : bt;
        let a = (x0 - o.x) / d.x, b = (x1 - o.x) / d.x; lo = Math.max(lo, Math.min(a, b)); hi = Math.min(hi, Math.max(a, b)); a = (z0 - o.z) / d.z; b = (z1 - o.z) / d.z; lo = Math.max(lo, Math.min(a, b)); hi = Math.min(hi, Math.max(a, b)); a = (y0 - o.y) / d.y; b = (y1 - o.y) / d.y; lo = Math.max(lo, Math.min(a, b)); hi = Math.min(hi, Math.max(a, b));
        if (big) { if (lo <= hi && lo < wt) { wt = lo; wide = { id: `${t.key}:${k / 7}`, name: t.names?.[I[k + 6]] ?? '', x: (x0 + x1) / 2, z: (z0 + z1) / 2, base: y0, top: y1, box: [x0, z0, x1, z1], point: o.clone().addScaledVector(d, lo) }; } continue; }
        if (lo <= hi && lo < bt) { if (real && (lo = real([x0, z0, x1, z1], ray, lo, hi)) >= bt) continue; bt = lo; best = { id: `${t.key}:${k / 7}`, name: t.names?.[I[k + 6]] ?? '', x: (x0 + x1) / 2, z: (z0 + z1) / 2, base: y0, top: y1, box: [x0, z0, x1, z1], point: o.clone().addScaledVector(d, lo) }; }
      }
    }
    return best ?? wide;
  }
  /** Where a ray meets the ground (or water). */
  ground(ray: THREE.Ray, out = new THREE.Vector3()): THREE.Vector3 | null {
    return castGround(ray, (x, z) => this.height(x, z), out);
  }
  stats() { let n = 0, b = 0; for (const t of this.tiles.values()) if (t.state === 2) { n++; b += t.bytes; } return { tiles: n, mb: Math.round(b / 1e6), queue: this.queue.length, pending: this.pending }; }
}
