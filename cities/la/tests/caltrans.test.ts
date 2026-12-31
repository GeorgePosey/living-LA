import { describe, expect, it } from 'vitest';
import feeds, { signPlace } from '../adapters/roads/caltrans.ts';

describe('Caltrans, three districts', () => {
  it('reads a sign’s place out of each district’s notes', () => {
    for (const [d, a, b] of [['7', 'S/O EL SEGUNDO BLVD', 'south of El Segundo Blvd'], ['12', 'CMS 57 - 17TH ST. 32.36 N5', '17th St.'], ['12', 'CMS 63 - YORBA LINDA18.24 N57', 'Yorba Linda'], ['12', 'CMS 14 - Yale OC (WAN) 25.8 N5', 'Yale'],
      ['12', 'CMS 72 - WARNER AVE-(WAN) 8.64 S55', 'Warner Ave'], ['12', 'CMS 96 - KRAEMER BLVD 7.13 E91 (WAN)', 'Kraemer Blvd'], ['12', 'CMS 80 -HOLDER ST 1.46 E91', 'Holder St'], ['12', 'CMS 69 - E of Imperial 13.04 E91', 'east of Imperial'], ['12', 'CMS 84 - MAGNOLIA AT 22 5.01 W22', 'Magnolia'],
      ['8', 'SBD 71 SB [007.00] 0.505 mi S/O Pine Ave (91)', 'south of Pine Ave'], ['8', 'SBD 210 EB [000.80] .75mi E/O BASELINE E (41)', 'east of Baseline'], ['8', 'RIV 91 EB [000.52] 0.5 mi E/O OC Line (7)', 'east of the Orange County line']]) expect(signPlace(d, a)).toBe(b);
  });
  const sign = (inService: string, line: string, name: string, index = '1', postmile = '1.0', route = 'SR-22') => ({ cms: { index, inService, recordTimestamp: { recordDate: '2026-12-31', recordTime: '00:30:00' }, location: { locationName: name, route, direction: 'East', postmile, latitude: '33.77', longitude: '-117.95', nearbyPlace: 'GARDEN GROVE' }, message: { display: '1 Page (Normal)', phase1: { phase1Line1: line, phase1Line2: 'Not Reported' }, phase2: {} } } });
  const run = async (answer: (url: string) => unknown) => { let out: any[] = []; await feeds[1].poll({ text: async (u: string) => { const a = answer(u); if (!a) throw new Error('no file'); return JSON.stringify({ data: a }); }, setEntities: (e: any[]) => { out = e; } } as any); return out; };
  it('shows signs however a district writes "in service", each under an id of its own', async () => {
    const out = await run((u) => (u.includes('/d12/') ? [sign('True', 'A', 'CMS 46 - BROOKHURST ST 5.72 E22', '1', '5.72'), sign('True', 'B', 'CMS 98 - HARBOR ST. 8.2 E22', '1', '8.4'), sign('True', 'C', 'TMC Test Modem-CMS 45 (solarmax)'), sign('True', 'D', 'CMS 51 - WARDLOW-(WAN) 0.81 S605', '1', '0.78', 'Not Reported')] : u.includes('/d8/') ? [sign('False', 'E', 'x', '5')] : [sign('true', 'F', 'W/O MAIN ST', '1')]));
    expect(out.map((s) => s.props.message)).toEqual(['F', 'A', 'B', 'D']); expect(new Set(out.map((s) => s.id)).size).toBe(4);
    expect(out[1].label).toBe('SR-22 eastbound, Brookhurst St'); expect(out[1].props.place).toBe('Garden Grove'); expect(out[3].label).toBe('Route 605 eastbound, Wardlow');
  });
  it('keeps what a district said last when its file cannot be had', async () => {
    const out = await run((u) => (u.includes('/d7/') ? [sign('true', 'G', 'W/O MAIN ST')] : undefined)); expect(out.map((s) => s.props.message)).toEqual(['G', 'A', 'B', 'D']);
    await expect(run(() => undefined)).rejects.toThrow('no file');
  });
});
