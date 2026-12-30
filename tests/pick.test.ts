import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';

// Clicking on vehicles: a container ship 300 m long, lying east to west, seen from the south.
const W = 1440, H = 860;
async function port(building: { box: number[]; point: THREE.Vector3 } | null = null, dist = 700) {
  const { Fleet } = await import('../web/src/live/fleet.ts'), cam = new THREE.PerspectiveCamera(35, W / H, 1, 50000); cam.position.set(0, dist * 0.5, dist); cam.lookAt(0, 0, 0); cam.updateMatrixWorld();
  const mpp = (2 * dist * 1.118 * Math.tan((35 * Math.PI) / 360)) / H, frustum = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
  const f = new Fleet({ scene: new THREE.Scene(), casters: [], mpp, frustum, city: { height: () => 0, meta: {}, pick: () => building } } as any);
  const ship = (id: string, x: number, z: number, length: number) => ({ id, kind: 'vessel', source: 'ais', basis: 'observed', label: id, x, z, lat: 0, lon: 0, heading: 90, speed: 0, t: Date.now(), expires: Date.now() + 1e6, props: { class: 'container', length } });
  const put = (id: string, x: number, z: number, length: number) => { f.set(ship(id, 0, 0, length) as any); const t = f.tracks.get(id)!; Object.assign(t, { x, z, x0: x, z0: z, x1: x, z1: z, hd: 90, vx: 0, vz: 0, fade: 1 }); };
  const at = (x: number, y: number, z: number) => { const v = new THREE.Vector3(x, y, z).project(cam); return f.pick(((v.x + 1) / 2) * W, ((1 - v.y) / 2) * H, cam, W, H)?.e.id ?? null; };
  return { f, put, at, draw: () => f.update(performance.now(), 0, 0) };
}
describe('a click on a ship', () => {
  beforeEach(() => vi.resetModules());
  it('finds it anywhere from bow to stern, and not in the water beside it', async () => {
    const p = await port(); p.put('Ever Mode', 0, 0, 300); p.draw(); for (const x of [-140, -90, -40, 0, 40, 90, 140]) expect(p.at(x, 8, 0), `${x} m from the middle`).toBe('Ever Mode');
    expect(p.at(-100, 0, 90)).toBeNull(); expect(p.at(100, 0, 90)).toBeNull(); expect(p.at(190, 0, 0)).toBeNull();
  });
  it('finds the one in front, and follows them when they have moved', async () => {
    const p = await port(); p.put('behind', 0, -60, 300); p.put('in front', 0, 0, 300); p.draw(); expect(p.at(100, 8, 0)).toBe('in front'); p.f.drop('in front'); p.draw(); expect(p.at(100, 8, -60)).toBe('behind'); expect(p.at(100, 0, 45)).toBeNull();
  });
  it('still finds a small boat near its middle', async () => { const p = await port(); p.put('skiff', 0, 0, 10); p.draw(); expect(p.at(8, 0, 0)).toBe('skiff'); expect(p.at(60, 0, 0)).toBeNull(); });
  it('leaves the click to a building that stands before it, but not to a terminal it lies along', async () => {
    const near = new THREE.Vector3(100, 40, 60), tower = await port({ box: [90, 40, 112, 60], point: near }); tower.put('Ever Mode', 0, 0, 300); tower.draw(); expect(tower.at(100, 8, 0)).toBeNull();
    const pier = await port({ box: [-150, 60, 155, -167], point: near }); pier.put('Emerald Princess', 0, 0, 300); pier.draw(); expect(pier.at(100, 8, 0)).toBe('Emerald Princess');
    const far = await port({ box: [90, -80, 112, -60], point: new THREE.Vector3(100, 10, -60) }); far.put('Ever Mode', 0, 0, 300); far.draw(); expect(far.at(100, 8, 0)).toBe('Ever Mode');
  });
});
