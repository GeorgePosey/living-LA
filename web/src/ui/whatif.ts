import { CITY } from '../../../shared/city.ts';
import { toLat, toLon } from '../../../shared/geo.ts';
import { HARM, harmAt } from '../../../shared/shaking.ts';
import { LOCALE, METRIC } from '../../../shared/units.ts';
import { DAMAGE, kindName } from '../../../shared/whatif.ts';
import type { Engine } from '../engine/engine.ts';
import type { WhatIf } from '../live/whatif.ts';
import { h } from './dom.ts';

const WORDS = CITY.text?.quakes?.whatif;
/** A number no finer than it is known: two digits, or one below 100. */
const rough = (n: number) => { if (n < 5) return 'Few'; const s = n < 100 ? 10 : 10 ** (Math.floor(Math.log10(n)) - 1), v = Math.max(s === 10 && n < 100 ? 10 : 0, Math.round(n / s) * s); return v >= 1e6 ? `${+(v / 1e6).toFixed(1)} million` : v.toLocaleString(LOCALE); };
/** A share as odds: "1 in 4". */
export const oneIn = (p: number) => { if (p >= 0.6) return 'More than half'; if (p >= 0.4) return '1 in 2'; const n = 1 / Math.max(p, 1e-9); if (n > 1000) return 'Under 1 in 1,000'; const s = n < 10 ? 1 : n < 100 ? 5 : n < 200 ? 10 : 100; return `1 in ${(Math.round(n / s) * s).toLocaleString(LOCALE)}`; };
const dist = (km: number) => { const n = Math.max(1, Math.round(METRIC ? km : km / 1.609344)); return `${n} ${METRIC ? 'km' : n === 1 ? 'mile' : 'miles'}`; };
/** The shares told in the legend of the damage colors. */
const STEPS: [number, string][] = [[0.003, '1 in 300'], [0.01, '1 in 100'], [0.03, '1 in 30'], [0.1, '1 in 10'], [0.25, '1 in 4']];
const mix = (a: string, b: string, f: number) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - f) + parseInt(b.slice(i, i + 2), 16) * f).toString(16).padStart(2, '0')).join('');
export const harmCss = (share: number) => { const m = harmAt(share), i = Math.min(HARM.length - 2, Math.floor(m) - 1); return mix(HARM[i], HARM[i + 1], Math.min(1, m - 1 - i)); };

