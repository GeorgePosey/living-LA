import { CITY } from '../../../shared/city.ts';
import { toLat, toLon } from '../../../shared/geo.ts';
import { HARM, harmAt, LEVELS } from '../../../shared/shaking.ts';
import { LOCALE, METRIC } from '../../../shared/units.ts';
import { DAMAGE } from '../../../shared/whatif.ts';
import type { Engine } from '../engine/engine.ts';
import { type Hit, slants, type WhatIf } from '../live/whatif.ts';
import { h } from './dom.ts';

const WORDS = CITY.text?.quakes?.whatif;
/** How the name of a kind ends where no record says what the buildings are made of. */
const UNSURE = 'material not on record';
/** A number no finer than it is known: two digits, or one below 100. */
const rough = (n: number) => { if (n < 5) return 'Few'; const s = n < 100 ? 10 : 10 ** (Math.floor(Math.log10(n)) - 1), v = Math.max(s === 10 && n < 100 ? 10 : 0, Math.round(n / s) * s); return v >= 1e6 ? `${+(v / 1e6).toFixed(1)} million` : v.toLocaleString(LOCALE); };
/** A share as odds: "1 in 4". */
export const oneIn = (p: number) => { if (p >= 0.6) return 'More than half'; if (p >= 0.4) return '1 in 2'; const n = 1 / Math.max(p, 1e-9); if (n > 1000) return 'Under 1 in 1,000'; const s = n < 10 ? 1 : n < 100 ? 5 : n < 200 ? 10 : 100; return `1 in ${(Math.round(n / s) * s).toLocaleString(LOCALE)}`; };
/** How many buildings, in round numbers. */
export const about = (n: number) => { const s = n < 1000 ? 10 : 10 ** (Math.floor(Math.log10(n)) - 1), v = Math.round(n / s) * s; return n < 10 ? String(Math.round(n)) : v >= 1e6 ? `${+(v / 1e6).toFixed(1)} million` : v.toLocaleString(LOCALE); };
/** The colors of the shaking, what the USGS expects at each and how many buildings stand there. by: buildings by whole numbers of the scale from 0. */
export const shakeTable = (by: number[]) => h('table', { class: 'chg qt' }, h('thead', {}, h('tr', {}, ...['Shaking', 'Damage to expect', 'Buildings'].map((t) => h('th', { scope: 'col' }, t)))), h('tbody', {}, ...LEVELS.map((l, k) => ({ l, n: k === 1 ? 0 : (by[k + 1] ?? 0) + (k === 2 ? by[2] ?? 0 : 0) })).filter((q) => q.n >= 0.5).reverse().map(({ l, n }) => h('tr', {}, h('th', { scope: 'row' }, h('i', { style: `background:${l.css}` }), l.name), h('td', {}, l.harm), h('td', {}, about(n))))));
const dist = (km: number) => { const n = Math.max(1, Math.round(METRIC ? km : km / 1.609344)); return `${n} ${METRIC ? 'km' : n === 1 ? 'mile' : 'miles'}`; };
/** The shares told in the legend of the damage colors. */
const STEPS: [number, string][] = [[0.003, '1 in 300'], [0.01, '1 in 100'], [0.03, '1 in 30'], [0.1, '1 in 10'], [0.25, '1 in 4']];
const mix = (a: string, b: string, f: number) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - f) + parseInt(b.slice(i, i + 2), 16) * f).toString(16).padStart(2, '0')).join('');
export const harmCss = (share: number) => { const m = harmAt(share), i = Math.min(HARM.length - 2, Math.floor(m) - 1); return mix(HARM[i], HARM[i + 1], Math.min(1, m - 1 - i)); };

