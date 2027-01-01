import * as THREE from 'three';
import { HARM, LEVELS } from '../../../shared/shaking.ts';
import { bandOf, DEEP, HURT, RARE, RISK, SOAK } from '../../../shared/flood.ts';

/** Uniforms shared by reference across every material in the city. */
const v3 = (x = 0, y = 0, z = 0) => ({ value: new THREE.Vector3(x, y, z) });
const f = (v = 0) => ({ value: v });
export const U = {
  uSunDir: v3(0.4, 0.7, 0.3), uSunCol: v3(2.6, 2.4, 2.1), uSkyCol: v3(0.5, 0.6, 0.75), uGndCol: v3(0.3, 0.28, 0.25),
  uHorizon: v3(0.8, 0.85, 0.9), uZenith: v3(0.3, 0.5, 0.8), uFogCol: v3(0.8, 0.85, 0.9), uFogDen: f(0.00002), uHaze: f(0), uFocusDist: f(5000),
  uYear: f(9999), /* the ground of before: how far construction sites are painted as the homes that stood there, and in which boxes (web/src/live/change.ts) */ uWas: f(0), uWasBox: { value: Array.from({ length: 4 }, () => new THREE.Vector4()) }, uNight: f(0), uLamps: f(0), uTime: f(0), uHour: f(12), uWet: f(0), uSnow: f(0), uLeaf: f(1), uAutumn: f(0), uSpring: f(0), uGrass: f(1),
  uShadowMap: { value: null as THREE.Texture | null }, uShadowMat: { value: new THREE.Matrix4() }, uShadowOn: f(1), uShadowTexel: f(1 / 4096), uShadowWorld: f(1),
  uNoise: { value: null as THREE.Texture | null }, uHeight: { value: null as THREE.Texture | null }, uHeightBox: { value: new THREE.Vector4(0, 0, 1, 1) },
  /* on a large map, how far off the last buildings are drawn */ uSkyline: f(1e9),
  /* 1 where the map ends in open water to the east, as Boston's does: there the sea runs on and pales; land is cut off in mist like the other sides */ uEastSea: f(1),
  /* the same in full, on a large map: sixteen squares of 16 km in one texture, which square each place in it holds, and where the first begins */
  uFine: { value: null as THREE.Texture | null }, uFineOf: { value: Array.from({ length: 16 }, () => new THREE.Vector2(1e6, 1e6)) }, uFine0: { value: new THREE.Vector2() },
  /* weather that differs across a large map (web/src/live/localweather.ts): cloud, snow lying, wet ground and falling rain or snow in the four channels, over a box of the map; off, the four single values above hold everywhere. uThick is how far cloud dims the sun where the view is. */
  uWxT: { value: null as THREE.Texture | null }, uWxBox: { value: new THREE.Vector4(0, 0, 1, 1) }, uWxOn: f(0), uThick: f(0), /* rain or snow falling everywhere, where one reading holds for the whole map */ uFall: f(0),
  /* an earthquake laid over the map (web/src/live/quakes.ts): its shaking on the Modified Mercalli scale over a box of the map, how far it is faded in, what it is (0 shaking, 1 damage, 2 zones to click; 3 to 5 a flood, below), and where it began (x, z), how far it has spread, how bright its front is */
  uQk: { value: null as THREE.Texture | null }, uQkBox: { value: new THREE.Vector4(0, 0, 1, 1) }, uQkAt: { value: new THREE.Vector4() }, uQkOn: f(0), uQkHarm: f(0), /** how near buildings are drawn one by one, metres (tiles.ts) */ uFull: f(2100),
  /* a flood laid over the map (web/src/live/flood.ts): uQk then says how rare the rain is and what the study covers, uQkHarm what is colored (3 the rain, 4 the water, 5 the damage). How much of a place is wet, or how many of its buildings are damaged, and how badly on average, for two floods: over the whole study in coarse squares, and in fine ones around the view, with the size of a square of each, m */
  uFl: { value: null as THREE.Texture | null }, uFlBox: { value: new THREE.Vector4(0, 0, 1, 1) }, uFlN: { value: null as THREE.Texture | null }, uFlNBox: { value: new THREE.Vector4(0, 0, 1, 1) }, uFlAt: { value: new THREE.Vector3(31.25, 3.90625, 0) },
  /* FEMA's zones laid over the same map: where they are, for the whole map and finer around the view, the box of each, and the size of a dot of each picture (the finer 0: not there), m, and whether they are shown */
  uZn: { value: null as THREE.Texture | null }, uZnBox: { value: new THREE.Vector4(0, 0, 1, 1) }, uZnN: { value: null as THREE.Texture | null }, uZnNBox: { value: new THREE.Vector4(0, 0, 1, 1) }, uZnAt: { value: new THREE.Vector3(40, 0, 0) },
  uCloudOff: { value: new THREE.Vector2() }, uCloud: f(0.2), uWind: { value: new THREE.Vector2(1, 0) }, uTide: f(0), uWave: f(0.4),
  uRefl: f(0), uReflOn: f(0), uReflTex: { value: null as THREE.Texture | null }, uRes: { value: new THREE.Vector2(1, 1) }, uTraffic: f(0.5), uTrafficOn: f(1), uXray: f(0), uPx: f(0.001), uMoonDir: v3(-0.4, 0.5, 0.2), uMoon: f(0), uFlash: f(0), uPlain: f(0),
};

