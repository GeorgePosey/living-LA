import * as THREE from 'three';
import { CITY } from '../../../shared/city.ts';
import { HM, LOCALE, METRIC } from '../../../shared/units.ts';
import { LEVELS } from '../../../shared/shaking.ts';
import type { Engine } from '../engine/engine.ts';
import type { Quake, Quakes } from '../live/quakes.ts';
import type { WhatIf } from '../live/whatif.ts';
import { h, safeUrl, svg } from './dom.ts';
import { kindName } from '../../../shared/whatif.ts';
import { WhatIfPane, oneIn } from './whatif.ts';

const WORDS = CITY.text?.quakes, STAR = 'M12 2.500l2.800 6.200 6.700.700-5 4.500 1.400 6.600L12 17.100l-5.900 3.400 1.400-6.600-5-4.500 6.700-.700z';
const POINT: Record<string, string> = { N: 'north', E: 'east', S: 'south', W: 'west' };
/** "WSW" as "west-southwest", "NE" as "northeast". */
const compass = (p: string) => (p.length === 3 ? `${POINT[p[0]]}-${POINT[p[1]]}${POINT[p[2]]}` : [...p].map((c) => POINT[c]).join(''));
const day = (t: number, month: 'long' | 'short' = 'long') => new Date(t).toLocaleDateString(LOCALE, { timeZone: CITY.tz, month, day: 'numeric', year: 'numeric' }), year = (t: number) => new Date(t).toLocaleDateString('en-US', { timeZone: CITY.tz, year: 'numeric' });
/** A distance in whole miles or kilometers: the USGS gives where one began no closer than that. */
const whole = (km: number) => { const n = Math.max(1, Math.round(METRIC ? km : km / 1.609344)); return `${n} ${METRIC ? 'km' : n === 1 ? 'mile' : 'miles'}`; };
const about = (n: number) => { const s = n < 1000 ? 10 : 10 ** (Math.floor(Math.log10(n)) - 1), v = Math.round(n / s) * s; return n < 10 ? String(n) : v >= 1e6 ? `${+(v / 1e6).toFixed(1)} million` : v.toLocaleString(LOCALE); };
const ALERT: Record<string, string> = { green: 'The USGS rated deaths and damage unlikely.', yellow: 'The USGS rated some deaths or damage possible.', orange: 'The USGS rated deaths or serious damage likely.', red: 'The USGS rated many deaths or severe damage likely.' };
export const levelOf = (m: number) => LEVELS[Math.min(LEVELS.length - 1, Math.max(0, Math.floor(m + 0.5) - 1))];

