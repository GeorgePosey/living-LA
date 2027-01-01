import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';

// The camera over steep country, worked by a mouse that is not there.
const W = 1440, H = 860;
/** hills like those behind Malibu: 150 m from canyon floor to ridge, as steep as 38 degrees */
const hills = (x: number, z: number) => 90 + 75 * Math.sin(x / 95) * Math.cos(z / 110);
async function rig(h: (x: number, z: number) => number, pose: object) {
  const on: Record<string, (e: any) => void> = {}; vi.stubGlobal('addEventListener', () => {});
  const el: any = { addEventListener: (n: string, f: any) => { on[n] = f; }, setPointerCapture() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: W, height: H }) };
  const [{ CameraRig }, { castGround }] = await Promise.all([import('../web/src/engine/camera.ts'), import('../web/src/engine/cast.ts')]);
  const r = new CameraRig(el, (ray: THREE.Ray, o?: THREE.Vector3) => castGround(ray, h, o), h); r.resize(W, H); r.snap(pose); for (let i = 0; i < 240; i++) r.update(1 / 60);
  const mouse = (n: string, x: number, y: number, button = 0) => on['pointer' + n]({ pointerId: 1, clientX: x, clientY: y, button }), wheel = (x: number, y: number, deltaY: number) => on.wheel({ clientX: x, clientY: y, deltaY, preventDefault() {} });
  const at = (p: THREE.Vector3) => { const v = p.clone().project(r.cam); return [((v.x + 1) / 2) * W, ((1 - v.y) / 2) * H]; };
  return { r, mouse, wheel, at, under: (x: number, y: number) => castGround(r.ray(x, y), h)! };
}
const from = (tilt: number, az = 20) => ({ x: 300, z: -200, dist: 700, az, tilt });

