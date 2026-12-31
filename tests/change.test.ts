import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { U } from '../web/src/engine/env.ts';

// A place before something happened to it, after, and as it is being rebuilt: one stop is shown at a time.
const META = { v: 'v1', name: 'The fires', records: [{ name: 'County', of: '2026-12-29' }], credit: 'Map', tiles: [[0, 0], [50, 0]], areas: [{ id: 'a', name: 'Hillside', view: { x: 500, z: -500, dist: 900, az: 0, tilt: 45 }, box: [0, -1000, 1000, 0], silent: [], lots: { all: 2, done: 1, rising: 0, permit: 1, plans: 0, none: 0, unknown: 0 }, homes: { done: 1, rising: 0, permit: 0 }, other: 1 }] };
const TILE = { was: [[400, -600, 420, -580, 0, 5, 0, 0]], now: [[400, -600, 420, -580, 0, 8, 3, 1], [600, -600, 620, -580, 0, 5, 1, 2]], cards: [{ k: 'House', y: 1925, s: 1 }, { k: 'House', f: 2 }, { k: 'Garage' }] };
const down = (x: number, z: number) => new THREE.Ray(new THREE.Vector3(x, 100, z), new THREE.Vector3(0, -1, 0));
async function make(has = true, homes = 6400) {
  const asked: string[] = []; vi.stubGlobal('fetch', async () => (has ? { ok: true, json: async () => META } : { ok: false })); vi.stubGlobal('matchMedia', () => ({ matches: true }));
  const city = { hidden: [] as number[][], homes, height: () => 0, decode: async (u: string) => { asked.push(u); return { head: TILE, s: {} }; } };
  const en = { scene: new THREE.Scene(), onFrame: [] as ((dt: number) => void)[], casters: [], city, sDirty: false, frustum: new THREE.Frustum(), rig: { focus: new THREE.Vector3(), cam: { position: new THREE.Vector3() }, goal: { x: 500, z: -500, dist: 900 } } };
  const { Change } = await import('../web/src/live/change.ts'), c = new Change(en as any); const any = await c.load(), frame = () => en.onFrame.forEach((f) => f(0.016)); return { c, en, city, asked, any, frame, settle: async () => { frame(); await vi.waitFor(() => expect(c.loading).toBe(0)); } };
}

