/** Headed Chromium with the real GPU. On WSL it routes GL through d3d12; LB_LIBS adds a folder of shared libraries if needed. LB_HEADLESS=1 opens no window; LB_CHANNEL=chrome uses the Chrome that is installed, with an empty profile. */
import { chromium } from 'playwright';
import { existsSync, readFileSync } from 'node:fs'; import { gunzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
const wsl = existsSync('/dev/dxg'), libs = process.env.LB_LIBS ?? fileURLToPath(new URL('../../.geo/chromelibs/usr/lib/x86_64-linux-gnu', import.meta.url));
export const launch = (w = 1600, h = 900, extra = []) => chromium.launch({ channel: process.env.LB_CHANNEL ?? 'chromium', headless: !!process.env.LB_HEADLESS, args: [process.platform === 'darwin' ? '--use-angle=metal' : '--use-angle=gl', '--ignore-gpu-blocklist', '--no-sandbox', `--window-size=${w},${h}`, ...extra], env: { ...process.env, ...(wsl ? { GALLIUM_DRIVER: 'd3d12', MESA_D3D12_DEFAULT_ADAPTER_NAME: 'NVIDIA', MESA_LOADER_DRIVER_OVERRIDE: 'd3d12' } : {}), LD_LIBRARY_PATH: [existsSync(libs) ? libs : '', wsl ? '/usr/lib/wsl/lib' : '', process.env.LD_LIBRARY_PATH ?? ''].filter(Boolean).join(':') } });
/** Give a page the tiles in another folder than the server's, such as one just baked: usePack(context, '.geo/next/city') */
export const usePack = (ctx, dir) => ctx.route(/\/city\//, (r) => {
  const f = `${dir}/${new URL(r.request().url()).pathname.split('/city/')[1]}`, z = existsSync(f + '.gz'); if (!z && !existsSync(f)) return r.fulfill({ status: 404, body: '' });
  return r.fulfill({ status: 200, contentType: f.endsWith('.json') ? 'application/json' : 'application/octet-stream', body: z ? gunzipSync(readFileSync(f + '.gz')) : readFileSync(f) });
});
