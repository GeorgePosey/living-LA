import { describe, expect, it } from 'vitest';
import { wallStart } from '../web/src/engine/codec.ts';

/** what the shader does with the last byte (buildings.ts): the point nearest to `v` that the byte can mean, in metres */
const start = (b: number, v: number, axis: 0 | 1) => { const o = (axis ? b >> 4 : b & 15) * 64, w = v - o; return v - (w - 1024 * Math.floor(w / 1024 + 0.5)); };
const box = (x: number, z: number, w: number, d: number, attr: number[]) => { const p: number[] = [], a: number[] = []; for (const [i, j] of [[0, 0], [1, 0], [1, 1], [0, 1]]) for (const y of [0, 9]) { p.push((x + i * w) * 16, y * 16, (z + j * d) * 16, y * 8); a.push(...attr); } return { p, a }; };
describe('the point a building counts its windows from', () => {
  const at = [[-480, 495, 12, 9], [470, -500, 30, 40], [0, 0, 8, 8], [900, -1900, 220, 90], [-31, 33, 5, 5]], all = at.map(([x, z, w, d], i) => box(x, z, w, d, [i, 40 + i, 9, i === 2 ? 12 : i]));
  const p = Int16Array.from(all.flatMap((b) => b.p)), a = Uint8Array.from(all.flatMap((b) => b.a)); wallStart(p, a);
  it('lies beside the building, wherever in the tile that stands', () => { at.forEach(([x, z, w, d], i) => { const b = a[i * 32 + 3]; expect(Math.abs(start(b, x, 0) - (x + w / 2))).toBeLessThanOrEqual(32); expect(Math.abs(start(b, z, 1) - (z + d / 2))).toBeLessThanOrEqual(32); }); });
  it('is one point for the whole building', () => { at.forEach((_, i) => { for (let v = 1; v < 8; v++) expect(a[(i * 8 + v) * 4 + 3]).toBe(a[i * 32 + 3]); }); });
  it('leaves the style, the tint, the building\'s number and its height as they were', () => { at.forEach((_, i) => { const o = i * 32; expect([a[o] & 15, a[o + 1], a[o + 2], a[o] >> 4]).toEqual([i, 40 + i, 9, i === 2 ? 12 : i]); }); });
  it('keeps the direction and the tint of a cable', () => { const q = Int16Array.from([0, 0, 0, 99, 16, 0, 0, 99]), c = Uint8Array.from([8, 3, 200, 14, 8, 250, 7, 14]); wallStart(q, c); expect([c[0] >> 4, c[1], c[2], c[4] >> 4, c[5], c[6]]).toEqual([14, 3, 200, 14, 250, 7]); });
});
