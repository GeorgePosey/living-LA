/**
 * How hard the ground shakes in an earthquake that has not happened, the way the USGS works out its own scenarios: the middle of four
 * published formulas, each counting the same (Abrahamson, Silva and Kamai 2014; Boore, Stewart, Seyhan and Atkinson 2014; Campbell and
 * Bozorgnia 2014; Chiou and Youngs 2014), brought from the average direction to the stronger of two (Beyer and Bommer 2006). Nothing is
 * fitted here: the numbers are those the papers print. The average is of the logarithms, the terms for deep basins are left at what each
 * expects for the ground, and California's own terms are used where there are any. Put on the USGS's own ground it is within 2% of eleven of
 * its scenario maps. One's own earthquake uses the USGS's newer map of the ground, which is firmer in the hills.
 */
import type { Plane } from './whatif.ts';
/** What breaks: how deep its edges lie is in z; rake is which way it slips (90 up the slope, 0 or 180 sideways), deep where it starts, km. */
export interface Break extends Plane { rake: number; deep: number }
/** Peak acceleration (g), peak speed (cm/s), and how the ground moves at 0.3 and at 1 second (g), which is what bends low and tall buildings. */
export interface Shaking { pga: number; pgv: number; s: number; l: number }

// for each formula, its numbers for the four measures in that order; one number where all four share it
const N = 4, STRONGER = [1.1, 1.1, 1.1 + (0.1 * Math.log(0.3 / 0.15)) / Math.log(0.8 / 0.15), 1.2].map(Math.log);
const ASK = { m1: 6.75, vlin: [660, 330, 430, 330], b: [-1.47, -2.02, -2.757, -3.5], c: [2.4, 2400, 2.4, 2.4], n: 1.5, a1: [0.587, 5.975, 1.712, 1.043], a2: [-0.79, -0.919, -0.79, -0.79], a3: 0.275, a4: -0.1, a5: -0.41, a8: [-0.015, -0.094, -0.045, -0.11], a10: [1.735, 2.36, 3.25, 4.3], a13: [0.6, 0.25, 0.6, 0.5], a15: [1.1, 0.3, 1.03, 0.57], a17: [-0.0072, -0.0005, -0.0064, -0.0025], c4: 4.5, v1: [1500, 1500, 1500, 1500 * 2 ** -0.35] };
const BSSA = { ss: [0.4856, 5.078, 1.2401, 0.4218], rs: [0.4539, 5.033, 1.2653, 0.4124], e4: [1.431, 1.073, 0.95676, 1.5004], e5: [0.05053, -0.1536, -0.1959, -0.18983], e6: [-0.1662, 0.2252, -0.092855, 0.17895], mh: [5.5, 6.2, 6.14, 6.2], c1: [-1.134, -1.243, -1.0948, -1.193], c2: [0.1917, 0.1489, 0.13388, 0.10248], c3: [-0.008088, -0.00344, -0.005475, -0.00121], h: [4.5, 5.3, 4.93, 5.74], c: [-0.6, -0.84, -0.84165, -1.05], vc: [1500, 1300, 1308.47, 1109.95], f4: [-0.15, -0.1, -0.21912, -0.10521], f5: [-0.00701, -0.00844, -0.0067, -0.00844] };
const CB = { c0: [-4.416, -2.895, -6.403, -11.011], c1: [0.984, 1.51, 1.528, 2.18], c2: [0.537, 0.27, 0.193, -0.069], c3: [-1.499, -1.299, -1.77, -1.707], c4: [-0.496, -0.453, -0.321, -0.527], c5: [-2.773, -2.466, -2.376, -2.158], c6: [0.248, 0.204, 0.195, 0.169], c7: [6.768, 5.837, 6.99, 5.65], c10: [0.72, 0.305, 0.737, 0.556], c11: [1.09, 1.713, 2.306, 1.447], c14: [-0.0064, 0.106, 0.1597, 0.2593], c16: [0.393, 0.585, 0.528, 0.771], c17: [0.0977, 0.0517, 0.0323, -0.0131], c18: [0.0333, 0.0327, 0.0508, 0.0426], c19: [0.00757, 0.00613, 0.00458, 0.00409], k1: [865, 400, 587, 400], k2: [-1.186, -1.955, -2.518, -1.955], k3: [1.839, 1.929, 1.865, 1.929], a2: [0.167, 0.596, 0.164, 0.596], h1: [0.241, 0.117, 0.21, 0.117], h2: [1.474, 1.616, 1.586, 1.616], h3: [-0.715, -0.733, -0.795, -0.733], h5: [-0.337, -0.128, -0.447, -0.128], h6: [-0.27, -0.756, -0.121, -0.756], c20: [-0.0055, -0.0017, -0.0049, -0.0006] };
const CY = { c1: [-1.5065, 2.3549, -1.0514, -2.5365], c1a: 0.165, c2: 1.06, c3: [1.9636, 2.3152, 2.344, 2.7474], c5: [6.4551, 5.8096, 7.56, 7.5814], c6: [0.4908, 0.4407, 0.4919, 0.4522], c7: [0.0352, 0.0324, 0.0352, 0.0352], c7b: [0.0462, 0.0097, -0.0004, -0.0559], c9: [0.9228, 0.3079, 0.8829, 0.6196], c9a: [0.1202, 0.1, 0.1175, 0.1], c9b: [6.8607, 6.5, 6.8789, 6.5], c11b: [-0.4536, -0.3834, -0.2688, -0.1062], chm: [3.0956, 3.0514, 3.6232, 3.8144], cm: [4.9993, 5.423, 5.167, 5.5106], cn: [16.0875, 3.3024, 9.1908, 3.3024], g1: [-0.007146, -0.001852, -0.008251, -0.004277], g2: [-0.006758, -0.007403, -0.001812, -0.001197], g3: [4.2542, 4.3439, 5.1954, 4.1667], p1: [-0.521, -0.7936, -0.8501, -1.0941], p2: [-0.1417, -0.0699, -0.2405, -0.0699], p3: [-0.00701, -0.008444, -0.006704, -0.008444], p4: [0.102151, 5.41, 0.207277, 0.058595] };
const four = (f: (i: number) => number) => Float64Array.from({ length: N }, (_, i) => f(i)), clip = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v)), rad = Math.PI / 180;