const touch = () => matchMedia('(pointer:coarse)').matches;
/** The half of the earthquake panel that asks what one would do: pick a place on a fault and a size, or a scenario of the USGS. */
export class WhatIfPane {
  readonly el = h('div', { class: 'qw' }); private out = h('div', { class: 'qe' }); private size = h('b', {}); private row = h('label', { class: 'qm' }); private slide: HTMLInputElement; private put: HTMLButtonElement; private wide: HTMLButtonElement; private hint = h('p', { class: 'quiet' }); private busy = 0; /** on a phone: the panel is out of the way */ full = false;
  constructor(private en: Engine, private w: WhatIf, /** say on the map that a place is asked for, or no longer */ private said: () => void) {
    this.slide = h('input', { type: 'range', min: String(w.low), max: String(w.top), step: '0.1', 'aria-label': 'Magnitude', oninput: () => { w.m = +this.slide.value; this.label(); const s = w.shown; if (s?.hit) { cancelAnimationFrame(this.busy); this.busy = requestAnimationFrame(() => void w.own(s.hit!)); } } }) as HTMLInputElement;
    this.row.append(h('span', {}, 'Magnitude'), this.slide, this.size); this.put = h('button', { class: 'chip', onclick: () => this.aim(!w.placing, true) }) as HTMLButtonElement; this.wide = h('button', { class: 'chip slim', onclick: () => this.aim(true, true) }, 'See the whole map') as HTMLButtonElement;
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
  start(t: Hit) { this.full = false; void this.w.own(t); }
  render() {
    const S = this.w.meta!.scenarios;
    this.el.replaceChildren(h('h3', {}, 'Pick a place and a magnitude'), this.hint, this.row, h('div', { class: 'chips' }, this.put, this.wide),
      h('h3', {}, 'Pick a USGS shaking scenario'), h('div', { class: 'chips' }, ...S.map((s) => h('button', { 'data-s': s.id, onclick: () => { void this.w.scenario(s); } }, s.name, h('small', {}, ` ${s.m.toFixed(1)}`)))), this.out);
    if (!this.w.shown) this.aim(true); else this.draw();
  }
  draw() {
    const s = this.w.shown, off = !s || this.w.placing; this.label(); this.el.querySelectorAll('[data-s]').forEach((b) => b.classList.toggle('on', !off && (b as HTMLElement).dataset.s === s?.scenario?.id)); if (off) { this.out.replaceChildren(); return; }
    const { by, kinds, places, felt } = s.harm, own = !!s.hit, bad = by[3] + by[4], many = rough(bad), harm = this.w.view === 'damage', view = (v: 'shaking' | 'damage', t: string) => h('button', { class: this.w.view === v ? 'on' : '', 'aria-pressed': String(this.w.view === v), onclick: () => { this.w.setView(v); } }, t), deep = `about ${dist(s.q.deep)} down`;
    // few buildings say little, and those whose material no record gives are many kinds in one
    const worst = kinds.filter((k) => k.n >= 500 && !k.name.endsWith(UNSURE)).map((k) => [k.name, k.heavy / k.n] as [string, number]).sort((a, b) => b[1] - a[1]);
    const towns = places.filter((p) => p.n >= 1500 && p.heavy >= 5).sort((a, b) => b.heavy / b.n - a.heavy / a.n).slice(0, 5);
    const odds = (rows: [string, number][], a: string) => h('table', { class: 'chg qt' }, h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, a), h('th', { scope: 'col' }, 'Heavy damage or worse'))), h('tbody', {}, ...rows.map(([t, p]) => h('tr', {}, h('th', { scope: 'row' }, h('i', { style: `background:${harmCss(p)}` }), t), h('td', {}, oneIn(p))))));
    const where = h('p', {}, `It would start at the star, ${deep}. ${slants(s.piece) ? `This fault slants. The thick red line is the upper edge of the part that would break${own ? `, ${dist(s.piece.long!)} long` : ''}, and the thin line is as far as it reaches underground.` : `The red line is the part of the fault that would break${own ? `, ${dist(s.piece.long!)} of it` : ''}.`}`);
    this.out.replaceChildren(...([
      h('h3', { class: 'qh' }, `${s.fault.name}, magnitude ${s.q.m.toFixed(1)}`, h('small', {}, own ? 'Your own earthquake on this fault' : 'A USGS shaking scenario. It has not happened.')),
      h('div', { class: 'seg', role: 'group', 'aria-label': 'Color the map by' }, view('shaking', 'Shaking'), view('damage', 'Damage')),
      ...(harm ? [
        h('div', { class: 'ramp' }, h('p', { class: 'quiet' }, 'Buildings with heavy damage or worse. Zoom in and each building shows the odds for its kind, not for that exact building. Those with odds under 1 in 1,000, or without a record, keep their usual color.'), h('div', {}, ...STEPS.map(([p, t]) => h('span', {}, h('i', { style: `background:${harmCss(p)}` }), t)))), where,
        h('table', { class: 'chg qt' }, h('thead', {}, h('tr', {}, ...['Damage', 'Buildings'].map((t) => h('th', { scope: 'col' }, t)))), h('tbody', {}, ...DAMAGE.map((d, i) => h('tr', {}, h('th', { scope: 'row' }, d.name, h('small', {}, d.is)), h('td', {}, rough(by[4 - i])))))),
        h('p', { class: 'quiet' }, `Estimates for ${rough(this.w.meta!.count)} buildings. The real numbers could be less than half of these, or double.`),
        odds(worst.slice(0, 6), 'Kinds most at risk'), worst.length > 6 ? h('p', { class: 'quiet' }, `Least at risk: ${((t) => t[0].toLowerCase() + t.slice(1))(worst.at(-1)![0])}, ${oneIn(worst.at(-1)![1]).toLowerCase()}.`) : null,
        towns.length ? odds(towns.map((p) => [p.name, p.heavy / p.n]), 'Areas most at risk') : null,
      ] : [
        shakeTable(felt), where,
        h('p', {}, `${many === 'Few' ? 'Few' : `About ${many}`} buildings would have heavy damage or worse. `, h('button', { class: 'qgo', onclick: () => this.w.setView('damage') }, 'See the damage')),
        h('p', { class: 'quiet' }, `The real number could be less than half of this, or double. The table counts the ${rough(this.w.meta!.count)} buildings we have records for.`),
      ]),
    ].filter(Boolean) as Node[]));
  }
  how(): Node[] { return WORDS?.how?.length ? [h('details', { class: 'how' }, h('summary', {}, 'Methodology'), ...WORDS.how.flatMap(([t, p]) => [h('h3', {}, t), h('p', {}, p)]))] : []; }
}
