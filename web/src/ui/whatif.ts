import { CITY } from '../../../shared/city.ts';
import { toLat, toLon } from '../../../shared/geo.ts';
import { HARM, harmAt, LEVELS, percent } from '../../../shared/shaking.ts';
import { LOCALE, METRIC } from '../../../shared/units.ts';
import { DAMAGE, slants } from '../../../shared/whatif.ts';
import type { Engine } from '../engine/engine.ts';
import type { Hit, Shown, WhatIf } from '../live/whatif.ts';
import { h } from './dom.ts';

const WORDS = CITY.text?.quakes?.whatif;
/** What the numbers are, how far off they may be and what they do not hold. */
const sure = (n: string) => h('p', { class: 'quiet' }, `These are estimates for ${n} buildings, not predictions. ${WORDS?.note ?? 'They are based on FEMA’s method and its odds for scenario earthquakes.'} Not counted: fires, and tall buildings swaying in long, slow shaking.`);
/** Over the numbers of buildings that are worked out and not counted. */
const GUESS = 'Buildings (estimated)';
/** How the name of a kind ends where no record says what the buildings are made of. */
const UNSURE = 'material not on record';
/** A number no finer than it is known: two digits, or one below 100. */
export const rough = (n: number) => { if (n < 5) return 'Few'; const s = n < 100 ? 10 : 10 ** (Math.floor(Math.log10(n)) - 1), v = Math.max(s === 10 && n < 100 ? 10 : 0, Math.round(n / s) * s); return v >= 1e6 ? `${+(v / 1e6).toFixed(1)} million` : v.toLocaleString(LOCALE); };
const cap = (t: string) => t[0].toUpperCase() + t.slice(1);
/** How many buildings, in round numbers. */
export const about = (n: number) => { const s = n < 1000 ? 10 : 10 ** (Math.floor(Math.log10(n)) - 1), v = Math.round(n / s) * s; return n < 10 ? String(Math.round(n)) : v >= 1e6 ? `${+(v / 1e6).toFixed(1)} million` : v.toLocaleString(LOCALE); };
/** The colors of the shaking (none where it was not felt, as on the map), what the USGS expects at each and how many buildings stand there. by: buildings by whole numbers of the scale from 0. */
export const shakeTable = (by: number[], count = 'Buildings') => h('table', { class: 'chg qt qtb' }, h('thead', {}, h('tr', {}, ...['Shaking', 'Damage to expect', count].map((t) => h('th', { scope: 'col' }, t)))), h('tbody', {}, ...LEVELS.map((l, k) => ({ l, n: k === 1 ? 0 : (by[k + 1] ?? 0) + (k === 2 ? by[2] ?? 0 : 0) })).filter((q) => q.n >= 0.5).reverse().map(({ l, n }) => h('tr', {}, h('th', { scope: 'row' }, h('i', l.mmi === 'I' ? { class: 'no' } : { style: `background:${l.css}` }), l.name), h('td', {}, l.harm), h('td', {}, about(n))))));
const dist = (km: number) => { const n = Math.max(1, Math.round(METRIC ? km : km / 1.609344)); return `${n} ${METRIC ? 'km' : n === 1 ? 'mile' : 'miles'}`; };
/** The color of a share; under the first band none. */
export const harmCss = (share: number) => HARM[Math.floor(harmAt(share)) - 2]?.css ?? 'transparent';

