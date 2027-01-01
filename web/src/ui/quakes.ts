import * as THREE from 'three';
import { CITY } from '../../../shared/city.ts';
import { HM, LOCALE, METRIC } from '../../../shared/units.ts';
import { HARM, LEVELS, percent } from '../../../shared/shaking.ts';
import type { Engine } from '../engine/engine.ts';
import { U } from '../engine/env.ts';
import type { Quake, Quakes } from '../live/quakes.ts';
import type { Shown, WhatIf } from '../live/whatif.ts';
import { h, safeUrl, svg } from './dom.ts';
import { boxOf, onPhone, reveal } from './sheet.ts';
import { WhatIfPane, risky, shakeTable } from './whatif.ts';

const WORDS = CITY.text?.quakes, STAR = 'M12 2.500l2.800 6.200 6.700.700-5 4.500 1.400 6.600L12 17.100l-5.900 3.400 1.400-6.600-5-4.500 6.700-.700z';
const POINT: Record<string, string> = { N: 'north', E: 'east', S: 'south', W: 'west' };
/** "WSW" as "west-southwest", "NE" as "northeast". */
const compass = (p: string) => (p.length === 3 ? `${POINT[p[0]]}-${POINT[p[1]]}${POINT[p[2]]}` : [...p].map((c) => POINT[c]).join(''));
const day = (t: number, month: 'long' | 'short' = 'long') => new Date(t).toLocaleDateString(LOCALE, { timeZone: CITY.tz, month, day: 'numeric', year: 'numeric' }), year = (t: number) => new Date(t).toLocaleDateString('en-US', { timeZone: CITY.tz, year: 'numeric' });
/** A distance in whole miles or kilometers: the USGS gives where one began no closer than that. */
const whole = (km: number) => { const n = Math.max(1, Math.round(METRIC ? km : km / 1.609344)); return `${n} ${METRIC ? 'km' : n === 1 ? 'mile' : 'miles'}`; };
const ALERT: Record<string, string> = { green: 'The USGS rated deaths and damage unlikely.', yellow: 'The USGS rated some deaths or damage possible.', orange: 'The USGS rated deaths or serious damage likely.', red: 'The USGS rated many deaths or severe damage likely.' };
export const levelOf = (m: number) => LEVELS[Math.min(LEVELS.length - 1, Math.max(0, Math.floor(m + 0.5) - 1))];

