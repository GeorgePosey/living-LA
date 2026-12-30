/** Bridge decks, so that what drives over a bridge is drawn on it and not on the ground below. The heights come from the bake
 *  (tools/bake/bake.py, decks.json): one list for each deck, half its width and then x, north and the height in decimetres at each bend.
 *  The width of a deck that is closed to traffic is negative: nothing drives there, but the line that marks its closure follows it. */
const CELL = 128;
interface Spot { x: number; z: number; y: number }
export class Decks {
  private seg: Float32Array; private grid = new Map<number, number[]>();
  constructor(list: number[][]) {
    let n = 0; for (const d of list) n += (d.length - 1) / 3 - 1; this.seg = new Float32Array(Math.max(0, n) * 7); let k = 0;
    for (const d of list) for (let i = 1; i + 5 < d.length; i += 3) {
      const x0 = d[i], z0 = -d[i + 1], x1 = d[i + 3], z1 = -d[i + 4]; this.seg.set([x0, z0, d[i + 2] / 10, x1, z1, d[i + 5] / 10, d[0]], k * 7);
      for (let a = Math.floor((Math.min(x0, x1) - 20) / CELL); a <= Math.floor((Math.max(x0, x1) + 20) / CELL); a++) for (let b = Math.floor((Math.min(z0, z1) - 20) / CELL); b <= Math.floor((Math.max(z0, z1) + 20) / CELL); b++) { const q = key(a, b), l = this.grid.get(q); if (l) l.push(k); else this.grid.set(q, [k]); }
      k++;
    }
  }
  /** The height of the deck here for something heading `hd` degrees, or null. A road that passes under a bridge crosses it at an angle, so only a deck that runs the way it is heading counts. */
  at(x: number, z: number, hd: number): number | null {
    const l = this.grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL))); if (!l) return null; const S = this.seg, h = (hd * Math.PI) / 180, ux = Math.sin(h), uz = -Math.cos(h); let best = Infinity, y = 0;
    for (const k of l) {
      const i = k * 7, dx = S[i + 3] - S[i], dz = S[i + 4] - S[i + 1], len = Math.hypot(dx, dz) || 1; if (Math.abs(dx * ux + dz * uz) < 0.8 * len) continue;
      const t = ((x - S[i]) * dx + (z - S[i + 1]) * dz) / (len * len); if (t < -0.02 || t > 1.02) continue; const c = Math.min(1, Math.max(0, t)), d = Math.hypot(S[i] + dx * c - x, S[i + 1] + dz * c - z);
      if (d < S[i + 6] + 5 && d < best) { best = d; y = S[i + 2] + (S[i + 5] - S[i + 2]) * c; }
    }
    return best < Infinity ? y : null;
  }
  /** The deck nearest to a point among those that run along (ux, uz), give or take the angle whose cosine is `turn`; `near` leaves out what is too far from the last one found. */
  private beside(x: number, z: number, ux: number, uz: number, R: number, turn: number, near?: [Spot, number]): Spot | null {
    const S = this.seg; const Q = R + 30; let any = R, own = Q, p: Spot | null = null, q: Spot | null = null;
    for (let a = Math.floor((x - Q) / CELL); a <= Math.floor((x + Q) / CELL); a++) for (let b = Math.floor((z - Q) / CELL); b <= Math.floor((z + Q) / CELL); b++) for (const k of this.grid.get(key(a, b)) ?? []) {
      const i = k * 7, ex = S[i + 3] - S[i], ez = S[i + 4] - S[i + 1], l = Math.hypot(ex, ez) || 1, dot = (ex * ux + ez * uz) / l; if (Math.abs(dot) < turn) continue;
      const t = ((x - S[i]) * ex + (z - S[i + 1]) * ez) / (l * l), c = Math.min(1, Math.max(0, t)); if (Math.abs(t - c) * l > 20) continue; // the deck has ended before this, or has not begun
      const X = S[i] + ex * c, Z = S[i + 1] + ez * c, y = S[i + 2] + (S[i + 5] - S[i + 2]) * c;
      if (near && (Math.hypot(X - near[0].x, Z - near[0].z) > near[1] || Math.abs(y - near[0].y) > 6)) continue;
      const d = Math.hypot(X - x, Z - z); if (d < any) { any = d; p = { x: X, z: Z, y }; } if (dot > 0 && d < own) { own = d; q = { x: X, z: Z, y }; }
    }
    return p && q && Math.hypot(p.x - q.x, p.z - q.z) < 30 ? q : p; // of the two halves of a motorway, the one that is driven this way, though the other be nearer
  }
  /** A stretch of road of which only the two ends are known, as points some `step` metres apart. Where a deck runs the same way beside the straight
   *  line between the ends, the points are on it, and they stay on it for as long as it goes on, however far it bows out. The rest runs
   *  straight, on the ground, which is where y is null. */
  along(x0: number, z0: number, x1: number, z1: number, step = 30): { x: number; z: number; y: number | null }[] {
    const dx = x1 - x0, dz = z1 - z0, len = Math.hypot(dx, dz), n = Math.max(1, Math.ceil(len / step)), ux = dx / (len || 1), uz = dz / (len || 1), at = (j: number) => [x0 + (dx * j) / n, z0 + (dz * j) / n] as const;
    const R = Math.min(60, 15 + len * 0.04), far = (j: number) => Math.max(R, (0.8 * len * j * (n - j)) / (n * n)); // a road can bow out most halfway, and not at all at its ends
    const on = Array.from({ length: n + 1 }, (_, j) => this.beside(...at(j), ux, uz, R, 0.8)), gap = (len / n) * 1.7 + 4;
    for (const [from, to, by] of [[0, n + 1, 1], [n, -1, -1]]) for (let j = from, last: Spot | null = null, miss = 0; j !== to; j += by) {
      if (!on[j] && last && miss < 4) on[j] = this.beside(...at(j), ux, uz, far(j), 0.6, [last, gap * (miss + 1)]);
      if (on[j]) { last = on[j]; miss = 0; } else miss++;
    }
    const out: { x: number; z: number; y: number | null }[] = [];
    for (let j = 0; j <= n; j++) {
      if (on[j]) { out.push(on[j]!); continue; }
      let a = j, b = j; while (a > 0 && !on[a]) a--; while (b < n && !on[b]) b++; // between the decks on either side, or the ends
      const [ax, az] = on[a] ? [on[a]!.x, on[a]!.z] : at(a), [bx, bz] = on[b] ? [on[b]!.x, on[b]!.z] : at(b), f = (j - a) / (b - a || 1), up = on[a] && on[b] && b - a < 5 ? on[a]!.y + (on[b]!.y - on[a]!.y) * f : null; out.push({ x: ax + (bx - ax) * f, z: az + (bz - az) * f, y: up });
    }
    return out;
  }
}
const key = (a: number, b: number) => (a + 4096) * 8192 + b + 4096;
export async function loadDecks(v: string): Promise<Decks | null> { try { const r = await fetch('/city/decks.json?v=' + v); return r.ok ? new Decks(await r.json()) : null; } catch { return null; } }
