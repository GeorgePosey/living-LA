import { describe, expect, it } from 'vitest';
import { deflateSync, gzipSync } from 'node:zlib';
import { Field, rainChar, rainOf, snowCover, type WeatherGrid, type WeatherStation } from '../shared/weather.ts';
import { gridOf, rainRates, stationOf } from '../server/src/adapters/env/_weathermap.ts';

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
  it('calls a downpour a downpour, by the radar and not by a station that spoke an hour ago', () => {
    const map = (v: number, c = rainChar(v)) => ({ t: now, w: box.west, s: box.south, e: box.east, n: box.north, nx: 20, ny: 20, cells: c.repeat(400) }), say = (v: number, s: WeatherStation[] = []) => new Field(model({ precip: 0.8, code: 61 }), s, map(v), now).at(34.2, -118.4, 0).text;
    expect([say(1), say(4), say(9)]).toEqual(['Light rain', 'Rain', 'Heavy rain']); expect(say(9, [station({ wx: 'rain', amount: 1 })])).toBe('Heavy rain'); expect(say(1, [station({ wx: 'rain', amount: 3, t: now - 3600e3 })])).toBe('Light rain');
    expect(new Field(model({ precip: 4, code: 63 }), [], map(0, '-'), now).at(34.2, -118.4, 0).text).toBe('Rain'); // no radar there: the model
  });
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
  it('reads the rain rate of a box out of the file for the whole country', async () => {
    // a country of 8 by 6 points a degree apart from 50 N, 120 W, packed as NOAA does it: tenths of a millimetre an hour above -3, which stands for no radar
    const nx = 8, ny = 6, rate = (i: number, j: number) => (i === 2 && j === 2 ? 0.4 : i === 3 && j === 2 ? 25 : i === 3 && j === 3 ? -3 : 0), raw = (i: number, j: number) => Math.round(rate(i, j) * 10) + 30;
    const u32 = (v: number) => { const b = Buffer.alloc(4); b.writeUInt32BE(v); return b; }, chunk = (k: string, d: Buffer) => Buffer.concat([u32(d.length), Buffer.from(k, 'latin1'), d, Buffer.alloc(4)]);
    // each row with another of the PNG's five ways to write one
    const px = Array.from({ length: ny }, (_, j) => Uint8Array.from(Array.from({ length: nx }, (_, i) => [raw(i, j) >> 8, raw(i, j) & 255]).flat())), rows = px.map((c, j) => { const f = j % 5, up = px[j - 1] ?? new Uint8Array(nx * 2); return Buffer.from([f, ...c.map((v, i) => { const l = i > 1 ? c[i - 2] : 0, u = up[i], q = i > 1 ? up[i - 2] : 0, e = l + u - q, A = Math.abs(e - l), D = Math.abs(e - u), G = Math.abs(e - q); return v - [0, l, u, (l + u) >> 1, A <= D && A <= G ? l : D <= G ? u : q][f]; })]); });
    const make = (o: { tmpl?: number; rows?: Buffer[]; bits?: number } = {}) => {
      const sec = (k: number, n: number, put: (b: Buffer) => void) => { const b = Buffer.alloc(n); b.writeUInt32BE(n); b[4] = k; put(b); return b; }, png = Buffer.concat([Buffer.alloc(8), chunk('IHDR', Buffer.concat([u32(nx), u32(ny), Buffer.from([o.bits ?? 16, 0, 0, 0, 0])])), chunk('IDAT', deflateSync(Buffer.concat(o.rows ?? rows))), chunk('IEND', Buffer.alloc(0))]);
      return gzipSync(Buffer.concat([Buffer.concat([Buffer.from('GRIB'), Buffer.alloc(12)]), sec(1, 21, (b) => { b.writeUInt16BE(2027, 12); [1, 1, 20, 14, 0].forEach((v, i) => { b[14 + i] = v; }); }), sec(3, 72, (b) => { for (const [at, v] of [[30, nx], [34, ny], [46, 50e6], [50, 240e6], [63, 1e6], [67, 1e6]]) b.writeUInt32BE(v, at); }),
        sec(5, 21, (b) => { b.writeUInt16BE(o.tmpl ?? 41, 9); b.writeFloatBE(-30, 11); b.writeUInt16BE(1, 17); b[19] = 16; }), sec(6, 6, (b) => { b[5] = 255; }), sec(7, 5 + png.length, (b) => png.copy(b, 5)), Buffer.from('7777')]));
    };
    const r = await rainRates(make(), { north: 48, south: 46, west: -118, east: -116 }), at = (i: number, j: number) => r.cells[j * r.nx + i]; expect([r.nx, r.ny, r.w, r.e, r.n, r.s]).toEqual([3, 3, -118.5, -115.5, 48.5, 45.5]); expect(new Date(r.t).toISOString()).toBe('2027-01-01T20:14:00.000Z');
    expect(rainOf(at(0, 0))).toBeCloseTo(0.4, 1); expect(at(1, 0)).toBe('z'); expect(at(1, 1)).toBe('-'); expect([at(2, 0), at(0, 1), at(0, 2), at(2, 2)]).toEqual(['0', '0', '0', '0']);
    expect((await rainRates(make(), { north: 46, south: 45, west: -115, east: -113 })).cells).toBe(''); // dry all over
    await expect(rainRates(make(), { north: 51, south: 46, west: -118, east: -116 })).rejects.toThrow('does not lie in it'); await expect(rainRates(make({ tmpl: 40 }), { north: 48, south: 46, west: -118, east: -116 })).rejects.toThrow('not a PNG');
    await expect(rainRates(make({ rows: rows.slice(0, 3) }), { north: 48, south: 46, west: -118, east: -116 })).rejects.toThrow(); await expect(rainRates(gzipSync(Buffer.from('<html>an error page</html>')), box)).rejects.toThrow('no GRIB');
  });
});
