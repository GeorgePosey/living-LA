/** The Modified Mercalli scale as the USGS words it on its ShakeMaps: what people feel and what breaks. One entry for each whole number from 1. The colors go in the order of the USGS, set further apart: on a map, neighbors have to be told apart. II and III are both called weak, and have one color. */
export const LEVELS: { mmi: string; name: string; harm: string; css: string }[] = [
  { mmi: 'I', name: 'Not felt', harm: 'None', css: '#ffffff' }, { mmi: 'II', name: 'Weak', harm: 'None', css: '#a0e6ff' }, { mmi: 'III', name: 'Weak', harm: 'None', css: '#a0e6ff' }, { mmi: 'IV', name: 'Light', harm: 'None', css: '#80ffff' },
  { mmi: 'V', name: 'Moderate', harm: 'Very light', css: '#74d391' }, { mmi: 'VI', name: 'Strong', harm: 'Light', css: '#ffe64a' }, { mmi: 'VII', name: 'Very strong', harm: 'Moderate', css: '#ffab1c' }, { mmi: 'VIII', name: 'Severe', harm: 'Moderate to heavy', css: '#f0680c' },
  { mmi: 'IX', name: 'Violent', harm: 'Heavy', css: '#bd0a16' }, { mmi: 'X', name: 'Extreme', harm: 'Very heavy', css: '#5c0018' },
];
/** The share of the buildings of a place, or of those like one, with heavy damage or worse: one color to a band, and its name. A band begins where rounding brings its first whole percent, so that a color and a number never disagree. Below the first nothing is colored. */
export const HARM: { from: number; name: string; css: string }[] = [
  { from: 0.001, name: 'Under 1%', css: '#ffc6d6' }, { from: 0.0095, name: '1–2%', css: '#ff78b0' }, { from: 0.025, name: '3–9%', css: '#bf0068' }, { from: 0.095, name: '10–29%', css: '#9030c8' }, { from: 0.295, name: '30%+', css: '#33085c' },
];
/** Where a share falls: 1 for none, then each band from one whole number to the next, the first from 2. */
export const harmAt = (share: number) => { let k = HARM.length; while (k && share < HARM[k - 1].from) k--; if (!k) return 1 + Math.max(0, share) / HARM[0].from; const a = HARM[k - 1].from, b = HARM[k]?.from ?? 1.001; return 1 + k + Math.min(0.999, Math.log(share / a) / Math.log(b / a)); };
/** A share in words: tenths of a percent below 1, whole ones from there. */
export const percent = (p: number) => (p < HARM[0].from ? 'under 0.1%' : p < HARM[1].from ? `${Math.min(0.9, Math.round(p * 1000) / 10)}%` : `${Math.round(p * 100)}%`);
