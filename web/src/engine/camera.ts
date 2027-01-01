import * as THREE from 'three';
import { BOUNDS } from '../../../shared/model.ts';
import { toX, toZ } from '../../../shared/geo.ts';

export interface Pose { x: number; z: number; dist: number; az: number; tilt: number }
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
/** How far the camera's focus may travel: the city's own edges plus a margin, and never less than the engine's first city had. */
const EDGE = { w: Math.min(-26000, toX(BOUNDS.west) - 3000), e: Math.max(29000, toX(BOUNDS.east) + 3000), n: Math.min(-27000, toZ(BOUNDS.north) - 3000), s: Math.max(25000, toZ(BOUNDS.south) + 3000) };
/** How far off the camera may go: enough to take in the whole map, and never less than the engine's first city had. */
export const FARTHEST = Math.max(130000, 2.7 * Math.max(toZ(BOUNDS.south) - toZ(BOUNDS.north), (toX(BOUNDS.east) - toX(BOUNDS.west)) / 1.6));
/** A map larger than the engine's first city is a shape with nothing around it. From afar the view closes in on the map as a whole: no farther off than it takes to see all of it, and turned toward its middle. */
const WHOLE = FARTHEST > 130000 ? { x: (toX(BOUNDS.west) + toX(BOUNDS.east)) / 2, z: (toZ(BOUNDS.north) + toZ(BOUNDS.south)) / 2, w: toX(BOUNDS.east) - toX(BOUNDS.west), h: toZ(BOUNDS.south) - toZ(BOUNDS.north) } : null;
/** Nearest the camera comes, in metres. */
const NEAREST = 220;
/** A line of sight closer to level than this (radians) reaches so far that a pixel is a street or a mile: from here up a dragged map keeps an even pace. */
const LOW = 0.105;
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

