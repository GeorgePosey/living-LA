/**
 * A week of ships from NOAA's record of the harbor, for a city no live feed covers. ships_plan.py makes the city's
 * simulated ships of it: cities/<CITY>/ships.json.
 *
 *   CITY=la npx tsx tools/bake/ships.ts cut FOLDER/ais-2026-09-24.csv.zst 2026-09-24.json     one day's file, cut to the city's water
 *   CITY=la npx tsx tools/bake/ships.ts join .geo/la/ships-week.json 2026-09-24.json ...      the days together, thinned
 *
 * The files are MarineCadastre's daily "broadcast points" (NOAA Office for Coastal Management, from the Coast Guard's
 * receivers, one position a minute): https://noaaocm.blob.core.windows.net/ais/csv2/csv2026/index.html
 */
import { createReadStream, readFileSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { createZstdDecompress } from 'node:zlib';
import { HOLD, GAP, type Fix, type Ship, type Ships } from '../../shared/ships.ts';
import { clean, SEA, shipClass, sized } from '../../server/src/adapters/sea/_ais.ts';

type Raw = { s: [name?: string, type?: number, length?: number, beam?: number, draft?: number]; f: Fix[] };
const [S, W, N, E] = SEA, num = (v: string | undefined) => (v === undefined || v === '' ? undefined : Number.isFinite(+v) ? +v : undefined);

async function cut(file: string, out: string) {
  const all = new Map<string, Raw>(); let head: string[] | null = null, n = 0, kept = 0, col: Record<string, number> = {};
  for await (const line of createInterface({ input: createReadStream(file).pipe(createZstdDecompress()), crlfDelay: Infinity })) {
    if (!head) { head = line.toLowerCase().split(','); col = Object.fromEntries(head.map((k, i) => [k.trim(), i])); for (const k of ['mmsi', 'base_date_time', 'longitude', 'latitude', 'sog', 'cog', 'heading', 'vessel_name', 'vessel_type', 'status', 'length', 'width', 'draft']) if (col[k] === undefined) throw new Error(`no column ${k} in ${head.join(',')}`); continue; }
    n++; const c = line.split(','), lon = +c[col.longitude], lat = +c[col.latitude]; if (!(lat >= S && lat <= N && lon >= W && lon <= E)) continue;
    const id = c[col.mmsi]; if (!/^[2-7]\d{8}$/.test(id)) continue; // ships only: no shore stations, aids, aircraft or beacons
    const t = Date.parse(c[col.base_date_time].replace(' ', 'T') + 'Z') / 1000; if (!Number.isFinite(t)) throw new Error('bad time ' + line);
    let r = all.get(id); if (!r) all.set(id, (r = { s: [], f: [] })); kept++;
    const s = [clean(c[col.vessel_name]), num(c[col.vessel_type]), num(c[col.length]), num(c[col.width]), num(c[col.draft])] as const; s.forEach((v, i) => { if (v) (r!.s as any)[i] = v; });
    const sog = num(c[col.sog]), cog = num(c[col.cog]), hdg = num(c[col.heading]), nav = num(c[col.status]);
    r.f.push([t, lat, lon, sog != null && sog < 102 ? sog : -1, hdg != null && hdg < 360 ? hdg : cog != null && cog < 360 && (sog ?? 0) > 0.5 ? cog : -1, nav ?? -1]);
  }
  writeFileSync(out, JSON.stringify([...all])); console.log(file.split('/').pop(), `${n} positions on the US coast, ${kept} on this water, ${all.size} ships`);
}

const KX = 111320 * Math.cos(((S + N) / 2) * Math.PI / 180), KY = 110950, off = (a: Fix, b: Fix) => Math.hypot((a[2] - b[2]) * KX, (a[1] - b[1]) * KY);
const turn = (a: number, b: number) => ((b - a + 540) % 360) - 180;
/** Keep the fixes that hold the track: with the others left out, a ship is never more than `tol` metres from where it was at that second, nor its bow more than 15 degrees off. */
function thin(f: Fix[], tol: number): Fix[] {
  const keep = new Uint8Array(f.length); keep[0] = keep[f.length - 1] = 1; const todo: [number, number][] = [[0, f.length - 1]];
  while (todo.length) { const [a, b] = todo.pop()!; let worst = 1, at = -1; const A = f[a], B = f[b]; for (let i = a + 1; i < b; i++) { const x = f[i], k = (x[0] - A[0]) / (B[0] - A[0]), d = Math.hypot((A[2] + (B[2] - A[2]) * k - x[2]) * KX, (A[1] + (B[1] - A[1]) * k - x[1]) * KY) / tol, h = A[4] < 0 || B[4] < 0 || x[4] < 0 ? 0 : Math.abs(turn(A[4] + turn(A[4], B[4]) * k, x[4])) / 15, w = Math.max(d, h); if (w > worst) { worst = w; at = i; } } if (at > 0) { keep[at] = 1; todo.push([a, at], [at, b]); } }
  return f.filter((_, i) => keep[i]);
}

const mid = (v: number[]) => v.sort((a, b) => a - b)[v.length >> 1];
/** A ship tied up says speed 0 while its GPS wanders, now and then by hundreds of metres and over the dock. Left out: a position that says "still" more than 40 metres from where the still ones around it lie. */
export function calm(f: Fix[]): Fix[] {
  const lies = (x?: Fix) => !!x && x[3] >= 0 && x[3] < 0.5;
  return f.filter((x, i) => { if (!lies(x)) return true; let a = i, b = i; while (i - a < 7 && lies(f[a - 1])) a--; while (b - i < 7 && lies(f[b + 1])) b++; if (b - a < 4) return true; const q = f.slice(a, b + 1); return off(x, [0, mid(q.map((y) => y[1])), mid(q.map((y) => y[2])), 0, 0, 0]) <= 40; })
    // and one lone position far off, from a ship that lies still before and after it at the same place
    .filter((x, i, a) => !(lies(a[i - 1]) && lies(a[i + 1]) && off(x, a[i - 1]) > 150 && off(a[i - 1], a[i + 1]) < 60));
}

/** A boat under 24 metres, or of a size nobody gave, keeps its name only if it is a working one: many a private boat is entered as a fishing vessel, a passenger vessel or just a vessel. */
const WORKING = /^(Tug|Towing vessel|Pilot boat|Law enforcement vessel|Search and rescue vessel|Dredger)$/;

function joinDays(path: string, files: string[]) {
  const all = new Map<string, Raw>();
  for (const p of files) for (const [id, r] of JSON.parse(readFileSync(p, 'utf8')) as [string, Raw][]) { const o = all.get(id); if (!o) all.set(id, r); else { r.s.forEach((v, i) => { if (v) (o.s as any)[i] = v; }); o.f.push(...r.f); } }
  // the files run from midnight to midnight UTC, so the week starts on an afternoon here. It is left so: every position keeps its own date
  const days = files.map((p) => p.match(/\d{4}-\d\d-\d\d/)![0]).sort(), start = Date.parse(days[0] + 'T00:00:00Z'), from = start / 1000, ships: Ship[] = []; let adrift = 0, jumps = 0, fixes = 0, before = 0;
  if (Date.parse(days.at(-1)! + 'T00:00:00Z') - start !== (days.length - 1) * 86400e3) throw new Error('the days do not follow each other: ' + days);
  // a ship at its berth says so every few minutes: one heard just after the week starts was there when it did, and the same at the end
  const end = days.length * 86400 - 1, edge = (q: Fix[]) => { const a = q[0], b = q[q.length - 1], out = [...q]; if (a[0] - from > 0 && a[0] - from < 900 && a[3] < 1) out.unshift([from, ...a.slice(1)] as Fix); if (end - (b[0] - from) > 0 && end - (b[0] - from) < 900 && b[3] < 1) out.push([from + end, ...b.slice(1)] as Fix); return out; };
  for (const r of all.values()) {
    const said = r.f.sort((a, b) => a[0] - b[0]).filter((x, i, a) => !i || x[0] !== a[i - 1][0]), f = calm(said); before += said.length; adrift += said.length - f.length;
    const st = sized({ name: r.s[0], type: r.s[1], length: r.s[2], beam: r.s[3], draught: r.s[4] }), c = shipClass(st), priv = !WORKING.test(c.kindName) && !((st.length ?? 0) >= 24);
    const runs: Fix[][] = []; let run: Fix[] = [];
    for (const x of f) { const p = run.at(-1); if (p) { const d = off(p, x), dt = x[0] - p[0]; if (d / dt > 30 || (d / dt > 12 && d > 500 && d / dt > Math.max(p[3], x[3]) * 0.8)) { jumps++; continue; } /* faster than 58 knots, or much faster than it says it goes: a broken fix */ if (dt > HOLD || (dt > GAP && d > 150)) { runs.push(run); run = []; } } run.push(x); }
    if (run.length) runs.push(run);
    const kept = runs.filter((q) => q.length > 2 && q.at(-1)![0] - q[0][0] >= 240).map((q) => { const still = Math.max(...q.map((x) => off(x, q[0]))) < 120; return edge(thin(q, still ? 40 : (st.length ?? 0) >= 100 ? 6 : 12)); }); if (!kept.length) continue;
    fixes += kept.reduce((s, q) => s + q.length, 0);
    ships.push({ n: priv ? undefined : st.name, k: c.class, y: c.kindName, l: st.length, b: st.beam, d: priv ? undefined : st.draught, r: kept.map((q) => q.map((x) => [x[0] - from, Math.round(x[1] * 1e5), Math.round(x[2] * 1e5), x[3] < 0 ? -1 : Math.round(x[3] * 10), Math.round(x[4]), x[5]] as Fix)) });
  }
  ships.sort((a, b) => (b.l ?? 0) - (a.l ?? 0));
  const out: Ships = { source: 'NOAA Office for Coastal Management, Marine Cadastre, from the US Coast Guard’s receivers', start, days: days.length, ships };
  writeFileSync(path, JSON.stringify(out) + '\n'); console.log(`${ships.length} of ${all.size} ships, ${before} positions thinned to ${fixes}, ${jumps} broken and ${adrift} wandering at the dock left out, from ${new Date(start).toISOString()} → ${path}`);
}

const [what, ...args] = process.argv.slice(2);
if (what === 'cut') await cut(args[0], args[1]); else if (what === 'join') joinDays(args[0], args.slice(1)); else { console.error('cut FILE OUT, or join WEEK DAY...'); process.exit(1); }
