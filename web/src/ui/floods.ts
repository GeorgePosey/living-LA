import { CITY } from '../../../shared/city.ts';
import * as THREE from 'three';
import { aheadAt, bandOf, DEEP, FALL, floodAt, HURT, rainAll, rainDays, RARE, RISK, SOAK, soakAt } from '../../../shared/flood.ts';
import { toLat, toLon, toX, toZ } from '../../../shared/geo.ts';
import { HM, LOCALE, METRIC } from '../../../shared/units.ts';
import type { FloodRisk, FloodWarning, RainAhead, RiskDay } from '../../../shared/weather.ts';
import type { Engine } from '../engine/engine.ts';
import type { Flood, Report, Scene, Storm, Town, View } from '../live/flood.ts';
import { h, svg } from './dom.ts';
import { boxOf, onPhone } from './sheet.ts';
import { stepBack } from './quakes.ts';
import { rough } from './whatif.ts';

const WORDS = CITY.text?.floods, GUESS = 'Buildings (estimated)';
/** The depths of shared/flood.ts in words. */
const DEPTH = METRIC ? ['3 to 10 cm', '10 to 30 cm', '30 cm to 1 m', 'Over 1 m'] : ['1 to 4 in', '4 in to 1 ft', '1 to 3.3 ft', 'Over 3.3 ft'], LEAST = METRIC ? 'Under 3 cm' : 'Under 1 in', FOOT = METRIC ? '30 cm' : '1 ft';
const STEP = METRIC ? 10 : 12.7, inches = (mm: number) => (METRIC ? String(Math.round(mm)) : (mm / 25.4).toFixed(1));
export const rainSays = (mm: number) => (METRIC ? `${Math.round(mm)} mm` : `${(mm / 25.4).toFixed(1)} in`);
/** How often rain like this comes, no finer than it is known. */
export const often = (y: number) => { if (y < 2) return 'more often than every 2 years'; if (y >= 999) return 'less than once in 1,000 years'; const s = y < 10 ? 1 : y < 100 ? 5 : y < 300 ? 10 : 50; return `about once in ${(Math.round(y / s) * s).toLocaleString(LOCALE)} years`; };
/** The same, for a column of a table. */
const span = (y: number) => (y < 2 ? 'Under 2 years' : y >= 999 ? 'Over 1,000 years' : often(y).replace('about once in ', ''));
/** The same within a sentence. */
const rainOut = (mm: number) => (METRIC ? `${Math.round(mm)} mm` : `${(mm / 25.4).toFixed(1)} inches`);
const part = (n: number, of: number) => { const p = (n / Math.max(1, of)) * 100; return p <= 0 ? 'none' : p >= 100 ? 'all' : p < 0.05 ? 'almost none' : p > 99.95 ? 'almost all' : p < 1 ? 'under 1%' : p > 99 && p < 100 ? 'over 99%' : `${Math.round(p)}%`; };
const count = (n: number) => (n ? rough(n) : 'None');
type Span = { from: number; to: number };
/** A forecast older than this is not shown as one, ms. */
const OLD = 6 * 3600e3, /** and warnings, which are asked for every two minutes */ STALE = 30 * 60e3;
/** Under this in the wettest place it counts as no rain at all, mm in 24 hours; and a step of the forecast with less than this over the map is a dry one. */
const DAMP = 2.5, DRY = 1;
/** The floods of the study by size, as people speak of them, and with their odds. */
const sizes = (n: number) => (n === 2 ? ['smaller', 'bigger'] : n === 3 ? ['smallest', 'middle', 'biggest'] : []);
const cap = (t: string) => t[0].toUpperCase() + t.slice(1);
/** "4 PM today", or "4 AM Saturday". */
/** A time of day and the day it is on. The minutes are said where there are any: a warning to 12:45 AM does not end at 12. */
const when = (t: number, now: number, minute: '2-digit' | undefined = t % 36e5 ? '2-digit' : undefined) => { const d = (v: number) => new Date(v).toLocaleDateString('en-CA', { timeZone: CITY.tz }); return `${new Date(t).toLocaleTimeString(LOCALE, { timeZone: CITY.tz, hour: 'numeric', minute })} ${d(t) === d(now) ? 'today' : new Date(t).toLocaleDateString(LOCALE, { timeZone: CITY.tz, weekday: 'long' })}`; };
const table = (heads: string[], rows: (string | Node)[][], css?: (string | null)[], kind = '') => h('table', { class: `chg qt qtf ${kind}` }, h('thead', {}, h('tr', {}, ...heads.map((t) => h('th', { scope: 'col' }, t)))), h('tbody', {}, ...rows.map((r, i) => h('tr', {}, h('th', { scope: 'row' }, css ? h('i', css[i] === 'hatch' ? { class: 'hatch' } : { style: `background:${css[i] ?? 'transparent'}` }) : null, r[0]), ...r.slice(1).map((v) => h('td', {}, v))))));

/** The colors of one day's rain in words. */
const FALLS = METRIC ? ['2.5 to 10 mm', '10 to 25 mm', '25 to 50 mm', '50 to 75 mm', '75 to 100 mm', '100 to 150 mm', 'Over 150 mm'] : ['0.1 to 0.5 in', '0.5 to 1 in', '1 to 2 in', '2 to 3 in', '3 to 4 in', '4 to 6 in', 'Over 6 in'];
/** The colors of a storm's rain in words. */
const SOAKED = METRIC ? ['25 to 50 mm', '50 to 75 mm', '75 to 100 mm', '100 to 150 mm', '150 to 200 mm', '200 to 250 mm', 'Over 250 mm'] : ['1 to 2 in', '2 to 3 in', '3 to 4 in', '4 to 6 in', '6 to 8 in', '8 to 10 in', 'Over 10 in'];
const on = (t: number, o: Intl.DateTimeFormatOptions) => new Date(t).toLocaleDateString(LOCALE, { timeZone: CITY.tz, ...o }), full = (d: string) => on(Date.parse(`${d}T20:00:00Z`), { month: 'long', day: 'numeric', year: 'numeric' });
/** The days of a storm: "February 4 to 6, 2024", or "November 30 to December 2, 2026". */
export const dates = (s: Storm) => { const a = s.t, b = s.to - 864e5, y = (t: number) => on(t, { year: 'numeric' }), m = (t: number) => on(t, { month: 'long' }), d = (t: number) => on(t, { day: 'numeric' }), A = METRIC ? `${d(a)}${m(a) === m(b) ? '' : ` ${m(a)}`}` : `${m(a)} ${d(a)}`, B = METRIC ? `${d(b)} ${m(b)} ${y(b)}` : `${m(a) === m(b) ? '' : `${m(b)} `}${d(b)}, ${y(b)}`; return `${A}${y(a) === y(b) ? '' : METRIC ? ` ${y(a)}` : `, ${y(a)}`} to ${B}`; };
const many = (n: number, one: string, more = `${one}s`) => `${n.toLocaleString(LOCALE)} ${n === 1 ? one : more}`;
/** Dollars as one says them: $4.9 million, $160,000. */
const money = (n: number) => (n >= 1e6 ? `$${(n / 1e6).toFixed(1)} million` : `$${(Math.round(n / 1000) * 1000).toLocaleString(LOCALE)}`);

