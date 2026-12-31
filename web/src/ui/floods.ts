import { CITY } from '../../../shared/city.ts';
import { bandOf, DEEP, HURT, RARE } from '../../../shared/flood.ts';
import { LOCALE, METRIC } from '../../../shared/units.ts';
import type { FloodWarning, RainAhead } from '../../../shared/weather.ts';
import type { Engine } from '../engine/engine.ts';
import type { Flood, Scene, View } from '../live/flood.ts';
import { h } from './dom.ts';
import { rough } from './whatif.ts';

const WORDS = CITY.text?.floods, GUESS = 'Buildings (estimated)';
/** The depths of shared/flood.ts in words. */
const DEPTH = METRIC ? ['3 to 10 cm', '10 to 30 cm', '30 cm to 1 m', 'Over 1 m'] : ['1 to 4 in', '4 in to 1 ft', '1 to 3.3 ft', 'Over 3.3 ft'], LEAST = METRIC ? 'Under 3 cm' : 'Under 1 in', FOOT = METRIC ? '30 cm' : '1 ft';
const STEP = METRIC ? 10 : 12.7, inches = (mm: number) => (METRIC ? String(Math.round(mm)) : (mm / 25.4).toFixed(1));
export const rainSays = (mm: number) => (METRIC ? `${Math.round(mm)} mm` : `${(mm / 25.4).toFixed(1)} in`);
/** How often rain like this comes, no finer than it is known. */
export const often = (y: number) => { if (y < 2) return 'more often than every 2 years'; if (y >= 999) return 'less than once in 1,000 years'; const s = y < 10 ? 1 : y < 100 ? 5 : y < 300 ? 10 : 50; return `about every ${(Math.round(y / s) * s).toLocaleString(LOCALE)} years`; };
/** The same, for a column of a table. */
const span = (y: number) => (y >= 999 ? 'Over 1,000 years' : often(y).replace('about every', 'Every'));
const part = (n: number, of: number) => { const p = (n / Math.max(1, of)) * 100; return p <= 0 ? 'none' : p < 1 ? 'under 1%' : p > 99 && p < 100 ? 'over 99%' : `${Math.round(p)}%`; };
const count = (n: number) => (n ? rough(n) : 'None');
/** A forecast older than this is not shown as one, ms. */
const OLD = 6 * 3600e3, /** and warnings, which are asked for every two minutes */ STALE = 30 * 60e3;
/** "1-in-100" stays on one line. */
const whole = (t: string) => t.split(/(\d-in-\d+)/).map((q, i) => (i % 2 ? h('span', { class: 'nb' }, q) : q));
const cap = (t: string) => t[0].toUpperCase() + t.slice(1);
/** "4 PM today", or "4 AM Saturday". */
const when = (t: number, now: number, minute?: '2-digit') => { const d = (v: number) => new Date(v).toLocaleDateString('en-CA', { timeZone: CITY.tz }); return `${new Date(t).toLocaleTimeString(LOCALE, { timeZone: CITY.tz, hour: 'numeric', minute })} ${d(t) === d(now) ? 'today' : new Date(t).toLocaleDateString(LOCALE, { timeZone: CITY.tz, weekday: 'long' })}`; };
const table = (heads: string[], rows: (string | Node)[][], css?: (string | null)[]) => h('table', { class: 'chg qt qtf' }, h('thead', {}, h('tr', {}, ...heads.map((t) => h('th', { scope: 'col' }, t)))), h('tbody', {}, ...rows.map((r, i) => h('tr', {}, h('th', { scope: 'row' }, css ? h('i', css[i] === 'hatch' ? { class: 'hatch' } : { style: `background:${css[i] ?? 'transparent'}` }) : null, r[0]), ...r.slice(1).map((v) => h('td', {}, v))))));

