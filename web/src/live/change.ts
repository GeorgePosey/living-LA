import * as THREE from 'three';
import { COMMON_FRAG, COMMON_VERT, U } from '../engine/env.ts';
import { buildingMaterial, depthMaterial } from '../engine/buildings.ts';
import { geom, SC } from '../engine/tiles.ts';
import type { Engine } from '../engine/engine.ts';

/**
 * A place before something happened to it, after, and as it is being built again. A city may bake this beside its tiles, as
 * /city/change/meta.json and one /city/change/<tx>_<ty>.bin for each kilometre concerned. The map shows how things are now: the
 * city's own tiles, with the outlines of what was lost, and what has been built or is going up since. "After" leaves those out;
 * "before" puts back what stood there. A tile is fetched when its homes would be drawn, or all of them once the panel is open.
 */
export const STOPS = ['before', 'after', 'now'] as const;
export type Stop = (typeof STOPS)[number];
export interface ChangeArea { id: string; name: string; /** what happened there, as the table of lots is headed */ event?: string; view: { x: number; z: number; dist: number; az: number; tilt: number }; /** x0, z0, x1, z1 */ box: [number, number, number, number]; /** lots that lost a building, by how far along they are; "unknown" where no record is published, which is so in the cities named in "silent" */ silent: string[]; lots: { all: number; done: number; rising: number; permit: number; plans: number; none: number; /** lots that share one piece of land, condominiums mostly: their permits are filed by building */ condos?: number; unknown: number }; /** homes with a permit, by how far along they are: a house and a second home on one lot are two, a building with several homes is one */ homes: { done: number; rising: number; permit: number }; /** lots with a permit, but for no home */ other: number }
/** what is said of one building: kind, year built, height in metres, floors, floor area in sq ft, permit issued, finished, which of the records says so; of one that was lost, how its lot is doing (3 finished, 2 under construction, 1 permit issued, -1 applied, 0 no application found, 8 one of several on the same land, 9 no record), for one of several the furthest stage of any building there, the stage a second home or small building has reached where the main building is not as far, and the main building's own, the city without a record or whose record does not say whether work has begun, and 1 if the outline is from today's map */
export interface ChangeCard { k?: string; y?: number; h?: number; f?: number; a?: number; i?: string; d?: string; r?: number; s?: number; u?: number; o?: number; m?: number; c?: string; t?: 1; /** the permit is from before the fire: i is the date of the first change to it since */ e?: 1 }
/** x0, z0, x1, z1, base, top, stage (0 stood before, 1 permit issued, 2 under construction, 3 finished), card, outline (x, z, x, z... in decimetres from x0, z0) */
export type Box = [number, number, number, number, number, number, number, number, number[]?];
interface Meta { v: string; name: string; records: { name: string; of: string; /** what a permit in it leaves open */ note?: string }[]; credit: string; areas: ChangeArea[]; tiles: [number, number][] }
interface Part { m: THREE.Mesh; at: 'before' | 'now' | 'plan' }
interface Tile { c: THREE.Vector3; parts: Part[]; was: Box[]; now: Box[]; cards: ChangeCard[] }

const LOT: Record<number, string> = { 3: 'Finished on this lot', 2: 'Under construction on this lot', 1: 'Permit issued', [-1]: 'Applied, no permit yet', 0: 'No application for a new building found' };
const SMALL: Record<number, string> = { 3: 'A second home or small building is finished', 2: 'A second home or small building is under construction', 1: 'Permit issued for a second home or small building' };
const SHARED: Record<number, string> = { 3: 'A building on it is finished', 2: 'A building on it is under construction', 1: 'A permit is issued for a building on it', [-1]: 'An application is filed for a building on it' };
/** How the lot of a lost building is doing, in words. Where a second home or a garage is further on than the main building, that is what is said of it, not of the lot. */
export function lotSays(c: ChangeCard | null): string | null {
  if (!c || c.s === undefined) return null; if (c.s === 9) return `No official list of rebuilding permits found for ${c.c}`;
  if (c.s === 8) return `Several homes share this land. ${c.u ? `${SHARED[c.u]}, but it may not be this one` : 'No application for a new building found there'}`;
  if (c.s === 1 && c.c && !c.o) return `Permit issued. ${c.c}’s list does not say whether work has begun`;
  return c.o ? [c.m ? (c.m < 0 ? 'Applied for the main building, no permit yet' : LOT[c.m]) : null, SMALL[c.o]].filter(Boolean).join('. ') : LOT[c.s] ?? null;
}

