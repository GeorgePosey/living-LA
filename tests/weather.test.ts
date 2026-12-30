import { describe, expect, it } from 'vitest';
import { deflateSync } from 'node:zlib';
import { Field, rainChar, rainOf, snowCover, type WeatherGrid, type WeatherStation } from '../shared/weather.ts';
import { dbzOf, gridOf, pngPixels, rainCells, rainRate, stationOf } from '../server/src/adapters/env/_weathermap.ts';

const now = Date.UTC(2026, 11, 30, 3), box = { south: 33.7, west: -119, north: 34.8, east: -117.6 };
/** A model that says 15 °C at sea level everywhere, colder with height, half cloudy, dry. */
const model = (over: Partial<Record<'cloud' | 'precip' | 'vis' | 'depth' | 'code', number>> = {}, elev = (_i: number, _j: number) => 0): WeatherGrid => {
  const { nx, ny } = gridOf(box), n = nx * ny, h = Array.from({ length: n }, (_, k) => elev(k % nx, Math.floor(k / nx))), all = (v: number) => Array<number>(n).fill(v);
  return { t: now, w: box.west, s: box.south, e: box.east, n: box.north, nx, ny, elev: h, temp: h.map((m) => 15 - 0.0065 * m), dew: all(8), wind: all(2), dir: all(270), vis: all(over.vis ?? 16000), cloud: all(over.cloud ?? 0.5), precip: all(over.precip ?? 0), depth: all(over.depth ?? 0), code: all(over.code ?? 2) };
};
const station = (o: Partial<WeatherStation>): WeatherStation => ({ id: 'KAAA', name: 'A', lat: 34.2, lon: -118.4, elev: 0, t: now - 20 * 60e3, ...o });

describe('weather across a map', () => {
  it('is what a station measured beside the station, and the model far from it', () => {
    const f = new Field(model(), [station({ tempC: 9, cloud: 1, visibilityM: 800 })], null, now);
    expect(f.at(34.2, -118.4, 0).tempC).toBeCloseTo(9.6, 0); expect(f.at(34.2, -118.4, 0).wx).toBe('fog'); expect(f.at(33.75, -117.7, 0).tempC).toBeCloseTo(15, 1); expect(f.at(33.75, -117.7, 0).cloud).toBeCloseTo(0.5, 1);
  });
  it('is colder higher up, where no station or model point stands that high', () => { const f = new Field(model(), [], null, now); expect(f.at(34.3, -117.7, 3000).tempC).toBeCloseTo(15 - 19.5, 1); });
  it('does not let a cold valley station cool the peak above it', () => { const f = new Field(model(), [station({ tempC: 5 })], null, now); expect(f.at(34.2, -118.4, 1800).tempC).toBeCloseTo(15 - 0.0065 * 1800, 0); });
  it('leaves out a station that has gone quiet, and one left out by name', () => { expect(new Field(model(), [station({ tempC: 0, t: now - 3 * 3600e3 })], null, now).from.stations).toBe(0); expect(new Field(model(), [station({ tempC: 0 })], null, now).at(34.2, -118.4, 0, 'KAAA').tempC).toBeCloseTo(15, 1); });
  it('rains where the radar sees rain and nowhere else, whatever the model says', () => {
    const nx = 60, ny = 60, cells = Array.from({ length: nx * ny }, (_, k) => (k % nx > 28 && k % nx < 34 && Math.floor(k / nx) > 28 && Math.floor(k / nx) < 34 ? rainChar(4) : '0')).join(''), f = new Field(model({ precip: 2, code: 61 }), [], { t: now, w: box.west, s: box.south, e: box.east, n: box.north, nx, ny, cells }, now);
    const wet = f.at(34.25 - 0.02, -118.3 + 0.03, 0); expect(wet.wx).toBe('rain'); expect(wet.precipMmH).toBeGreaterThan(3); expect(wet.cloud).toBeGreaterThan(0.7); expect(f.at(33.8, -118.8, 0).precipMmH).toBe(0);
    expect(new Field(model({ precip: 2, code: 61 }), [], { t: now, w: box.west, s: box.south, e: box.east, n: box.north, nx, ny, cells: '' }, now).at(34.2, -118.4, 0).precipMmH).toBe(0);
  });
  it('believes a station that reports drizzle under a radar beam that passed over it', () => { const dry = { t: now, w: box.west, s: box.south, e: box.east, n: box.north, nx: 60, ny: 60, cells: '' }, f = new Field(model(), [station({ wx: 'rain', amount: 1 })], dry, now); expect(f.at(34.2, -118.4, 0).text).toBe('Light rain'); expect(f.at(34.5, -118.4, 0).precipMmH).toBe(0); });
  it('falls back on the model for rain when the radar picture is old', () => expect(new Field(model({ precip: 2, code: 61 }), [], { t: now - 3600e3, w: box.west, s: box.south, e: box.east, n: box.north, nx: 60, ny: 60, cells: '' }, now).at(34.2, -118.4, 0).wx).toBe('rain'));
  it('snows on the mountain while it rains in the valley', () => { const f = new Field(model({ precip: 2, code: 61 }), [], null, now); expect(f.at(34.2, -118.4, 200).wx).toBe('rain'); expect(f.at(34.3, -117.7, 2600).wx).toBe('snow'); });
  it('keeps lying snow on the heights it was given for', () => { const g = model({}, (i) => (i > 5 ? 2000 : 100)); g.depth = g.elev.map((h) => (h! > 1000 ? 0.4 : 0)); const f = new Field(g, [], null, now); expect(snowCover(f.at(34.3, -117.7, 2000))).toBe(1); expect(snowCover(f.at(34.3, -117.7, 150))).toBeLessThan(0.05); });
  it('has a whole reading everywhere on the map', () => { const f = new Field(model(), [station({})], null, now); for (let a = box.south; a <= box.north; a += 0.1) for (let o = box.west; o <= box.east; o += 0.1) for (const h of [0, 3000]) { const w = f.at(a, o, h); for (const v of [w.tempC, w.windMps, w.windDir, w.visibilityM, w.cloud, w.precipMmH, w.snowDepthM, w.humidity!]) expect(Number.isFinite(v)).toBe(true); expect(w.text).toBeTruthy(); } });
});

