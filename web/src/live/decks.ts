/** Bridge decks, so that what drives over a bridge is drawn on it and not on the ground below. The heights come from the bake
 *  (tools/bake/bake.py, decks.json): one list for each deck, half its width and then x, north and the height in decimetres at each bend. */
const CELL = 128;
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
}
const key = (a: number, b: number) => (a + 4096) * 8192 + b + 4096;
export async function loadDecks(v: string): Promise<Decks | null> { try { const r = await fetch('/city/decks.json?v=' + v); return r.ok ? new Decks(await r.json()) : null; } catch { return null; } }
