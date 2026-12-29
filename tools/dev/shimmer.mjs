/**
 * Do the outlines of lost buildings flicker as the camera moves?   node tools/dev/shimmer.mjs "x,z" [url] [--plain] [--pack=folder]
 * At each distance the camera slides by fractions of a pixel. The same view is drawn with and without the outlines, so the
 * difference is the outlines alone. A steady line keeps the same share of darkness in every patch of 24 pixels wherever it
 * falls on the pixel grid; one that crawls or sparkles does not. Printed: the outlines' own strength (0 to 255) and its
 * change from step to step, as a share of that strength. --plain draws ordinary strips instead, to show the test can fail.
 */
import { launch, usePack } from './browser.mjs';
const args = process.argv.slice(2), plain = args.includes('--plain'), [at = '0,0', url = 'http://localhost:5173/'] = args.filter((a) => !a.startsWith('--')), [x, z] = at.split(',').map(Number);
const W = 1440, H = 860, b = await launch(W, H), ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2 }), p = await ctx.newPage(), errs = new Set(); let seen = 0;
const pack = args.find((a) => a.startsWith('--pack='))?.slice(7); if (pack) await usePack(ctx, pack);
p.on('console', (m) => ['error', 'warning'].includes(m.type()) && errs.add(m.text().slice(0, 400))); p.on('pageerror', (e) => errs.add('PAGE ' + e.message));
await p.addInitScript(() => { localStorage.setItem('lb.met', 'true'); localStorage.setItem('lb.quality', '"high"'); });
await p.goto(url, { waitUntil: 'commit' }); await p.waitForFunction(() => window.lb?.app && !document.querySelector('.boot'), null, { timeout: 60000 });
for (const [dist, tilt] of [[400, 50], [900, 50], [1800, 50], [3200, 50], [5200, 46], [8000, 40], [12000, 40], [18000, 40], [30000, 40]]) {
  await p.evaluate(([x, z, dist, tilt]) => { const e = lb.e; e.manual = false; e.rig.follow = null; e.rig.snap({ x, z, dist, az: 17, tilt }); }, [x, z, dist, tilt]);
  await p.waitForTimeout(700); await p.waitForFunction(() => lb.e.city.pending === 0 && lb.e.city.stats().queue === 0, null, { timeout: 30000 }).catch(() => errs.add('tiles pending at ' + dist)); await p.waitForTimeout(500);
  const r = await p.evaluate(async ([x, z, dist, tilt, plain]) => {
    const e = lb.e, gl = e.r.getContext(), mat = e.city.mats.trace, w = gl.drawingBufferWidth, h = gl.drawingBufferHeight; e.manual = true;
    if (plain && !mat.userData.plain) { mat.userData.plain = true; mat.vertexShader = mat.vertexShader.replace(/\+px\*1\.5/, ''); mat.fragmentShader = mat.fragmentShader.replace(/k=clamp[^;]*;/, 'k=1.;'); mat.needsUpdate = true; }
    const grab = (on) => { mat.visible = on; e.time = 100; const R = Math.random; Math.random = () => 0.5; e.frame(0, 1e6); Math.random = R; const a = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, a); return a; };
    const B = 24, bw = Math.floor(w / B), bh = Math.floor(h / B), N = 8, px = lb.U.uPx.value * dist, S = []; let peak = 0;
    for (let i = 0; i < N; i++) {
      e.rig.snap({ x: x + i * 0.23 * px, z: z + i * 0.17 * px, dist, az: 17, tilt }); const a = grab(true), c = grab(false), s = new Float64Array(bw * bh);
      for (let v = 0; v < bh * B; v++) for (let u = 0; u < bw * B; u++) { const k = (v * w + u) * 4, d = c[k] + c[k + 1] + c[k + 2] - a[k] - a[k + 1] - a[k + 2]; s[((v / B) | 0) * bw + ((u / B) | 0)] += d / 3; }
      for (let k = 0; k < s.length; k++) { s[k] /= B * B; peak = Math.max(peak, s[k]); } S.push(s);
    }
    mat.visible = true; let on = 0, str = 0, chg = 0; for (let k = 0; k < bw * bh; k++) { let m = 0; for (const s of S) m += s[k] / N; if (m < 0.6) continue; let j = 0; for (let i = 1; i < N; i++) j += Math.abs(S[i][k] - S[i - 1][k]) / (N - 1); on++; str += m; chg += j; }
    e.manual = false; return { px: +px.toFixed(2), canvas: `${w}x${h}`, patches: on, strength: +(str / Math.max(1, on)).toFixed(2), change: on ? +((100 * chg) / str).toFixed(1) + '%' : '-' };
  }, [x, z, dist, tilt, plain]);
  seen += r.patches; console.log(String(dist).padStart(6), 'm', JSON.stringify(r));
}
if (!seen) { console.log(`No outlines were in view at ${at}: nothing was tested.`); process.exitCode = 1; }
if (errs.size) console.log([...errs].slice(0, 8).join('\n')); await b.close();
