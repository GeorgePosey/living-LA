import * as THREE from 'three';
import { COMMON_FRAG, COMMON_VERT, U } from './env.ts';

/**
 * Where a building stood: a thin dark line on the ground around its footprint, the ground itself showing inside.
 * A line this thin is narrower than a pixel from any height, and a line drawn as a plain strip then crawls and sparkles as
 * the camera moves. So the strip is always laid wide enough to cover the pixels the line touches, and each pixel takes the
 * share of it the line really fills. Farther off a line fills less of its pixel, and past a few metres to the pixel it is gone.
 */
const HALF = 0.3; // metres either side of the middle
/** metres to the pixel at which the last of the outlines is gone */
export const TRACE_PX = 5;
const VERT = COMMON_VERT + /* glsl */ `
attribute vec4 pos4; attribute vec4 attr; uniform float uPx; varying vec3 vW; varying float vD;
void main(){ vec4 A=floor(attr*255.+.5); vec4 w=modelMatrix*vec4(pos4.xyz,1.); vec3 e=cameraPosition-w.xyz; float d=length(e), px=uPx*d/max(e.y/d,.12);
  float s=(A.z>127.?1.:-1.)*(${HALF}+px*1.5); vec2 o=(A.xy-128.)/63.5; w.xz+=vec2(o.x,-o.y)*s; vW=w.xyz; vD=s; gl_Position=projectionMatrix*viewMatrix*w; }`;
const FRAG = COMMON_FRAG + /* glsl */ `
varying vec3 vW; varying float vD;
void main(){
  REFLCLIP
  float aa=max(length(vec2(dFdx(vD),dFdy(vD))),1e-4), k=clamp((${HALF}-vD)/aa+.5,0.,1.)-clamp((-${HALF}-vD)/aa+.5,0.,1.);
  k*=1.-smoothstep(${(TRACE_PX * 0.45).toFixed(2)},${TRACE_PX.toFixed(2)},uPx*distance(vW,cameraPosition)); if(k<.004) discard;
  vec3 c=lit(vec3(.105,.088,.072),terrainN(vW.xz,2.1),vW,1.); if(uXray>.01) c=mix(c,c*.32,uXray);
  gl_FragColor=vec4(fog(c,vW,cameraPosition),k*.88);
}`;
export function traceMaterial() {
  return new THREE.ShaderMaterial({ uniforms: { ...U }, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2.5, polygonOffsetUnits: -24 });
}