/** The areas most at risk, the worst first. */
export const risky = (P: Shown['harm']['places']) => P.filter((p) => p.n >= 1500 && p.heavy >= 5).sort((a, b) => b.heavy / b.n - a.heavy / a.n).slice(0, 5);
const touch = () => matchMedia('(pointer:coarse)').matches;
/** The half of the earthquake panel that asks what one would do: pick a place on a fault and a size, or a scenario of the USGS. */
export class WhatIfPane {
  readonly el = h('div', { class: 'qw' }); private out = h('div', { class: 'qe' }); private size = h('b', {}); private row = h('label', { class: 'qm' }); private slide: HTMLInputElement; private put: HTMLButtonElement; private wide: HTMLButtonElement; private hint = h('p', { class: 'quiet' }); private busy = 0; /** on a phone: the panel is out of the way */ full = false;
  constructor(private en: Engine, private w: WhatIf, /** say on the map that a place is asked for, or no longer */ private said: () => void, /** show on the map where this one is, or with none all of the map */ private look: (s?: Shown) => void) {
    this.slide = h('input', { type: 'range', min: String(w.low), max: String(w.top), step: '0.1', 'aria-label': 'Magnitude', oninput: () => { w.m = +this.slide.value; this.label(); const s = w.shown; if (s?.hit) { cancelAnimationFrame(this.busy); this.busy = requestAnimationFrame(() => void w.own(s.hit!)); } } }) as HTMLInputElement;
    this.row.append(h('span', {}, 'Magnitude'), this.slide, this.size); this.put = h('button', { class: 'chip', onclick: () => { if (!w.placing) this.look(); this.aim(!w.placing, true); } }) as HTMLButtonElement; this.wide = h('button', { class: 'chip slim', onclick: () => this.aim(true, true) }, 'See the whole map') as HTMLButtonElement;
  }
  /** Ask for a place, or leave it. */
  aim(on: boolean, full = false) { this.full = full && on; this.w.aim(on); this.draw(); this.said(); }
  private label() {
    const w = this.w, s = w.shown, own = !!s?.hit, most = w.limit; this.slide.max = String(most); this.size.textContent = Math.min(most, w.m).toFixed(1); this.slide.value = String(w.m); this.slide.setAttribute('aria-valuetext', `Magnitude ${this.size.textContent}`); this.row.hidden = !own && !w.placing; this.hint.hidden = this.row.hidden;
    this.hint.textContent = w.placing ? `The light red zones are the ground above the main faults here. ${touch() ? 'Tap' : 'Click'} one to choose where your earthquake starts.` : own ? `The magnitude goes up to ${most.toFixed(1)} here, the size of the USGS scenario for this fault.` : '';
    this.put.hidden = w.placing && !s; this.put.textContent = w.placing ? 'Cancel' : own ? 'Pick another place' : 'Pick a place'; this.wide.hidden = !w.placing; document.body.classList.toggle('aiming', w.placing); document.body.classList.toggle('aimfull', w.placing && this.full);
  }
  /** A click on the map while a place is asked for. False if no zone is there. */
  place(x: number, z: number) { const t = this.w.hit(x, z, this.en.mpp * 14); if (t) this.start(t); return !!t; }
  start(t: Hit) { this.full = false; void this.w.own(t).then(() => { const n = this.w.shown; if (n?.hit === t) this.look(n); }); }
  render() {
    const S = this.w.meta!.scenarios;
    this.el.replaceChildren(h('h3', {}, 'Pick a place and a magnitude'), this.hint, this.row, h('div', { class: 'chips' }, this.put, this.wide),
      h('h3', {}, 'Pick a USGS shaking scenario'), h('div', { class: 'chips' }, ...S.map((s) => h('button', { 'data-s': s.id, onclick: () => void this.w.scenario(s).then(() => { const n = this.w.shown; if (n?.scenario === s) this.look(n); }) }, s.name, h('small', {}, ` ${s.m.toFixed(1)}`)))), this.out);
    if (!this.w.shown) this.aim(true); else this.draw();
  }
  draw() {
    const s = this.w.shown, off = !s || this.w.placing; this.label(); this.el.querySelectorAll('[data-s]').forEach((b) => b.classList.toggle('on', !off && (b as HTMLElement).dataset.s === s?.scenario?.id)); if (off) { this.out.replaceChildren(); return; }
    const { by, kinds, places, felt } = s.harm, own = !!s.hit, bad = by[3] + by[4], many = rough(bad), harm = this.w.view === 'damage', view = (v: 'shaking' | 'damage', t: string) => h('button', { class: this.w.view === v ? 'on' : '', 'aria-pressed': String(this.w.view === v), onclick: () => { this.w.setView(v); } }, t), deep = `about ${dist(s.q.deep)} down`;
    // few buildings say little, and those whose material no record gives are many kinds in one
    const worst = kinds.filter((k) => k.n >= 500 && !k.name.endsWith(UNSURE)).map((k) => [k.name, k.heavy / k.n] as [string, number]).sort((a, b) => b[1] - a[1]);
    const towns = risky(places);
    const odds = (rows: [string, number][], a: string) => h('table', { class: 'chg qt' }, h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, a), h('th', { scope: 'col' }, 'Heavy damage or worse'))), h('tbody', {}, ...rows.map(([t, p]) => h('tr', {}, h('th', { scope: 'row' }, h('i', { style: `background:${harmCss(p)}` }), t), h('td', {}, cap(percent(p)))))));
    const where = h('p', {}, `It would start at the star, ${deep}. ${slants(s.piece) ? `This fault slants. The thick red line is the upper edge of the part that would break${own ? `, ${dist(s.piece.long!)} long` : ''}, and the thin line is as far as it reaches underground.` : `The red line is the part of the fault that would break${own ? `, ${dist(s.piece.long!)} of it` : ''}.`}`);
    this.out.replaceChildren(...([
      h('h3', { class: 'qh' }, `${s.fault.name}, magnitude ${s.q.m.toFixed(1)}`, h('small', {}, own ? 'Your own earthquake on this fault' : 'A USGS shaking scenario. It has not happened.')),
      h('div', { class: 'seg', role: 'group', 'aria-label': 'Color the map by' }, view('shaking', 'Shaking'), view('damage', 'Damage')),
      ...(harm ? [
        h('div', { class: 'ramp' }, h('p', { class: 'quiet' }, 'The estimated share of buildings with heavy damage or worse. Zoom in and each building shows this for its kind, not for that exact building. Those under 0.1%, or without a record, keep their usual color.'), h('div', {}, ...HARM.map((b) => h('span', {}, h('i', { style: `background:${b.css}` }), b.name)))), where,
        h('table', { class: 'chg qt' }, h('thead', {}, h('tr', {}, ...['Damage', GUESS].map((t) => h('th', { scope: 'col' }, t)))), h('tbody', {}, ...DAMAGE.map((d, i) => h('tr', {}, h('th', { scope: 'row' }, d.name, h('small', {}, d.is)), h('td', {}, rough(by[4 - i])))))),
        sure(rough(this.w.meta!.count)),
        odds(worst.slice(0, 6), 'Kinds most at risk'), worst.length > 6 ? h('p', { class: 'quiet' }, `Least at risk: ${((t) => t[0].toLowerCase() + t.slice(1))(worst.at(-1)![0])}, ${percent(worst.at(-1)![1])}.`) : null,
        towns.length ? odds(towns.map((p) => [p.name, p.heavy / p.n]), 'Areas most at risk') : null,
      ] : [
        shakeTable(felt, GUESS), where,
        h('p', {}, `${many === 'Few' ? 'Few' : `An estimated ${many}`} buildings could have heavy damage or worse. `, h('button', { class: 'qgo', onclick: () => this.w.setView('damage') }, 'See the damage')),
        sure(rough(this.w.meta!.count)),
      ]),
    ].filter(Boolean) as Node[]));
  }
  how(): Node[] { return WORDS?.how?.length ? [h('details', { class: 'how' }, h('summary', {}, 'Methodology'), ...WORDS.how.flatMap(([t, p]) => [h('h3', {}, t), ...p.split('\n\n').map((q) => h('p', {}, q))]))] : []; }
}