describe('before, after and now', () => {
  afterEach(() => { vi.unstubAllGlobals(); U.uWas.value = 0; });

  it('shows how things are now, fetching only what is near, and the rest once the panel is open', async () => {
    const { c, asked, settle, frame } = await make(); expect(c.stop).toBe('now'); await settle(); frame(); expect(asked).toEqual(['/city/change/0_0.bin?v=v1']);
    c.detail = true; await settle(); c.show('before'); await settle(); expect(asked).toEqual(['/city/change/0_0.bin?v=v1', '/city/change/50_0.bin?v=v1']);
    const far = await make(true, 100); await far.settle(); expect(far.asked).toEqual([]);
  });

  it('picks only what is drawn: a home with just a permit is there while the panel is open', async () => {
    const { c, settle } = await make(); await settle();
    expect(c.pick(down(410, -590))?.card.f).toBe(2); expect(c.pick(down(610, -590))).toBeNull(); c.detail = true; expect(c.pick(down(610, -590))?.b[6]).toBe(1);
    c.show('before'); expect(c.pick(down(410, -590))?.card.y).toBe(1925); expect(c.pick(down(610, -590))).toBeNull();
    c.show('after'); expect(c.pick(down(410, -590))).toBeNull(); expect(c.lot(410, -590)?.s).toBe(1); expect(c.lot(10, -10)).toBeNull();
  });

  it('leaves the new homes out of an earlier year, and brings them back', async () => {
    const { c, frame } = await make(); const now = (c as any).grow.now as { value: number }; U.uYear.value = 1950; for (let i = 0; i < 200; i++) frame(); expect(now.value).toBe(0);
    U.uYear.value = 9999; for (let i = 0; i < 200; i++) frame(); expect(now.value).toBe(1);
  });

  it('hides the outlines and repaints the ground for "before" alone, and puts both back', async () => {
    const { c, city, frame } = await make(); c.show('before'); frame(); expect(city.hidden).toEqual([META.areas[0].box]); expect(U.uWas.value).toBe(1);
    c.show('now'); frame(); expect(city.hidden).toEqual([]); expect(U.uWas.value).toBe(0);
  });

  it('knows whether the place is in view', async () => {
    const { c, en } = await make(); expect(c.here()?.name).toBe('Hillside'); en.rig.goal.x = 5000; expect(c.here()).toBeNull(); en.rig.goal = { x: 500, z: -500, dist: 50000 }; expect(c.here()).toBeNull();
  });

  it('picks a building by its outline, not by the box around it', async () => {
    const { holds, meets } = await import('../web/src/live/change.ts');
    // a house turned by 45 degrees, 20 m from corner to corner: the corners of its box belong to the neighbors
    const b = [100, 200, 120, 220, 0, 8, 2, 0, [100, 0, 200, 100, 100, 200, 0, 100]] as Parameters<typeof holds>[0];
    expect(holds(b, 110, 210)).toBe(true); expect(holds(b, 102, 202)).toBe(false); expect(holds(b, 118, 203)).toBe(false);
    expect(meets(b, 110, 210, 0, 0, 5, 9)).toBe(5); expect(meets(b, 102, 202, 0, 0, 5, 9)).toBe(Infinity);
    expect(meets(b, 90, 210, 1, 0, 10, 30)).toBeCloseTo(10); expect(meets(b, 90, 205, 1, 0, 10, 30)).toBeCloseTo(15);   // from the side
    expect(meets(b, 90, 201, 1, 1, 10, 12)).toBe(Infinity);
  });

  it('knows a lost building by its outline, so that the house beside it is not taken for it', async () => {
    const turned = [400, -600, 420, -580, 0, 5, 0, 0, [100, 0, 200, 100, 100, 200, 0, 100]], keep = TILE.was; (TILE as any).was = [turned];
    const { c, settle } = await make(); await settle(); TILE.was = keep;
    const lost: [number, number, number, number] = [400, -600, 420, -580], beside: [number, number, number, number] = [385, -615, 412, -590];
    expect(c.real(lost, down(410, -590), 95, 100)).toBe(95); expect(c.real(lost, down(402, -598), 95, 100)).toBe(Infinity);
    // a neighbor's box that reaches over the outline does not stand there; where it does not reach over it, nothing is said
    expect(c.real(beside, down(410, -593), 90, 100)).toBe(Infinity); expect(c.real(beside, down(390, -610), 90, 100)).toBe(90);
    expect(c.real([700, -600, 720, -580], down(710, -590), 90, 100)).toBe(90);
  });

  it('says of a lot only what its permits say', async () => {
    const { lotSays } = await import('../web/src/live/change.ts');
    expect(lotSays({ s: 3 })).toBe('Finished on this lot'); expect(lotSays({ s: 0 })).toBe('No application for a new building found'); expect(lotSays({ s: 9, c: 'Malibu' })).toBe('No official list of rebuilding permits found for Malibu');
    // a list that does not tell whether work has begun is not made to say that it has not
    expect(lotSays({ s: 1 })).toBe('Permit issued'); expect(lotSays({ s: 1, c: 'Pasadena' })).toBe('Permit issued. Pasadena’s list does not say whether work has begun');
    // homes on the same land: a permit there may be for any of the buildings
    expect(lotSays({ s: 8, u: 2 })).toBe('Several homes share this land. A building on it is under construction, but it may not be this one'); expect(lotSays({ s: 8 })).toBe('Several homes share this land. No application for a new building found there');
    // a finished second home does not finish the house
    expect(lotSays({ s: 3, o: 3 })).toBe('A second home or small building is finished'); expect(lotSays({ s: 3, o: 3, m: 2 })).toBe('Under construction on this lot. A second home or small building is finished');
    expect(lotSays(null)).toBeNull(); expect(lotSays({ k: 'House' })).toBeNull();
  });

  it('does nothing in a city that has none', async () => { const { c, any, asked, frame } = await make(false); expect(any).toBe(false); frame(); c.show('before'); expect(c.stop).toBe('now'); expect(asked).toEqual([]); });
});