/** What the ground at a place adds, where shear waves run at v m/s near the surface: all that does not hang on how hard the rock below shakes. */
const askSoil = (v: number, i: number) => { const r = Math.min(v, ASK.v1[i]) / ASK.vlin[i]; return r < 1 ? null : (ASK.a10[i] + ASK.b[i] * ASK.n) * Math.log(r); };
const cbSoil = (v: number, i: number) => { const r = v / CB.k1[i], z = Math.exp(7.089 - 1.144 * Math.log(v)), deep = z <= 1 ? CB.c14[i] * (z - 1) : z <= 3 ? 0 : CB.c16[i] * CB.k3[i] * Math.exp(-0.75) * (1 - Math.exp(-0.25 * (z - 3))); return deep + (v <= CB.k1[i] ? CB.c11[i] * Math.log(r) : (CB.c11[i] + CB.k2[i] * 1.18) * Math.log(r)); };
function soilOf(v: number) {
  const r = (i: number) => Math.min(v, ASK.v1[i]) / ASK.vlin[i];
  return {
    a: four((i) => askSoil(v, i) ?? ASK.a10[i] * Math.log(r(i))), ab: four((i) => (r(i) < 1 ? ASK.b[i] : 0)), ac: four((i) => ASK.c[i] * r(i) ** ASK.n),
    b: four((i) => BSSA.c[i] * Math.log(Math.min(v, BSSA.vc[i]) / 760)), bn: four((i) => BSSA.f4[i] * (Math.exp(BSSA.f5[i] * (Math.min(v, 760) - 360)) - Math.exp(BSSA.f5[i] * 400))),
    c: four((i) => cbSoil(v, i)), cb: four((i) => (v <= CB.k1[i] ? CB.k2[i] : 0)), cc: four((i) => 1.88 * (v / CB.k1[i]) ** 1.18),
    y: four((i) => CY.p1[i] * Math.min(Math.log(v / 1130), 0)), yn: four((i) => CY.p2[i] * (Math.exp(CY.p3[i] * (Math.min(v, 1130) - 360)) - Math.exp(CY.p3[i] * 770))),
  };
}
const soils = new Map<number, ReturnType<typeof soilOf>>(); const soil = (v: number) => { let s = soils.get(v); if (!s) soils.set(v, (s = soilOf(v))); return s; };

