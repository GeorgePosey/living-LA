import * as THREE from 'three';

/** Steeper ground than this (a rise for each metre along) is taken in short steps, and might be stepped over. */
const STEEP = 1.3;
/**
 * Where a line of sight first meets the ground, or null when it meets none. It is walked, never faster than the ground could rise to
 * meet it. (Guessing a height, seeing where the line is that high, and guessing again is quicker, but where the ground is steeper
 * than the line the guesses fly apart, and what is under the cursor then jumps about.)
 */
export function castGround(ray: THREE.Ray, h: (x: number, z: number) => number, out = new THREE.Vector3()): THREE.Vector3 | null {
  const o = ray.origin, d = ray.direction, level = Math.hypot(d.x, d.z), gap = (t: number) => o.y + d.y * t - Math.max(0, h(o.x + d.x * t, o.z + d.z * t));
  let t = 0, above = -1; // the last place seen to be above the ground
  for (let i = 0; i < 500 && t < 400000 && (d.y < 0 || o.y + d.y * t < 4500); i++) {
    const g = gap(t);
    if (g > 0) { above = t; t += Math.max(0.5, t * 1e-4, g / (Math.max(0, -d.y) + STEEP * level + 1e-3)); continue; }
    if (above < 0) { t += 5; if (t > 500) return null; continue; } // it sets out from under the ground
    for (let k = 0; k < 24; k++) { const m = (above + t) / 2; if (gap(m) > 0) above = m; else t = m; }
    return out.copy(o).addScaledVector(d, t);
  }
  return null;
}