/** To where most of the map lies beside the panel, unless one is that far off already: one street shows one color. */
export function stepBack(en: Engine) { const r = en.rig; r.measure(); const all = { x: 0, z: -8000, az: 0, tilt: 58 }, dist = 170000 / (1 - r.cover.right / en.canvas.clientWidth); if (r.goal.dist < 60000) r.flyTo(r.beside({ ...all, dist: Math.min(dist, r.far({ ...all, dist })) })); }
/** The earthquakes of the Analysis panel: a slider of the recent ones, the great ones from before, and what each did. */
export class QuakePanel {
  readonly name = WORDS?.name ?? 'Earthquakes'; readonly about = WORDS?.about ?? 'How hard recent earthquakes shook each place'; private el = h('div', { class: 'qe' }); private bar = h('div', { class: 'qbar' }); private big = h('div', { class: 'qp' });
  private mark = h('div', { class: 'epi', 'aria-hidden': 'true', hidden: true }, svg(STAR, 26), h('b', {})); private v = new THREE.Vector3(); private tab: 'past' | 'whatif' = 'past'; private pane: WhatIfPane | null = null;
  constructor(private en: Engine, private q: Quakes, private drawer: HTMLElement, private head: (name: string) => Node[], /** whether this is the panel on screen */ private open: () => boolean, private changed: () => void, private w?: WhatIf, /** close the panel */ private shut: () => void = () => {}) { q.onShow.push(() => { this.draw(); this.changed(); }); if (w) this.pane = new WhatIfPane(en, w, () => this.note(), (s) => { if (!s) { this.stepBack(); return; } this.look(s); if (!s.hit) reveal(this.drawer); }); document.querySelector('.labels')?.after(/* cut off at the window's edge, like the names: what reaches past it would make a phone's page wider */ h('div', { class: 'flts' }, this.mark, this.edge), this.flts); en.onFrame.push(() => this.place()); if (w) en.canvas.addEventListener('pointermove', (e) => this.over(e)); }
  title = (q: Quake) => (q.sim ? `${q.name} ${q.m.toFixed(1)}` : q.past ? `${q.name} ${year(q.t)}` : `Magnitude ${q.m.toFixed(1)}`);
  /** For the card of a building: how hard it was shaken. */
  says(x: number, z: number): [string, string] | null { const q = this.q.current, m = this.q.felt(x, z); if (!q || m == null) return null; const l = levelOf(m); if (q.sim) return ['What if', `${l.name} shaking here`]; return [q.past ? this.title(q) : `Quake of ${day(q.t, 'short')}`, l.mmi === 'I' ? 'Not felt here' : `${l.name} shaking here`]; }
  /** The rest of that row for a what-if: the odds for a building like this one. Fetched, so it comes a moment later. */
  async like(id: string, x: number, z: number): Promise<[string, string] | null> { const b = this.q.current?.sim ? await this.w!.building(id, x, z) : null; return b ? [b.name, `${b.heavy < HARM[0].from ? 'Fewer than 0.1%' : `About ${percent(b.heavy)}`} of buildings like this would have heavy damage or worse`] : null; }
  /** A click on the map while a place for an earthquake is asked for. */
  aimed(x: number, z: number) { if (!this.w?.placing) return false; if (!this.pane!.place(x, z)) { if (onPhone()) this.wide(); this.note(`No main fault there. ${this.ask()}`); } return true; }
  /** While a place is asked for, on a phone: the whole map for it, and the panel again. */
  wide() { if (!this.pane!.full) this.pane!.aim(true, true); }
  back() { this.pane!.aim(!this.w!.shown); }
  /** Whether the panel is on screen and not put away. */
  private seen() { return this.open() && !this.drawer.hidden; }
  /** The panel is back after it was put away: as it was, or from the start if what it showed was cleared meanwhile. */
  again() { if (this.q.current) this.draw(); else this.render(); }
  private ask() { return `${matchMedia('(pointer:coarse)').matches ? 'Tap' : 'Click'} a light red zone to choose where it starts`; }
  private tabs(): Node[] { return this.w?.meta ? [h('div', { class: 'seg', role: 'tablist' }, ...([['past', 'Looking back'], ['whatif', 'What if']] as const).map(([k, t]) => h('button', { role: 'tab', class: this.tab === k ? 'on' : '', 'aria-selected': String(this.tab === k), onclick: () => { if (this.tab === k) return; this.tab = k; this.w!.aim(false); document.body.classList.remove('aiming', 'aimfull'); void this.q.show(null); this.render(); this.note(); } }, t)))] : []; }
  private stepBack() { stepBack(this.en); }
  /** Another one: from where its star, what breaks and the areas most at risk are in view beside the panel. One's own starts where one looks; the map moves only if the panel covers that. */
  private look(s: Shown) {
    const c = this.en.canvas, [l, t, r, b] = this.free(), at = this.q.at(s.q), m = U.uHeightBox.value, on = ([x, n]: readonly [number, number]): [number, number] => [Math.min(m.x + m.z, Math.max(m.x, x)), Math.min(m.y + m.w, Math.max(m.y, -n))], T = this.w!.towns();
    if (s.hit) { const [X, Y, seen] = this.on(at.x, at.z); if (seen && X > l && X < r && Y > t && Y < b) return; }
    const P = [...(at.past < 25000 ? [[at.x, at.z] as [number, number]] : []), ...[...s.piece.top, ...s.piece.low].map(on), ...risky(s.harm.places).flatMap((p) => { const o = T.find((q) => q.n === p.name); return o ? [[o.x, o.z] as [number, number]] : []; })];
    const side = Math.min(60, (r - l) * 0.1); this.en.rig.flyTo(this.en.rig.frame(P, [l + side, t + 100, r - side, b - (b < c.clientHeight ? 30 : 70)], c.clientWidth, c.clientHeight, 120000));
  }
  render() {
    if (this.w?.meta && this.q.current) this.tab = this.q.current.sim ? 'whatif' : 'past';
    if (this.tab === 'whatif' && this.pane) { this.drawer.replaceChildren(...this.head(this.name), ...this.tabs(), this.pane.el, ...this.pane.how()); if (!this.q.current) this.stepBack(); this.pane.render(); return; }
    const L = this.q.recent, n = Math.max(1, L.length - 1), at = (i: number) => `left:calc(8px + (100% - 16px)*${i / n})`;
    const inp = h('input', { type: 'range', min: '0', max: String(L.length - 1), step: '1', 'aria-label': 'Earthquake', oninput: (e: Event) => void this.q.show(L[+(e.target as HTMLInputElement).value]) });
    this.bar.replaceChildren(h('div', { class: 'qs' }, ...L.map((q, i) => h('button', { style: `${at(i)};height:${Math.round(10 + (q.m - this.q.meta!.least) * 34)}px;--c:${levelOf(q.top).css}`, tabindex: '-1', title: `Magnitude ${q.m.toFixed(1)}, ${day(q.t)}`, onclick: () => void this.q.show(q) }))), inp,
      h('div', { class: 'ys' }, ...L.map((q, i) => (i && year(L[i - 1].t) === year(q.t) ? null : h('small', { style: at(i) }, `’${year(q.t).slice(2)}`))).filter(Boolean) as Node[]));
    this.big.replaceChildren(h('h3', {}, 'Bigger ones from before'), h('div', { class: 'chips' }, ...this.q.past.map((p) => h('button', { onclick: () => void this.q.show(p).then(() => reveal(this.drawer)) }, `${p.name} ${year(p.t)}`))));
    this.drawer.replaceChildren(...this.head(this.name), ...this.tabs(), ...(L.length ? [this.bar] : []), ...(this.q.past.length ? [this.big] : []), this.el, ...(WORDS?.how?.length ? [h('details', { class: 'how' }, h('summary', {}, 'Methodology'), ...WORDS.how.flatMap(([t, p]) => [h('h3', {}, t), h('p', {}, p)]))] : []));
    if (this.q.current) { this.draw(); return; }
    this.stepBack();
    void this.q.show([...L].sort((a, b) => b.top - a.top)[0] ?? this.q.past.at(-1) ?? null);
  }
  private draw() {
    const q = this.q.current; if (this.tab === 'whatif') { if (this.open()) this.pane?.draw(); return; } if (!q || !this.open()) return; const L = this.q.recent, i = L.indexOf(q), inp = this.bar.querySelector('input'), at = this.q.at(q); this.bar.classList.toggle('off', i < 0); this.bar.querySelectorAll('.qs button').forEach((b, k) => b.classList.toggle('on', k === i)); this.big.querySelectorAll('button').forEach((b, k) => b.classList.toggle('on', this.q.past[k] === q));
    if (inp) { if (i >= 0) inp.value = String(i); inp.setAttribute('aria-valuetext', `${this.title(q)}, ${day(q.t)}`); }
    const where = q.from ? `${whole(q.from[0])} ${compass(q.from[1])} of ${q.from[2]}` : q.near ?? '', link = q.said && safeUrl(q.said[1]);
    this.el.replaceChildren(...([
      h('h3', { class: 'qh' }, this.title(q), h('small', {}, q.past ? `Magnitude ${q.m.toFixed(1)}, ${day(q.t)}` : `${day(q.t)}, ${new Date(q.t).toLocaleTimeString(LOCALE, { timeZone: CITY.tz, ...HM })}`)),
      h('p', {}, `It began ${where}, ${whole(q.deep)} deep.${at.on ? ' ' : ` That is ${whole(at.past / 1000)} past the edge of this map.`}`, at.on ? h('button', { class: 'qgo', onclick: () => this.en.rig.flyTo(this.en.rig.beside({ ...this.en.rig.goal, x: at.x, z: at.z, dist: Math.min(this.en.rig.goal.dist, 16000) })) }, 'Go there') : null),
      q.note ? h('p', {}, `${q.note} `, link ? h('a', { href: link, target: '_blank', rel: 'noopener noreferrer' }, `Source: ${q.said![0]}`) : null) : null,
      !q.note && !q.past ? h('p', {}, ALERT[q.alert ?? ''] ?? 'The USGS did not rate its damage.') : null,
      q.felt ? h('p', {}, `${q.felt.toLocaleString(LOCALE)} people told the USGS they felt it.`) : null,
      shakeTable(q.by),
      h('p', { class: 'quiet' }, `Buildings are those on the map today${q.past ? ', and many were built since' : ''}. ${this.q.meta!.quakes.length ? `Earthquakes up to ${day(Date.parse(this.q.meta!.of + 'T20:00:00Z'))}.` : ''}`),
    ].filter(Boolean) as Node[]));
  }
  /** While the map is colored and the panel is shut, say by what, with a way out. */
  note(say?: string) {
    const q = this.q.current, old = document.getElementById('quakenote'), w = this.w; if (w?.placing && !this.open()) { w.aim(false); document.body.classList.remove('aiming', 'aimfull'); } if (!w?.placing && (!q || this.seen())) { old?.remove(); return; } const el = old ?? h('div', { id: 'quakenote', class: 'mapnote', role: 'status' }); if (!old) document.body.append(el); if (w?.placing) { el.replaceChildren(h('span', {}, say ?? this.ask()), ...(w.shown || this.pane!.full ? [h('button', { onclick: () => this.back() }, w.shown ? 'Cancel' : 'Back')] : [])); return; } if (!q) return;
    el.replaceChildren(h('span', {}, `${this.name}: `, h('b', {}, q.sim ? `What if: ${this.title(q)}` : q.past ? this.title(q) : `${this.title(q)}, ${day(q.t, 'short')}`)), h('button', { onclick: () => void this.q.show(null) }, 'Clear'));
  }
  /** A place on the ground as pixels, and whether it is in view. */
  private on(x: number, z: number): [number, number, boolean] { const c = this.en.canvas, v = this.v.set(x, Math.max(0, this.en.city.height(x, z)), z).project(this.en.rig.cam), X = ((v.x + 1) / 2) * c.clientWidth, Y = ((1 - v.y) / 2) * c.clientHeight; return [X, Y, v.z < 1 && Math.abs(v.x) < 1 && Math.abs(v.y) < 1]; }
  /** The part of the screen the panel leaves free: left, top, right, bottom. */
  private free() { const c = this.en.canvas, w = c.clientWidth, t = c.clientHeight, r = boxOf(this.drawer); if (!r.width) return [0, 0, w, t]; return r.width > w * 0.7 ? [0, 0, w, r.top] : [0, 0, r.left, t]; }
  /** The star over where it began, also where that is a little past the edge of the map; and when it is out of view, an arrow to it. */
  private place() {
    if (this.count++ % 20 === 0) { this.room = this.free(); if (onPhone()) { const R = (s: string) => document.querySelector(s)?.getBoundingClientRect(), card = R('.panel'); /* the title steps aside while the panel is open */ this.room[1] = Math.max(0, ...['.rail', ...(this.seen() ? [] : ['.mast', '#quakenote'])].map((s) => R(s)?.bottom ?? 0)); if (card?.height) this.room[3] = Math.min(this.room[3], card.top); } this.box = this.drawer.getBoundingClientRect(); } this.names(); const q = this.w?.placing ? null : this.q.current, at = q && this.q.at(q), m = this.mark, e = this.edge; if (!q || !at) { m.hidden = e.hidden = true; return; } 
    const [X, Y, seen] = this.on(at.x, at.z), [l, t, r, b] = this.room, near = at.past < 25000, t1 = `M ${q.m.toFixed(1)}`; m.hidden = !near || !seen; if (!m.hidden) { m.style.transform = `translate(${X.toFixed(1)}px,${Y.toFixed(1)}px)`; const n = m.lastElementChild!; if (n.textContent !== t1) n.textContent = t1; }
    e.hidden = (near && seen && X > l && X < r && Y > t && Y < b) || (!this.seen() && !near) || (onPhone() && b - t < 70); /* the panel is pulled up: no room for it */ if (e.hidden) return;
    e.disabled = !near; // one far away has no star to go to
    // which way it lies: on screen if it is in front, else by the compass
    const cx = (l + r) / 2, cy = (t + b) / 2, p = this.en.rig.pose, a = Math.atan2(at.x - p.x, p.z - at.z) - (p.az * Math.PI) / 180, [dx, dy] = seen || this.v.z < 1 ? [X - cx, Y - cy] : [Math.sin(a), -Math.cos(a)], k = Math.min(((r - l) / 2 - 84) / Math.max(1e-6, Math.abs(dx)), dy < 0 ? ((b - t) / 2 - (t ? 30 : 96)) / -dy : ((b - t) / 2 - 78) / Math.max(1e-6, dy));
    let ex = cx + dx * k, ey = cy + dy * k; if (onPhone()) { const w = e.offsetWidth / 2 + 8, g = e.offsetHeight / 2 + 8; ex = Math.max(l + w, Math.min(r - w, ex)); ey = Math.max(t + g, Math.min(b - g, ey)); } // all of it in sight
    e.style.transform = `translate(${ex.toFixed(1)}px,${ey.toFixed(1)}px) translate(-50%,-50%)`; (e.firstElementChild as HTMLElement).style.transform = `rotate(${(Math.atan2(dy, dx) * 180) / Math.PI}deg)`;
    const say = `${t1} ${q.sim ? 'starts' : 'began'} here${at.on ? '' : `, ${whole(at.past / 1000)} past the edge of the map`}`, n = e.lastElementChild!; if (n.textContent !== say) n.textContent = say;
  }
  private room = [0, 0, 1, 1]; private box = new DOMRect(); private count = 0; private edge: HTMLButtonElement = h('button', { class: 'edge', hidden: true, onclick: () => { const q = this.q.current; if (!q) return; this.go(q); } }, svg('M4 12h14M12 5l7 7-7 7', 18), h('span', {})) as HTMLButtonElement;
  /** Fly to where one began, with the star in the middle of what the panel leaves free. */
  private go(q: Quake) {
    const at = this.q.at(q), g = this.en.rig.goal, c = this.en.canvas; if (at.past && this.free()[3] < c.clientHeight) this.shut(); // on a phone the panel would cover it, and the map does not go far enough to move it up
    const dist = Math.max(g.dist, at.past * 7), [l, t, r, b] = this.free(), a = (g.az * Math.PI) / 180, m = (this.en.mpp * dist) / this.en.rig.pose.dist, X = ((l + r - c.clientWidth) / 2) * m, Y = (((t + b - c.clientHeight) / 2) * m) / Math.sin((g.tilt * Math.PI) / 180);
    this.en.rig.flyTo({ x: at.x - X * Math.cos(a) + Y * Math.sin(a), z: at.z - X * Math.sin(a) - Y * Math.cos(a), dist });
  }
  /** While a place is asked for, the name of each fault, to click as well. Those that would lie over another are left out. */
  private flts = h('div', { class: 'flts' }); private tags: { el: HTMLElement; x: number; z: number; w: number }[] = [];
  private names() {
    const w = this.w, on = !!w?.placing; if (this.flts.hidden !== !on) this.flts.hidden = !on; if (!on) return;
    if (!this.tags.length) this.tags = w!.faults.flatMap((f) => { const n = f.top.length, P = f.top.flatMap((p, i) => { const q = f.low[i], c = i ? f.top[i - 1] : p, d = i ? f.low[i - 1] : q, m = (k: number) => (p[k] + q[k] + c[k] + d[k]) / 4; return i ? [w!.hit(m(0), -m(1))].filter((t) => t?.f === f) : []; }), t = P[P.length >> 1]; if (!t || n < 2) return []; const el = h('button', { class: 'flt', 'aria-label': `Start it on the ${f.name} fault, up to magnitude ${f.m.toFixed(1)}`, onclick: () => this.pane!.start(t) }, f.name); this.flts.append(el); return [{ el, x: t.at.x, z: -t.at.n, w: 0 }]; });
    const got: [number, number, number][] = []; for (const t of this.tags) { t.w ||= t.el.offsetWidth; const [X, Y, seen] = this.on(t.x, t.z), show = seen && !(X + t.w / 2 > this.box.left && X - t.w / 2 < this.box.right && Y + 12 > this.box.top && Y - 12 < this.box.bottom) && !got.some(([x, y, v]) => Math.abs(x - X) < (v + t.w) / 2 + 4 && Math.abs(y - Y) < 24); t.el.style.visibility = show ? 'visible' : 'hidden'; if (!show) continue; got.push([X, Y, t.w]); t.el.style.transform = `translate(${X.toFixed(1)}px,${Y.toFixed(1)}px) translate(-50%,-50%)`; }
  }
  /** The fault under the pointer, said in the note. */
  private over(e: PointerEvent) { const w = this.w; if (!w?.placing || e.pointerType !== 'mouse' || e.buttons) return; const p = this.en.city.ground(this.en.rig.ray(e.clientX, e.clientY)), t = p && w.hit(p.x, p.z, this.en.mpp * 14); this.en.canvas.classList.toggle('hit', !!t); if (t?.f.name === this.under) return; this.under = t?.f.name; this.note(t ? `${t.f.name} fault, up to magnitude ${t.f.m.toFixed(1)}` : undefined); }
  private under?: string;
}