/** the colors of the scale, as light */
const glsl = (L: string[]) => L.map((s) => new THREE.Color().setStyle(s, THREE.SRGBColorSpace)).map((c) => `vec3(${[c.r, c.g, c.b].map((v) => v.toFixed(4)).join(',')})`), QK = glsl(LEVELS.map((l) => l.css)), QH = glsl([0, 0, 0, 1, 2, 3, 4, 4].map((i) => HARM[i].css)); // by harmAt(): the colors begin at 2
const QE = glsl([RISK[0].css, ...RISK.map((r) => r.css)]), QR = glsl([RARE[0].css, ...RARE.map((r) => r.css)]), QD = glsl([DEEP[0], ...DEEP].map((r) => r.css)), QU = glsl([HURT[0], ...HURT].map((r) => r.css)), QS = glsl([SOAK[0], ...SOAK].map((r) => r.css)); // of a flood: how rare the rain, how deep the water and how bad the damage, each from 1

export const COMMON_FRAG = /* glsl */ `
precision highp float; precision highp sampler2D; precision highp sampler2DShadow;
uniform vec3 uSunDir,uSunCol,uSkyCol,uGndCol,uHorizon,uZenith,uFogCol,uMoonDir;
uniform float uSkyline,uEastSea,uFogDen,uHaze,uFocusDist,uNight,uLamps,uTime,uHour,uWet,uSnow,uLeaf,uAutumn,uSpring,uGrass,uShadowOn,uShadowTexel,uShadowWorld,uCloud,uXray,uPx,uMoon,uFlash,uPlain,uTraffic,uTrafficOn,uTide,uWave,uRefl,uReflOn;
uniform vec2 uCloudOff,uWind; uniform vec4 uHeightBox,uWxBox; uniform float uWxOn,uThick; uniform sampler2D uWxT;
uniform sampler2DShadow uShadowMap; uniform sampler2D uNoise,uHeight,uFine; uniform vec2 uFineOf[16],uFine0; uniform mat4 uShadowMat;
// true where a 4 km far tile must give way to a loaded 1 km tile. Integer maths, because floating-point powers of two are not exact on every GPU.
// what reaches a little past its own square (the end of a road, half a building) goes with the part it reaches out from
bool farMasked(vec2 L,float mask){ vec2 c=clamp(floor((vec2(L.x,-L.y)+2000.)/1000.),0.,3.); int b=int(c.y)*4+int(c.x); return ((int(mask+.5)>>b)&1)==1; }
// the mirrored pass for water reflections keeps only what stands above the water
#define REFLCLIP if(uRefl>.5&&vW.y<uTide+.05) discard;
float h11(float p){p=fract(p*.1031);p*=p+33.33;p*=p+p;return fract(p);}
float h21(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec3 h33(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.xxy+p.yxx)*p.zyx);}
float noise(vec2 p){return texture(uNoise,p).r;}
float shadowAt(vec3 wp, vec3 N){
  if(uShadowOn<.5) return 1.;
  float ndl=clamp(dot(N,uSunDir),0.,1.);
  vec3 p=wp+N*uShadowWorld*(1.4-ndl)*1.6;
  vec4 c=uShadowMat*vec4(p,1.); vec3 s=c.xyz/c.w*.5+.5;
  if(s.z>1.||s.x<0.||s.x>1.||s.y<0.||s.y>1.) return 1.;
  float e=min(min(s.x,1.-s.x),min(s.y,1.-s.y)); float fade=smoothstep(0.,.06,e);
  s.z-=.0006; float a=h21(gl_FragCoord.xy)*6.283; mat2 R=mat2(cos(a),sin(a),-sin(a),cos(a)); float r=0.;
  for(int i=0;i<7;i++){float t=(float(i)+.5)/7.;vec2 o=R*(vec2(cos(float(i)*2.4),sin(float(i)*2.4))*sqrt(t)*2.1);r+=texture(uShadowMap,vec3(s.xy+o*uShadowTexel,s.z));}
  return mix(1.,r/7.,fade);
}
// cloud, snow lying, wet ground and falling rain or snow at a place, each 0-1
vec4 wxAt(vec2 xz){ vec4 g=vec4(uCloud,uSnow,uWet,0.); return uWxOn>.003?mix(g,textureLod(uWxT,(xz-uWxBox.xy)/uWxBox.zw,0.),uWxOn):g; }
float cloudOf(vec2 xz,float cl){
  vec2 p=xz*.000055+uCloudOff; float n=noise(p)*.62+noise(p*2.7+.3)*.26+noise(p*7.1+.7)*.12;
  return smoothstep(.74-cl*.5,.98-cl*.42,n+.06);
}
float cloudAt(vec2 xz){ return cloudOf(xz,wxAt(xz).r); }
// the shadows of single clouds; and where the sky over a place is heavier or lighter than over the view, less or more sun than the view's
float cloudShadow(vec3 wp){
  vec2 q=wp.xz-uSunDir.xz/max(uSunDir.y,.25)*1400.; vec4 w=wxAt(q); float s=1.-.5*cloudOf(q,w.r)*smoothstep(0.,.15,w.r)*(1.-smoothstep(.8,1.,w.r));
  return uWxOn>.003?s*mix(1.,clamp((1.-.86*max(smoothstep(.55,1.,w.r),w.a*.7))/(1.-.86*uThick),.14,2.2),uWxOn):s;
}
vec3 sky(vec3 d){ float h=max(d.y,0.); vec3 c=mix(uHorizon,uZenith,1.-exp(-h*3.6)); float s=max(dot(d,uSunDir),0.); c+=uSunCol*(pow(s,350.)*1.2+pow(s,9.)*.055)*(1.-uCloud*.85); return c; }
vec3 lit(vec3 alb, vec3 N, vec3 wp, float ao){
  float ndl=max(dot(N,uSunDir),0.); float sh=ndl>0.?shadowAt(wp,N)*cloudShadow(wp):0.;
  vec3 amb=mix(uGndCol,uSkyCol,N.y*.5+.5);
  vec3 moon=vec3(.10,.14,.24)*uMoon*max(dot(N,uMoonDir),0.);
  return alb*(uSunCol*ndl*sh+(amb+moon)*ao+uFlash*vec3(1.6,1.7,2.1));
}
uniform highp sampler2D uQk; uniform vec4 uQkBox,uQkAt; uniform float uQkOn,uQkHarm,uFull; float own=0., wet=0.; // a building's own place on the damage colors, for one that has it; below 0, no record. And water, which takes no color
 const vec3 QH[${QH.length}]=vec3[${QH.length}](${QH.join(',')}); const vec3 QK[${QK.length}]=vec3[${QK.length}](${QK.join(',')});
// the maps of an earthquake between their cells, in full: a graphics card's own way has steps too coarse for an even line
vec2 qk(vec3 wp){ ivec2 z=textureSize(uQk,0); vec2 p=(wp.xz-uQkBox.xy)/uQkBox.zw*vec2(z)-.5, f=fract(p); ivec2 a=ivec2(floor(p)), o=ivec2(0), e=z-1; return mix(mix(texelFetch(uQk,clamp(a,o,e),0).rg,texelFetch(uQk,clamp(a+ivec2(1,0),o,e),0).rg,f.x),mix(texelFetch(uQk,clamp(a+ivec2(0,1),o,e),0).rg,texelFetch(uQk,clamp(a+1,o,e),0).rg,f.x),f.y); }
uniform sampler2D uFl,uFlN; uniform vec4 uFlBox,uFlNBox; uniform vec3 uFlAt; const vec3 QR[${QR.length}]=vec3[${QR.length}](${QR.join(',')}); const vec3 QE[${QE.length}]=vec3[${QE.length}](${QE.join(',')}); const vec3 QS[${QS.length}]=vec3[${QS.length}](${QS.join(',')}); const vec3 QD[${QD.length}]=vec3[${QD.length}](${QD.join(',')}); const vec3 QU[${QU.length}]=vec3[${QU.length}](${QU.join(',')});
uniform sampler2D uZn,uZnN; uniform vec4 uZnBox,uZnNBox; uniform vec3 uZnAt;
// how much of a place lies in FEMA's zones, and the white that marks it
float zoneAt(vec3 wp, float px){ if(uZnAt.z<.5) return 0.; float a=textureLod(uZn,(wp.xz-uZnBox.xy)/uZnBox.zw,max(0.,log2(px/uZnAt.x))).r; if(uZnAt.y>0.){ vec2 u=(wp.xz-uZnNBox.xy)/uZnNBox.zw; float k=smoothstep(0.,.03,min(min(u.x,u.y),min(1.-u.x,1.-u.y))); if(k>0.) a=mix(a,textureLod(uZnN,u,max(0.,log2(px/uZnAt.y))).r,k); } return a; }
vec3 whiten(vec3 c, float a){ float l=dot(c,vec3(.3,.5,.2)); return mix(c,vec3(1.,.99,1.01)*(l*.7+mix(1.05,.13,uNight)),a*uQkOn*(1.-.35*wet)); }
// a flood: the color of the rain, of the water on the lots or of the damage, and stripes where the study has nothing to say
vec3 flooded(vec3 c, vec3 wp, vec3 cam){
  vec2 q=qk(wp); float D=distance(wp,cam), px=uPx*D, l=dot(c,vec3(.25,.6,.15)), land=1.-wet, r=q.r, e=clamp(fwidth(r),.02,.4), zn=zoneAt(wp,px);
  bool soak=uQkHarm>6.5, risk=uQkHarm>5.5&&!soak; if(uQkHarm<3.5||risk||soak){ // steps of the scale from 1; more common rain, or no risk worth a level, has no color
    if(risk) r+=.5; int i=int(clamp(r,0.,risk?${(QE.length-.01).toFixed(2)}:soak?${(QS.length-.01).toFixed(2)}:${(QR.length-.01).toFixed(2)})); float f=fract(r), s=smoothstep(1.-e,1.,f); vec3 t=risk?mix(QE[i],QE[min(i+1,${QE.length-1})],s):soak?mix(QS[i],QS[min(i+1,${QS.length-1})],s):mix(QR[i],QR[min(i+1,${QR.length-1})],s); if(risk&&i>2) t*=i==3?mix(1.2,1.85,uNight):mix(1.15,2.3,uNight); /* a dark orange looks like rust, and red is not for that step; by day a thin one looks like dry ground, so more of the two highest is laid on; the highest stays the strongest */ float k=.8*smoothstep(1.-e,1.+e,r);
    c=mix(c,vec3(dot(c,vec3(.3,.5,.2)))*vec3(1.02,1.,.97),uQkOn*land*.85); // the ground in grays: green hills are not a step of the scale
    c=mix(c,t*(l*(soak?1.02:1.2)+(risk?mix(.12,.065,uNight):.12+.03*uNight)),uQkOn*land*k*(risk?mix(.4,i>2?mix(1.2,.85,uNight):.85,smoothstep(1.,30.,px)):mix(.9,1.08,smoothstep(1.,14.,px)))); return whiten(mix(c,t*(l*.5),uQkOn*land*.45*smoothstep(1.6,.6,min(f,1.-f)/max(fwidth(r),1e-5))*smoothstep(10.,40.,px)*step(.9,r)),zn*.5); }
  float big=smoothstep(${bandOf(99.5, RARE)}.-e,${bandOf(99.5, RARE)}.+e*.2,r), on=uQkOn*land*smoothstep(${bandOf(19.5, RARE)}.-e,${bandOf(19.5, RARE)}.+e*.2,r), no=uQkOn*land*smoothstep(.6,.4,q.g), afar=smoothstep(12.,50.,px); bool harm=uQkHarm>4.5;
  c=mix(c,(dot(c,vec3(.3,.5,.2))+.034*uNight)*vec3(1.13,1.,.77),(uQkOn*land-no)*mix(.3,.88,smoothstep(2.,20.,px))); // studied ground is beige all over, green hills too, as the legend has it, and by night it keeps some light
  // no study here: stripes as wide on the screen at every height
  if(no>.004){ float g=log2(max(px,.02)*9.), w=pow(2.,ceil(g)), a=abs(fract((wp.x+wp.z)/w)-.5), b=abs(fract((wp.x+wp.z)/w*2.)-.5), m=smoothstep(0.,1.,fract(g)), n=mix(smoothstep(.2,.3,b),smoothstep(.2,.3,a),m); c=mix(c,(dot(c,vec3(.3,.5,.2))+.006*uNight)*vec3(.84,.88,.93)*mix(.7,1.02,n),no*.92); } // and gray under them, darker than the beige
  c=whiten(c,zn*mix(.62,.55,uNight)); // FEMA's zones go under the water and the damage, whose colors stay those of the legend
  if(harm&&own!=0.) return own<1.5?c:mix(c,QU[int(min(own-.5,${(QU.length-.01).toFixed(2)}))]*(l*1.15+.18+.06*uNight)*mix(1.2,1.35+uNight,smoothstep(3.5,5.5,own)),uQkOn*.9);
  vec4 v=textureLod(uFl,(wp.xz-uFlBox.xy)/uFlBox.zw,max(0.,log2(px/uFlAt.x)));
  vec2 u=(wp.xz-uFlNBox.xy)/uFlNBox.zw; float near=harm?0.:uFlAt.z*(1.-smoothstep(1.4,2.4,px/uFlAt.y))*smoothstep(0.,.04,min(min(u.x,u.y),min(1.-u.x,1.-u.y)));
  if(near>.003){ vec2 o=.5/vec2(textureSize(uFlN,0)); vec4 n=.25*(textureLod(uFlN,u+o,0.)+textureLod(uFlN,u-o,0.)+textureLod(uFlN,u+vec2(o.x,-o.y),0.)+textureLod(uFlN,u+vec2(-o.x,o.y),0.)); near*=smoothstep(.12,.02,n.g-n.r); v=mix(v,n,near); } // not there yet: more depth than water
  vec2 w=mix(v.rg,v.ba,big); if(w.x<.004) return c;
  float m=clamp(w.y/w.x*(harm?5.:4.),1.,harm?5.:4.), a=harm?smoothstep(.004,mix(.35,.16,afar),w.x)*.92*smoothstep(uFull*.6,uFull+700.,D):mix(mix(min(1.,w.x*1.7),smoothstep(.002,.2,w.x),afar),smoothstep(.36,.64,w.x),near)*mix(.86,.96,smoothstep(3.,4.,m)); int i=int(m); float f=fract(m); f=mix(f,smoothstep(.4,.6,f),near); vec3 t=harm?mix(QU[i],QU[min(i+1,5)],f):mix(QD[i],QD[min(i+1,4)],f);
  return whiten(mix(c,t*(l*1.15+.17+uNight*(.05+.12*smoothstep(harm?4.:3.,harm?5.:4.,m))),a*on),zn*mix(.03,.08,uNight)); // at night the darkest color gets more light, or it is lost against the ground
}
// what an earthquake did to a place: the color of its shaking, a line where one level ends and the next begins, and the front of the waves
vec3 shaken(vec3 c, vec3 wp, vec3 cam){
  if(uQkHarm>2.5) return flooded(c,wp,cam);
  // zones to click: how many lie over a place, their edges, and the line of each fault (paintZones() in live/whatif.ts)
  if(uQkHarm>1.5){ vec2 u=(wp.xz-uQkBox.xy)/uQkBox.zw; vec3 z=textureLod(uQk,u,0.).rgb*uQkOn*step(0.,min(min(u.x,u.y),min(1.-u.x,1.-u.y))); float b=dot(c,vec3(.25,.6,.15))*1.1+.1+.05*uNight; c=mix(c,vec3(1.,.20,.17)*b,min(z.r*1.15,.8)); return mix(c,vec3(.62,.02,.03)*(b*.7+.12),max(z.g*.8,z.b*.9)); }
  if(uQkHarm>.5&&own<0.) return c; float r=distance(wp.xz,uQkAt.xy), px=uPx*distance(wp,cam), has; vec2 q=qk(wp); has=smoothstep(.1,.75,q.g); float m=clamp(q.r,1.,${QK.length - 0.01}), l=dot(c,vec3(.25,.6,.15)), d=fract(m+.5); if(uQkHarm>.5&&own>0.) m=min(own,${(QK.length-.01).toFixed(2)});
  // one color to a level, or to a band of the damage, so that neighbors do not run together
  float e=clamp(fwidth(m),.05,.45), n=uQkHarm>.5?m-.5:max(m,1.); int i=int(min(n,${(QK.length-.01).toFixed(2)})); float s=smoothstep(.5-e,.5+e,fract(n)); vec3 t=uQkHarm<.5?mix(QK[i-1],QK[i],s):own>0.?QH[int(m)]:mix(QH[i],QH[i+1],s); float w=max(900.,px*3.), k=(r-uQkAt.z)/w, on=uQkOn*smoothstep(0.,-1.,k);
  // damage: the worst are the darkest, so they are laid on more plainly; close by, where each building has its own (uFull), the ground steps back
  if(uQkHarm>.5) return mix(c,t*(l*1.15+.16+.05*uNight)*mix(own>0.?1.22:1.,own>0.?1.25+1.1*uNight:2.1-uNight,smoothstep(4.5,6.5,m)),on*(own>0.?.9*step(2.,m):(1.-wet)*has*mix(.12-.1*uNight,mix(.82,.95,smoothstep(6.-e,6.+e,m)),smoothstep(uFull*.6,uFull+700.,distance(wp,cam)))*smoothstep(2.-e,2.+e,m)))+(t*.5+.2)*exp(-k*k)*uQkOn*uQkAt.w*.45;
  on*=1.-wet; c=mix(c,t*(l*1.2+.12+.03*uNight)*mix(1.45,.62,smoothstep(5.6,9.2,m)),on*mix(.74,.94,smoothstep(1.,14.,px))*smoothstep(1.5-e,1.5+e,m)); c=mix(c,t*(l*.5),on*.5*smoothstep(1.6,.6,min(d,1.-d)/max(fwidth(m),1e-5))*smoothstep(12.,40.,px)*step(3.,m)); // no edge between II and III, which are one color
  return c+(t*.5+.2)*exp(-k*k)*uQkOn*uQkAt.w*.45;
}
vec3 fog(vec3 c, vec3 wp, vec3 cam){
  if(uQkOn>.003) c=shaken(c,wp,cam);
  float d=distance(wp,cam), k=1./(1.+uFocusDist/7000.); float x=max(0.,d-uFocusDist*.8);
  float f=1.-exp(-x*uFogDen*(.25+.75*k)); f=max(f,uHaze*(1.-exp(-d/uFocusDist*1.1))*(.35+.65*k)); f*=mix(1.,exp(-max(wp.y,0.)*.0016),.6);
  vec4 b=uHeightBox; float e=min(wp.x-b.x-700.,min(wp.z-b.y-1200.,b.y+b.w-1700.-wp.z)); e-=(noise(wp.xz*.00017)-.5)*2600.; f=max(f,1.-smoothstep(-200.,3000.,e)); float east=b.x+b.z-wp.x; f=max(f,uEastSea>.5?1.-smoothstep(-30000.,3000.,east):1.-smoothstep(-200.,3000.,east-700.-(noise(wp.xz*.00017)-.5)*2600.));
  return mix(c,uFogCol,clamp(f,0.,1.));
}
vec3 terrainN(vec2 xz,float k){
  vec2 g=(vec2(xz.x,-xz.y)-uFine0)/16000., c=floor(g), p=mod(c,4.);
  vec2 s=uFineOf[int(p.x+p.y*4.+.5)]==c?texture(uFine,(p*514.+.5+(g-c)*512.)/2056.).rg:texture(uHeight,(xz-uHeightBox.xy)/uHeightBox.zw).rg;
  s=(s*255.-128.)/127.; s*=abs(s)*128.; // slopes, square-rooted to a byte each: see slopes() in tiles.ts
  return normalize(vec3(s.x*k,62.5,s.y*k));
}
`;
export const COMMON_VERT = /* glsl */ `precision highp float; uniform float uTime,uTide;`;

/** Tileable value-noise texture: cheap clouds, water and surface variation. */
export function makeNoise(n = 256): THREE.DataTexture {
  const d = new Uint8Array(n * n), oct = [8, 16, 32, 64], acc = new Float32Array(n * n);
  let seed = 1337; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  oct.forEach((k, o) => {
    const g = Float32Array.from({ length: k * k }, rnd), amp = 0.5 ** o;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const fx = (x / n) * k, fy = (y / n) * k, ix = Math.floor(fx), iy = Math.floor(fy);
      let u = fx - ix, v = fy - iy; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
      const G = (a: number, b: number) => g[((b % k) * k) + (a % k)];
      acc[y * n + x] += amp * ((G(ix, iy) * (1 - u) + G(ix + 1, iy) * u) * (1 - v) + (G(ix, iy + 1) * (1 - u) + G(ix + 1, iy + 1) * u) * v);
    }
  });
  let lo = Infinity, hi = -Infinity; for (const a of acc) { lo = Math.min(lo, a); hi = Math.max(hi, a); }
  for (let i = 0; i < acc.length; i++) d[i] = ((acc[i] - lo) / (hi - lo)) * 255;
  const t = new THREE.DataTexture(d, n, n, THREE.RedFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}
