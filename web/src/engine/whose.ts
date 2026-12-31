/**
 * Which building each corner of a tile's mesh belongs to, as pairs: how many corners, then the building's number in the tile
 * from 1 (0: cannot be told). The buildings are drawn in the order they are listed, each in a shade of its own, so the corners
 * fall into runs, and each run is one of the next few buildings: the one whose outline fits it best.
 */
export function whose(p: Int16Array, a: Uint8Array, info: Int16Array): Uint16Array {
  const N = p.length / 4, B = info.length / 7, out: number[] = []; let k = 0;
  for (let u = 0, v; u < N; u = v) {
    let x0 = 1e9, x1 = -1e9, n0 = 1e9, n1 = -1e9; const shade = a[u * 4 + 1]; for (v = u; v < N && a[v * 4 + 1] === shade && v - u < 65535; v++) { const x = p[v * 4] / 4, n = -p[v * 4 + 2] / 4; if (x < x0) x0 = x; if (x > x1) x1 = x; if (n < n0) n0 = n; if (n > n1) n1 = n; }
    let b = -1, bc = 250; for (let j = k; j < Math.min(B, k + 40); j++) { const i = j * 7, c = Math.abs(info[i] - x0) + Math.abs(info[i + 2] - x1) + Math.abs(info[i + 1] - n0) + Math.abs(info[i + 3] - n1) + 6 * (j - k); if (c < bc) { bc = c; b = j; } }
    out.push(v - u, b + 1); if (b >= 0) k = b;
  }
  return Uint16Array.from(out);
}
