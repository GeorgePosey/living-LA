/** The Modified Mercalli scale as the USGS words and colors it on its ShakeMaps: what people feel and what breaks. One entry for each whole number from 1. */
export const LEVELS: { mmi: string; name: string; harm: string; css: string }[] = [
  { mmi: 'I', name: 'Not felt', harm: 'None', css: '#ffffff' }, { mmi: 'II', name: 'Weak', harm: 'None', css: '#bfccff' }, { mmi: 'III', name: 'Weak', harm: 'None', css: '#a0e6ff' }, { mmi: 'IV', name: 'Light', harm: 'None', css: '#80ffff' },
  { mmi: 'V', name: 'Moderate', harm: 'Very light', css: '#7aff93' }, { mmi: 'VI', name: 'Strong', harm: 'Light', css: '#ffff00' }, { mmi: 'VII', name: 'Very strong', harm: 'Moderate', css: '#ffc800' }, { mmi: 'VIII', name: 'Severe', harm: 'Moderate to heavy', css: '#ff9100' },
  { mmi: 'IX', name: 'Violent', harm: 'Heavy', css: '#ff0000' }, { mmi: 'X', name: 'Extreme', harm: 'Very heavy', css: '#c80000' },
];