describe('dragging the map', () => {
  beforeEach(() => vi.resetModules()); afterEach(() => vi.unstubAllGlobals());
  for (const tilt of [20, 32, 42, 60]) for (const [dx, dy] of [[0, 3], [0, -3], [4, 0], [-3, 2]])
    it(`keeps the ground under the cursor, looking down at ${tilt} degrees, dragging ${dx},${dy}`, async () => {
      const { r, mouse, at, under } = await rig(hills, from(tilt)); let x = 720, y = 430; mouse('down', x, y); const held = under(x, y), step: number[] = []; let last = r.cam.position.clone(), off = 0;
      for (let i = 0; i < 110; i++) { x += dx; y += dy; mouse('move', x, y); r.update(1 / 60); step.push(r.cam.position.distanceTo(last)); last = r.cam.position.clone(); const [px, py] = at(held); off = Math.max(off, Math.hypot(px - x, py - y)); }
      const top = Math.max(...step), mid = [...step].sort((a, b) => a - b)[55]; expect(off, 'pixels between the cursor and what it holds').toBeLessThan(60); expect(top, `metres in one frame, usually ${mid.toFixed(1)}`).toBeLessThan(6 * mid + 1);
    });
  it('stands still while the button is held and the mouse is not moved', async () => {
    const { r, mouse } = await rig(hills, from(25)); mouse('down', 720, 430); for (let i = 1; i <= 40; i++) { mouse('move', 720, 430 + i * 5); r.update(1 / 60); }
    for (let i = 0; i < 30; i++) r.update(1 / 60); const a = r.cam.position.clone(); for (let i = 0; i < 60; i++) { mouse('move', 720 + (i % 2), 630); r.update(1 / 60); } expect(r.cam.position.distanceTo(a)).toBeLessThan(4);
  });
  it('does not jump when let go, and ends with its middle on the ground', async () => {
    const { r, mouse } = await rig(hills, from(30)); mouse('down', 720, 430); for (let i = 1; i <= 60; i++) { mouse('move', 720 - i * 4, 430 + i * 2); r.update(1 / 60); }
    for (let i = 0; i < 20; i++) r.update(1 / 60); let last = r.cam.position.clone(), top = 0; mouse('up', 480, 550); for (let i = 0; i < 240; i++) { r.update(1 / 60); top = Math.max(top, r.cam.position.distanceTo(last)); last = r.cam.position.clone(); }
    expect(top).toBeLessThan(6); expect(Math.abs(r.focus.y - hills(r.focus.x, r.focus.z))).toBeLessThan(3);
  });
  it('takes a zoom or a turn straight after a drag without a jump', async () => {
    for (const then of ['wheel', 'turn', 'press']) {
      const { r, mouse, wheel } = await rig(hills, from(28)); mouse('down', 720, 430); for (let i = 1; i <= 40; i++) { mouse('move', 720 + i * 3, 430 - i * 6); r.update(1 / 60); } mouse('up', 840, 190); let last = r.cam.position.clone(), top = 0;
      if (then !== 'wheel') mouse('down', 720, 430, then === 'turn' ? 2 : 0);
      for (let i = 1; i <= 120; i++) { if (then === 'wheel' && i < 12) wheel(720, 430, -40); if (then === 'turn' && i < 40) mouse('move', 720 + i, 430, 2); r.update(1 / 60); top = Math.max(top, r.cam.position.distanceTo(last)); last = r.cam.position.clone(); } expect(top, then).toBeLessThan(22);
    }
  });
  it('leaves the camera alone when the map is only clicked', async () => { const { r, mouse } = await rig(hills, from(35)), a = r.cam.position.clone(); mouse('down', 500, 300); r.update(1 / 60); mouse('up', 501, 300); for (let i = 0; i < 30; i++) r.update(1 / 60); expect(r.cam.position.distanceTo(a)).toBeLessThan(0.01); });
  it('stays above the hills it is dragged over', async () => {
    const h = (x: number, z: number) => Math.max(0, 500 * Math.exp(-((x - 300) ** 2 + (z + 1500) ** 2) / 4e5)), { r, mouse } = await rig(h, { x: 300, z: 600, dist: 500, az: 0, tilt: 25 }); let low = 1e9;
    for (let k = 0; k < 12; k++) { mouse('down', 720, 200); for (let i = 1; i <= 50; i++) { mouse('move', 720, 200 + i * 10); r.update(1 / 60); const c = r.cam.position; low = Math.min(low, c.y - h(c.x, c.z)); } mouse('up', 720, 700); for (let i = 0; i < 10; i++) r.update(1 / 60); }
    expect(low).toBeGreaterThan(20);
  });
});
describe('the ground under the cursor', () => {
  it('is where the line of sight first meets it', async () => {
    const { castGround } = await import('../web/src/engine/cast.ts');
    for (const down of [8, 15, 25, 40, 70]) for (let k = 0; k < 40; k++) {
      const a = (down * Math.PI) / 180, ray = new THREE.Ray(new THREE.Vector3(k * 37, 420, 900), new THREE.Vector3(0.1, -Math.sin(a), -Math.cos(a)).normalize()), p = castGround(ray, hills); if (!p) throw new Error('missed');
      let t = 0; while (ray.at(t, new THREE.Vector3()).y > hills(ray.at(t, new THREE.Vector3()).x, ray.at(t, new THREE.Vector3()).z)) t += 0.5;
      expect(Math.abs(p.distanceTo(ray.origin) - t), `looking down ${down}`).toBeLessThan(6);
    }
  });
  it('is nowhere when looking at the sky', async () => { const { castGround } = await import('../web/src/engine/cast.ts'); expect(castGround(new THREE.Ray(new THREE.Vector3(0, 500, 0), new THREE.Vector3(0, 0.2, -1).normalize()), hills)).toBeNull(); });
});

describe('looking at several places at once', () => {
  beforeEach(() => vi.resetModules()); afterEach(() => vi.unstubAllGlobals());
  const flat = () => 0, room = [60, 100, 1040, 790];
  const seen = (r: any, at: any, P: [number, number][]) => P.map(([x, z]) => at(new THREE.Vector3(x, 0, z)) as [number, number]);
  it('puts them all in the free part of the window, and no nearer than told', async () => {
    const { r, at } = await rig(flat, from(40)); for (const [P, least] of [[[[4000, 2000], [-9000, 6000], [12000, -7000]], 20000], [[[1000, 1000], [1500, 1200]], 30000]] as [[number, number][], number][]) {
      const g = r.frame(P, room, W, H, least); expect(g.dist).toBeGreaterThanOrEqual(least); r.snap(g); for (let i = 0; i < 240; i++) r.update(1 / 60);
      for (const [x, y] of seen(r, at, P)) { expect(x).toBeGreaterThan(room[0] - 12); expect(x).toBeLessThan(room[2] + 12); expect(y).toBeGreaterThan(room[1] - 12); expect(y).toBeLessThan(room[3] + 12); }
    }
  });
  it('keeps the first of them in view when they lie too far apart', async () => {
    const { r, at } = await rig(flat, from(40)), P: [number, number][] = [[20000, 15000], [-300000, -200000], [300000, 1000]]; r.snap(r.frame(P, room, W, H, 20000)); for (let i = 0; i < 240; i++) r.update(1 / 60);
    const [[x, y]] = seen(r, at, P); expect(x).toBeGreaterThan(room[0] - 20); expect(x).toBeLessThan(room[2] + 20); expect(y).toBeGreaterThan(room[1] - 20); expect(y).toBeLessThan(room[3] + 20);
  });
});

