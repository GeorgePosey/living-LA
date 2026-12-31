import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { get } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer, type ViteDevServer } from 'vite';
import { ROOT } from '../server/src/core/load.ts';

// The development server hands out the map from a folder inside the project, next to files that hold keys. A request
// must not be able to climb out of the map folder, and other devices on the network are let in only when asked for.
describe('development server', () => {
  let dir = '', s: ViteDevServer; const was = { tiles: process.env.TILES_DIR, lan: process.env.LAN };
  // sent as written: a browser or fetch() would tidy the "../" away before sending it
  const ask = (path: string) => new Promise<{ status: number; body: string }>((ok, no) => get({ host: 'localhost', port: (s.httpServer!.address() as AddressInfo).port, path }, (r) => { let body = ''; r.on('data', (d) => (body += d)); r.on('end', () => ok({ status: r.statusCode!, body })); }).on('error', no));
  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), 'preview-')); mkdirSync(join(dir, 'map/city/b'), { recursive: true });
    for (const f of ['.env', '.env.tunnel', 'map/.env', 'map/city-other.json']) writeFileSync(join(dir, f), 'SECRET');
    writeFileSync(join(dir, 'map/city/meta.json'), '{"map":1}'); process.env.TILES_DIR = join(dir, 'map'); delete process.env.LAN;
    s = await createServer({ configFile: join(ROOT, 'web/vite.config.ts'), logLevel: 'silent', server: { port: 0, strictPort: false, hmr: false, watch: null } }); await s.listen();
  }, 60000);
  afterAll(async () => { await s?.close(); rmSync(dir, { recursive: true, force: true }); for (const [k, v] of [['TILES_DIR', was.tiles], ['LAN', was.lan]] as const) if (v === undefined) delete process.env[k]; else process.env[k] = v; });
  it('serves the map', async () => expect(await ask('/city/meta.json?v=1')).toEqual({ status: 200, body: '{"map":1}' }));
  it.each(['/city/../.env', '/city/../../.env', '/city/../../.env.tunnel', '/city/b/../../../.env', '/city//../../.env', '/city/..%2f..%2f.env', '/city/%2e%2e/%2e%2e/.env', '/city/..%5c..%5c.env', '/city/../city-other.json', '/city/%00/../../.env', '/city/%'])('refuses %s', async (p) => {
    const r = await ask(p); expect(r.body).not.toContain('SECRET'); expect(r.status === 200 && !/<!doctype html/i.test(r.body)).toBe(false);
  });
  it('is open to this computer only', () => expect(s.config.server.host).toBe(false));
});