describe('weather feeds for a map', () => {
  it('asks for no more places than the free limit bears', () => { const g = gridOf(box); expect(g.at.length).toBe(g.nx * g.ny); expect(g.at.length).toBeLessThanOrEqual(120); expect(g.at[0]).toEqual([box.south, box.west]); expect(g.at.at(-1)![0]).toBeCloseTo(box.north, 6); });
  it('reads an airport report', () => {
    const s = stationOf({ icaoId: 'KSDB', lat: 34.7437, lon: -118.7255, elev: 1377, obsTime: now / 1000, name: 'Sandberg Arpt, CA, US', temp: 3.3, dewp: 2.8, wdir: 180, wspd: 20, visib: '1/4', wxString: '-SN FG VCSH', clouds: [{ cover: 'OVC', base: 200 }] })!;
    expect(s).toMatchObject({ id: 'KSDB', name: 'Sandberg Airport', wx: 'snow', amount: 1, cloud: 1, visibilityM: 402, windMps: 10.3 });
    expect(stationOf({ icaoId: 'KX', lat: 1, lon: 1, obsTime: now / 1000, visib: '1 1/2', wdir: 'VRB', wspd: 3, clouds: [] })).toMatchObject({ visibilityM: 2414 }); expect(stationOf({ icaoId: 'KX', lat: 1, lon: 1, obsTime: now / 1000, wxString: 'VCTS' })!.wx).toBeUndefined(); expect(stationOf({ icaoId: 'KX' })).toBeUndefined();
  });
  it('packs rain into a character and back', () => { expect(rainChar(0)).toBe('0'); for (const v of [0.1, 0.5, 2, 10]) expect(Math.abs(Math.log2(rainOf(rainChar(v)) / v))).toBeLessThan(0.11); expect(rainChar(900)).toBe('z'); });
  it('reads rain off a radar picture', () => {
    // a 4 by 2 palette picture: nothing on the left, the legend's 40 dBZ on the right
    const crc = Buffer.alloc(4), chunk = (k: string, d: Buffer) => { const n = Buffer.alloc(4); n.writeUInt32BE(d.length); return Buffer.concat([n, Buffer.from(k, 'latin1'), d, crc]); }, png = (bits: number, rows: Buffer) => { const h = Buffer.alloc(13); h.writeUInt32BE(4, 0); h.writeUInt32BE(2, 4); h[8] = bits; h[9] = 3; return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', h), chunk('PLTE', Buffer.from([255, 255, 255, 0xf5, 0xcb, 0x17])), chunk('tRNS', Buffer.from([0])), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]); };
    for (const p of [png(8, Buffer.from([0, 0, 0, 1, 1, 2, 0, 0, 0, 0])), png(1, Buffer.from([0, 0b00110000, 2, 0]))]) { const r = rainCells(pngPixels(p)); expect([r.nx, r.ny]).toEqual([2, 1]); expect(r.cells[0]).toBe('0'); expect(rainOf(r.cells[1])).toBeGreaterThan(9); }
    expect(dbzOf(0xf5, 0xcb, 0x17)).toBe(40); expect(rainRate(40)).toBeCloseTo(12.2, 0); expect(() => pngPixels(Buffer.from('<html>an error page that is long enough to look at</html>'))).toThrow('not a PNG');
  });
});
