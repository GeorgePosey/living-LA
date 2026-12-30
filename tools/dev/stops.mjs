// The three stops of the Analysis panel, one picture each:  node tools/dev/stops.mjs <name> '<json>'   (json: {pose:[x,z,dist,az,tilt], stops, light, panel, w, h, dpr, url, clean (no time bar), click:[u,v]})
import { launch } from './browser.mjs'; import { mkdirSync } from 'node:fs';
const name = process.argv[2], o = JSON.parse(process.argv[3] ?? '{}'), w = o.w ?? 1440, h = o.h ?? 860, url = o.url ?? 'http://localhost:5174/', [x, z, dist, az, tilt] = o.pose ?? [11350, -15900, 2100, 20, 42]; mkdirSync('shots', { recursive: true });
const b = await launch(w, h), ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: o.dpr ?? 2, hasTouch: !!o.touch, isMobile: !!o.touch }), p = await ctx.newPage(), errs = new Set();
p.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/404/.test(m.text()) && errs.add(m.text().slice(0, 900))); p.on('pageerror', (e) => errs.add('PAGE ' + e.message.slice(0, 300)));
await p.addInitScript(() => { localStorage.setItem('lb.met', 'true'); localStorage.setItem('lb.feed', 'false'); });
await p.goto(`${url}#${x},${z},${dist},${az},${tilt}`, { waitUntil: 'commit' }); await p.waitForFunction(() => window.lb?.app && !document.querySelector('.boot') && !document.getElementById('b-analysis').hidden, null, { timeout: 60000 });
if (o.light !== undefined) await p.evaluate((l) => { lb.clock.setLight(l); lb.clock.preview = 'summer'; lb.clock.fire(); }, o.light);
if (o.panel !== false) await p.click('#b-analysis');
for (const s of o.stops ?? ['before', 'after', 'now']) {
  if (o.panel !== false) await p.click(`.stops button[data-s=${s}]`); else await p.evaluate((s) => lb.change.show(s), s);
  await p.waitForFunction(() => lb.change.loading === 0 && lb.e.city.pending === 0 && lb.e.city.stats().queue === 0, null, { timeout: 40000 }).catch(() => errs.add('still loading at ' + s)); await p.waitForTimeout(o.wait ?? 2500);
  if (o.click) { await p.mouse.click(w * o.click[0], h * o.click[1]); await p.waitForTimeout(600); }
  const r = await p.evaluate(() => { const e = lb.e; return { ms: +e.frameMs.toFixed(1), tier: e.tier, scale: +e.scale.toFixed(2), calls: e.r.info.render.calls, tris: +(e.r.info.render.triangles / 1e6).toFixed(2), card: document.querySelector('.panel:not([hidden])')?.innerText.replace(/\n+/g, ' | ').slice(0, 400) }; });
  if (o.clean) await p.addStyleTag({ content: '.tbar{display:none!important}' }); await p.screenshot({ path: `shots/${name}_${s}.png`, timeout: 60000 }); console.log(s, JSON.stringify(r));
}
if (errs.size) console.log([...errs].slice(0, 6).join('\n')); await b.close();