describe('a panel over the map', () => {
  beforeEach(() => vi.resetModules()); afterEach(() => vi.unstubAllGlobals());
  const flat = () => 0, corners = async () => { const [{ BOUNDS: b }, { toX, toZ }] = await Promise.all([import('../shared/model.ts'), import('../shared/geo.ts')]); return { e: toX(b.east), w: toX(b.west), s: toZ(b.south), n: toZ(b.north) }; };
  /** Pull the map over until it goes no farther. */
  const drag = (r: any, mouse: any, dx: number, dy: number) => { for (let k = 0; k < 14; k++) { mouse('down', 500, 400); for (let i = 1; i <= 10; i++) { mouse('move', 500 + dx * i, 400 + dy * i); r.update(1 / 60); } mouse('up', 500 + dx * 10, 400 + dy * 10); for (let i = 0; i < 90; i++) r.update(1 / 60); } };
  for (const az of [0, 90, 215]) it(`hides nothing that cannot be brought out from under it, looking toward ${az}`, async () => {
    const { r, mouse, at } = await rig(flat, { x: 0, z: 0, dist: 100000, az, tilt: 58 }), b = await corners(), a = (az * Math.PI) / 180, mid = [(b.w + b.e) / 2, (b.n + b.s) / 2], X = (b.e - b.w) / 2, Z = (b.s - b.n) / 2, right = [Math.cos(a), Math.sin(a)], t = Math.min(X / Math.max(1e-9, Math.abs(right[0])), Z / Math.max(1e-9, Math.abs(right[1])));
    r.cover.right = 334; r.goal.dist = r.far(); for (let i = 0; i < 240; i++) r.update(1 / 60); drag(r, mouse, -30, 0); expect(at(new THREE.Vector3(mid[0] + right[0] * t, 0, mid[1] + right[1] * t))[0]).toBeLessThan(W - 334);
  });
  it('covers the lower half of a phone without hiding the south', async () => {
    const { r, mouse, at } = await rig(flat, { x: 0, z: 0, dist: 100000, az: 0, tilt: 58 }), b = await corners(); r.cover.bottom = H / 2; r.goal.dist = r.far(); for (let i = 0; i < 240; i++) r.update(1 / 60); drag(r, mouse, 0, -30); expect(at(new THREE.Vector3((b.w + b.e) / 2, 0, b.s))[1]).toBeLessThan(H / 2);
  });
  // Only on a map wider than the camera's usual reach does its limit depend on the panel. On a smaller one there is always room past the edge, and nothing has to move.
  it('goes back to the whole map when it closes, and puts a place in the middle of the free part', async () => {
    const { FARTHEST } = await import('../web/src/engine/camera.ts'), { r, mouse, at } = await rig(flat, { x: 0, z: 0, dist: 100000, az: 0, tilt: 58 }); r.goal.dist = r.far(); for (let i = 0; i < 240; i++) r.update(1 / 60); drag(r, mouse, -30, 0); const most = r.pose.x; r.cover.right = 334; drag(r, mouse, -30, 0); expect(r.pose.x - most).toBeGreaterThan(FARTHEST > 130000 ? 10000 : -1); r.cover.right = 0; for (let i = 0; i < 300; i++) r.update(1 / 60); expect(Math.abs(r.pose.x - most)).toBeLessThan(100);
    r.cover.right = 334; r.snap(r.beside({ x: 9000, z: -4000, dist: 9000, az: 40, tilt: 50 })); for (let i = 0; i < 60; i++) r.update(1 / 60); const [x, y] = at(new THREE.Vector3(9000, 0, -4000)); expect(x).toBeCloseTo((W - 334) / 2, 0); expect(Math.abs(y - H / 2)).toBeLessThan(40);
  });
});
