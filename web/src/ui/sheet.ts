import { h } from './dom.ts';

// The Analysis panel on a phone: a sheet over the bottom of the window. It opens low, so that most of the map stays free,
// and is pulled up to read. On wider windows it is the panel it always was, and nothing here applies.
const media = (q: string) => (typeof matchMedia === 'undefined' ? { matches: false } : matchMedia(q));
const PHONE = media('(max-width:760px)'), SMALL = media('(max-width:760px),(pointer:coarse) and (max-height:500px)'), STILL = media('(prefers-reduced-motion:reduce)');
/** Whether the panel is a sheet here. */
export const onPhone = () => PHONE.matches;
/** Whether a tap on the map puts the panel away: on a phone, also one held sideways. */
export const onSmall = () => SMALL.matches;

/** Where a sheet comes to rest that was let go at some height, px, moving up at `v` px/ms: pulled up, low, or put away. One push from the top goes no farther than low. */
export const settle = (at: number, low: number, tall: number, v: number, top = false): 'tall' | 'low' | 'away' => (v > 0.5 ? 'tall' : !top && (v < -0.5 ? at < low * 1.15 : at < low * 0.6) ? 'away' : v < -0.5 || at < (low + tall) / 2 ? 'low' : 'tall');

const rests = new WeakMap<Element, DOMRect>();
/** The place of a panel on the screen; while it still moves, the place where it will stand. */
export const boxOf = (e: Element) => { const r = e.getBoundingClientRect(); return r.width ? rests.get(e) ?? r : r; };

/** On a phone, what was chosen further down in the panel: its name at the top of what shows. */
export const reveal = (panel: Element) => { if (onPhone()) requestAnimationFrame(() => panel.querySelector('.qh')?.scrollIntoView({ block: 'start', behavior: STILL.matches ? 'auto' : 'smooth' })); };

/** How far a finger may slip, px, and still have tapped: what browsers allow. */
const SLIP = 15;

export class Sheet {
  private held: { id: number; y: number; from: number; moved: boolean; top: number; last: [number, number]; v: number } | null = null; private eat = false;
  constructor(private el: HTMLElement, /** put the panel away */ private away: () => void) {
    el.addEventListener('pointerdown', (e) => { this.eat = false; if (!onPhone() || e.button || !(e.target as Element).closest('.mh')) return; this.held = { id: e.pointerId, y: e.clientY, from: el.offsetHeight, moved: false, top: 0, last: [e.timeStamp, e.clientY], v: 0 }; });
    addEventListener('pointermove', (e) => {
      const d = this.held; if (!d || e.pointerId !== d.id) return; if (!d.moved) { if (Math.abs(d.y - e.clientY) < (e.pointerType === 'mouse' ? 6 : SLIP)) return; d.moved = true; d.y = e.clientY; d.top = this.heightOf(true); } const up = d.y - e.clientY;
      const t = e.timeStamp - d.last[0]; if (t > 0) { d.v = 0.6 * ((d.last[1] - e.clientY) / t) + 0.4 * d.v; d.last = [e.timeStamp, e.clientY]; }
      el.style.height = `${Math.max(56, Math.min(d.top, d.from + up))}px`;
    });
    const end = (e: PointerEvent) => {
      const d = this.held; if (!d || e.pointerId !== d.id) return; this.held = null; if (!d.moved) return; this.eat = e.type === 'pointerup'; setTimeout(() => (this.eat = false), 60); const at = el.offsetHeight; el.style.height = '';
      const low = this.heightOf(false), to = settle(at, low, d.top, e.timeStamp - d.last[0] > 90 ? 0 : d.v, this.tall); if (to === 'away' && e.type === 'pointerup') { this.away(); return; } this.stand(to === 'tall', at);
    };
    addEventListener('pointerup', end); addEventListener('pointercancel', end);
    // what follows a pull is not a tap; and what shows something on the map makes room for it first, so that the map is moved to where it can be seen
    el.addEventListener('click', (e) => {
      if (this.eat) { this.eat = false; e.stopPropagation(); e.preventDefault(); return; } const b = (e.target as Element).closest<HTMLElement>('.chips button,.goes button,.qgo'); if (!b || !this.tall || !onPhone()) return; this.stand(false); b.scrollIntoView({ block: 'nearest' });
    }, true);
  }
  get tall() { return this.el.classList.contains('tall'); }
  set tall(on: boolean) { this.el.classList.toggle('tall', on); this.el.querySelector('.grip')?.setAttribute('aria-expanded', String(on)); }
  /** The bar to pull at, or to tap. */
  grip() { return h('button', { class: 'grip', 'aria-label': 'Panel height', 'aria-expanded': String(this.tall), onclick: () => this.stand(!this.tall) }); }
  private heightOf(tall: boolean) { const was = this.tall, s = this.el.style.height; this.el.style.height = ''; this.el.classList.toggle('tall', tall); const v = this.el.offsetHeight; this.el.classList.toggle('tall', was); this.el.style.height = s; return v; }
  /** Take its place, gliding there from the height it has. */
  private stand(tall: boolean, from = this.el.offsetHeight) {
    const e = this.el; for (const a of e.getAnimations()) if (!(a instanceof CSSAnimation)) a.cancel(); this.tall = tall; const r = e.getBoundingClientRect(); if (STILL.matches || Math.abs(r.height - from) < 2) return;
    rests.set(e, r); const a = e.animate([{ height: `${from}px` }, { height: `${r.height}px` }], { duration: 220, easing: 'cubic-bezier(.2,.7,.3,1)' }), done = () => { if (rests.get(e) === r) rests.delete(e); }; a.onfinish = a.oncancel = done;
  }
}