/** The floods of the Analysis panel: the rain that is forecast, or as much as one likes, and what it could do. */
export class FloodPanel {
  readonly name = WORDS?.name ?? 'Floods'; readonly about = WORDS?.about ?? 'How rare the coming rain is, and what heavy rain could flood'; private tab: 'ahead' | 'whatif' = 'ahead'; private top = h('div', {}); private out = h('div', { class: 'qe' }); private slide: HTMLInputElement; private size = h('b', {}); private busy = 0; private last: Scene;
  constructor(private en: Engine, private f: Flood, private drawer: HTMLElement, private head: (name: string) => Node[], /** whether this is the panel on screen */ private open: () => boolean, private changed: () => void, /** the forecast and the warnings, and how old each is, ms */ private feeds: { ahead: () => RainAhead | undefined; warnings: () => { t: number; list: FloodWarning[] } | undefined; now: () => number }) {
    this.feeds = { ...feeds, ahead: () => { const a = feeds.ahead(); return a && feeds.now() - a.t < OLD ? a : undefined; } }; f.ahead = this.feeds.ahead; this.last = { kind: 'rain', mm: f.mm }; f.onShow.push(() => { this.draw(); this.changed(); });
    this.slide = h('input', { type: 'range', min: String(METRIC ? 30 : 25.4), max: String(METRIC ? 410 : 406.4), step: String(STEP), 'aria-label': 'Rain in one day', oninput: () => { f.mm = +this.slide.value; this.last = { kind: 'rain', mm: f.mm }; cancelAnimationFrame(this.busy); this.busy = requestAnimationFrame(() => void f.show(this.last)); } }) as HTMLInputElement;
  }
  private title(): string { const s = this.f.scene; return !s ? '' : s.kind === 'rain' ? `What if: ${rainSays(s.mm)} of rain in a day` : s.kind === 'ahead' ? 'Rain in the next 7 days' : `What if: the ${this.f.meta!.floods[s.flood].name} flood`; }
  // ------------------------------------------------------------ the card of a building
  says(x: number, z: number): [string, string] | null { const s = this.f.scene, a = s && this.f.at(x, z); if (!s || !a) return null; return [s.kind === 'ahead' ? 'Rain expected' : 'What if', s.kind === 'study' ? `The ${this.f.meta!.floods[s.flood].name} flood` : `${rainSays(a.mm)} of rain in ${s.kind === 'ahead' ? '24 hours' : 'a day'}. Here that comes ${often(a.years)}`]; }
  /** The rest of it: the water on its lot, and what that does to a building of its kind. Fetched, so it comes a moment later. */
  async like(id: string, x: number, z: number): Promise<[string, string][] | null> {
    const b = this.f.on ? await this.f.building(id, x, z) : null; if (!b) return null; if (b === 'lost') return [['Water on its lot', 'Could not be loaded']]; if (b.d === null) return [['Water on its lot', 'Not in the study']]; if (b.flood < 0) return [['Water on its lot', 'The study has no flood for rain this common']];
    const k = bandOf(b.d, DEEP), d = bandOf(b.p, HURT), R: [string, string][] = [['Water on its lot', k ? `${DEPTH[k - 1]}, the average over the lot` : LEAST]]; if (!k) return R; if (!b.name) return [...R, ['Damage', 'No record says what stands here']];
    return [...R, ['Building type', b.name], ['Damage', d ? `${HURT[d - 1].name} of the cost to replace it, estimated for this type` : 'Under 1%, estimated for this type']];
  }
  // ------------------------------------------------------------ the panel
  private stepBack() { const r = this.en.rig, all = { x: 0, z: 0, az: 0, tilt: 58 }; if (r.goal.dist < 60000) r.flyTo({ ...all, dist: Math.min(150000, r.far({ ...all, dist: 150000 })) }); }
  render() {
    const s = this.f.scene; if (s) this.tab = s.kind === 'ahead' ? 'ahead' : 'whatif'; const M = this.f.meta!, tab = (k: 'ahead' | 'whatif', t: string) => h('button', { role: 'tab', class: this.tab === k ? 'on' : '', 'aria-selected': String(this.tab === k), onclick: () => { if (this.tab === k) return; this.tab = k; void this.f.show(null).then(() => { this.render(); this.note(); }); } }, t);
    this.top.replaceChildren(...(this.tab === 'ahead' ? this.warned() : [h('label', { class: 'qm' }, h('span', {}, 'Rain in one day'), this.slide, this.size), h('p', { class: 'quiet' }, 'The same amount everywhere on the map. In a real storm the mountains get far more than the coast.'), h('h3', {}, 'Or one of the study’s own floods, everywhere at once'), h('div', { class: 'chips' }, ...M.floods.map((q, i) => h('button', { 'data-f': String(i), onclick: () => { this.last = { kind: 'study', flood: i }; if (this.f.view === 'rain') this.f.setView('water'); void this.f.show(this.last); } }, `${cap(q.name)} flood`)))]));
    this.drawer.replaceChildren(...this.head(this.name), h('div', { class: 'seg', role: 'tablist' }, tab('ahead', 'Forecast'), tab('whatif', 'What if')), h('div', { class: 'qw' }, this.top, this.out), ...(WORDS?.how?.length ? [h('details', { class: 'how' }, h('summary', {}, 'Methodology'), ...WORDS.how.flatMap(([t, p]) => [h('h3', {}, t), ...p.split('\n\n').map((q) => h('p', {}, q))]))] : []));
    if (s) { this.draw(); return; } this.stepBack(); if (this.tab === 'ahead' && !this.feeds.ahead()) { this.draw(); return; } void this.f.show(this.tab === 'ahead' ? { kind: 'ahead' } : this.last);
  }
  /** A new forecast, or new warnings, while the page is open. */
  fresh(k: string) {
    if (k === 'rain-ahead' && (this.f.scene?.kind === 'ahead' || (!this.f.scene && this.open() && this.tab === 'ahead'))) void this.f.show({ kind: 'ahead' });
    if (k === 'flood-warnings' && this.open() && this.tab === 'ahead') this.rewarn();
  }
  private was = ''; private age() { const w = this.feeds.warnings(), now = this.feeds.now(); return `${!!this.feeds.ahead()}|${!w || now - w.t > STALE}|${w?.list.filter((q) => !q.end || q.end > now).length}`; }
  private rewarn() { const D = () => [...this.top.querySelectorAll('details')], open = D().map((d) => d.open); this.top.replaceChildren(...this.warned()); D().forEach((d, i) => { d.open = !!open[i]; }); }
  /** Now and then: what was new when the page was opened may have grown old since, with nothing newer to take its place. */
  tick() {
    if (!this.open() || this.tab !== 'ahead' || this.age() === this.was) return; const a = this.feeds.ahead(); this.rewarn(); if (!a && this.f.scene?.kind === 'ahead') void this.f.show(null); else if (a && !this.f.scene) void this.f.show({ kind: 'ahead' });
  }
  /** What the Weather Service warns of comes before anything worked out here. */
  private warned(): Node[] {
    this.was = this.age(); const w = this.feeds.warnings(), now = this.feeds.now(), link = h('a', { href: 'https://www.weather.gov/', target: '_blank', rel: 'noopener noreferrer' }, 'weather.gov'), stale = !w || now - w.t > STALE, L = stale ? [] : w.list.filter((q) => !q.end || q.end > now), few = L.slice(0, 3);
    const one = (q: FloodWarning) => h('li', { class: q.rank > 2 ? 'bad' : '' }, h('b', {}, q.event), ` for ${q.where}${q.end ? `, until ${when(q.end, now)}` : ''}`, ...(q.all ? [h('details', {}, h('summary', {}, `All ${q.all.length} areas`), h('p', {}, q.all.map(cap).join(', ')))] : []));
    return [h('div', { class: 'warned' }, h('h3', {}, 'From the National Weather Service'), stale ? h('p', {}, 'The warnings in force could not be loaded. See ', link, '.') : L.length ? h('ul', {}, ...few.map(one)) : h('p', {}, 'No flood warning, watch or advisory is in force on this map right now.'), ...(L.length > few.length ? [h('details', {}, h('summary', {}, `${L.length - few.length} more`), h('ul', {}, ...L.slice(3).map(one)))] : []), h('p', { class: 'quiet' }, 'For your safety go by these and by ', link.cloneNode(true) as Node, ', not by the map below.'))];
  }
  private days(): Node[] {
    const a = this.feeds.ahead(); if (!a) return [h('p', {}, 'The rain forecast could not be loaded. Try again in a few minutes.')]; const today = new Date(this.feeds.now()).toLocaleDateString('en-CA', { timeZone: CITY.tz });
    const R = a.days.flatMap((t, i) => { const d = new Date(t).toLocaleDateString('en-CA', { timeZone: CITY.tz }); if (d < today) return []; const v = a.mm[i]; return [[d === today ? 'Today' : new Date(t).toLocaleDateString(LOCALE, { timeZone: CITY.tz, weekday: 'long' }), inches(Math.min(...v)), inches(v.reduce((x, y) => x + y, 0) / v.length), inches(Math.max(...v))]]; });
    return [h('h3', {}, 'The rain by day'), table([`Rain expected (${METRIC ? 'mm' : 'inches'})`, 'Least', 'Average', 'Most'], R), h('p', { class: 'quiet' }, `The least, average and most among ${a.nx * a.ny} places on this map. The colors go by the wettest 24 hours of the 7 days at each place. Forecast as of ${when(a.t, this.feeds.now(), '2-digit')}.`)];
  }
  draw() {
    if (!this.open()) return; const f = this.f, s = f.scene, S = f.sum, M = f.meta!; this.slide.value = String(f.mm); this.size.textContent = rainSays(f.mm); this.slide.setAttribute('aria-valuetext', this.size.textContent); this.slide.parentElement?.classList.toggle('off', s?.kind === 'study'); this.top.querySelectorAll('[data-f]').forEach((b) => b.classList.toggle('on', s?.kind === 'study' && (b as HTMLElement).dataset.f === String(s.flood)));
    if (!s || !S) { this.out.replaceChildren(...(f.lost ? [h('p', {}, 'The flood data could not be loaded. Try again in a few minutes.')] : []), ...(this.tab === 'ahead' ? this.days() : [])); return; }
    const view = (v: View, t: string) => h('button', { class: f.view === v ? 'on' : '', 'aria-pressed': String(f.view === v), onclick: () => f.setView(v) }, t), all = S.reach.reduce((a, b) => a + b, 0), go = (t: { n: string; x: number; z: number }) => h('button', { class: 'qgo', title: `Go to ${t.n}`, onclick: () => this.en.rig.flyTo({ x: t.x, z: t.z, dist: 9000 }) }, t.n);
    const worst = (k: 'wet' | 'bad') => S.towns.filter((t) => t.n >= 1500 && t[k] / t.n >= 0.01).sort((a, b) => b[k] / b.n - a[k] / a.n).slice(0, 5).map((t) => [go(t.t), cap(part(t[k], t.n))]);
    this.out.replaceChildren(...([
      h('div', { class: 'seg', role: 'group', 'aria-label': 'Color the map by' }, view('rain', 'Rain'), view('water', 'Water'), view('damage', 'Damage')),
      f.lost ? h('p', {}, 'Some of the flood data could not be loaded, so the map may lack its colors. Try again in a few minutes.') : null,
      ...(f.view === 'rain' ? this.rainy(s, go) : [
        h('p', {}, s.kind === 'study' ? `This is the flood with a ${M.floods[s.flood].chance * 100}% chance of happening in any one year, as if it came everywhere at once.` : '', ...(s.kind === 'study' ? [] : whole(this.reached(S.reach, all)))),
        s.kind !== 'study' && all === S.reach[0] ? null : f.view === 'water' ? table(['Water on the lot', GUESS, 'People (estimated)'], [...DEPTH.map((d, i) => [d, count(S.deep[i + 1]), count(S.people[i + 1])]).reverse()], [...DEEP.map((d) => d.css)].reverse()) : table(['Damage, as a share of the cost to replace', GUESS], [...HURT.map((d, i) => [i === HURT.length - 1 ? `${d.name} (substantial)` : d.name, count(S.hurt[i + 1])])].reverse(), [...HURT.map((d) => d.css)].reverse()),
        h('p', { class: 'key' }, h('i', { class: 'hatch' }), 'No study covers this area'),
        h('p', { class: 'quiet' }, `${f.view === 'damage' ? 'Zoom in and each building shows the estimate for its type and lot. ' : ''}${(f.view === 'water' ? WORDS?.water : WORDS?.damage) ?? 'These are estimates, not predictions.'}`),
        ...((w) => (w.length ? [h('h3', {}, 'Areas most at risk'), h('p', { class: 'quiet' }, 'By the nearest place name on the map.'), table(['', f.view === 'water' ? `Buildings with over ${FOOT}` : 'Buildings with over 10% damage'], w)] : []))(worst(f.view === 'water' ? 'wet' : 'bad')),
      ]),
      ...(s.kind === 'ahead' ? this.days() : []),
      h('label', { class: 'ly zone' }, h('input', { type: 'checkbox', checked: f.zones, onchange: (e: Event) => void f.outline((e.target as HTMLInputElement).checked) }), h('span', {}, 'Outline FEMA’s high-risk flood zones', h('em', {}, 'Where FEMA expects a flood with a 1% chance or more in any year. FEMA has mapped the whole area shown.'))),
    ].filter(Boolean) as Node[]));
  }
  private reached(R: number[], all: number) {
    const F = this.f.meta!.floods, some = F.map((q, i) => ({ q, n: R[i + 1] })).filter((x) => x.n > 0).reverse(); if (!some.length) return `Nowhere in the study’s area is this rain as rare as its smaller flood, the ${F[0].name} one, so there is no flood to show. That does not mean no flooding: streets and low spots can flood in much less rain.`;
    return `The study worked out ${F.length === 2 ? 'two floods' : `${F.length} floods`}. We show each where this rain is at least as rare: ${some.map(({ q, n }, i) => `the ${q.name} flood for ${part(n, all)} of${i ? ' them' : ' the buildings it covers'}`).join(' and ')}. Where the rain is rarer than the flood shown, the real one could be worse. ${R[0] / all >= 0.005 ? 'Elsewhere the rain is more common and the study has no flood for it, though streets can still flood.' : ''}`;
  }
  private rainy(s: Scene, go: (t: { n: string; x: number; z: number }) => Node): Node[] {
    const T = this.f.towns().map((t) => ({ t, a: this.f.at(t.x, t.z)! })).filter((q) => q.a).sort((a, b) => b.a.rare - a.a.rare || b.a.mm - a.a.mm), some = T[0]?.a.years >= 2;
    return [h('div', { class: 'ramp rare' }, h('p', { class: 'quiet' }, s.kind === 'study' ? 'How rare this rain is.' : 'How often this much rain falls in 24 hours at each place, on average, from NOAA’s tables.'), h('div', {}, ...[...RARE].reverse().map((b) => h('span', {}, h('i', { style: `background:${b.css}` }), b.name)), h('span', {}, h('i', { class: 'no' }), 'More often: no color'))),
      ...(s.kind === 'study' ? [] : some ? [h('h3', {}, 'Where it is rarest'), table(s.kind === 'ahead' ? ['', 'Rain', 'About how often'] : ['', 'About how often'], T.filter((q) => q.a.years >= 2).slice(0, 5).map(({ t, a }) => [go(t), ...(s.kind === 'ahead' ? [rainSays(a.mm)] : []), span(a.years)]))] : [h('p', {}, 'In no town on this map is this more rain than usually falls in one day every 2 years.')])];
  }
  /** While the map is colored and the panel is shut, say by what, with a way out. */
  note() {
    const old = document.getElementById('floodnote'); if (!this.f.scene || this.open()) { old?.remove(); return; } const el = old ?? h('div', { id: 'floodnote', class: 'mapnote', role: 'status' }); if (!old) document.body.append(el);
    el.replaceChildren(h('span', {}, `${this.name}: `, h('b', {}, this.title())), h('button', { onclick: () => void this.f.show(null) }, 'Clear'));
  }
}