/** The earthquakes of the Analysis panel: a slider of the recent ones, the great ones from before, and what each did. */
export class QuakePanel {
  readonly name = WORDS?.name ?? 'Earthquakes'; readonly about = WORDS?.about ?? 'How hard recent earthquakes shook each place'; private el = h('div', { class: 'qe' }); private bar = h('div', { class: 'qbar' });
  private mark = h('div', { class: 'epi', 'aria-hidden': 'true', hidden: true }, svg(STAR, 26), h('b', {})); private v = new THREE.Vector3(); private tab: 'past' | 'whatif' = 'past'; private pane: WhatIfPane | null = null;
  constructor(private en: Engine, private q: Quakes, private drawer: HTMLElement, private head: (name: string) => Node[], /** whether this is the panel on screen */ private open: () => boolean, private changed: () => void, private w?: WhatIf) { q.onShow.push(() => { this.draw(); this.changed(); }); if (w) this.pane = new WhatIfPane(en, w, () => this.note()); document.querySelector('.labels')?.after(this.mark); en.onFrame.push(() => this.place()); }
  title = (q: Quake) => (q.sim ? (q.id === 'own' ? `Your own, ${q.m.toFixed(1)}` : `${q.name} ${q.m.toFixed(1)}`) : q.past ? `${q.name} ${year(q.t)}` : `Magnitude ${q.m.toFixed(1)}`);
  /** For the card of a building: how hard it was shaken. */
  says(x: number, z: number): [string, string] | null { const q = this.q.current, m = this.q.felt(x, z); if (!q || m == null) return null; const l = levelOf(m); if (q.sim) return ['What if', `${l.name} shaking here`]; return [q.past ? this.title(q) : `Quake of ${day(q.t, 'short')}`, l.mmi === 'I' ? 'Not felt here' : `${l.name} shaking here`]; }
  /** The rest of that row for a what-if: the odds for a building like this one. Fetched, so it comes a moment later. */
  async like(id: string, x: number, z: number): Promise<string | null> { const b = this.q.current?.sim ? await this.w!.building(id, x, z) : null; return b ? `${kindName(b.type)}: ${oneIn(b.heavy).toLowerCase().replace(/^1 in/, 'about 1 in')} would have heavy damage or worse` : null; }
  /** A click on the map while a place for an earthquake is asked for. */
  aimed(x: number, z: number) { if (!this.w?.placing) return false; this.pane!.place(x, z); return true; }
  private tabs(): Node[] { return this.w?.meta ? [h('div', { class: 'seg', role: 'tablist' }, ...([['past', 'Looking back'], ['whatif', 'What if']] as const).map(([k, t]) => h('button', { role: 'tab', class: this.tab === k ? 'on' : '', 'aria-selected': String(this.tab === k), onclick: () => { if (this.tab === k) return; this.tab = k; this.w!.placing = false; void this.q.show(null); this.render(); } }, t)))] : []; }
  /** From where the whole of the map is in view: one street shows one color. */
  private stepBack() { const r = this.en.rig, all = { x: 0, z: 0, az: 0, tilt: 58 }; if (r.goal.dist < 60000) r.flyTo({ ...all, dist: Math.min(150000, r.far({ ...all, dist: 150000 })) }); }
  render() {
    if (this.w?.meta && this.q.current) this.tab = this.q.current.sim ? 'whatif' : 'past';
    if (this.tab === 'whatif' && this.pane) { this.drawer.replaceChildren(...this.head(this.name), ...this.tabs(), this.pane.el, ...this.pane.how()); if (!this.q.current) this.stepBack(); this.pane.render(); return; }
    const L = this.q.recent, n = Math.max(1, L.length - 1), at = (i: number) => `left:calc(8px + (100% - 16px)*${i / n})`;
    const inp = h('input', { type: 'range', min: '0', max: String(L.length - 1), step: '1', 'aria-label': 'Earthquake', oninput: (e: Event) => void this.q.show(L[+(e.target as HTMLInputElement).value]) });
    this.bar.replaceChildren(h('div', { class: 'qs' }, ...L.map((q, i) => h('button', { style: `${at(i)};height:${Math.round(10 + (q.m - this.q.meta!.least) * 34)}px;--c:${levelOf(q.top).css}`, tabindex: '-1', title: `Magnitude ${q.m.toFixed(1)}, ${day(q.t)}`, onclick: () => void this.q.show(q) }))), inp,
      h('div', { class: 'ys' }, ...L.map((q, i) => (i && year(L[i - 1].t) === year(q.t) ? null : h('small', { style: at(i) }, `’${year(q.t).slice(2)}`))).filter(Boolean) as Node[]));
    this.drawer.replaceChildren(...this.head(this.name), ...this.tabs(), ...(L.length ? [this.bar] : []), this.el, ...(WORDS?.how?.length ? [h('details', { class: 'how' }, h('summary', {}, 'Methodology'), ...WORDS.how.flatMap(([t, p]) => [h('h3', {}, t), h('p', {}, p)]))] : []));
    if (this.q.current) { this.draw(); return; }
    this.stepBack();
    void this.q.show([...L].sort((a, b) => b.top - a.top)[0] ?? this.q.past.at(-1) ?? null);
  }
  private draw() {
    const q = this.q.current; if (this.tab === 'whatif') { if (this.open()) this.pane?.draw(); return; } if (!q || !this.open()) return; const L = this.q.recent, i = L.indexOf(q), inp = this.bar.querySelector('input'), at = this.q.at(q); this.bar.classList.toggle('off', i < 0); this.bar.querySelectorAll('.qs button').forEach((b, k) => b.classList.toggle('on', k === i));
    if (inp) { if (i >= 0) inp.value = String(i); inp.setAttribute('aria-valuetext', `${this.title(q)}, ${day(q.t)}`); }
    const where = q.from ? `${whole(q.from[0])} ${compass(q.from[1])} of ${q.from[2]}` : q.near ?? '', rows = LEVELS.map((l, k) => ({ l, n: k === 1 ? 0 : (q.by[k + 1] ?? 0) + (k === 2 ? q.by[2] ?? 0 : 0) })).filter((r) => r.n > 0).reverse(), link = q.said && safeUrl(q.said[1]);
    this.el.replaceChildren(...([
      h('h3', { class: 'qh' }, this.title(q), h('small', {}, q.past ? `Magnitude ${q.m.toFixed(1)}, ${day(q.t)}` : `${day(q.t)}, ${new Date(q.t).toLocaleTimeString(LOCALE, { timeZone: CITY.tz, ...HM })}`)),
      h('p', {}, `It began ${where}, ${whole(q.deep)} deep.${at.on ? ' ' : ' That is off this map.'}`, at.on ? h('button', { class: 'qgo', onclick: () => this.en.rig.flyTo({ x: at.x, z: at.z, dist: Math.min(this.en.rig.goal.dist, 16000) }) }, 'Go there') : null),
      q.note ? h('p', {}, `${q.note} `, link ? h('a', { href: link, target: '_blank', rel: 'noopener noreferrer' }, `Source: ${q.said![0]}`) : null) : null,
      !q.note && !q.past ? h('p', {}, ALERT[q.alert ?? ''] ?? 'The USGS did not rate its damage.') : null,
      q.felt ? h('p', {}, `${q.felt.toLocaleString(LOCALE)} people told the USGS they felt it.`) : null,
      h('table', { class: 'chg qt' }, h('thead', {}, h('tr', {}, ...['Shaking', 'Damage to expect', 'Buildings'].map((t) => h('th', { scope: 'col' }, t)))), h('tbody', {}, ...rows.map(({ l, n }) => h('tr', {}, h('th', { scope: 'row' }, h('i', { style: `background:${l.css}` }), l.name), h('td', {}, l.harm), h('td', {}, about(n)))))),
      h('p', { class: 'quiet' }, `Buildings are those on the map today${q.past ? ', and many were built since' : ''}. ${this.q.meta!.quakes.length ? `Earthquakes up to ${day(Date.parse(this.q.meta!.of + 'T20:00:00Z'))}.` : ''}`),
      this.q.past.length ? h('div', { class: 'qp' }, h('h3', {}, 'Bigger ones from before'), h('div', { class: 'chips' }, ...this.q.past.map((p) => h('button', { class: p === q ? 'on' : '', onclick: () => void this.q.show(p) }, `${p.name} ${year(p.t)}`)))) : null,
    ].filter(Boolean) as Node[]));
  }
  /** While the map is colored and the panel is shut, say by what, with a way out. */
  note() {
    const q = this.q.current, old = document.getElementById('quakenote'), w = this.w; if (w?.placing && !this.open()) { w.placing = false; document.body.classList.remove('aiming'); } if (!w?.placing && (!q || this.open())) { old?.remove(); return; } const el = old ?? h('div', { id: 'quakenote', class: 'mapnote', role: 'status' }); if (!old) document.body.append(el); if (w?.placing) { el.replaceChildren(h('span', {}, 'Click the map where the earthquake should begin'), h('button', { onclick: () => { w.placing = false; this.pane!.draw(); this.note(); } }, 'Cancel')); return; } if (!q) return;
    el.replaceChildren(h('span', {}, `${this.name}: `, h('b', {}, q.sim ? `What if: ${this.title(q)}` : q.past ? this.title(q) : `${this.title(q)}, ${day(q.t, 'short')}`)), h('button', { onclick: () => void this.q.show(null) }, 'Clear'));
  }
  /** The star over where it began. */
  private place() {
    const q = this.q.current, at = q && this.q.at(q), m = this.mark; if (!q || !at?.on) { m.hidden = true; return; } const c = this.en.canvas, v = this.v.set(at.x, Math.max(0, this.en.city.height(at.x, at.z)), at.z).project(this.en.rig.cam);
    m.hidden = v.z > 1 || Math.abs(v.x) > 1.1 || Math.abs(v.y) > 1.1; if (m.hidden) return; m.style.transform = `translate(${(((v.x + 1) / 2) * c.clientWidth).toFixed(1)}px,${(((1 - v.y) / 2) * c.clientHeight).toFixed(1)}px)`; const t = `M ${q.m.toFixed(1)}`, b = m.lastElementChild!; if (b.textContent !== t) b.textContent = t;
  }
}
