import type { Entity, Observation } from '../../../shared/model.ts';
import type { Live } from '../live/store.ts';
import type { Fleet } from '../live/fleet.ts';
import type { World } from '../live/world.ts';
import { hourIn } from './dom.ts';

type Frame = { t: number; rows: [string, string, number, number, number, number, number, string, string][] };
/** One notion of "now": live, a lighting preview, or playback of recorded frames. */
export class Clock {
  /** something was chosen, or is ready */ onChange: (() => void)[] = []; /** a recording is running and its time has moved on: only what tells the time needs to follow */ onTick: (() => void)[] = []; /** the recording around the chosen time is on its way */ waiting = false; /** which of the panel's times was chosen, in minutes ago (-1 the start), until another time is */ from: number | null = null; /** when a season or a kind of weather was last chosen to try out */ previewAt = -1e9; private gen = 0; private rangeAt = 0; private late: ReturnType<typeof setTimeout> | null = null; isLive = true; paused = false; speed = 10; private pt = 0; private frames: Frame[] = []; private loading = false; private loadedTo = 0; private idx = 0; range = { from: 0, to: 0, frames: 0 }; lightOffset: number | null = null; preview: null | 'spring' | 'summer' | 'autumn' | 'snow' | 'rain' | 'fog' = null; pastEnv = new Map<string, any>(); pastObs: Observation[] = []; private ctxT = 0; private fired = 0;
  constructor(private live: Live, private fleet: Fleet, private world: World) { void this.refreshRange(); }
  fire() { this.onChange.forEach((f) => f()); }
  now() { return this.isLive ? this.live.now() : this.pt; }
  env<T = any>(k: string): T | undefined { return this.isLive ? this.live.get(k) : (this.pastEnv.get(k) ?? undefined); }
  /** the weather of the place in view, where the city's feeds tell places apart; else the city's one reading */
  local: (() => object | null) | null = null; weather(): any { const l = this.local?.(); return l ? { ...this.env('weather'), ...l } : this.env('weather'); }
  lightTime() { const n = this.now(); return this.lightOffset == null ? n : n + (this.lightOffset - hourIn(n)) * 3600e3; }
  lightHour() { return this.lightOffset ?? hourIn(this.now()); }
  setLight(h: number | null) { this.lightOffset = h; this.fire(); }
  setPreview(p: Clock['preview']) { this.preview = p; this.previewAt = performance.now(); this.fire(); }
  /** What has been recorded. An answer that is not a range (the server asking for patience) leaves the last one standing. */
  async refreshRange(every = 0) { if (performance.now() - this.rangeAt < every) return; this.rangeAt = performance.now(); try { const r = await fetch('/api/history/range'), d = r.ok ? await r.json() : null; if (typeof d?.frames === 'number') this.range = d; } catch { /* keep the last */ } }
  /** Go to a recorded time. The clock shows it at once, and holds there until the recording is in. While a slider is being dragged (`settle` false) only the clock moves, and what it lands on is fetched when it has rested a moment. */
  seek(t: number, settle = true, from: number | null = null) {
    if (this.isLive) { this.isLive = false; this.paused = false; this.world.playback = true; } this.from = from; this.pt = Math.min(Math.max(t, this.range.from), this.range.to - 30e3); this.waiting = true; const g = ++this.gen;
    if (this.late) clearTimeout(this.late); this.late = null; if (settle) void this.load(g); else this.late = setTimeout(() => void this.load(g), 180); this.fire();
  }
  private async load(g: number) { this.frames = []; this.idx = 0; this.loadedTo = this.pt - 40e3; this.ctxT = 0; this.loading = false; await this.more(); if (g === this.gen && this.loadedTo < this.pt + 60e3) await this.more(); if (g !== this.gen) return; this.fleet.clear(); this.fleet.playback = this.speed; this.waiting = false; this.fire(); }
  goLive() { this.gen++; if (this.late) clearTimeout(this.late); this.late = null; this.waiting = false; this.loading = false; this.from = null; this.isLive = true; this.paused = false; this.world.playback = false; this.fleet.playback = 1; this.frames = []; this.fleet.clear(); for (const e of this.live.entities.values()) this.fleet.set(e); this.world.invalidate(); this.fire(); }
  private async more() { if (this.loading || this.loadedTo >= this.range.to) return; this.loading = true; const g = this.gen, b = Math.floor(this.loadedTo / 300e3), end = (b + 1) * 300e3; try { const r = await fetch(`/api/history/block?b=${b}`); if (!r.ok) throw new Error(String(r.status)); const f: Frame[] = await r.json(); if (g === this.gen && !this.isLive) { const last = this.frames.at(-1)?.t ?? this.pt - 40e3; this.frames.push(...f.filter((x) => x.t > last)); this.loadedTo = end; } } catch { await new Promise((r) => setTimeout(r, 1500)); } if (g === this.gen) this.loading = false; }
  tick(dt: number) {
    if (this.isLive || this.waiting) return; if (!this.paused) this.pt += dt * 1000 * this.speed; this.fleet.playback = this.speed; if (this.pt > this.range.to - 90e3) void this.refreshRange(10e3); if (this.pt > this.range.to - 20e3) { this.goLive(); return; } if (this.loadedTo - this.pt < Math.max(120e3, this.speed * 20e3)) void this.more();
    while (this.idx < this.frames.length && this.frames[this.idx].t <= this.pt + 1000 * this.speed * 0.2) { const f = this.frames[this.idx], nx = this.frames[this.idx + 1], g = nx ? nx : f, dur = Math.max(120, (nx ? nx.t - f.t : 15000) / this.speed); const seen = new Set<string>(); for (const [id, kind, lat, lon, alt, hd, sp, label, color] of g.rows) { seen.add(id); const liveE = this.live.entities.get(id); this.fleet.set({ id, kind: kind as any, source: id.split(':')[0], label, lat, lon, alt, heading: hd < 0 ? undefined : hd, speed: sp, t: g.t, basis: this.simulated(id) ? 'simulated' : 'historical', props: { ...liveE?.props, trip: undefined, color, route: kind === 'bus' ? /Route (\S+)/.exec(label)?.[1] : (liveE?.props.route ?? this.routeOf(kind, label)), onGround: alt <= 8 && (kind === 'aircraft') && sp < 60 ? true : undefined, vr: 0 } } as Entity, dur); } for (const id of [...this.fleet.tracks.keys()]) if (!seen.has(id)) this.fleet.drop(id); this.idx++; }
    if (this.idx > 200) { this.frames.splice(0, this.idx - 2); this.idx = 2; } if (Math.abs(this.pt - this.ctxT) > 5 * 60e3) { this.ctxT = this.pt; void this.context(this.pt); } const n = performance.now(); if (n - this.fired > 250) { this.fired = n; this.onTick.forEach((f) => f()); }
  }
  /** A simulated ship was one then too: its card says so. */
  private simulated(id: string) { return id.startsWith('ships-simulated:'); }
  private routeOf(kind: string, label: string) { return kind === 'lightrail' ? (/^[BCDE]$/.test(label) ? 'Green-' + label : 'Mattapan') : label.replace(/ Line$/, ''); }
  private async context(t: number) { try { const d = await (await fetch('/api/history/context?t=' + Math.round(t))).json(); this.pastEnv = new Map(d.env.map((e: any) => [e.key, e.value])); this.pastObs = d.obs; this.world.invalidate(); } catch { /* optional */ } }
}
