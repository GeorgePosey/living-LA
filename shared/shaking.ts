/** The Modified Mercalli scale as the USGS words it on its ShakeMaps: what people feel and what breaks. One entry for each whole number from 1. The colors go in the order of the USGS, set further apart: on a map, neighbors have to be told apart. */
export const LEVELS: { mmi: string; name: string; harm: string; css: string }[] = [
  { mmi: 'I', name: 'Not felt', harm: 'None', css: '#ffffff' }, { mmi: 'II', name: 'Weak', harm: 'None', css: '#bfccff' }, { mmi: 'III', name: 'Weak', harm: 'None', css: '#a0e6ff' }, { mmi: 'IV', name: 'Light', harm: 'None', css: '#80ffff' },
  { mmi: 'V', name: 'Moderate', harm: 'Very light', css: '#74d391' }, { mmi: 'VI', name: 'Strong', harm: 'Light', css: '#ffe64a' }, { mmi: 'VII', name: 'Very strong', harm: 'Moderate', css: '#ffab1c' }, { mmi: 'VIII', name: 'Severe', harm: 'Moderate to heavy', css: '#f0680c' },
  { mmi: 'IX', name: 'Violent', harm: 'Heavy', css: '#bd0a16' }, { mmi: 'X', name: 'Extreme', harm: 'Very heavy', css: '#5c0018' },
];
/** The share of the buildings of a place with heavy damage, as ten colors for the same places of the scale: none below 2, then from 1 in 1,000 to 3 in 10. */
export const HARM = ['#ffffff', '#fff3ee', '#fde4dc', '#fcc9c2', '#fba9b4', '#f983a9', '#ee559d', '#cf2692', '#a10880', '#6a006e'];
/** Where on those ten a share falls. */
export const harmAt = (share: number) => (share < 1e-3 ? Math.max(1, 1 + share * 1e3) : Math.min(10, 2 + (8 * Math.log(share * 1e3)) / Math.log(300)));