/** The floods of the Analysis panel: storms that are over, the rain that is forecast, or as much as one likes, and what it could do. */
export class FloodPanel {
  readonly name = WORDS?.name ?? 'Floods'; readonly about = WORDS?.about ?? 'How rare the coming rain is, and what heavy rain could flood'; private tab: 'past' | 'ahead' | 'whatif' = 'ahead'; private bar = h('div', { class: 'qbar' }); /** the storm looked at last */ private one = ''; private top = h('div', {}); private out = h('div', { class: 'qe' }); private slide: HTMLInputElement; private size = h('b', {}); private busy = 0; private last: Scene;
  constructor(private en: Engine, private f: Flood, private drawer: HTMLElement, private head: (name: string) => Node[], /** whether this is the panel on screen */ private open: () => boolean, private changed: () => void, /** the forecast and the warnings, and how old each is, ms */ private feeds: { ahead: () => RainAhead | undefined; risk: () => FloodRisk | undefined; warnings: () => { t: number; list: FloodWarning[] } | undefined; now: () => number }, /** on a phone: put the panel away */ private tuck: () => void = () => {}) {
    this.feeds = { ...feeds, ahead: () => { const a = feeds.ahead(); return a && feeds.now() - a.t < OLD ? a : undefined; }, risk: () => { const r = feeds.risk(), now = feeds.now(); if (!r || now - r.t > OLD) return undefined; if (this.left?.of !== r || this.left.days.some((d) => d.to <= now)) this.left = { of: r, t: r.t, days: r.days.filter((d) => d.to > now) }; return this.left; } }; f.ahead = this.feeds.ahead; f.risk = this.feeds.risk; f.rains = () => { const a = this.feeds.ahead(); return a ? rainDays(a, this.feeds.now()) : []; }; this.last = { kind: 'rain', mm: f.mm }; f.opens = () => (this.coming() || !this.feeds.risk()?.days.some((d) => d.areas.length) ? 'rain' : 'risk'); /* the rain, unless there is none to show and there is a risk */ f.onShow.push(() => { this.draw(); this.pins(); this.changed(); }); document.querySelector('.labels')?.after(this.dots); en.onFrame.push(() => this.place());
    this.slide = h('input', { type: 'range', min: String(METRIC ? 30 : 25.4), max: String(METRIC ? 410 : 406.4), step: String(STEP), 'aria-label': 'Rain in one day', oninput: () => { f.mm = +this.slide.value; this.last = { kind: 'rain', mm: f.mm }; cancelAnimationFrame(this.busy); this.busy = requestAnimationFrame(() => void f.show(this.last)); } }) as HTMLInputElement;
  }
  /** what is left of the risk map: a day that is over is not shown */
  private left: (FloodRisk & { of: FloodRisk }) | null = null;
  /** "bigger flood", or its odds where the study has many */
  private flood(i: number) { const F = this.f.meta!.floods; return `${sizes(F.length)[i] ?? F[i].name} flood`; }
  private title(): string { const s = this.f.scene, p = this.f.past; return !s ? '' : s.kind === 'past' ? (p ? `${p.name ? `${p.name}, ` : ''}${dates(p)}` : '') : s.kind === 'rain' ? `What if: ${rainSays(s.mm)} of rain in a day` : s.kind === 'ahead' ? ((d) => `${this.f.view === 'risk' ? 'The flash flood risk' : 'The rain forecast'}${d ? `, ${this.short(d, 'long').replace(/^To/, 'to')}` : ''}`)(this.f.view === 'risk' ? this.f.day : this.f.rainDay) : `What if: the ${this.flood(s.flood)}`; }
  // ------------------------------------------------------------ the card of a building
  says(x: number, z: number): [string, string] | null { const s = this.f.scene, a = s && this.f.at(x, z), p = this.f.past; if (p) return a ? [`Rain, ${dates(p)}`, `About ${rainSays(a.mm)} over the ${this.f.storms!.days} days`] : null; if (!s || !a || (s.kind === 'ahead' && !this.coming())) return null; const d = s.kind === 'ahead' ? this.f.rainSpan : undefined; if (d) return [`Rain expected, ${this.span(d)}`, a.mm < DAMP ? `Under ${rainSays(DAMP)}` : `About ${rainSays(a.mm)}`]; return ['What if', s.kind === 'study' ? `The study’s ${this.flood(s.flood)}, which happens about once in ${Math.round(1 / this.f.meta!.floods[s.flood].chance)} years` : `${rainSays(a.mm)} of rain in a day. Here that falls ${often(a.years)}`]; }
  /** The rest of it: the risk in the area on each day of the forecast; else the water on its lot, and what that does to a building of its kind. Fetched, so it comes a moment later. */
  async like(id: string, x: number, z: number): Promise<[string, string][] | null> {
    if (this.f.past) return null;
    if (this.f.scene?.kind === 'ahead') return (this.feeds.risk()?.days ?? []).map((d): [string, string] => { const q = RISK[this.f.riskOf(d, x, z) - 1]; return [`Flash flood risk in this area, ${this.span(d)}`, q ? `${q.name}, at least ${q.least}%` : this.none(d)]; });
    const b = this.f.on ? await this.f.building(id, x, z) : null; if (!b) return null; if (b === 'lost') return [['Water on its lot', 'Could not be loaded']]; if (b.d === null) return [['Water on its lot', 'Not in the study']]; if (b.flood < 0) return [['Water on its lot', 'None shown: the rain here is not rare enough to match a flood in the study']];
    const k = bandOf(b.d, DEEP), d = bandOf(b.p, HURT), R: [string, string][] = [['Water on its lot', k ? `${DEPTH[k - 1]}, the average over the lot` : LEAST]]; if (!k) return R; if (!b.name) return [...R, ['Damage', 'No record says what stands here']];
    return [...R, ['Building type', b.name], ['Damage', d ? `${HURT[d - 1].name} of the cost to replace it, estimated for this type` : 'Under 1%, estimated for this type']];
  }
  // ------------------------------------------------------------ the panel
  render() {
    const s = this.f.scene; if (s) this.tab = s.kind === 'ahead' || s.kind === 'past' ? s.kind : 'whatif'; const M = this.f.meta!, past = !!this.f.storms?.storms.length, tab = (k: 'past' | 'ahead' | 'whatif', t: string) => h('button', { role: 'tab', class: this.tab === k ? 'on' : '', 'aria-selected': String(this.tab === k), onclick: () => { if (this.tab === k) return; this.tab = k; void this.f.show(null).then(() => { this.render(); this.note(); }); } }, t);
    this.top.replaceChildren(...(this.tab === 'past' ? [this.line()] : this.tab === 'ahead' ? this.warned() : [h('label', { class: 'qm' }, h('span', {}, 'Rain in one day'), this.slide, this.size), h('p', { class: 'quiet' }, 'The same amount everywhere on the map. In a real storm the mountains get far more than the coast.'), h('h3', {}, 'Or show one flood everywhere'), h('div', { class: 'chips' }, ...M.floods.map((q, i) => h('button', { 'data-f': String(i), onclick: () => { this.last = { kind: 'study', flood: i }; if (this.f.view === 'rain') this.f.setView('water'); void this.f.show(this.last); } }, cap(this.flood(i))))), h('p', { class: 'quiet' }, `These are example floods from ${this.made()}: ${this.kinds()}. No single storm floods everywhere like this.`)]));
    this.drawer.replaceChildren(...this.head(this.name), h('div', { class: 'seg tabs3', role: 'tablist' }, ...(past ? [tab('past', 'Looking back')] : []), tab('ahead', 'Forecast'), tab('whatif', 'What if')), h('div', { class: 'qw' }, this.top, this.out), ...(WORDS?.how?.length ? [h('details', { class: 'how' }, h('summary', {}, 'Methodology'), ...WORDS.how.flatMap(([t, p]) => [h('h3', {}, t), ...p.split('\n\n').map((q) => h('p', {}, q))]))] : []));
    if (s) { this.draw(); return; } stepBack(this.en); if (this.tab === 'ahead' && !this.worth()) { this.draw(); return; } void this.f.show(this.tab === 'ahead' ? { kind: 'ahead' } : this.tab === 'past' ? { kind: 'past', id: this.one || [...this.f.storms!.storms].sort((a, b) => b.gauge - a.gauge)[0].id } : this.last);
  }
  /** The floods of the study, in words: "a smaller one that happens about once in 20 years, and ...". */
  private kinds() { const F = this.f.meta!.floods, n = sizes(F.length); return F.map((q, i) => `a ${n[i] ? `${n[i]} one` : 'flood'} that happens about once in ${Math.round(1 / q.chance)} years`).join(', and '); }
  private made() { return WORDS?.by ? `${WORDS.by}’s flood study` : 'a flood study'; }
  /** The forecast, if it brings rain worth a map. */
  private coming() { const a = this.feeds.ahead(); return a && this.most() >= DAMP ? a : undefined; }
  /** What falls in the wettest place over all the days of the forecast, mm. */
  private most() { return Math.max(0, ...(rainAll(this.f.rains())?.mm ?? [])); }
  /** Whether the forecast has anything to put on the map: rain, or a risk. */
  private worth() { return !!this.coming() || !!this.feeds.risk()?.days.some((d) => d.areas.length); }
  /** A new forecast, or new warnings, while the page is open. */
  fresh(k: string) {
    if ((k === 'rain-ahead' || k === 'flood-risk') && (this.f.scene?.kind === 'ahead' || (!this.f.scene && this.open() && this.tab === 'ahead'))) void this.f.show(this.worth() ? { kind: 'ahead' } : null);
    if (k === 'flood-warnings' && this.open() && this.tab === 'ahead') this.rewarn();
  }
  private was = ''; private age() { const w = this.feeds.warnings(), now = this.feeds.now(); return `${this.f.rains().map((d) => d.from <= now)}|${this.feeds.risk()?.days.map((d) => d.from <= now)}|${!w || now - w.t > STALE}|${w?.list.filter((q) => !q.end || q.end > now).length}`; }
  private rewarn() { const D = () => [...this.top.querySelectorAll('details')], open = D().map((d) => d.open); this.top.replaceChildren(...this.warned()); D().forEach((d, i) => { d.open = !!open[i]; }); }
  /** Now and then: what was new when the page was opened may have grown old since, with nothing newer to take its place. */
  tick() {
    if (!this.open() || this.tab !== 'ahead' || this.age() === this.was) return; this.rewarn(); void this.f.show(this.worth() ? { kind: 'ahead' } : null);
  }
  /** The risk of flash floods in a line, whichever map is shown: day after day, as far as there is one. */
  private hazard(): Node[] {
    const r = this.feeds.risk(), now = this.feeds.now(); if (!r) return [h('p', {}, 'The flood risk map could not be loaded.')]; const D = r.days.map((d) => ({ to: d.to, n: this.f.highest(d), d })), n = D.reduce((a, q, i) => (q.n ? i + 1 : a), 0); if (!n) return [];
    const spells = D.slice(0, n).filter((q, i) => D[i + 1]?.n !== q.n || i === n - 1), top = D.reduce((a, q) => (q.n > a.n ? q : a));
    return [h('ul', {}, h('li', { style: `border-color:${RISK[top.n - 1].css}` }, h('b', {}, 'Flash flood risk'), `, at its highest on this map: `, ...spells.flatMap((q, i) => [i ? ', then ' : '', h('b', {}, q.n ? RISK[q.n - 1].name : this.none(q.d, !i)), ` until ${when(q.to, now)}`]), '. ', h('button', { class: 'qgo', onclick: () => { if (!this.f.day || !this.f.highest(this.f.day)) this.f.setDay(top.to); this.f.setView('risk'); } }, 'See the risk map')))];
  }
  /** No risk in words: what the service says, or that it says nothing of that day. */
  private none(d: RiskDay, cap = true) { return d.issued ? `${cap ? 'U' : 'u'}nder ${RISK[0].least}%` : `${cap ? 'N' : 'n'}one listed`; }
  /** What the Weather Service warns of comes before anything worked out here. */
  private warned(): Node[] {
    this.was = this.age(); const w = this.feeds.warnings(), now = this.feeds.now(), link = h('a', { href: 'https://www.weather.gov/', target: '_blank', rel: 'noopener noreferrer' }, 'weather.gov'), stale = !w || now - w.t > STALE, L = stale ? [] : w.list.filter((q) => !q.end || q.end > now), few = L.slice(0, 3);
    const one = (q: FloodWarning) => h('li', { class: q.rank > 2 ? 'bad' : '' }, h('b', {}, q.event), ` for ${q.where}${q.end ? `, until ${when(q.end, now)}` : q.open ? ', until further notice' : ''}`, ...(q.all ? [h('details', {}, h('summary', {}, `All ${q.all.length} areas`), h('p', {}, q.all.map(cap).join(', ')))] : []));
    return [h('div', { class: 'warned' }, h('h3', {}, 'From the National Weather Service'), ...this.hazard(), stale ? h('p', {}, 'The warnings in force could not be loaded. See ', link, '.') : L.length ? h('ul', {}, ...few.map(one)) : h('p', {}, 'No flood warning, watch or advisory is in force on this map right now.'), ...(L.length > few.length ? [h('details', {}, h('summary', {}, `${L.length - few.length} more`), h('ul', {}, ...L.slice(3).map(one)))] : []), h('p', { class: 'quiet' }, 'For your safety go by these and by ', link.cloneNode(true) as Node, '.'))];
  }
  /** The forecast in words: whose it is, how far it goes and when it rains. */
  private told(): Node[] {
    const a = this.feeds.ahead(), now = this.feeds.now(); if (!a) return [h('p', {}, 'The rain forecast could not be loaded. Try again in a few minutes.')];
    const to = when(a.to, now), days = Math.max(1, Math.round((a.to - a.t) / 864e5)), whose = `The National Weather Service’s forecast for the next ${days} days, to ${to}.`; if (!this.coming()) return [h('p', {}, this.most() < 0.25 ? `No rain is forecast on this map from now to ${to}.` : `Almost no rain is forecast on this map from now to ${to}: under ${rainSays(DAMP)} everywhere.`), h('p', { class: 'quiet' }, `This is from the National Weather Service’s forecast for the next ${days} days. What if shows what heavy rain could flood.`)];
    // spells of rain, with half a dry day or more between them
    const wet = a.steps.filter((q) => q[2] >= DRY), S: [number, number][] = []; for (const [t, u] of wet) { const l = S.at(-1); if (l && t - l[1] < 12 * 3600e3) l[1] = u; else S.push([t, u]); } const top = a.steps.reduce((x, y) => (y[2] / (y[1] - y[0]) > x[2] / (x[1] - x[0]) ? y : x));
    return [h('p', {}, `${whose} `, S.length > 1 ? `Rain comes in ${S.length === 2 ? 'two' : S.length} spells: ${S.map(([t, u]) => `${t <= a.t ? 'now' : when(t, now)} to ${when(u, now)}`).join(', then ')}. ` : S.length ? `Rain is expected from ${S[0][0] <= a.t ? 'now' : when(S[0][0], now)} to ${when(S[0][1], now)}. ` : '', wet.length ? `The heaviest is from ${top[0] <= a.t ? 'now' : when(top[0], now)} to ${when(top[1], now)}.` : 'It brings only a little rain, or rain in a few places.')];
  }
  /** The panel is back after it was put away: as it was, or from the start if what it showed was cleared meanwhile. */
  again() { if (!this.f.scene && (this.tab !== 'ahead' || this.worth())) { this.render(); return; } if (this.tab === 'ahead') this.rewarn(); this.draw(); }
  /** The names of the towns come last, and may come after the panel was opened. */
  placed() { this.of = null; if (this.f.scene) void this.f.show(this.f.scene); else this.draw(); }
  /** A table of towns, once there are any. */
  private byTown(rows: (string | Node)[][], heads: string[], kind = '') { return this.f.towns().length ? table(heads, rows, undefined, kind) : h('p', { class: 'quiet' }, 'The names of the towns are still loading.'); }
  /** Towns people know, all over the map. */
  private known() { const T = this.f.towns(), L = (WORDS?.towns ?? []).flatMap((n) => T.find((t) => t.n === n) ?? []); return L.length ? L : T.slice(0, 6); }
  /** How much falls where on which day: towns people know, and the wettest place of all. */
  private days(go: (t: Town) => Node): Node[] {
    const a = this.coming(); if (!a) return []; const now = this.feeds.now(), T = this.f.towns(), D = this.f.rains(), v = this.f.rainSpan?.mm ?? a.peak, P = this.known(), i = v.indexOf(Math.max(...v)), lon = a.w + ((i % a.nx) / (a.nx - 1)) * (a.e - a.w), lat = a.s + (Math.floor(i / a.nx) / (a.ny - 1)) * (a.n - a.s), x = toX(lon), z = toZ(lat), near = T.reduce<Town | null>((b, t) => (!b || Math.hypot(t.x - x, t.z - z) < Math.hypot(b.x - x, b.z - z) ? t : b), null);
    return [h('h3', {}, `Rain on each day, in ${METRIC ? 'mm' : 'inches'}`), this.byTown(P.map((t) => [go(t), ...D.map((q) => ((v) => (v >= 0.25 && v < DAMP ? `<${METRIC ? 2.5 : 0.1}` : inches(v)))(aheadAt(a, toLon(t.x), toLat(t.z), q.mm)))]), ['', ...D.map((q) => this.short(q, 'short'))], 'dy'), h('p', { class: 'quiet' }, `Rain that has already fallen is not counted. Each day here runs from ${this.turn(D)} to the same time the next day, and the forecast ends at ${when(a.to, now)}.`), h('p', { class: 'quiet' }, `${v[i] < DAMP ? '' : `The wettest place on this map in this time ${near ? `is near ${near.n}, with` : 'gets'} ${rainOut(v[i])}. `}Forecast as of ${when(a.t, now, '2-digit')}.`)];
  }
  draw() {
    if (!this.open()) return; if (this.f.past) { this.drawPast(this.f.past); return; } const f = this.f, s = f.scene, S = f.sum, M = f.meta!; this.slide.value = String(f.mm); this.size.textContent = rainSays(f.mm); this.slide.setAttribute('aria-valuetext', this.size.textContent); this.slide.parentElement?.classList.toggle('off', s?.kind === 'study'); this.top.querySelectorAll('[data-f]').forEach((b) => b.classList.toggle('on', s?.kind === 'study' && (b as HTMLElement).dataset.f === String(s.flood)));
    if (!s || !S || this.tab === 'past') { this.out.replaceChildren(...(f.lost ? [h('p', {}, 'The flood data could not be loaded. Try again in a few minutes.')] : []), ...(this.tab === 'ahead' ? this.told() : [])); return; }
    const view = (v: View, t: string) => h('button', { class: f.view === v ? 'on' : '', 'aria-pressed': String(f.view === v), onclick: () => f.setView(v) }, t), all = S.reach.reduce((a, b) => a + b, 0), none = all === S.reach[0], water = f.view === 'water', ahead = s.kind === 'ahead', go = (t: Town) => h('button', { class: 'qgo', title: `Go to ${t.n}`, onclick: () => { const r = this.en.rig; r.flyTo(r.beside({ ...r.goal, x: t.x, z: t.z, dist: 9000 })); } }, t.n);
    const worst = (k: 'wet' | 'bad') => S.towns.filter((t) => t.n >= 1500 && t[k] / t.n >= 0.01).sort((a, b) => b[k] / b.n - a[k] / a.n).slice(0, 5).map((t) => [go(t.t), cap(part(t[k], t.n))]);
    this.out.replaceChildren(...([
      h('div', { class: 'seg', role: 'group', 'aria-label': 'Color the map by' }, ...(ahead ? [view('rain', 'Rain'), view('risk', 'Flood risk')] : [view('rain', 'Rain'), view('water', 'Water'), view('damage', 'Damage')])),
      f.lost ? h('p', {}, 'Some of the flood data could not be loaded, so the map may lack its colors. Try again in a few minutes.') : null,
      ...(f.view === 'risk' ? this.risky(go) : f.view === 'rain' ? [...(ahead && this.coming() ? this.week(f.rains(), f.rainDay?.to ?? 0, true) : []), ...(ahead ? this.told() : []), ...(ahead && !this.coming() ? [] : this.rainy(s, go))] : [
        none ? h('p', {}, `No ${water ? 'flood' : 'flood damage'} is shown for this much rain. ${WORDS?.by ?? 'The study'} mapped floods that happen about once in ${Math.round(1 / M.floods[0].chance)} years or less often. In the area ${WORDS?.by ? 'they' : 'it'} studied, this much rain falls more often than that. Streets and low spots can still flood.`)
          : water ? table(['Water on the lot', GUESS, 'People (estimated)'], [...DEPTH.map((d, i) => [d, count(S.deep[i + 1]), count(S.people[i + 1])]).reverse()], [...DEEP.map((d) => d.css)].reverse()) : table(['Damage, as a share of the cost to replace', GUESS], [...HURT.map((d, i) => [i === HURT.length - 1 ? `${d.name} (substantial)` : d.name, count(S.hurt[i + 1])])].reverse(), [...HURT.map((d) => d.css)].reverse()),
        h('p', { class: 'key' }, h('i', { class: 'plain' }), `Beige: studied, no ${water ? (none ? 'flood' : `water over ${METRIC ? '3 cm' : '1 inch'}`) : `damage${none ? '' : ' over 1%'}`} shown`),
        h('p', { class: 'key' }, h('i', { class: 'hatch' }), 'Gray stripes: not studied'),
        none ? null : h('p', { class: 'quiet' }, `From far off a color means that some lots there ${water ? 'flood' : 'have damage'}. Zoom in to see which${water ? '' : ': each building then shows the estimate for its type and lot'}.`),
        ...(s.kind === 'study' ? [] : this.which(S.reach, all)),
        ...((w) => (w.length ? [h('h3', {}, 'Areas most at risk'), table(['', water ? `Buildings with over ${FOOT}` : 'Buildings with over 10% damage'], w), h('p', { class: 'quiet' }, 'Buildings go by the nearest place name on the map.')] : []))(worst(water ? 'wet' : 'bad')),
        none ? null : h('p', { class: 'quiet' }, (water ? WORDS?.water : WORDS?.damage) ?? 'These are estimates, not predictions.'),
      ]),
      h('label', { class: 'ly zone' }, h('input', { type: 'checkbox', checked: f.zones, onchange: (e: Event) => void f.outline((e.target as HTMLInputElement).checked) }), h('span', {}, 'Show FEMA’s high-risk flood zones', h('em', {}, 'The white areas are where FEMA expects a flood with a 1% chance or more in any year. From far off, narrow zones look like lines.'))),
    ].filter(Boolean) as Node[]));
  }
  /** From the rain picked to what the map shows: what is matched with what, how much of the map gets which, and one town as an example. */
  private which(R: number[], all: number): Node[] {
    const F = this.f.meta!.floods, y = F.map((q) => Math.round(1 / q.chance)), n = F.map((q, i) => sizes(F.length)[i] ?? q.name), name = (i: number) => (i < 0 ? 'No flood' : cap(this.flood(i))), rows = F.map((_, i) => [i === F.length - 1 ? `${y[i]} years or more` : `${y[i]} to ${y[i + 1]} years`, name(i), cap(part(R[i + 1], all))]).reverse();
    const t = this.known().find((q) => this.f.covered(q.x, q.z)), a = t && this.f.at(t.x, t.z), at = t ? this.f.turns(t.x, t.z).map((mm) => (METRIC ? Math.ceil(mm) : Math.ceil(mm / 2.54) * 2.54)) : [], got = a ? floodAt(a.rare, F) : -1, num = (mm: number) => inches(mm), mine = (i: number, v: string) => (i === got ? h('b', {}, v) : v);
    const steps = at.length ? [-1, ...F.keys()].map((i) => [mine(i, i < 0 ? `Under ${rainSays(at[0])}` : i === F.length - 1 ? `${rainSays(at[i])} or more` : `${num(at[i])} to ${rainSays(at[i + 1])}`), mine(i, name(i))]).reverse() : [];
    return [h('h3', {}, 'How your rain level becomes this map'), h('p', {}, `We match the rain you picked to one of ${['', 'two', 'three', 'four'][F.length] ?? F.length + 1} results at each place: no flood, ${n.map((q) => `the ${q} flood`).join(' or ')}. ${F.length === 2 ? 'Both' : 'The'} floods come from ${this.made()}. ${n.map((q, i) => (i ? `the ${q} one about once in ${y[i]} years` : `The ${q} one happens about once in ${y[i]} years`)).join(', ')}.`), h('p', {}, `Which one a place gets depends on how rare ${rainOut(this.f.mm)} in one day is there:`),
      table(['It falls there about once in', 'The map shows', 'Share of buildings'], [...rows, [`Under ${y[0]} years`, name(-1), cap(part(R[0], all))]], undefined, 'why'),
      ...(steps.length ? [h('p', {}, `For example, in ${t!.n}:`), table(['Rain you pick', 'The map shows'], steps, undefined, 'why'), h('p', {}, `You picked ${rainOut(this.f.mm)}, so the map shows ${got < 0 ? 'no flood' : `the ${this.flood(got)}`} in ${t!.n}. Any other amount in the same row gives the same result there.`)] : []),
      h('p', { class: 'quiet' }, `The study did not model any one storm, so a real flood will look different. Streets and low spots can flood in much less rain. Rain rarer than once in ${y.at(-1)} years could flood worse than this map shows.`)];
  }
  // ------------------------------------------------------------ the Weather Service's map of the risk
  /** A day of it, which begins and ends in the small hours: "from now to 4 AM Friday". */
  private span(d: Span) { const now = this.feeds.now(); return `${d.from <= now ? 'from now' : when(d.from, now)} to ${when(d.to, now)}`; }
  /** The same in a word or two, for a button or the head of a column. */
  private short(d: Span, style: 'long' | 'short') { const day = (t: number, s: 'long' | 'short') => new Date(t).toLocaleDateString(LOCALE, { timeZone: CITY.tz, weekday: s }); return d.from <= this.feeds.now() ? `To ${new Date(d.to).toLocaleTimeString(LOCALE, { timeZone: CITY.tz, hour: 'numeric' })} ${day(d.to, 'short')}` : day(d.from, style); }
  /** The hour at which one day becomes the next. */
  private turn(D: Span[]) { return new Date(D.at(-1)!.from).toLocaleTimeString(LOCALE, { timeZone: CITY.tz, hour: 'numeric' }); }
  /** One day, by when it ends, or with 0 all of them. */
  private week(D: Span[], one: number, all = false): Node[] { const b = (to: number, t: string) => h('button', { class: to === one ? 'on' : '', 'aria-pressed': String(to === one), onclick: () => this.f.setDay(to) }, t); return D.length > 1 ? [h('div', { class: `seg${all ? ' wk' : ''}`, role: 'group', 'aria-label': 'Day' }, ...(all ? [b(0, 'All days')] : []), ...D.map((q) => b(q.to, this.short(q, all ? 'short' : 'long'))))] : []; }
  private risky(go: (t: Town) => Node): Node[] {
    const D = this.feeds.risk()?.days ?? [], d = this.f.day; if (!D.length || !d) return [h('p', {}, 'The National Weather Service’s flood risk map could not be loaded. Try again in a few minutes.')];
    const some = d.areas.length > 0, km = METRIC ? '40 km' : '25 miles';
    return [...this.week(D, d.to), ...(this.f.beyond ? [h('p', {}, `The risk map ends at ${when(D.at(-1)!.to, this.feeds.now())}. Shown here: ${this.short(d, 'long').replace(/^To/, 'to')}.`)] : []),
      h('h3', {}, `Flash flood risk, ${this.span(d)}`), some ? table(['Risk', 'Chance', 'Flash floods'], [...RISK].reverse().map((q) => [q.name, `${q.least}%+`, q.means]), [...RISK].reverse().map((q) => q.css), 'risk') : h('p', {}, d.issued ? `The National Weather Service sees a chance of under ${RISK[0].least}% everywhere on this map.` : 'The National Weather Service’s map lists no risk area for this day.'),
      h('p', { class: 'quiet' }, `${some ? `No color: under ${RISK[0].least}%. ` : ''}This is the chance of rain heavy enough for flash floods somewhere within ${km} of a place. It is not the chance that one street or building floods.`),
      h('h3', {}, 'Risk on each day'), this.byTown(this.known().map((t) => [go(t), ...D.map((q) => RISK[this.f.riskOf(q, t.x, t.z) - 1]?.name ?? this.none(q))]), ['', ...D.map((q) => this.short(q, 'short'))], 'dy'),
      h('p', { class: 'quiet' }, `Each day here runs from ${this.turn(D)} to the same time the next day.`),
      h('p', { class: 'quiet' }, `The map is the National Weather Service’s own${d.issued ? `, issued at ${when(d.issued, this.feeds.now(), '2-digit')}` : ''}. We last asked for it at ${when(this.feeds.risk()!.t, this.feeds.now(), '2-digit')}. It covers wide areas and does not say which streets will flood. What if shows where two example floods would stand.`)];
  }
  private rainy(s: Scene, go: (t: Town) => Node): Node[] {
    const T = this.f.towns().map((t) => ({ t, a: this.f.at(t.x, t.z)! })).filter((q) => q.a).sort((a, b) => b.a.rare - a.a.rare || b.a.mm - a.a.mm), some = T[0]?.a.years >= 2, ahead = s.kind === 'ahead', d = ahead ? this.f.rainSpan : undefined;
    if (d) { const most = Math.max(...d.mm); return [h('h3', {}, `Rain, ${this.span(d)}`), ...(most < DAMP ? [h('p', {}, most < 0.25 ? 'No rain is forecast on this map in this time.' : `Almost no rain is forecast on this map in this time: under ${rainSays(DAMP)} everywhere.`)] : [h('div', { class: 'ramp rare' }, h('p', { class: 'quiet' }, 'The colors show how much rain is forecast:'), h('div', {}, ...FALL.map((q, i) => h('span', {}, h('i', { style: `background:${q.css}` }), FALLS[i])).reverse(), h('span', {}, h('i', { class: 'no' }), `Under ${rainSays(DAMP)}: no color`))), ...(this.f.rainDay ? [h('p', { class: 'quiet' }, 'All days shows how unusual this rain is.')] : [])]), ...this.days(go), ...(this.f.rainDay || !T.length ? [] : [h('h3', {}, 'How unusual is this rain?'), h('p', { class: 'quiet' }, 'We take each place’s wettest 24 hours in the forecast, and show how often that much rain falls there (by NOAA’s tables).'),
      ...(some ? [table(['', 'Wettest 24 hours', 'Falls about once in'], T.filter((q) => q.a.years >= 2).slice(0, 5).map(({ t, a }) => [go(t), rainSays(a.day), span(a.years)])), h('p', { class: 'quiet' }, 'The same rain can be ordinary in the mountains and rare on the dry side of them.')] : [h('p', {}, 'In no town on this map is this more than falls in one day about every 2 years.')])])]; }
    return [h('h3', {}, 'How unusual is this rain?'), h('div', { class: 'ramp rare' }, h('p', { class: 'quiet' }, s.kind === 'study' ? 'The rain that goes with this flood. It is as rare everywhere.' : 'The colors show how often this much rain falls in a day at each place (by NOAA’s tables):'), h('div', {}, ...[...RARE].reverse().map((b) => h('span', {}, h('i', { style: `background:${b.css}` }), b.name)), h('span', {}, h('i', { class: 'no' }), 'More often: no color'))),
      ...(s.kind === 'study' ? [] : [this.byTown(this.known().map((t) => [go(t), span(this.f.at(t.x, t.z)?.years ?? 0)]), ['', 'Falls about once in'])])];
  }
  // ------------------------------------------------------------ storms that are over
  /** A bar for each storm, as tall as its rain at the gauge, over a slider. */
  private line() {
    const M = this.f.storms!, L = M.storms, n = Math.max(1, L.length - 1), at = (i: number) => `left:calc(8px + (100% - 16px)*${i / n})`, most = Math.max(...L.map((s) => s.gauge)), year = (s: Storm) => on(s.t, { year: 'numeric' }), go = (s: Storm) => void this.f.show({ kind: 'past', id: s.id });
    this.bar.replaceChildren(h('div', { class: 'qs' }, ...L.map((s, i) => h('button', { style: `${at(i)};height:${Math.round(12 + ((s.gauge - M.least) / Math.max(1, most - M.least)) * 38)}px;--c:${SOAK[Math.max(0, Math.floor(soakAt(s.gauge)) - 1)].css}`, tabindex: '-1', title: `${s.name ? `${s.name}, ` : ''}${dates(s)}: ${rainOut(s.gauge)} in ${M.gauge}`, onclick: () => go(s) }))), h('input', { type: 'range', min: '0', max: String(L.length - 1), step: '1', 'aria-label': 'Storm', oninput: (e: Event) => go(L[+(e.target as HTMLInputElement).value]) }), h('div', { class: 'ys' }, ...L.flatMap((s, i) => (i && year(L[i - 1]) === year(s) ? [] : [h('small', { style: at(i) }, `’${year(s).slice(2)}`)]))));
    return this.bar;
  }
  private drawPast(s: Storm) {
    const M = this.f.storms!, L = M.storms, i = L.indexOf(s), inp = this.bar.querySelector('input'), days = Array.from({ length: M.days }, (_, k) => s.t + k * 864e5), R = this.f.reports, hour = new Date(s.t).toLocaleTimeString(LOCALE, { timeZone: CITY.tz, hour: 'numeric' }), unit = METRIC ? 'mm' : 'inches'; this.one = s.id; this.bar.querySelectorAll('.qs button').forEach((b, k) => b.classList.toggle('on', k === i)); if (inp) { inp.value = String(i); inp.setAttribute('aria-valuetext', dates(s)); }
    const go = (t: Town) => h('button', { class: 'qgo', title: `Go to ${t.n}`, onclick: () => this.fly(t.x, t.z) }, t.n), x = toX(s.top[1]), z = toZ(s.top[2]), dot = (mud: 0 | 1) => h('i', { class: `dot${mud ? ' mud' : ''}` }), of = M.days === 3 ? 'three' : String(M.days);
    const one = (r: Report) => h('li', {}, h('button', { class: 'qgo', onclick: () => { this.pick(r); this.fly(toX(r.lon), toZ(r.lat), 6000); } }, dot(r.mud), cap(this.near(r))), h('small', {}, `${on(r.t, { weekday: 'long' })}, ${new Date(r.t).toLocaleTimeString(LOCALE, { timeZone: CITY.tz, ...HM })}`), h('p', {}, r.say));
    this.out.replaceChildren(...([
      ...(this.f.lost ? [h('p', {}, 'That storm could not be loaded. Try again in a few minutes. This is the one shown before it:')] : []),
      h('h3', { class: 'qh' }, dates(s), h('small', {}, `${s.name ? `${s.name}. ` : ''}The wettest ${of} days of the storm`)),
      h('p', {}, `The rain gauge for ${M.gauge}${M.stands ? `, ${M.stands},` : ''} measured ${rainOut(s.gauge)}. On NOAA’s rain map the wettest place is ${this.where(x, z)}, with about ${rainOut(s.top[0])}.`),
      h('div', { class: 'ramp rare' }, h('p', { class: 'quiet' }, `The colors show how much rain fell in these ${of} days:`), h('div', {}, ...[...SOAK].map((b, k) => h('span', {}, h('i', { style: `background:${b.css}` }), SOAKED[k])).reverse(), h('span', {}, h('i', { class: 'no' }), `Under ${METRIC ? '25 mm' : '1 in'}: no color`))),
      h('h3', {}, 'Floods reported'),
      ...(s.noreports ? [h('p', {}, 'NOAA has not published its flood reports for this storm yet. They come out about three months after a storm.')] : !R.length ? [h('p', {}, 'NOAA lists no flood on this map for these days. That does not mean that nothing flooded.')] : [
        h('p', {}, `NOAA lists ${many(R.length, 'report')} on this map. ${matchMedia('(pointer:coarse)').matches ? 'Tap' : 'Click'} a dot to read what was reported there.`), h('p', { class: 'key' }, dot(0), `Flood (${s.floods})`, ...(s.mud ? [dot(1), `Mud or rocks (${s.mud})`] : [])),
        h('p', { class: 'quiet' }, 'Most reports come from the police and are about roads. A place without a dot may have flooded too.'), h('ul', { class: 'reps' }, ...R.slice(0, 3).map(one)), ...(R.length > 3 ? [h('details', { class: 'more' }, h('summary', {}, `${many(R.length - 3, 'more report')}`), h('ul', { class: 'reps' }, ...R.slice(3).map(one)))] : [])]),
      h('h3', {}, 'Flood insurance claims'),
      ...(s.noclaims ? [h('p', {}, `FEMA’s list does not reach this storm yet. It goes up to ${full(M.claims)}.`)] : [h('p', {}, s.claims ? `FEMA lists ${many(s.claims, 'claim')} on or next to this map for these days. ${s.paid ? `${s.paid === s.claims ? (s.paid === 1 ? 'It was' : 'All were') : `${s.paid.toLocaleString(LOCALE)} ${s.paid === 1 ? 'was' : 'were'}`} paid, ${money(s.sum)} in all.` : s.claims === 1 ? 'It was not paid.' : 'None were paid.'}` : 'FEMA lists no claim on or next to this map for these days.'),
        ...(s.zips.length ? [table(['ZIP code', 'Claims'], s.zips.map(([q, n, k]) => [`${q}${n ? ` (${n})` : ''}`, String(k)]))] : []), h('p', { class: 'quiet' }, `${s.zips.length ? 'Only ZIP codes with three claims or more are listed. ' : ''}Damage without flood insurance is not counted.`)]),
      h('h3', {}, `Rain on each day, in ${unit}`), this.byTown(this.known().map((t) => { const v = this.f.each3(t.x, t.z); return [go(t), ...v.map(inches), inches(v.reduce((a, b) => a + b, 0))]; }), ['', ...days.map((t) => `${on(t, { weekday: 'short' })} ${on(t, { day: 'numeric' })}`), 'Total'], 'dy sum'),
      h('p', { class: 'quiet' }, `From NOAA’s rain map, which fills in between rain gauges. So a gauge nearby can differ, and the wettest spot can be ${METRIC ? '5 km' : '3 miles'} off. Each day runs from ${hour} to ${hour} the next day. Numbers are rounded, so a total can be ${METRIC ? '1 mm' : '0.1 inch'} off.`),
    ] as Node[]));
  }
  private fly(x: number, z: number, dist = 9000) { const r = this.en.rig; r.flyTo(r.beside({ ...r.goal, x, z, dist })); }
  /** Where a point of the map is, by the place nearest to it: "near Malibu", or how far when that is not near. */
  private where(x: number, z: number) { let b = '', d = 1e12; for (const t of this.f.towns()) { const e = (t.x - x) ** 2 + (t.z - z) ** 2; if (e < d) { d = e; b = t.n; } } if (!b) return 'on this map'; d = Math.sqrt(d) / (METRIC ? 1000 : 1609.34); return d < (METRIC ? 6.5 : 4) ? `near ${b}` : `about ${Math.round(d)} ${METRIC ? 'km' : 'miles'} from ${b}`; }
  private near(r: Report) { return this.where(toX(r.lon), toZ(r.lat)); }
  /** A dot for each place with a report, and the words of the one that is picked beside it. Reports within a few hundred metres share a dot. */
  private dots = h('div', { class: 'dots', hidden: true }); private tags: { el: HTMLElement; x: number; z: number; R: Report[] }[] = []; private bubble = h('div', { class: 'rep', role: 'status', hidden: true }); private held: { el: HTMLElement; x: number; z: number; R: Report[] } | null = null; private of: Report[] | null = null; private v = new THREE.Vector3(); private count = 0; private room = [0, 0, 1, 1];
  private pins() {
    const R = this.f.reports; if (R === this.of || (!R.length && !this.tags.length)) return; this.of = R; this.held = null; this.bubble.hidden = true; this.tags = []; this.dots.hidden = !R.length;
    for (const r of R) { const x = toX(r.lon), z = toZ(r.lat), t = this.tags.find((q) => Math.hypot(q.x - x, q.z - z) < 400); if (t) { t.R.push(r); continue; } const el = h('button', { class: `dot${r.mud ? ' mud' : ''}`, title: cap(this.near(r)), 'aria-label': `Report ${this.near(r)}`, onclick: () => { this.tuck(); this.pick(r, true); } }); this.tags.push({ el, x, z, R: [r] }); }
    this.dots.replaceChildren(...this.tags.map((t) => t.el), this.bubble);
  }
  /** On a phone the list and the map share the screen, so a report picked in the list only marks its dot: its words are in the list. */
  private pick(r: Report | null, again = false) {
    const t = (r && this.tags.find((q) => q.R.includes(r))) || null; this.held = again && t === this.held && !this.bubble.hidden ? null : t; this.bubble.hidden = !this.held || (!again && onPhone()); this.tags.forEach((q) => q.el.classList.toggle('on', q === this.held)); if (!this.held) return; this.count = 0;
    this.bubble.replaceChildren(h('button', { class: 'x', 'aria-label': 'Close', onclick: () => this.pick(null) }, svg('M6 6l12 12M18 6L6 18', 16)), ...this.held.R.flatMap((q) => [h('b', {}, `${q.mud ? 'Mud or rocks' : 'Flood'} ${this.near(q)}`), h('small', {}, `${on(q.t, { weekday: 'long', month: 'long', day: 'numeric' })}, ${new Date(q.t).toLocaleTimeString(LOCALE, { timeZone: CITY.tz, ...HM })}`), h('p', {}, q.say)]), h('small', {}, 'In NOAA’s words'));
  }
  private place() {
    if (this.dots.hidden) return; const c = this.en.canvas, W = c.clientWidth, H = c.clientHeight, at = (x: number, z: number): [number, number, boolean] => { const v = this.v.set(x, Math.max(0, this.en.city.height(x, z)), z).project(this.en.rig.cam); return [((v.x + 1) / 2) * W, ((1 - v.y) / 2) * H, v.z < 1 && Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.05]; };
    if (this.count++ % 20 === 0) { const r = boxOf(this.drawer); this.room = !r.width ? [0, 0, W, H] : r.width > W * 0.7 ? [0, document.querySelector('.rail')?.getBoundingClientRect().bottom ?? 0, W, r.top] : [0, 0, r.left, H]; const n = document.getElementById('floodnote')?.getBoundingClientRect(); if (n?.height && n.top < H / 2) this.room[1] = n.bottom; }
    for (const t of this.tags) { const [X, Y, seen] = at(t.x, t.z); t.el.style.visibility = seen ? 'visible' : 'hidden'; if (seen) t.el.style.transform = `translate(${X.toFixed(1)}px,${Y.toFixed(1)}px)`; }
    if (!this.held) return; const [X, Y, seen] = at(this.held.x, this.held.z), b = this.bubble, [l, top, r, low] = this.room, w = b.offsetWidth, k = b.offsetHeight; b.style.visibility = seen ? 'visible' : 'hidden'; if (!seen) return;
    const x = X + 16 + w < r - 8 ? X + 16 : X - 16 - w > l + 8 ? X - 16 - w : Math.max(l + 8, Math.min(r - w - 8, X - w / 2)), beside = x > X || x + w < X, y = beside ? Y - 24 : Y + 18 + k < low - 8 ? Y + 18 : Y - 18 - k; b.style.transform = `translate(${x.toFixed(1)}px,${Math.max(top + 8, Math.min(low - k - 8, y)).toFixed(1)}px)`;
  }
  /** While the map is colored and the panel is shut, say by what, with a way out. */
  note() {
    const old = document.getElementById('floodnote'); if (!this.f.scene || (this.open() && !this.drawer.hidden)) { old?.remove(); return; } const el = old ?? h('div', { id: 'floodnote', class: 'mapnote', role: 'status' }); if (!old) document.body.append(el);
    el.replaceChildren(h('span', {}, `${this.name}: `, h('b', {}, this.title())), h('button', { onclick: () => void this.f.show(null) }, 'Clear'));
  }
}
