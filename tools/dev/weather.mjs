// The weather of several places in one visit, one picture each:  node tools/dev/weather.mjs <name> '<json>'
// json: {at:{label:[lat,lon,dist,az,tilt],…}, light:13, off:true (one reading for all, as before), radar:true, w, h, dpr, touch, url, wait}
import { launch } from './browser.mjs'; import { mkdirSync } from 'node:fs';
const name = process.argv[2], o = JSON.parse(process.argv[3] ?? '{}'), w = o.w ?? 1440, h = o.h ?? 860; mkdirSync('shots', { recursive: true });
const b = await launch(w, h), ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: o.dpr ?? 2, hasTouch: !!o.touch, isMobile: !!o.touch }), p = await ctx.newPage(), errs = new Set();
p.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/404/.test(m.text()) && errs.add(m.text().slice(0, 1200))); p.on('pageerror', (e) => errs.add('PAGE ' + e.message.slice(0, 300)));
await p.addInitScript((radar) => { localStorage.setItem('lb.met', 'true'); localStorage.setItem('lb.feed', 'false'); if (radar) localStorage.setItem('lb.layers', JSON.stringify({ radar: true })); }, !!o.radar);
await p.goto(`${o.url ?? 'http://localhost:5174/'}#0,0,60000,0,30`, { waitUntil: 'commit' }); await p.waitForFunction(() => window.lb?.app && !document.querySelector('.boot') && lb.live.env.size > 0, null, { timeout: 60000 });
if (o.light !== undefined) await p.evaluate((l) => { lb.clock.setLight(l); }, o.light); if (o.off) await p.evaluate(() => { lb.local.update = () => {}; lb.local.field = null; lb.U.uWxOn.value = 0; });
await p.addStyleTag({ content: '.tbar{display:none!important}' });
for (const [k, [lat, lon, dist, az, tilt]] of Object.entries(o.at)) {
  await p.evaluate(([lat, lon, dist, az, tilt]) => { const m = lb.e.city.meta; lb.e.rig.snap({ x: (lon - m.lon0) * m.mLon, z: -(lat - m.lat0) * m.mLat, dist, az, tilt }); }, [lat, lon, dist, az, tilt]);
  await p.waitForTimeout(700); await p.waitForFunction(() => lb.e.city.pending === 0 && lb.e.city.stats().queue === 0, null, { timeout: 40000 }).catch(() => errs.add('still loading at ' + k)); await p.waitForTimeout(o.wait ?? 5000);
  const r = await p.evaluate(() => { const w = lb.clock.weather(), U = lb.U, n = (v) => +(+v).toFixed(2); return { says: document.querySelector('.mast p:last-of-type')?.textContent, on: n(U.uWxOn.value), cloud: n(U.uCloud.value), thick: n(U.uThick.value), haze: n(U.uHaze.value), snow: n(w.snowDepthM ?? 0), rain: n(w.precipMmH ?? 0), ms: n(lb.e.frameMs), tier: lb.e.tier }; });
  await p.screenshot({ path: `shots/${name}_${k}.png`, timeout: 60000 }); console.log(k, JSON.stringify(r));
}
if (errs.size) console.log([...errs].slice(0, 6).join('\n')); await b.close();