/** The four formulas for one earthquake: give it how far a place is from what breaks and the ground there (m/s), and it gives the shaking. */
export function shaker(M: number, f: { rake: number; deep: number; z: readonly [number, number]; dip: number; wide: number }) {
  const up = f.rake > 30 && f.rake < 150, lift = f.rake >= 30 && f.rake <= 150, /* Chiou and Youngs count a slip of just 30 or 150 as upward, the others do not */ slant = f.dip < 90, cos = slant ? Math.cos(f.dip * rad) : 0, top = f.z[0], out = f.wide * cos, dm = M - ASK.m1, ch = Math.cosh(2 * Math.max(M - 4.5, 0));
  // Abrahamson, Silva and Kamai
  const aM = four((i) => ASK.a1[i] + (dm <= 0 ? ASK.a4 : ASK.a5) * dm + ASK.a8[i] * (8.5 - M) ** 2 + ASK.a15[i] * clip(top / 20, 0, 1)), aR = four((i) => ASK.a2[i] + ASK.a3 * dm), rock = four((i) => askSoil(1180, i)!);
  const over = (Math.min(90 - f.dip, 60) / 45) * (M <= 5.5 ? 0 : M < 6.5 ? 1 + 0.2 * (M - 6.5) - 0.8 * (M - 6.5) ** 2 : 1 + 0.2 * (M - 6.5)) * clip(1 - top ** 2 / 100, 0, 1);
  // Boore, Stewart, Seyhan and Atkinson
  const bM = four((i) => { const d = M - BSSA.mh[i]; return (up ? BSSA.rs : BSSA.ss)[i] + (d <= 0 ? BSSA.e4[i] * d + BSSA.e5[i] * d * d : BSSA.e6[i] * d); }), bR = four((i) => BSSA.c1[i] + BSSA.c2[i] * (M - 4.5));
  // Campbell and Bozorgnia
  const cM = four((i) => CB.c0[i] + CB.c1[i] * M + CB.c2[i] * Math.max(M - 4.5, 0) + CB.c3[i] * Math.max(M - 5.5, 0) + CB.c4[i] * Math.max(M - 6.5, 0) + clip(f.deep - 7, 0, 13) * (CB.c17[i] + (CB.c18[i] - CB.c17[i]) * clip(M - 5.5, 0, 1)) + CB.c19[i] * f.dip * clip(5.5 - M, 0, 1)), cR = four((i) => CB.c5[i] + CB.c6[i] * M), cRock = cbSoil(1100, 0);
  const cH = four((i) => (M <= 5.5 || top > 16.66 ? 0 : CB.c10[i] * Math.min(M - 5.5, 1) * (1 + CB.a2[i] * (M - 6.5)) * (1 - 0.06 * top) * ((90 - f.dip) / 45))), far = 62 * M - 350;
  // Chiou and Youngs
  const yTop = top - (lift ? Math.max(2.704 - 1.226 * Math.max(M - 5.849, 0), 0) : Math.max(2.673 - 1.136 * Math.max(M - 4.97, 0), 0)) ** 2;
  const yM = four((i) => CY.c1[i] + (lift ? CY.c1a * (1 - 1 / ch) : 0) + CY.c2 * (M - 6) + ((CY.c2 - CY.c3[i]) / CY.cn[i]) * Math.log(1 + Math.exp(CY.cn[i] * (CY.cm[i] - M))) + (CY.c7[i] + CY.c7b[i] / ch) * yTop + (CY.c11b[i] / ch) * cos * cos), yN = four((i) => CY.c5[i] * Math.cosh(CY.c6[i] * Math.max(M - CY.chm[i], 0))), yR = four((i) => CY.g1[i] + CY.g2[i] / Math.cosh(Math.max(M - CY.g3[i], 0)));
  const o = [0, 0, 0, 0], { log, exp, sqrt } = Math;
  /** jb: from the ground above the break, rup: from the break itself, x: across the fault from its upper edge, more than 0 on the side it slopes to; km. */
  return (jb: number, rup: number, x: number, v: number): Shaking => {
    const S = soil(v), a = 0.5 * log(rup * rup + ASK.c4 * ASK.c4), y50 = 0.8 * log(rup * rup + 2500), hang = slant && x >= 0, t3 = hang ? (x < out ? 0.25 + 1.5 * (x / out) - 0.75 * (x / out) ** 2 : x < 3 * out ? 1 - (x - out) / (2 * out) : 0) * clip(1 - jb / 30, 0, 1) * over : 0;
    const rb = sqrt(jb * jb + 20.25), pr = exp(bM[0] + bR[0] * log(rb) + BSSA.c3[0] * (rb - 1)), bs = log((pr + 0.1) / 0.1), hr = rup > 0 ? (rup - jb) / rup : 1, u = x / out, w = (x - out) / (far - out), yh = hang ? 1 - sqrt(jb * jb + top * top) / (rup + 1) : 0;
    const cb = (i: number) => cM[i] + cR[i] * 0.5 * log(rup * rup + CB.c7[i] * CB.c7[i]) + (hang ? cH[i] * hr * (x <= out ? CB.h1[i] + CB.h2[i] * u + CB.h3[i] * u * u : Math.max(0, 1 + CB.h5[i] * w + CB.h6[i] * w * w)) : 0) + CB.c20[i] * Math.max(rup - 80, 0), c0 = cb(0), cp = exp(c0 + cRock), cs = log(cp + 1.88);
    for (let i = 0; i < N; i++) {
      let A = aM[i] + aR[i] * a + ASK.a17[i] * rup + ASK.a13[i] * t3; if (S.ab[i]) { const r = exp(A + rock[i]); A += ASK.b[i] * log((r + S.ac[i]) / (r + ASK.c[i])); } A += S.a[i];
      const r = sqrt(jb * jb + BSSA.h[i] * BSSA.h[i]), B = bM[i] + bR[i] * log(r) + BSSA.c3[i] * (r - 1) + S.b[i] + S.bn[i] * bs;
      const C = (i ? cb(i) : c0) + S.c[i] + (S.cb[i] ? S.cb[i] * (log(cp + S.cc[i]) - cs) : 0);
      const e = yM[i] - 2.1 * log(rup + yN[i]) + y50 + yR[i] * rup + (hang ? CY.c9[i] * cos * (CY.c9a[i] + (1 - CY.c9a[i]) * Math.tanh(x / CY.c9b[i])) * yh : 0), Y = e + S.y[i] + S.yn[i] * log((exp(e) + CY.p4[i]) / CY.p4[i]);
      o[i] = exp((A + B + C + Y) / 4 + STRONGER[i]);
    }
    return { pga: o[0], pgv: o[1], s: o[2], l: o[3] };
  };
}