/** The half of the earthquake panel that asks what one would do: pick a fault, or a place and a size. */
export class WhatIfPane {
  readonly el = h('div', { class: 'qw' }); private out = h('div', { class: 'qe' }); private size = h('b', {}); private row = h('label', { class: 'qm' }); private slide: HTMLInputElement; private put: HTMLButtonElement; private busy = 0;
  constructor(private en: Engine, private w: WhatIf, /** say on the map that a place is asked for, or no longer */ private said: () => void) {
    this.slide = h('input', { type: 'range', min: String(w.low), max: String(w.top), step: '0.1', 'aria-label': 'Magnitude', oninput: () => { w.m = +this.slide.value; this.label(); const s = w.shown; if (s && !s.scenario) { cancelAnimationFrame(this.busy); this.busy = requestAnimationFrame(() => void w.own(s.q.lat, s.q.lon)); } } }) as HTMLInputElement;
    this.row.append(h('span', {}, 'Magnitude'), this.slide, this.size); this.put = h('button', { class: 'chip', onclick: () => { w.placing = !w.placing; this.label(); this.said(); } }) as HTMLButtonElement;
  }
  private label() { this.size.textContent = this.w.m.toFixed(1); this.slide.value = String(this.w.m); this.slide.setAttribute('aria-valuetext', `Magnitude ${this.w.m.toFixed(1)}`); const own = !!this.w.shown && !this.w.shown.scenario; this.row.hidden = !own && !this.w.placing; this.put.textContent = this.w.placing ? 'Click the map where it should begin' : own ? 'Move it' : 'Pick a place and a magnitude'; this.put.classList.toggle('on', this.w.placing); document.body.classList.toggle('aiming', this.w.placing); }
  /** A click on the map while a place is asked for. */
  place(x: number, z: number) { void this.w.own(toLat(z), toLon(x)); }
  render() {
    const S = this.w.meta!.scenarios;
    this.el.replaceChildren(h('h3', {}, 'Pick a fault'), h('div', { class: 'chips' }, ...S.map((s) => h('button', { 'data-s': s.id, onclick: () => { void this.w.scenario(s); } }, s.name, h('small', {}, ` ${s.m.toFixed(1)}`)))),
      h('h3', {}, 'Or make your own'), h('div', { class: 'chips' }, this.put), this.row, this.out);
    this.label(); this.draw(); if (!this.w.shown && S.length) void this.w.scenario(S[1] ?? S[0]);
  }
  draw() {
    const s = this.w.shown; this.label(); this.el.querySelectorAll('[data-s]').forEach((b) => b.classList.toggle('on', (b as HTMLElement).dataset.s === s?.scenario?.id)); if (!s) { this.out.replaceChildren(); return; }
    const { by, kinds, places } = s.harm, own = !s.scenario, view = (v: 'shaking' | 'damage', t: string) => h('button', { class: this.w.view === v ? 'on' : '', 'aria-pressed': String(this.w.view === v), onclick: () => { this.w.setView(v); } }, t);
    // types of one kind and age are told together; few buildings say little
    const K = new Map<string, [number, number]>(); for (const k of kinds) { const n = kindName(k.type), o = K.get(n) ?? [0, 0]; o[0] += k.n; o[1] += k.heavy; K.set(n, o); } const worst = [...K].filter(([, [n]]) => n >= 500).sort((a, b) => b[1][1] / b[1][0] - a[1][1] / a[1][0]);
    const soft = kinds.filter((k) => k.type.includes('.SOFT')).sort((a) => (a.type.endsWith('.PC') ? 1 : -1));
    const towns = places.filter((p) => p.n >= 1500 && p.heavy >= 5).sort((a, b) => b.heavy / b.n - a.heavy / a.n).slice(0, 5);
    const odds = (rows: [string, number][], a: string) => h('table', { class: 'chg qt' }, h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, a), h('th', { scope: 'col' }, 'Heavy damage or worse'))), h('tbody', {}, ...rows.map(([t, p]) => h('tr', {}, h('th', { scope: 'row' }, h('i', { style: `background:${harmCss(p)}` }), t), h('td', {}, oneIn(p))))));
    this.out.replaceChildren(...([
      h('h3', { class: 'qh' }, own ? `Your own, magnitude ${s.q.m.toFixed(1)}` : `${s.scenario!.name} fault, magnitude ${s.q.m.toFixed(1)}`),
      h('p', {}, own ? `The red line is the ${dist(s.length!)} of ground that would break.${s.fault ? s.fault[1] < 1.5 ? ` It is on the ${s.fault[0]} fault.` : ` The nearest fault we know of is ${s.fault[0]}, ${dist(s.fault[1])} away.` : ''}` : 'This has not happened. The shaking is a USGS scenario. The red line is the part of the fault that would break, and the star is where it would start. Many faults here slant, so that can be off the line, miles underground.'),
      h('div', { class: 'seg', role: 'group', 'aria-label': 'Color the map by' }, view('shaking', 'Shaking'), view('damage', 'Damage')),
      this.w.view === 'damage' ? h('div', { class: 'ramp' }, h('p', { class: 'quiet' }, 'Buildings with heavy damage or worse. Zoom in and each building shows the odds for its kind, not for that exact building. Those without a record keep their usual color.'), h('div', {}, ...STEPS.map(([p, t]) => h('span', {}, h('i', { style: `background:${harmCss(p)}` }), t)))) : null,
      h('table', { class: 'chg qt' }, h('thead', {}, h('tr', {}, ...['Damage', 'Buildings'].map((t) => h('th', { scope: 'col' }, t)))), h('tbody', {}, ...DAMAGE.map((d, i) => h('tr', {}, h('th', { scope: 'row' }, h('i', { style: `background:${d.css}` }), d.name, h('small', {}, d.is)), h('td', {}, rough(by[4 - i])))))),
      h('p', { class: 'quiet' }, `Estimates for ${rough(this.w.meta!.count)} buildings. The real numbers could be less than half of these, or double.`),
      odds(worst.slice(0, 6).map(([t, [n, b]]) => [t, b / n]), 'Kinds most at risk'), worst.length > 6 ? h('p', { class: 'quiet' }, `Least at risk: ${((t) => t[0].toLowerCase() + t.slice(1))(worst.at(-1)![0])}, ${oneIn(worst.at(-1)![1][1] / worst.at(-1)![1][0]).toLowerCase()}.`) : null,
      ...(soft.length === 2 && WORDS?.soft ? [h('h3', {}, 'Soft-story apartments'), h('p', { class: 'quiet' }, WORDS.soft), odds(soft.map((k) => [k.type.endsWith('.PC') ? 'Not yet strengthened' : 'Strengthened', k.heavy / k.n]).reverse() as [string, number][], 'In this earthquake')] : []),
      towns.length ? odds(towns.map((p) => [p.name, p.heavy / p.n]), 'Areas most at risk') : null,
    ].filter(Boolean) as Node[]));
  }
  how(): Node[] { return WORDS?.how?.length ? [h('details', { class: 'how' }, h('summary', {}, 'Methodology'), ...WORDS.how.flatMap(([t, p]) => [h('h3', {}, t), h('p', {}, p)]))] : []; }
}