// What is not there yet is drawn as what it is: open framing for a house going up, a clear volume for one that has only its permit.
const VERT = COMMON_VERT + /* glsl */ `
attribute vec4 pos4; attribute vec4 attr; uniform float uGrow; varying vec3 vW; varying vec3 vP; varying vec3 vC; varying vec2 vO; varying float vH; varying float vR;
void main(){ float o=floor(attr.w*255.+.5); vO=vec2(mod(o,16.),floor(o/16.))*64.; vec4 w=modelMatrix*vec4(pos4.xyz,1.); vH=pos4.w*4095.875; w.y-=max(vH,0.)*(1.-uGrow); vW=w.xyz; vP=pos4.xyz*2047.9375; vC=(modelMatrix[3].xyz-cameraPosition)+vP; vR=attr.y; gl_Position=projectionMatrix*viewMatrix*w; }`;
const HEAD = COMMON_FRAG + /* glsl */ `
varying vec3 vW; varying vec3 vP; varying vec3 vC; varying vec2 vO; varying float vH; varying float vR; uniform float uGrow;
void main(){
  REFLCLIP
  vec3 N=normalize(cross(dFdx(vC),dFdy(vC))); if(dot(N,cameraPosition-vW)<0.) N=-N; float px=max(length(dFdx(vP)),length(dFdy(vP))), up=N.y;`;
const FRAME = HEAD + /* glsl */ `
  vec3 wood=mix(vec3(.86,.50,.19),vec3(.78,.44,.17),vR), alb=wood; vec2 wo=vP.xz-vO; wo-=1024.*floor(wo/1024.+.5); float th=atan(N.x,-N.z), u=dot(wo,vec2(cos(th),sin(th)));
  float near=smoothstep(.55,.16,px);
  if(up<.32){ ${'' /* studs, a plate at each floor, and the dark between them */}
    float stud=1.-smoothstep(.09,.09+px,abs(fract(u/1.2)-.5)*1.2), plate=smoothstep(1.27-px,1.27,abs(fract(vH/2.8)-.5)*2.8);
    alb=mix(wood*.70,mix(wood*.34,wood*1.06,clamp(stud+plate,0.,1.)),near);
  } else alb=mix(wood*.98,wood*(.86+.2*step(.5,fract(u/1.22))),near*.6);
  gl_FragColor=vec4(fog(lit(alb,N,vW,mix(.6,1.,smoothstep(-1.,5.,vH))),vW,cameraPosition),1.);
}`;
const CLEAR = HEAD + /* glsl */ `
  float far=smoothstep(7000.,15000.,distance(vW,cameraPosition)); if(vH<-.2||far>.995) discard;
  vec3 c=lit(vec3(.16,.42,.92),N,vW,1.);
  gl_FragColor=vec4(fog(c,vW,cameraPosition),(up>.32?.52:.42)*(1.-far)*uGrow);
}`;

