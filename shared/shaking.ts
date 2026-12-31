/** The Modified Mercalli scale as the USGS words and colors it on its ShakeMaps: what people feel and what breaks. One entry for each whole number from 1. */
export const LEVELS: { mmi: string; name: string; harm: string; css: string }[] = [
  { mmi: 'I', name: 'Not felt', harm: 'None', css: '#ffffff' }, { mmi: 'II', name: 'Weak', harm: 'None', css: '#bfccff' }, { mmi: 'III', name: 'Weak', harm: 'None', css: '#a0e6ff' }, { mmi: 'IV', name: 'Light', harm: 'None', css: '#80ffff' },
  { mmi: 'V', name: 'Moderate', harm: 'Very light', css: '#7aff93' }, { mmi: 'VI', name: 'Strong', harm: 'Light', css: '#ffff00' }, { mmi: 'VII', name: 'Very strong', harm: 'Moderate', css: '#ffc800' }, { mmi: 'VIII', name: 'Severe', harm: 'Moderate to heavy', css: '#ff9100' },
  { mmi: 'IX', name: 'Violent', harm: 'Heavy', css: '#ff0000' }, { mmi: 'X', name: 'Extreme', harm: 'Very heavy', css: '#c80000' },
];
/** The share of the buildings of a place with heavy damage, as ten colors for the same places of the scale: none below 2, then from 1 in 1,000 to 3 in 10. */
export const HARM = ['#ffffff', '#fff3ee', '#fde4dc', '#fcc9c2', '#fba9b4', '#f983a9', '#ee559d', '#cf2692', '#a10880', '#6a006e'];
/** Where on those ten a share falls. */
export const harmAt = (share: number) => (share < 1e-3 ? Math.max(1, 1 + share * 1e3) : Math.min(10, 2 + (8 * Math.log(share * 1e3)) / Math.log(300)));