/** Long-lens orbit camera: the narrow field of view gives the miniature, near-isometric look. */
export class CameraRig {
  cam = new THREE.PerspectiveCamera(20, 1, 10, 200000);
  /** az: compass bearing the camera looks toward; tilt: degrees above the horizon */
  pose: Pose = { x: 900, z: -300, dist: 6400, az: 318, tilt: 42 };
  goal: Pose = { ...this.pose };
  focus = new THREE.Vector3(); private focusY = 10;
  follow: (() => THREE.Vector3 | null) | null = null;
  onUser: (() => void) | null = null; onFollowLost: (() => void) | null = null;
  private fly: { a: Pose; b: Pose; t: number; T: number; hop: number } | null = null;
  private ptr = new Map<number, { x: number; y: number }>(); private mode: 'pan' | 'rot' | null = null; private grab: THREE.Vector3 | null = null; private pinch = 0; private pinchAng = 0; private vel = { x: 0, z: 0 }; private moved = 0;
  private keys = new Set<string>(); drift = 0; private followBlend = 0;
  /** what an open panel covers at the right and at the bottom of the window, px: the map goes that much farther, so that nothing of it stays behind */ readonly cover = { right: 0, bottom: 0 }; /** look again at what they cover: one that just opened */ measure = () => {}; private size = { w: 1, h: 1 };
  /** a press has become a drag */ private dragging = false; /** the map is being dragged, or still glides from it: see rest() */ private held = false;
  constructor(private el: HTMLElement, private groundAt: (r: THREE.Ray, o?: THREE.Vector3) => THREE.Vector3 | null, private h: (x: number, z: number) => number) {
    el.addEventListener('pointerdown', (e) => {
      el.setPointerCapture(e.pointerId); this.ptr.set(e.pointerId, { x: e.clientX, y: e.clientY }); this.moved = 0; this.dragging = false; this.vel.x = this.vel.z = 0;
      if (this.ptr.size === 1) { this.mode = e.button === 2 || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.button === 1 ? 'rot' : 'pan'; } else { this.mode = null; const [a, b] = [...this.ptr.values()]; this.pinch = Math.hypot(a.x - b.x, a.y - b.y); this.pinchAng = Math.atan2(b.y - a.y, b.x - a.x); }
    });
    el.addEventListener('pointermove', (e) => {
      const p = this.ptr.get(e.pointerId); if (!p) return; const dx = e.clientX - p.x, dy = e.clientY - p.y; this.moved += Math.abs(dx) + Math.abs(dy);
      if (this.ptr.size === 2) {
        p.x = e.clientX; p.y = e.clientY; const [a, b] = [...this.ptr.values()], d = Math.hypot(a.x - b.x, a.y - b.y), ang = Math.atan2(b.y - a.y, b.x - a.x); this.user();
        if (this.pinch > 0) this.goal.dist = clamp(this.goal.dist * (this.pinch / Math.max(d, 1)), NEAREST, this.far()); let da = ang - this.pinchAng; if (da > Math.PI) da -= 2 * Math.PI; if (da < -Math.PI) da += 2 * Math.PI; this.goal.az -= (da * 180) / Math.PI; this.goal.tilt = clamp(this.goal.tilt + dy * 0.06, 12, 89); this.pinch = d; this.pinchAng = ang; return;
      }
      if (this.moved < 4) return; const ox = p.x, oy = p.y; p.x = e.clientX; p.y = e.clientY;
      if (this.mode === 'rot') { this.user(true); this.goal.az -= dx * 0.28; this.goal.tilt = clamp(this.goal.tilt + dy * 0.2, 12, 89); }
      else if (this.mode === 'pan') {
        this.user(); if (!this.dragging) { this.dragging = this.held = true; this.goal = { ...this.pose }; this.grab = this.rayGround(ox, oy); }
        const [mx, mz] = this.pull(ox, oy, p.x, p.y); this.goal.x += mx; this.goal.z += mz; this.pose.x += mx; this.pose.z += mz; this.vel.x = this.vel.x * 0.6 + mx * 0.4; this.vel.z = this.vel.z * 0.6 + mz * 0.4; this.place();
      }
    });
    const up = (e: PointerEvent) => { if (this.ptr.delete(e.pointerId) && this.mode === 'pan' && this.dragging) { this.goal.x += this.vel.x * 8; this.goal.z += this.vel.z * 8; } this.mode = null; this.dragging = false; if (this.ptr.size === 1) this.mode = 'pan'; };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('wheel', (e) => {
      e.preventDefault(); this.user(true); const k = Math.exp(clamp(e.deltaY * (e.deltaMode ? 18 : 1), -240, 240) * (e.ctrlKey ? 0.006 : 0.0016)), nd = clamp(this.goal.dist * k, NEAREST, this.far()), f = nd / this.goal.dist;
      if (!this.follow) { const g = this.rayGround(e.clientX, e.clientY); if (g && g.distanceTo(this.focus) < this.goal.dist * 1.5) { this.goal.x += (g.x - this.goal.x) * (1 - f); this.goal.z += (g.z - this.goal.z) * (1 - f); } } this.goal.dist = nd;
    }, { passive: false });
    addEventListener('keydown', (e) => { if ((e.target as HTMLElement).closest?.('input,textarea')) return; if (!e.metaKey && !e.ctrlKey) this.keys.add(e.key.toLowerCase()); }); addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase())); addEventListener('blur', () => this.keys.clear());
  }
  /** How far off the whole map just fills this window when looked at from this side, and how far short of its middle to look then: what is near takes up more of a slanted view. The outermost strip is mist, so a little of it may be cut. */
  private fit(p: Pose) {
    const W = WHOLE!, a = (p.az * Math.PI) / 180, e = (p.tilt * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), up = Math.sin(e), on = Math.cos(e), v = 1.04 * Math.tan((this.cam.fov * Math.PI) / 360), F = (W.w * Math.abs(s) + W.h * Math.abs(c)) / 2, near = up + v * on, away = Math.max(0.05, up - v * on);
    let dist = (2 * F) / (v * (1 / away + 1 / near)); const short = F - (v * dist) / near;
    for (const [x, y] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const X = (x * W.w) / 2, Y = (y * W.h) / 2; dist = Math.max(dist, Math.abs(X * c - Y * s) / (v * this.cam.aspect) - (X * s + Y * c + short) * on); }
    return { dist, x: W.x - s * short, z: W.z + c * short };
  }
  /**
   * How far off the camera may go, looking this way through this window: until the map fills it, which is nearer than where all of
   * it can be seen when the two are of different shapes. A square county in a wide window would otherwise stand between two broad
   * bands of nothing. A corner that points at the window's edge counts for half. What is cut off is a short pan away.
   */
  far(p: Pose = this.goal): number {
    if (!WHOLE) return FARTHEST; const a = (p.az * Math.PI) / 180, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a)), v = 2 * Math.tan((this.cam.fov * Math.PI) / 360), half = (big: number, small: number) => Math.max(big, small) + Math.min(big, small) / 2;
    const across = half(WHOLE.w * c, WHOLE.h * s) / (v * this.cam.aspect), deep = (half(WHOLE.h * c, WHOLE.w * s) * Math.sin((p.tilt * Math.PI) / 180)) / v;
    return Math.min(FARTHEST, this.fit(p).dist, Math.max(60000, 1.04 * (across > deep ? Math.min(across, 1.3 * deep) : Math.sqrt(across * deep))));
  }
  /** How much ground a panel hides, looking from here: across the view and along it, m. */
  private hidden(g: Pose): [number, number] { const m = 2 * g.dist * Math.tan((this.cam.fov * Math.PI) / 360); return [(this.cover.right / this.size.w) * m * this.cam.aspect, ((this.cover.bottom / this.size.h) * m) / Math.max(0.3, Math.sin((g.tilt * Math.PI) / 180))]; }
  /** The same view with what it looks at in the middle of the part that no panel covers. */
  beside(g: Pose): Pose { this.measure(); const [x, y] = this.hidden(g), a = (g.az * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a); return { ...g, x: g.x + (x * c - y * s) / 2, z: g.z + (x * s + y * c) / 2 }; }
  /** Keep a pose on the map: over its own edges a little from close by, and nearer to its middle the more of it is in view. */
  private fence(g: Pose) {
    if (!WHOLE) { g.x = clamp(g.x, EDGE.w, EDGE.e); g.z = clamp(g.z, EDGE.n, EDGE.s); return; }
    const f = this.fit(g); g.dist = Math.min(g.dist, this.far(g)); const k = 1 - Math.max(0, Math.min(1, (g.dist / f.dist - 0.3) / 0.7));
    const [x, y] = this.hidden(g), a = (g.az * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), { min, max } = Math; // what lies behind a panel can be brought out from under it
    g.x = clamp(g.x, f.x + (EDGE.w - f.x) * k + min(0, x * c) + min(0, -y * s), f.x + (EDGE.e - f.x) * k + max(0, x * c) + max(0, -y * s)); g.z = clamp(g.z, f.z + (EDGE.n - f.z) * k + min(0, x * s) + min(0, y * c), f.z + (EDGE.s - f.z) * k + max(0, x * s) + max(0, y * c));
  }
  /**
   * From where, looking north, these places lie within one part of the window (left, top, right, bottom, px): no nearer than told, and
   * no farther than the camera may go. The first counts most: if the edge of the map would keep it out of there, go nearer.
   */
  frame(P: [number, number][], [l, t, r, b]: number[], w: number, h: number, least: number, tilt = 58): Pose {
    const e = (tilt * Math.PI) / 180, v = Math.tan((this.cam.fov * Math.PI) / 360), most = Math.max(least, this.far({ x: 0, z: 0, dist: FARTHEST, az: 0, tilt })), L = (2 * l) / w - 1, R = (2 * r) / w - 1, B = 1 - (2 * b) / h, T = 1 - (2 * t) / h;
    // where a place is in the window, from -1 to 1: what is near takes up more of a slanted view
    const at = (g: Pose, [x, z]: [number, number]) => { const deep = Math.max(g.dist * 0.2, g.dist - (z - g.z) * Math.cos(e)) * v; return [(x - g.x) / (deep * (w / h)), (-(z - g.z) * Math.sin(e)) / deep]; }, move = (g: Pose, x: number, y: number) => { const m = g.dist * v; g.x += x * m * (w / h); g.z -= y * (m / Math.sin(e)); };
    const from = (dist: number, wider: boolean) => {
      const g = { x: P[0][0], z: P[0][1], dist, az: 0, tilt }; for (let k = 0; k < 24; k++) { const q = P.map((p) => at(g, p)), X = q.map((o) => o[0]), Y = q.map((o) => o[1]), x0 = Math.min(...X), x1 = Math.max(...X), y0 = Math.min(...Y), y1 = Math.max(...Y); move(g, (x0 + x1 - L - R) / 2, (y0 + y1 - B - T) / 2); if (wider) g.dist = clamp(g.dist * Math.max((x1 - x0) / (R - L), (y1 - y0) / (T - B)), least, most); }
      for (let k = 0; k < 4; k++) { const [x, y] = at(g, P[0]); move(g, x - clamp(x, L, R), y - clamp(y, B, T)); } if (WHOLE) this.fence(g); const [x, y] = at(g, P[0]), o = 0.01; return { g, seen: x > L - o && x < R + o && y > B - o && y < T + o };
    };
    const all = from(least, true); for (let d = all.g.dist, k = all; d >= Math.max(least, all.g.dist * 0.5); d *= 0.94, k = from(d, false)) if (k.seen) return k.g; return all.g;
  }
  get wasDrag() { return this.moved > 6; }
  private user(keepFollow = false) { this.fly = null; this.drift = 0; if (!keepFollow && this.follow) { this.follow = null; this.onFollowLost?.(); } this.onUser?.(); }
  ray(cx: number, cy: number) { const r = this.el.getBoundingClientRect(), v = new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1), rc = new THREE.Raycaster(); rc.setFromCamera(v, this.cam); return rc.ray; }
  private rayGround(cx: number, cy: number) { return this.groundAt(this.ray(cx, cy), new THREE.Vector3()); }
  /**
   * How far the camera must go for what was under one place on the screen to be under another. It is reckoned on the level of what the
   * hand took hold of, not on the ground under the cursor: on a hillside that ground is higher or lower than what was grabbed, and a
   * camera that moves to make up for it is then over other ground again, and so on without end.
   */
  private pull(x0: number, y0: number, x1: number, y1: number): [number, number] {
    const c = this.cam.position, g = this.grab ?? this.focus, H = Math.max(c.y - g.y, c.distanceTo(g) * LOW);
    const to = (x: number, y: number) => { const d = this.ray(x, y).direction, n = Math.hypot(d.x, d.z) || 1e-6, e = Math.atan2(-d.y, n), r = e > LOW ? H / Math.tan(e) : H / Math.tan(LOW) + (H / Math.sin(LOW) ** 2) * (LOW - e); return [(d.x / n) * r, (d.z / n) * r]; };
    const a = to(x0, y0), b = to(x1, y1); return [a[0] - b[0], a[1] - b[1]];
  }
  /**
   * While the map is dragged the camera keeps its height, whatever the ground below does, so that what the hand holds stays under it.
   * Only a hill in the way lifts it. The focus meanwhile slides along the line of sight to where that meets the ground, which moves
   * nothing on the screen, and when the drag is over the camera is already at rest.
   */
  private rest(dt: number) {
    this.place(); const p = this.pose, g = this.goal, c = this.cam.position, d = this.focus.clone().sub(c).normalize(); let up = 0;
    for (let s = 0; s < NEAREST; s += 44) up = Math.max(up, Math.max(0, this.h(c.x + d.x * s, c.z + d.z * s)) + 40 * (1 - s / NEAREST) - (c.y + d.y * s));
    if (up > 0) { up *= 1 - Math.exp(-dt * 12); this.focusY += up; c.y += up; }
    const hit = this.groundAt(new THREE.Ray(c, d), new THREE.Vector3()), off = hit ? Math.max(NEAREST * 0.9, hit.distanceTo(c)) - p.dist : 0, by = off * (1 - Math.exp(-dt * 5)), k = (p.dist + by) / p.dist;
    p.x += d.x * by; p.z += d.z * by; g.x += d.x * by; g.z += d.z * by; this.focusY += d.y * by; p.dist *= k; g.dist *= k;
    if (this.mode === 'pan') { const slow = Math.exp(-dt * 10); this.vel.x *= slow; this.vel.z *= slow; } // held still, then let go: it stays
    else if (Math.abs(off) < p.dist * 0.003 && Math.hypot(g.x - p.x, g.z - p.z) < p.dist * 0.002) { this.held = false; g.dist = Math.max(g.dist, NEAREST); }
  }
  flyTo(p: Partial<Pose>, T?: number) {
    const a = { ...this.pose }, b = { ...this.goal, ...p }; if (WHOLE) this.fence(b); b.az = a.az + ((((b.az - a.az) % 360) + 540) % 360) - 180; const d = Math.hypot(b.x - a.x, b.z - a.z), hop = Math.max(0, d * 1.1 - Math.max(a.dist, b.dist)) * 0.8;
    this.held = false; this.follow = null; this.fly = { a, b, t: 0, T: T ?? clamp(0.9 + Math.log10(1 + d / 400) * 0.9, 0.9, 4), hop }; this.goal = { ...b };
  }
  startFollow(fn: () => THREE.Vector3 | null) { this.follow = fn; this.fly = null; this.held = false; this.followBlend = 0; }
  snap(p: Partial<Pose>) { Object.assign(this.pose, p); Object.assign(this.goal, p); this.fly = null; this.held = false; }
  private place() {
    const p = this.pose, t = (p.tilt * Math.PI) / 180, a = (p.az * Math.PI) / 180; this.focus.set(p.x, this.focusY, p.z);
    this.cam.position.set(p.x - Math.sin(a) * Math.cos(t) * p.dist, this.focusY + Math.sin(t) * p.dist, p.z + Math.cos(a) * Math.cos(t) * p.dist); this.cam.up.set(0, 1, 0);
    this.cam.lookAt(this.focus); this.cam.near = Math.max(8, p.dist * 0.12); this.cam.far = Math.max(16000, p.dist * (p.tilt < 25 ? 9 : 5) + 12000); this.cam.updateProjectionMatrix(); this.cam.updateMatrixWorld(true);
  }
  update(dt: number) {
    const g = this.goal, p = this.pose;
    if (this.keys.size) {
      const K = (k: string) => this.keys.has(k), s = g.dist * 0.42 * dt, a = (g.az * Math.PI) / 180, fw = (K('arrowup') || K('w') ? 1 : 0) - (K('arrowdown') || K('s') ? 1 : 0), rt = (K('arrowright') || K('d') ? 1 : 0) - (K('arrowleft') || K('a') ? 1 : 0);
      if (fw || rt) { this.user(); this.held = false; g.x += (Math.sin(a) * fw + Math.cos(a) * rt) * s; g.z += (-Math.cos(a) * fw + Math.sin(a) * rt) * s; }
      const ro = (K('q') ? 1 : 0) - (K('e') ? 1 : 0); if (ro) { this.user(true); g.az += ro * 55 * dt; } const ti = (K('r') ? 1 : 0) - (K('f') ? 1 : 0); if (ti) { this.user(true); g.tilt = clamp(g.tilt + ti * 34 * dt, 12, 89); }
      const zo = (K('-') || K('_') ? 1 : 0) - (K('=') || K('+') ? 1 : 0); if (zo) { this.user(true); g.dist = clamp(g.dist * Math.exp(zo * dt * 1.4), NEAREST, this.far()); }
    }
    if (this.drift) g.az += this.drift * dt;
    if (this.fly) {
      const f = this.fly; f.t = Math.min(1, f.t + dt / f.T); const e = ease(f.t), L = (a: number, b: number) => a + (b - a) * e; p.x = L(f.a.x, f.b.x); p.z = L(f.a.z, f.b.z); p.az = L(f.a.az, f.b.az); p.tilt = L(f.a.tilt, f.b.tilt); p.dist = Math.exp(L(Math.log(f.a.dist), Math.log(f.b.dist))) + Math.sin(f.t * Math.PI) ** 2 * f.hop; if (f.t >= 1) this.fly = null; else { Object.assign(g, f.b); }
    } else {
      if (this.follow) { const v = this.follow(); if (!v) { this.follow = null; this.onFollowLost?.(); } else { g.x = v.x; g.z = v.z; this.followBlend = Math.min(1, this.followBlend + dt * 0.7); } }
      // a ship or a plane being followed may be far outside the city; the fence is for the visitor's own travel
      if (!this.follow) this.fence(g);
      const k = 1 - Math.exp(-dt * 9), kp = this.follow ? 1 - Math.exp(-dt * (2 + 10 * this.followBlend)) : this.dragging ? 1 : 1 - Math.exp(-dt * 6); p.x += (g.x - p.x) * kp; p.z += (g.z - p.z) * kp; p.dist *= Math.exp((Math.log(g.dist) - Math.log(p.dist)) * k); p.az += (g.az - p.az) * k; p.tilt += (g.tilt - p.tilt) * k;
    }
    if (this.held) this.rest(dt); else { const fy = this.follow?.()?.y ?? Math.max(0, this.h(p.x, p.z)); this.focusY += (fy - this.focusY) * (1 - Math.exp(-dt * 4)); } this.place();
  }
  resize(w: number, h: number) { this.size = { w, h }; this.cam.aspect = w / h; this.place(); }
}
