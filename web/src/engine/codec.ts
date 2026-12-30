/** Inverse of tools/bake/codec.py: byte planes -> zigzag deltas -> values. */
export type Sections = Record<string, any>;
const unI2 = (src: Uint8Array, o: number, n: number, c: number) => {
  const out = new Int16Array(n * c);
  for (let j = 0; j < c; j++) { const lo = o + j * 2 * n, hi = lo + n; let v = 0; for (let i = 0, k = j; i < n; i++, k += c) { const z = src[lo + i] | (src[hi + i] << 8); v = (v + ((z >>> 1) ^ -(z & 1))) | 0; out[k] = v; } }
  return out;
};
const unU1 = (src: Uint8Array, o: number, n: number, c: number) => { const out = new Uint8Array(n * c); for (let j = 0; j < c; j++) { let v = 0, p = o + j * n; for (let i = 0, k = j; i < n; i++, k += c) { v = (v + src[p++]) & 255; out[k] = v; } } return out; };
const unU2 = (src: Uint8Array, o: number, n: number) => { const out = new Uint16Array(n); let v = 0; for (let i = 0; i < n; i++) { const z = src[o + i] | (src[o + n + i] << 8); v = (v + ((z >>> 1) ^ -(z & 1))) & 65535; out[i] = v; } return out; };
const unU4 = (src: Uint8Array, o: number, n: number) => { const out = new Uint32Array(n); let v = 0; for (let i = 0; i < n; i++) { const z = (src[o + i] | (src[o + n + i] << 8) | (src[o + 2 * n + i] << 16) | (src[o + 3 * n + i] << 24)) >>> 0; v = (v + ((z >>> 1) ^ -(z & 1))) | 0; out[i] = v; } return out; };
export function decodeTile(buf: ArrayBuffer): { head: any; s: Sections } {
  const dv = new DataView(buf); if (dv.getUint32(0) !== 0x4c425432) throw new Error('unknown tile format'); // "LBT2"
  const hl = dv.getUint32(4, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, hl))), src = new Uint8Array(buf), o = 8 + hl, s: Sections = {};
  for (const [k, [off, n, t, c]] of Object.entries<any>(head.s)) s[k] = t === 'i2' ? unI2(src, o + off, n / c, c) : t === 'u1' ? unU1(src, o + off, n / c, c) : t === 'u2' ? unU2(src, o + off, n) : unU4(src, o + off, n);
  delete head.s; return { head, s };
}
/**
 * Windows are counted along a wall from a point, and the farther off that point is, the more a hair's difference in the wall's
 * direction moves them: counted from the middle of the tile, a wall 700 m away had two sets of windows, speckled over each other.
 * So each building carries a point of its own, to the nearest 64 m. It takes no room: style and tint share a byte (four bits
 * each), and the byte that frees holds the point, 16 steps east and 16 south, going round again every 1,024 m (buildings.ts).
 */
export function wallStart(p: Int16Array, a: Uint8Array) {
  const n = a.length / 4, U = 64 * 16; // units in a step
  for (let i = 0; i < n; ) {
    let j = i, x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; const s = a[i * 4], r = a[i * 4 + 1], h = a[i * 4 + 2], t = a[i * 4 + 3]; // one building is one run of the same four bytes
    for (; j < n && a[j * 4] === s && a[j * 4 + 3] === t && ((a[j * 4 + 1] === r && a[j * 4 + 2] === h) || t > 12); j++) { const x = p[j * 4], z = p[j * 4 + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; }
    const at = (Math.round((x0 + x1) / 2 / U) & 15) | ((Math.round((z0 + z1) / 2 / U) & 15) << 4), st = s | (t << 4);
    for (; i < j; i++) { a[i * 4] = st; a[i * 4 + 3] = at; }
  }
}
export function decodeHeight(buf: ArrayBuffer, w: number, h: number): Int16Array {
  const src = new Uint8Array(buf); if (new DataView(buf).getUint32(0) !== 0x4c424832) return new Int16Array(buf); // "LBH2"
  const d = unI2(src, 4, w * h, 1); for (let r = 0; r < h; r++) { let v = 0; for (let i = r * w, e = i + w; i < e; i++) { v = (v + d[i]) | 0; d[i] = v; } } return d;
}