/** How far a point on the ground is from a triangle below it, km squared (Ericson 2004). */
function tri(px: number, py: number, a: readonly number[], b: readonly number[], c: readonly number[]) {
  const abx = b[0] - a[0], aby = b[1] - a[1], abz = b[2] - a[2], acx = c[0] - a[0], acy = c[1] - a[1], acz = c[2] - a[2], ax = px - a[0], ay = py - a[1], az = -a[2], d1 = abx * ax + aby * ay + abz * az, d2 = acx * ax + acy * ay + acz * az; let v = 0, w = 0;
  if (!(d1 <= 0 && d2 <= 0)) {
    const bx = px - b[0], by = py - b[1], bz = -b[2], d3 = abx * bx + aby * by + abz * bz, d4 = acx * bx + acy * by + acz * bz, cx = px - c[0], cy = py - c[1], cz = -c[2], d5 = abx * cx + aby * cy + abz * cz, d6 = acx * cx + acy * cy + acz * cz, vc = d1 * d4 - d3 * d2, vb = d5 * d2 - d1 * d6, va = d3 * d6 - d5 * d4;
    if (d3 >= 0 && d4 <= d3) v = 1; else if (d6 >= 0 && d5 <= d6) w = 1; else if (vc <= 0 && d1 >= 0 && d3 <= 0) v = d1 / (d1 - d3); else if (vb <= 0 && d2 >= 0 && d6 <= 0) w = d2 / (d2 - d6);
    else if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { w = (d4 - d3) / (d4 - d3 + d5 - d6); v = 1 - w; } else { const q = 1 / (va + vb + vc); v = vb * q; w = vc * q; }
  }
  const x = ax - abx * v - acx * w, y = ay - aby * v - acy * w, z = az - abz * v - acz * w; return x * x + y * y + z * z;
}
/** What the formulas want to know of a place and of what breaks: how far, across and how steep. Across is after Spudich and Chiou (2015), for faults that bend. */
export function around(f: Plane) {
  const K = 1e-3, n = f.top.length - 1, T = f.top.map(([a, b]) => [a * K, b * K, -f.z[0]]), L = f.low.map(([a, b]) => [a * K, b * K, -f.z[1]]); let all = 0, side = 0;
  const seg = Array.from({ length: n }, (_, i) => { const a = T[i], b = T[i + 1], c = L[i + 1], e = L[i], ex = b[0] - a[0], ey = b[1] - a[1], l = Math.hypot(ex, ey), ux = ex / l, uy = ey / l; all += l; side += l * (((e[0] - a[0] + c[0] - b[0]) / 2) * uy - ((e[1] - a[1] + c[1] - b[1]) / 2) * ux); return { a, b, c, e, l, ux, uy }; });
  const h = Math.abs(side / all), deep = f.z[1] - f.z[0], straight = h < 0.05, wide = Math.hypot(h, deep), dip = straight ? 90 : Math.atan2(deep, h) / rad, sign = side < 0 ? -1 : 1, r = { jb: 0, rup: 0, x: 0 };
  const line = (x: number, y: number, a: number[], b: number[]) => { const dx = b[0] - a[0], dy = b[1] - a[1], t = clip(((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1e-12), 0, 1), p = x - a[0] - t * dx, q = y - a[1] - t * dy; return p * p + q * q; };
  /** east and north, m */
  const at = (east: number, north: number) => {
    const x = east * K, y = north * K; let jb = Infinity, rup = Infinity, num = 0, den = 0;
    if (straight) { for (const s of seg) jb = Math.min(jb, line(x, y, s.a, s.b)); r.jb = Math.sqrt(jb); r.rup = Math.sqrt(jb + f.z[0] * f.z[0]); r.x = 0; return r; }
    for (const s of seg) {
      const { a, b, c, e } = s, R = [a, b, c, e]; let odd = false; for (let j = 0, k = 3; j < 4; k = j++) { const p = R[j], q = R[k]; if (p[1] > y !== q[1] > y && x < ((q[0] - p[0]) * (y - p[1])) / (q[1] - p[1]) + p[0]) odd = !odd; }
      const d = odd ? 0 : Math.min(line(x, y, a, b), line(x, y, e, c), line(x, y, a, e), line(x, y, b, c)); jb = Math.min(jb, d); if (d + f.z[0] * f.z[0] < rup) rup = Math.min(rup, tri(x, y, a, b, c), tri(x, y, a, c, e));
      const u = (x - a[0]) * s.ux + (y - a[1]) * s.uy; let t = (x - a[0]) * s.uy - (y - a[1]) * s.ux; if (Math.abs(t) < 1e-6) t = 1e-6; const w = (Math.atan((s.l - u) / t) + Math.atan(u / t)) / t; num += w * t; den += w;
    }
    r.jb = Math.sqrt(jb); r.rup = Math.sqrt(rup); r.x = (num / den) * sign; return r;
  };
  return { at, dip, wide };
}
/** The shaking of an earthquake of magnitude M that breaks f, for places east and north (m) and the ground there. */
export function shakes(M: number, f: Break) { const { at, dip, wide } = around(f), s = shaker(M, { ...f, dip, wide }); return (east: number, north: number, v: number) => { const d = at(east, north); return s(d.jb, d.rup, d.x, v); }; }
/** Modified Mercalli intensity, 1 to 10, as on the scenario maps of the USGS: by the peak speed of the ground (cm/s) and the magnitude (Worden and others 2012). */
export function mercalli(M: number, pgv: number) { const b = Math.log10(Math.max(pgv, 1e-3)); return clip((b <= 0.53 ? 3.78 + 1.47 * b : 2.89 + 3.16 * b) + 0.9 - 0.18 * Math.min(M, 7.3), 1, 10); }