/** Whether a point of the plan lies in a building's outline. */
export function holds(b: Box, x: number, z: number): boolean {
  const r = b[8]; if (!r) return true; x = (x - b[0]) * 10; z = (z - b[1]) * 10; let odd = false;
  for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if (r[i + 1] > z !== r[j + 1] > z && x < ((r[j] - r[i]) * (z - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) odd = !odd;
  return odd;
}
/** Where between lo and hi a ray first comes over a building's outline, or Infinity. */
export function meets(b: Box, ox: number, oz: number, dx: number, dz: number, lo: number, hi: number): number {
  const r = b[8]; if (holds(b, ox + dx * lo, oz + dz * lo)) return lo; let best = Infinity;
  if (r) for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
    const px = b[0] + r[j] / 10 - ox, pz = b[1] + r[j + 1] / 10 - oz, ex = (r[i] - r[j]) / 10, ez = (r[i + 1] - r[j + 1]) / 10, c = dx * ez - dz * ex; if (!c) continue;
    const t = (px * ez - pz * ex) / c, u = (px * dz - pz * dx) / c; if (t >= lo && t <= hi && u >= 0 && u <= 1 && t < best) best = t;
  }
  return best;
}

export class Change {
  meta: Meta | null = null; stop: Stop = 'now'; /** the panel is open: what has only a permit is drawn too, and what is new can be seen from afar */ detail = false; /** called when a stop has been chosen */ onStop: (() => void)[] = [];
  private tiles = new Map<string, Tile>(); private group = new THREE.Group(); private asked = new Set<string>(); private queue: [number, number][] = []; private busy = 0;
  private grow = { before: { value: 0 }, now: { value: 1 }, plan: { value: 0 } };
  private mats: Record<string, THREE.ShaderMaterial>; private depth: Record<string, THREE.ShaderMaterial>; private sph = new THREE.Sphere();
  constructor(private en: Engine) {
    const solid = (g: { value: number }) => { const m = buildingMaterial(false); m.uniforms.uGrow = g; return m; }, depth = (g: { value: number }) => { const m = depthMaterial.clone(); m.uniforms = { uYear: U.uYear, uGrow: g }; return m; };
    const own = (f: string, g: { value: number }) => new THREE.ShaderMaterial({ uniforms: { ...U, uGrow: g }, vertexShader: VERT, fragmentShader: f, side: THREE.DoubleSide });
    this.mats = { '': solid(this.grow.before), n: solid(this.grow.now), c: own(FRAME, this.grow.now), q: Object.assign(own(CLEAR, this.grow.plan), { transparent: true, depthWrite: false }) };
    this.depth = { before: depth(this.grow.before), now: depth(this.grow.now) }; en.scene.add(this.group); en.onFrame.push((dt) => this.update(dt));
  }
  /** Learn whether this city has any. */
  async load() { try { const r = await fetch('/city/change/meta.json', { cache: 'no-cache' }); if (r.ok) this.meta = (await r.json()) as Meta; } catch { /* a city without it */ } return !!this.meta; }

  get loading() { return this.queue.length + this.busy; }
  show(s: Stop) {
    if (!this.meta) return; this.stop = s; this.en.city.hidden = s === 'before' ? this.meta.areas.map((a) => a.box) : [];
    this.meta.areas.slice(0, 4).forEach((a, i) => U.uWasBox.value[i].set(...a.box)); for (const f of this.onStop) f();
  }
  private async next(): Promise<void> {
    const t = this.queue.shift(); if (!t) return; this.busy++;
    for (let n = 0; n < 3; n++) try { await this.tile(t[0], t[1]); break; } catch { await new Promise((ok) => setTimeout(ok, 1000 * 2 ** n)); }
    this.busy--; return this.next();
  }
  private async tile(tx: number, ty: number) {
    const { head, s } = await this.en.city.decode(`/city/change/${tx}_${ty}.bin?v=${this.meta!.v}`), y0 = (head.y0 as number) ?? 0, cx = tx * 1000 + 500, cz = -(ty * 1000 + 500), parts: Part[] = [];
    for (const k of ['', 'n', 'c', 'q']) {
      if (!s[k + 'p']) continue; const at = k === 'q' ? 'plan' : k ? 'now' : 'before', m = new THREE.Mesh(geom(s[k + 'p'], s[k + 'a'], s[k + 'i'], 1100), this.mats[k]);
      m.position.set(cx, y0, cz); m.scale.setScalar(SC); m.renderOrder = k === 'q' ? 11 : 7; m.matrixAutoUpdate = false; m.updateMatrix(); m.updateMatrixWorld(true); m.frustumCulled = false; m.visible = false; if (at !== 'plan') m.userData.depth = this.depth[at];
      this.group.add(m); parts.push({ m, at }); if (k !== 'q') this.en.casters.push(m); // what is not there casts no shadow
    }
    this.tiles.set(`${tx}_${ty}`, { c: new THREE.Vector3(cx, this.en.city.height(cx, cz), cz), parts, was: head.was, now: head.now, cards: head.cards });
  }
  private update(dt: number) {
    if (!this.meta) return; const k = matchMedia('(prefers-reduced-motion:reduce)').matches ? 1 : 1 - Math.exp(-dt * 5), all = this.detail || this.stop !== 'now', cam = this.en.rig.cam.position, today = U.uYear.value === 9999; let moved = false; // none of it stood in the earlier years a city may show
    const ease = (g: { value: number }, on: boolean) => { const to = on ? 1 : 0; if (g.value === to) return; g.value += (to - g.value) * k; if (Math.abs(to - g.value) < 0.004) g.value = to; moved = true; };
    ease(this.grow.before, this.stop === 'before'); ease(this.grow.now, this.stop === 'now' && today); ease(this.grow.plan, this.stop === 'now' && today && this.detail); ease(U.uWas, this.stop === 'before'); if (moved) this.en.sDirty = true;
    // homes are drawn as far off as their neighbours' are, and give way to the skyline with them; with the panel open, what is new is meant to be seen from afar
    const want: [number, number, number][] = []; for (const [x, y] of this.meta.tiles) {
      const key = `${x}_${y}`, t = this.tiles.get(key), cx = x * 1000 + 500, cz = -(y * 1000 + 500), d = Math.hypot(cam.x - cx, cam.y - (t?.c.y ?? this.en.city.height(cx, cz)), cam.z - cz), near = d - 500 < this.en.city.homes;
      if (!t) { if (!this.asked.has(key) && (near || all)) { this.asked.add(key); want.push([d, x, y]); } continue; }
      this.sph.set(t.c, 1000); const on = d < 60000 && this.en.frustum.intersectsSphere(this.sph);
      for (const p of t.parts) { const v = on && (near || (this.detail && p.at !== 'before')) && this.grow[p.at].value > 0; if (v !== p.m.visible) { p.m.visible = v; this.en.sDirty = true; } }
    }
    if (want.length) { this.queue.push(...want.sort((a, b) => a[0] - b[0]).map(([, x, y]) => [x, y] as [number, number])); for (let i = this.busy; i < 5; i++) void this.next(); }
  }
  /** The building of the chosen stop that a ray meets first. Its box is only the first test: the box of a house that stands at an angle covers part of its neighbors, and theirs is another story. */
  pick(ray: THREE.Ray): { b: Box; card: ChangeCard; dist: number } | null {
    if (this.stop === 'after') return null; let best: { b: Box; card: ChangeCard; dist: number } | null = null; const o = ray.origin, d = ray.direction;
    for (const t of this.tiles.values()) for (const b of this.stop === 'before' ? t.was : t.now) {
      if (b[6] === 1 && !this.detail) continue;
      let lo = 0, hi = best?.dist ?? Infinity; for (const [a0, a1, oo, dd] of [[b[0], b[2], o.x, d.x], [b[4], b[5], o.y, d.y], [b[1], b[3], o.z, d.z]]) { const p = (a0 - oo) / dd, q = (a1 - oo) / dd; lo = Math.max(lo, Math.min(p, q)); hi = Math.min(hi, Math.max(p, q)); }
      if (lo <= hi) lo = meets(b, o.x, o.z, d.x, d.z, lo, hi); else continue;
      if (lo <= hi && (!best || lo < best.dist)) best = { b, card: t.cards[b[7]], dist: lo };
    }
    return best;
  }
  /** How far off a ray that meets the box of a building of the city meets the building itself, or Infinity if it goes past. Of a lost one the outline
   *  is known: the ground beside it may be a neighbor's, whose house still stands. Of any other, only that it does not stand where a lost one did. */
  real = (box: [number, number, number, number], ray: THREE.Ray, lo: number, hi: number): number => {
    const x = (box[0] + box[2]) / 2, z = (box[1] + box[3]) / 2, tx = Math.floor(x / 1000), ty = Math.floor(-z / 1000);
    const near: Box[] = [];
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const b of this.tiles.get(`${tx + i}_${ty + j}`)?.was ?? []) {
      if (!b[8] || b[2] < box[0] || b[0] > box[2] || b[3] < box[1] || b[1] > box[3]) continue;
      if (Math.abs((b[0] + b[2]) / 2 - x) < 0.4 && Math.abs((b[1] + b[3]) / 2 - z) < 0.4 && Math.abs(b[2] - b[0] - box[2] + box[0]) < 0.8) return meets(b, ray.origin.x, ray.origin.z, ray.direction.x, ray.direction.z, lo, hi);
      near.push(b);
    }
    return near.length > 0 && [0, 0.25, 0.5, 0.75, 1].every((k) => { const t = lo + (hi - lo) * k, px = ray.origin.x + ray.direction.x * t, pz = ray.origin.z + ray.direction.z * t; return near.some((b) => holds(b, px, pz)); }) ? Infinity : lo;
  };
  /** What is known of the lot of a lost building, by a point in its outline. A building on a seam is kept in one square only, so the squares around are asked too. */
  lot(x: number, z: number): ChangeCard | null {
    const tx = Math.floor(x / 1000), ty = Math.floor(-z / 1000); let card: ChangeCard | null = null, d = Infinity;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const t = this.tiles.get(`${tx + i}_${ty + j}`); if (!t) continue;
      for (const b of t.was) { if (x < b[0] || x > b[2] || z < b[1] || z > b[3]) continue; const e = Math.hypot(x - (b[0] + b[2]) / 2, z - (b[1] + b[3]) / 2); if (e < d) { d = e; card = t.cards[b[7]]; } }
    }
    return card;
  }
  /** Whether a place lies in one of the areas, where a building may be one that was lost. */
  covers = (x: number, z: number) => this.meta?.areas.some((a) => x > a.box[0] && x < a.box[2] && z > a.box[1] && z < a.box[3]) ?? false;
  /** The area whose ground is in the middle of the view, seen from near enough to tell a house. */
  here(): ChangeArea | null { const p = this.en.rig.goal; return p.dist > 14000 ? null : this.meta?.areas.find((a) => p.x > a.box[0] && p.x < a.box[2] && p.z > a.box[1] && p.z < a.box[3]) ?? null; }
}
