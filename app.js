import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { construir, pose, atlas, ATLAS, M } from './modelo.js?v=8';
import { crearPersona, crearParpados } from './persona.js?v=8';
import { ALTO, ESCALA, VERT } from './luz-vertices.js?v=8';

const $ = id => document.getElementById(id), quieto = matchMedia('(prefers-reduced-motion:reduce)').matches;
const col = h => new THREE.Color(h), v3 = (...a) => new THREE.Vector3(...a);
// color de fondo ya compensado por la curva de revelado, para que en pantalla salga tal cual
const fondo = (h, ex = 1) => { const c = new THREE.Color(h), s = .055, d = 1 - s;
  const v = c.convertLinearToSRGB().toArray().map(y => { let x = y; for (let i = 0; i < 12; i++) x += y - (x + .14 * (x * x * (3 - 2 * x) - x)); return x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; });
  const q = Math.max(...v), p = q <= s ? q : d * d / (1.0001 - q) - d + s, g = 1 - 1 / (.05 * (p - q) + 1); return c.setRGB(...v.map(x => (x - q * g) / (1 - g) * p / q / ex)).multiply(new THREE.Color().setRGB(1 / .985, 1, 1 / 1.035)); };
const suave = t => t * t * (3 - 2 * t), lerp = (a, b, t) => a + (b - a) * t;

/* ---------- circuitos de luz ---------- */
const CIRC = [
  { n: 'Línea de luz', c: [1, .985, .95], css: '#fffaf0', p: 3.7, v: 7 },
  { n: 'Focos', c: [1, .95, .88], css: '#fff0dc', p: 3, v: 22 },
  { n: 'Bajo muebles', c: [1, .62, .27], css: '#ffbf73', p: .4, v: 9 },
  { n: 'Campana', c: [1, .86, .68], css: '#ffe2b4', p: .5, v: 20 },
  { n: 'Nevera', c: [.95, 1, 1], css: '#eefcff', p: .5, v: 5 },      // se enciende sola al abrir la puerta
  { n: 'Día', c: [1, .97, .92], css: '#fff', p: 4.6, v: 0 }];
const ESC = [
  { n: 'Todo encendido', g: [1, 1, 1, 1, 1, 0], f: '#eceae7', ex: 1.1 },
  { n: 'Noche', g: [0, 0, 1, 1, 1, 0], f: '#15110e', ex: 1.35, noche: 1 },
  { n: 'De día', g: [0, 0, 0, 0, 1, 1], f: '#e6e4e0', ex: 1.3 }];
const uG = { value: CIRC.map(() => v3()) }, nivel = CIRC.map(() => 0), meta = CIRC.map(() => 0);

/* ---------- render ---------- */
const lienzo = $('lienzo'), R = new THREE.WebGLRenderer({ canvas: lienzo, antialias: false, powerPreference: 'high-performance' });
R.toneMapping = THREE.NoToneMapping; R.info.autoReset = true;
const esc = new THREE.Scene(); esc.background = fondo(ESC[0].f, ESC[0].ex);
const cam = new THREE.PerspectiveCamera(32, 1, .05, 60), ctl = new OrbitControls(cam, lienzo);
Object.assign(ctl, { enableDamping: true, dampingFactor: .07, minDistance: .7, maxDistance: 16, minAzimuthAngle: -.95, maxAzimuthAngle: 1.75, maxPolarAngle: 1.62, rotateSpeed: .6, zoomSpeed: .7 });

let faltan = 9, hechos = 0;
const avance = () => { hechos++; $('barra').style.width = 100 * hechos / faltan + '%'; };
const imagen = async (u, n = 3) => { try { const r = await fetch(u); if (!r.ok) throw Error(r.status); const i = new Image(); i.src = URL.createObjectURL(await r.blob()); await i.decode(); avance(); return i; }
  catch (e) { if (!n) throw Error('No cargó ' + u + ': ' + e.message); await new Promise(k => setTimeout(k, 400)); return imagen(u, n - 1); } };
const tex = (i) => { const t = new THREE.Texture(i); t.flipY = false; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = R.capabilities.getMaxAnisotropy(); t.needsUpdate = true; return t; };
const listo = Promise.all([imagen('./tex-piedra.jpg?v=8'), imagen('./tex-piso.jpg?v=8'), imagen('./tex-madera.jpg?v=8'), ...[0, 1, 2, 3, 4, 5].map(g => imagen(`./luz-${g}.jpg?v=8`))]);

/* ---------- materiales: PBR + luz horneada por circuito + reflejo con caja ---------- */
const uni = { uG, uA: { value: null }, uB: { value: null }, uEs: { value: ESCALA }, tPiedra: { value: null }, tPiso: { value: null }, tMad: { value: null },
  uMira: { value: 1 }, uGiro: { value: 0 }, uCen: { value: v3(1.75, 1.4, 1.75) }, uFondo: { value: esc.background }, uRell: { value: v3() }, uLam: { value: v3() } };
const F = n => Number(n).toFixed(4);
const COM = `
uniform vec3 uG[6];uniform float uEs[6];uniform float uAbre;varying vec3 vPM;varying vec3 vNM;varying vec2 vUM;
#ifdef LM
uniform sampler2D uA,uB;varying vec2 vLM;
#else
varying vec3 vLA,vLB;
#endif
vec3 luzH(){
#ifdef LM
 vec3 a=texture2D(uA,vLM).rgb,b=texture2D(uB,vLM).rgb;
#else
 vec3 a=vLA,b=vLB;
#endif
 a=pow(max(a,1e-5),vec3(2.4));b=pow(max(b,1e-5),vec3(2.4));
 return (a.x*uEs[0]*uG[0]+a.y*uEs[1]*uG[1]+a.z*uEs[2]*uG[2]+b.x*uEs[3]*uG[3]+b.y*uEs[4]*uG[4]+b.z*uEs[5]*uG[5])*uAbre;}
uniform vec3 uCen,uFondo,uRell,uLam;
vec3 caja(vec3 r){vec3 lo=vec3(${F(M.xmin)},0.,0.),hi=vec3(${F(M.XR)},${F(M.H)},${F(M.zmax)});vec3 p=clamp(vPM,lo+.01,hi-.01);
 vec3 t=max((hi-p)/r,(lo-p)/r);float k=min(min(t.x,t.y),t.z);return p+r*k-uCen;}
uniform vec3 uCa,uCb,uCc;uniform float uTono,uEsp,uFv;uniform float uVeta;uniform sampler2D tPiedra,tPiso,tMad;
#ifdef ESPEJO
uniform sampler2D uEspejo;uniform mat4 uME;uniform float uMira,uGiro;uniform vec4 uPl;uniform vec2 uBor;
#endif
`;
// planos que reflejan de verdad: n·p = d. borr: desenfoque del reflejo (radio en pantalla, nivel de mip)
const plano = (n, d, parte, borr, esc) => ({ n: v3(...n), d, parte, borr, esc, tex: { value: null }, mat: { value: new THREE.Matrix4() }, pl: { value: new THREE.Vector4(...n, d) } });
const ESPEJOS = { piso: plano([0, 1, 0], 0, 'piso', [.004, 1.2], .5), meson: plano([0, 1, 0], M.C, 'piedra', [.0035, 1.], .5), altos: plano([0, 0, 1], M.du, 'altos', [.0007, 0], .8) };
const vivos = [];
function material(o, lm) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: o.r, metalness: o.m || 0, side: o.doble ? THREE.DoubleSide : THREE.FrontSide });
  const u = m.userData.u = { ...uni, uAbre: { value: 1 }, uCa: o.ca, uCb: o.cb || { value: col('#777') }, uCc: o.cc || { value: col('#bbb') }, ...(o.espejo ? { uEspejo: ESPEJOS[o.espejo].tex, uME: ESPEJOS[o.espejo].mat, uPl: ESPEJOS[o.espejo].pl, uBor: { value: new THREE.Vector2(...ESPEJOS[o.espejo].borr) } } : {}), uTono: { value: o.tono || 1 }, uEsp: { value: o.esp ?? 1 }, uFv: { value: o.fv || 1 }, uVeta: o.veta || { value: o.t && o.t !== 'MARCO' ? 1 : 0 } };
  m.defines = { ...m.defines, ['T_' + (o.t || 'LISO')]: 1 }; if (lm) m.defines.LM = 1; if (o.espejo) m.defines.ESPEJO = 1; if (o.plano === 0) m.defines.SOLO_PLANO = 1;
  m.customProgramCacheKey = () => (o.t || '') + !!lm + !!o.espejo;
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
varying vec3 vPM;varying vec3 vNM;varying vec2 vUM;attribute vec2 uvm;
#ifdef LM
attribute vec2 uvl;varying vec2 vLM;
#else
attribute vec3 la,lb;varying vec3 vLA,vLB;
#endif`).replace('#include <begin_vertex>', `#include <begin_vertex>
vPM=(modelMatrix*vec4(position,1.)).xyz;vNM=normal;vUM=uvm;
#ifdef LM
vLM=uvl;
#else
vLA=la;vLB=lb;
#endif`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + COM).replace('#include <map_fragment>', `
#if defined(T_PIEDRA)
 {float k=pow(texture2D(tPiedra,vUM*.341797).r,1.4286)*uVeta*uFv;diffuseColor.rgb=mix(mix(uCa,uCc,min(1.,k*2.)),uCb,smoothstep(.02,.84,k));}
#elif defined(T_ZOCALO)
 {float k=pow(textureLod(tPiso,vec2(vUM.x/5.34,.6+vUM.y/2.668),1.).r,1.4286);diffuseColor.rgb=mix(uCa,uCb,k);}
#elif defined(T_PISO)
 {vec2 b=vec2(.6675,.667),q=(vUM-vec2(-.312,.30))/b+vec2(2.,1.);vec2 c=floor(q),f=fract(q),e=min(f,1.-f)*b;vec2 g=f;
  if(c.x<0.||c.y<0.||c.x>7.||c.y>3.){vec2 h=fract(sin(vec2(dot(c,vec2(12.98,78.23)),dot(c,vec2(39.34,11.13))))*43758.54);if(h.x>.5)g=1.-g;c=floor(h.yx*vec2(8.,4.));}
  float k=pow(textureGrad(tPiso,(c+clamp(g,.004,.996))/vec2(8.,4.),dFdx(vUM)/5.34,dFdy(vUM)/2.668).r,1.4286);diffuseColor.rgb=mix(uCa,uCb,min(1.,k*1.5));
  float w=max(fwidth(vUM.x),fwidth(vUM.y)),j=1.-smoothstep(.0008,.0008+w,min(e.x,e.y));diffuseColor.rgb*=mix(vec3(1.),vec3(.66,.58,.48),j*min(1.,.0022/w));}
#elif defined(T_REJA)
 float dentro=smoothstep(.05,.8,-dot(normalize(vNM),normalize(vPM-uLam)));diffuseColor.rgb=mix(uCa,vec3(.42,.16,.045),dentro);
#elif defined(T_MADERA)
 {vec3 k=texture2D(tMad,vec2(vUM.x*.35,vUM.y*2.3)).rgb;diffuseColor.rgb=mix(uCa,uCb,k.r);}
#else
 {vec3 k=texture2D(tMad,vUM.yx*vec2(.4,.95)).rgb;diffuseColor.rgb=mix(uCa,uCb,uVeta*k.r);}
#endif
 diffuseColor.rgb*=uTono;
`).replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
#ifdef T_ACERO
 {float k=texture2D(tMad,vec2(vUM.x*.12,vUM.y*5.7)).r+texture2D(tMad,vec2(vUM.x*.3+.4,vUM.y*17.1)).r-1.;roughnessFactor=clamp(roughnessFactor+k*.02,.05,1.);diffuseColor.rgb*=1.+.01*k;}
#endif
`).replace('#include <lights_fragment_maps>', `
 vec3 lh=luzH();
#ifdef T_MARCO
 lh=vec3(dot(uFondo,vec3(.333)))*(.5+.1*vNM.y+.1*vNM.z-.06*abs(vNM.x));
#endif
#ifdef T_REJA
 lh+=uG[3]*dentro*3.2;
#endif
 lh+=uRell*exp(-9.*dot(lh,vec3(.333)))*(.8+.2*vNM.y);
 irradiance+=PI*lh;
 {vec3 w=inverseTransformDirection(normalize(reflect(-geometryViewDir,geometryNormal)),viewMatrix);
  float oc=clamp(dot(lh,vec3(.3333))*3.2+.02,0.,1.);
  bool refl=false;
#ifdef ESPEJO
  if(uMira>.5&&abs(dot(uPl.xyz,vPM)-uPl.w)<.0025&&dot(uPl.xyz,vNM)>.9){refl=true;vec4 e=uME*vec4(vPM,1.);vec2 q=e.xy/e.w;vec3 s=vec3(0.);
   for(int i=0;i<6;i++){float a=float(i)*2.39996+uGiro*2.1,k=sqrt((float(i)+fract(uGiro*.618+.5))/6.);s+=min(textureLod(uEspejo,q+vec2(cos(a),sin(a)*1.5)*k*uBor.x,uBor.y).rgb,vec3(40.));}
   radiance+=s/6.;}
#endif
#ifdef ENVMAP_TYPE_CUBE_UV
  if(!refl){w=mix(w,vec3(1e-4),vec3(lessThan(abs(w),vec3(1e-4))));radiance+=min(textureCubeUV(envMap,caja(w),material.roughness).rgb,vec3(40.))*oc*uEsp;}
#endif
 }`);
  };
  vivos.push(m); return m;
}
const c_ = h => ({ value: col(h) });
const AC = { // acabados que el usuario puede cambiar
  bajo: { ca: c_('#928b85'), cb: c_('#4a2e1b'), veta: { value: 0 } }, alto: { ca: c_('#faf9fd'), cb: c_('#4a2e1b'), veta: { value: 0 } }, piedra: { ca: c_('#f1eeea'), cb: c_('#776d68'), cc: c_('#cdc6c1'), veta: { value: 1 } } };
const liston = { ca: c_('#7b7470'), cb: AC.bajo.cb, veta: AC.bajo.veta };
const MAT = {
  pared: { ca: c_('#fcfaf8'), r: .92 }, techo: { ca: c_('#f4f2ef'), r: .95 }, marco: { ca: c_('#d9d6d1'), r: .95, t: 'MARCO' }, azulejo: { ca: c_('#ecebe8'), r: .08 },
  piso: { ca: c_('#cbcbc9'), cb: c_('#8b7f7a'), cc: c_('#cfcac6'), r: .16, t: 'PISO', espejo: 'piso' }, zocalo: { ca: c_('#bfbab5'), cb: c_('#8b7f7a'), r: .25, t: 'ZOCALO' },
  piedra: { ...AC.piedra, r: .13, t: 'PIEDRA', espejo: 'meson' }, salpica: { ...AC.piedra, r: .2, t: 'PIEDRA', tono: .78, fv: 1.3 }, alto: { ...AC.alto, r: .05, espejo: 'altos' }, bajo: { ...AC.bajo, r: .48 }, liston: { ...liston, r: .5 },
  interior: { ca: c_('#cfcac5'), r: .7 }, nicho: { ...liston, r: .55, tono: 1.33 }, ranura: { ca: c_('#35302d'), r: .7 }, reja: { ca: c_('#0b0a0a'), r: .4, esp: .5, t: 'REJA' }, negro: { ca: c_('#0b0a0a'), r: .34, esp: .55 }, vidrio: { ca: c_('#040404'), r: .045, esp: .4 },
  perfil: { ca: c_('#aaa6a2'), r: .35 }, acero: { ca: c_('#b9b3ac'), r: .3, m: 1, t: 'ACERO' }, grifo: { ca: c_('#a89a89'), r: .24, m: 1 }, tina: { ca: c_('#6b625a'), r: .38, m: .55 }, goma: { ca: c_('#0d0c0c'), r: .55, esp: .6 }, laton: { ca: c_('#b98b4e'), r: .35, m: 1 }, plastico: { ca: c_('#f1f0ee'), r: .4 },
  inox: { ca: c_('#b4b5b6'), r: .36, m: .85 }, ropaA: { ca: c_('#40597a'), r: .9 }, ropaB: { ca: c_('#c4704a'), r: .9 }, ropaC: { ca: c_('#ece6dc'), r: .9 },
  maceta: { ca: c_('#cbbda6'), r: .8 }, tierra: { ca: c_('#2e211a'), r: 1 }, planta: { ca: c_('#86ad48'), r: .62, doble: 1 }, madera: { ca: c_('#cf9f66'), cb: c_('#5f351c'), r: .5, t: 'MADERA' } };

/* ---------- armar mallas ---------- */
const { caras, mallas, nodos, emisores } = construir(THREE), at = atlas(caras), grupos = new Map(), partes = {}, abre = {}, brillo = [];
const est = Object.fromEntries(Object.keys(nodos).map(k => [k, { t: 0, m: 0, mallas: [] }]));
const DENTRO = { cajones: ['cajon0', 'cajon1'], lav: ['lav1', 'lav2'], esq: ['esq0', 'esq1'], isla: ['isla0', 'isla1'], altA: ['al0', 'al1'], altB: ['al2', 'al3'], altC: ['al4', 'al5'], izA: ['iz0', 'iz1'], izB: ['iz2'], izC: ['iz3'], izD: ['iz4'] };
const bytes = Uint8Array.from(atob(VERT), c => c.charCodeAt(0));
const cubo = (o, lm) => { const k = [o.parte, o.nodo, o.dentro, o.abierto, o.mat, lm].join('|'); let g = grupos.get(k); if (!g) grupos.set(k, g = { o, lm, p: [], n: [], u: [], l: [], a: [], b: [] }); return g; };
const uvDe = (p, n) => Math.abs(n[1]) > .7 ? [p[0], p[2]] : Math.abs(n[0]) > .7 ? [p[2], p[1]] : [p[0], p[1]];
caras.forEach((c, i) => { const g = cubo(c, true), r = at[i], pol = c.poli || [[0, 0], [1, 0], [1, 1], [0, 1]], n = v3(...c.U).cross(v3(...c.V)).normalize().toArray();
  const q = pol.map(([a, b]) => { const p = c.o.map((o, k) => o + c.U[k] * a + c.V[k] * b), [s, t] = r.giro ? [b, a] : [a, b]; return { p, u: (c.uv || uvDe)(p, n), l: [(r.x + s * r.w) / ATLAS, (r.y + t * r.h) / ALTO] }; });
  for (let k = 1; k < q.length - 1; k++) for (const z of [q[0], q[k], q[k + 1]]) { g.p.push(...z.p); g.n.push(...n); g.u.push(...z.u); g.l.push(...z.l); } });
let nv = 0;
for (const o of mallas) { const g = cubo(o, false), P = o.g.attributes.position.array, N = o.g.attributes.normal.array, U = o.g.attributes.uv.array;
  for (let k = 0; k < P.length; k++) { g.p.push(P[k]); g.n.push(N[k]); } for (let k = 0; k < U.length; k++) g.u.push(U[k]);
  for (let k = 0; k < P.length / 3; k++) { const b = (nv + k) * 6; g.a.push(bytes[b], bytes[b + 1], bytes[b + 2]); g.b.push(bytes[b + 3], bytes[b + 4], bytes[b + 5]); } nv += P.length / 3; }
const parte = n => partes[n] || (esc.add(partes[n] = new THREE.Group()), partes[n].name = n, partes[n]);
const f32 = (a, n) => new THREE.Float32BufferAttribute(a, n), matC = {}; const pisos = [], marcos = [], tocables = [];
for (const g of grupos.values()) { const b = new THREE.BufferGeometry(), o = g.o; b.setAttribute('position', f32(g.p, 3)); b.setAttribute('normal', f32(g.n, 3)); b.setAttribute('uvm', f32(g.u, 2));
  if (g.lm) b.setAttribute('uvl', f32(g.l, 2)); else { b.setAttribute('la', new THREE.BufferAttribute(new Uint8Array(g.a), 3, true)); b.setAttribute('lb', new THREE.BufferAttribute(new Uint8Array(g.b), 3, true)); }
  const ab = o.abierto ? (o.dentro || o.nodo) : '', k = o.mat + g.lm + ab, m = matC[k] ||= material(MAT[o.mat], g.lm); if (ab) abre[k] = [m, DENTRO[ab] || [ab]];
  const h = new THREE.Mesh(b, m); h.name = o.mat; if (o.nodo) { h.matrixAutoUpdate = false; est[o.nodo].mallas.push(h); h.userData.nodo = o.nodo; }
  if (o.mat === 'piso' || (o.mat === 'marco' && o.parte === 'piso')) pisos.push(h); if (o.mat === 'marco') marcos.push(h); parte(o.parte).add(h); if (o.parte !== 'sala') tocables.push(h); }
// superficies que brillan
const matB = CIRC.map(() => new THREE.MeshBasicMaterial({ color: 0 }));
for (const e of emisores) { if (!e.ver) continue; let g; if (e.disco) { g = new THREE.CircleGeometry(e.disco[3], 48); g.rotateX(Math.PI / 2); g.translate(...e.disco.slice(0, 3)); }
  else { g = new THREE.BufferGeometry(); const p = (a, b) => e.o.map((o, k) => o + e.U[k] * a + e.V[k] * b); g.setAttribute('position', f32([p(0, 0), p(1, 0), p(1, 1), p(0, 0), p(1, 1), p(0, 1)].flat(), 3)); }
  const h = new THREE.Mesh(g, matB[e.grupo]); if (!e.disco) h.material = matB[e.grupo]; matB[e.grupo].side = THREE.DoubleSide; h.userData.circ = e.grupo; parte(e.parte).add(h); if (e.parte !== 'sala') tocables.push(h); }
// vidrio de la escotilla: abombado, casi transparente, con brillo en el borde
{ const [x, y, z, r] = construir.lavadora, g = new THREE.SphereGeometry(1, 48, 14, 0, Math.PI * 2, 0, Math.PI / 2).applyMatrix4(new THREE.Matrix4().makeRotationZ(-Math.PI / 2)).applyMatrix4(new THREE.Matrix4().makeScale(.045, r, r)).translate(x + .016, y, z);
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { c: { value: v3(1, 1, 1) } }, vertexShader: 'varying vec3 n,p;void main(){vec4 q=modelViewMatrix*vec4(position,1.);n=normalMatrix*normal;p=q.xyz;gl_Position=projectionMatrix*q;}', fragmentShader: 'uniform vec3 c;varying vec3 n,p;void main(){float f=1.-abs(dot(normalize(n),normalize(p)));gl_FragColor=vec4(c*vec3(.75,.83,.88)*(.12+.5*f),.1+.5*f*f*f);}' });
  const h = new THREE.Mesh(g, m); h.matrixAutoUpdate = false; h.renderOrder = 2; h.userData.nodo = 'lavadora'; est.lavadora.mallas.push(h); parte('ropas').add(h); tocables.push(h); brillo.push(m); }
// sombra de apoyo
{ const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'); x.filter = 'blur(20px)'; x.fillStyle = '#000'; x.fillRect(62, 62, 132, 132);
  const s = new THREE.Mesh(new THREE.PlaneGeometry(8.6, 6), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, opacity: .5, depthWrite: false })); s.rotation.x = -Math.PI / 2; s.position.set(1.9, -.2, 1.4); s.name = 'sombra'; esc.add(s); parte('piso').userData.sombra = s; }

/* ---------- medidas ---------- */

const COTAS = [[[M.xn1, 1.0, .05], [M.L, 1.0, .05], '230'], [[M.xu0, 1.765, .37], [M.xu1, 1.765, .37], '250'], [[M.L + .05, .93, .005], [M.L + .05, .93, M.zp], '160'],
  [[.38, 1.765, .02], [.38, 1.765, M.zL], '≈ 240'], [[.01, .93, .61], [M.xn0 - .01, .93, .61], '≈ 50'], [[M.xn0, .012, .7], [M.xn1, .012, .7], '≈ 60'], [[3.72, .02, .03], [3.72, M.H - .02, .03], '≈ 240'], [[3.02, M.C + .005, .03], [3.02, M.Hub - .005, .03], '≈ 90']];
const cotas = { si: false, g: new THREE.Group(), l: [] }; esc.add(cotas.g); cotas.g.visible = false;
{ const mat = [new THREE.MeshBasicMaterial({ color: fondo('#c4552b') }), new THREE.MeshBasicMaterial({ color: fondo('#5f5751') })], capa = $('cotas');
  for (const [a, b, t] of COTAS) { const A = v3(...a), B = v3(...b), eje = [0, 1, 2].findIndex(k => Math.abs(b[k] - a[k]) > .01), s = t[0] === '≈', c = A.clone().add(B).multiplyScalar(.5), L = A.distanceTo(B), q = (l, k, p) => { const d = [.007, .007, .007]; d[k] = l; const h = new THREE.Mesh(new THREE.BoxGeometry(...d), mat[+s]); h.position.copy(p); h.layers.set(1); cotas.g.add(h); };
    q(L, eje, c); q(.06, eje === 1 ? 0 : eje === 0 ? 1 : a[1] < .1 ? 0 : 1, A); q(.06, eje === 1 ? 0 : 1, B); const e = document.createElement('span'); e.innerHTML = t + '<i> cm</i>'; if (s) e.className = 'sup'; capa.append(e); cotas.l.push([c, e]); } }
function pintaCotas() { const v = cotas.si && !persona.activa && des.t < .01; cotas.g.visible = v; $('cotas').hidden = !v; if (!v) return; const p = v3(); for (const [c, e] of cotas.l) { p.copy(c).project(cam); e.style.transform = `translate(${(p.x + 1) / 2 * W}px,${(1 - p.y) / 2 * Hh}px) translate(-50%,-50%)`; } }

/* ---------- agua y fuego ---------- */
const tiempo = { value: 0 };
const agua = new THREE.Mesh(new THREE.CylinderGeometry(.0085, .006, .388, 20, 24, true), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { t: tiempo, c: { value: v3() } }, vertexShader: 'uniform float t;varying vec2 u;varying float f;void main(){u=uv;vec3 p=position;p.xz*=1.+.12*sin(uv.y*34.+t*26.);vec4 q=modelViewMatrix*vec4(p,1.);f=1.-abs(dot(normalize(normalMatrix*normal),normalize(q.xyz)));gl_Position=projectionMatrix*q;}', fragmentShader: 'uniform float t;uniform vec3 c;varying vec2 u;varying float f;void main(){float s=.5+.5*sin(u.x*40.+u.y*9.+t*18.);gl_FragColor=vec4(c*(.7+.5*s*f),.22+.55*f);}' }));
agua.position.set(construir.grifo[0], construir.grifo[1] - .194, construir.grifo[2]); agua.visible = false; parte('electro').add(agua);
const fuego = new THREE.Group(); fuego.visible = false; parte('electro').add(fuego);
{ const g = new THREE.ConeGeometry(.0042, .024, 8, 1, true), m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { t: tiempo }, vertexShader: 'varying float y;uniform float t;void main(){y=uv.y;vec3 p=position;p.y*=1.+.18*sin(t*21.+instanceMatrix[3].x*900.+instanceMatrix[3].z*700.);gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(p,1.);}', fragmentShader: 'varying float y;void main(){gl_FragColor=vec4(mix(vec3(.12,.42,2.4),vec3(.5,.75,1.6),y)*(1.-y*.75),1.);}' });
  for (const q of construir.quemadores) { const n = Math.round(q.r * 700), h = new THREE.InstancedMesh(g, m, n), o = new THREE.Object3D(); for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; o.position.set(q.x + Math.cos(a) * (q.r + .009), q.y + .003, q.z + Math.sin(a) * (q.r + .009)); o.rotation.set(Math.sin(a) * .6, 0, -Math.cos(a) * .6); o.updateMatrix(); h.setMatrixAt(i, o.matrix); } fuego.add(h); } }

/* ---------- reflejos ---------- */
const cuboRT = new THREE.WebGLCubeRenderTarget(384, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }), cc = new THREE.CubeCamera(.05, 20, cuboRT); cc.position.copy(uni.uCen.value); esc.add(cc);
const pm = new THREE.PMREMGenerator(R); let env = null;
function sonda() { const p = Object.entries(partes).map(([k, g]) => [g, g.position.clone(), g.visible]); p.forEach(([g]) => { g.position.set(0, 0, 0); g.visible = true; }); marcos.forEach(m => m.visible = false); esc.updateMatrixWorld();
  uni.uMira.value = 0; cc.update(R, esc); uni.uMira.value = 1; marcos.forEach(m => m.visible = true); p.forEach(([g, q, v]) => { g.position.copy(q); g.visible = v; });
  const n = pm.fromCubemap(cuboRT.texture); for (const m of vivos) { const era = !!m.envMap; m.envMap = n.texture; if (!era) m.needsUpdate = true; } env?.dispose(); env = n; }
for (const k in ESPEJOS) { const e = ESPEJOS[k]; e.rt = new THREE.WebGLRenderTarget(512, 512, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, samples: k === 'altos' ? 4 : 0 }); e.tex.value = e.rt.texture; }
const nada = new THREE.DataTexture(new Uint8Array(4), 1, 1); nada.needsUpdate = true;
const camE = new THREE.PerspectiveCamera(), corte = new THREE.Plane(v3(0, 1, 0), 100), ref = (v, n) => v.clone().addScaledVector(n, -2 * v.dot(n)); camE.matrixAutoUpdate = camE.matrixWorldAutoUpdate = false; R.clippingPlanes = [corte];
function espejos() { // se vuelve a dibujar la cocina desde el otro lado de cada plano
  const f0 = cam.getWorldDirection(v3()), u0 = v3(0, 1, 0).applyQuaternion(cam.quaternion), s = partes.piso.userData.sombra; uni.uMira.value = 0; s.visible = false;
  for (const k in ESPEJOS) { const e = ESPEJOS[k], n = e.n, d = e.pl.value.w = e.d + partes[e.parte].position.dot(n), a = cam.position.dot(n) - d; if (a < .01) continue;
    const f = ref(f0, n), u = ref(u0, n), r = v3().crossVectors(f, u); camE.matrixWorld.makeBasis(r, u, f.clone().negate()).setPosition(cam.position.clone().addScaledVector(n, -2 * a)); camE.matrixWorldInverse.copy(camE.matrixWorld).invert(); camE.projectionMatrix.copy(cam.projectionMatrix); camE.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    e.mat.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(camE.projectionMatrix).multiply(camE.matrixWorldInverse);
    corte.normal.copy(n); corte.constant = -d - .0015; const v = pisos.map(p => p.visible); if (k === 'piso') pisos.forEach(p => p.visible = false); e.tex.value = nada; R.setRenderTarget(e.rt); R.clear(); R.render(esc, camE); e.tex.value = e.rt.texture; pisos.forEach((p, i) => p.visible = v[i]); }
  R.setRenderTarget(null); corte.normal.set(0, 1, 0); corte.constant = 100; uni.uMira.value = 1; s.visible = !partes.sala.visible; }

/* ---------- postproceso ---------- */
const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }), comp = new EffectComposer(R, rt); comp.addPass(new RenderPass(esc, cam));
const halo = new UnrealBloomPass(new THREE.Vector2(256, 256), .035, .55, 2.5); comp.addPass(halo);
const fin = new ShaderPass({ uniforms: { tDiffuse: { value: null }, ex: { value: 1 } }, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: `uniform sampler2D tDiffuse;uniform float ex;varying vec2 u;
void main(){vec3 c=texture2D(tDiffuse,u).rgb*ex*vec3(.985,1.,1.035);c=max(c,0.);
 float p=max(c.r,max(c.g,c.b));const float s=.055;if(p>s){float d=1.-s,q=1.-d*d/(p+d-s);c*=q/p;float g=1.-1./(.05*(p-q)+1.);c=mix(c,vec3(q),g);}
 c=max(c-.004*(1.-smoothstep(0.,.12,c)),0.);c=mix(c*12.92,1.055*pow(max(c,1e-5),vec3(1./2.4))-.055,step(.0031308,c));
 c=mix(c,c*c*(3.-2.*c),.14);
 gl_FragColor=vec4(c,1.);}` }); comp.addPass(fin); comp.renderToScreen = false;
// con la camara quieta se promedian varias tomas con la mira corrida menos de un pixel: bordes limpios y reflejos suaves
const MUES = 20, sumRT = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter }); let acum = 0;
const hoja = (f, x) => new FullScreenQuad(new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { t: { value: null }, a: { value: 1 } }, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: 'uniform sampler2D t;uniform float a;varying vec2 u;void main(){' + f + '}', ...x }));
const suma = hoja('gl_FragColor=vec4(texture2D(t,u).rgb,a);', { transparent: true }), copia = hoja('vec3 c=texture2D(t,u).rgb;gl_FragColor=vec4(c+(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5)/255.,1.);', {});
const halton = (i, b) => { let f = 1, q = 0; while (i > 0) { f /= b; q += f * (i % b); i = Math.floor(i / b); } return q; };
function talla(w, h) { sumRT.setSize(w, h); for (const k in ESPEJOS) { const e = ESPEJOS[k]; e.rt.setSize(Math.round(w * e.esc), Math.round(h * e.esc)); } acum = 0; }

/* ---------- cámara ---------- */
const VIS = [
  { n: 'Maqueta', maq: 1, d: [1.75, 1.75, 3], fv: 40 }, { n: 'De frente', e: [2.0, 1.5, 4.75], t: [1.78, 1.1, .2], f: 64 }, { n: 'Península', e: [5.0, 1.62, 2.95], t: [2.35, .98, .62], f: 62 },
  { n: 'Ropas', e: [2.75, 1.52, 2.5], t: [.2, 1.08, 1.2], f: 76 }, { n: 'Planta', maq: 1, d: [.7, 4.6, 2.2] }];
let vista = 0, vuelo = null, W = 1, Hh = 1;
const util = () => { const p = $('panel').getBoundingClientRect(); return { arriba: Math.min(84, Hh * .12), abajo: Hh - p.top + 10 }; };
function encuadre(v) { // cada vista se ajusta a la pantalla, dejando libre el panel
  const u = util(), hu = Hh - u.arriba - u.abajo, asp = W / hu;
  if (!v.maq) { const k = Math.tan(v.f * Math.PI / 360) * .86, vf = asp > .75 ? k * (asp > 1.3 ? .84 : 1) : k * .75 / asp; return { e: v3(...v.e), t: v3(...v.t), f: 2 * Math.atan(Math.min(vf, 1.15) * Hh / hu) * 180 / Math.PI }; }
  const f = v.fv || 30, c = v3((M.xmin + M.xmax) / 2, M.H / 2, M.zmax / 2), d = v3(...v.d).normalize(), r = v3().crossVectors(d.clone().negate(), v3(0, 1, 0)).normalize(), up = v3().crossVectors(r, d.clone().negate()), k = Math.tan(f * Math.PI / 360); let D = 0;
  const q = lerp(1, 1.5, des.t); for (const x of [M.xmin - .1, M.xmax + .1]) for (const y of [-.2, M.H + .16]) for (const z of [-.1, M.zmax]) { const p = v3(x, y, z).sub(c).multiplyScalar(q), a = p.dot(d); D = Math.max(D, a + Math.abs(p.dot(r)) / (k * W / Hh) * .98, a + Math.abs(p.dot(up)) / (k * hu / Hh) * .98); }
  return { e: c.clone().addScaledVector(d, D), t: c, f }; }
const pista = v => { $('pista').style.opacity = v ? 1 : 0; };
function ir(i, ms = 1500) { if (persona.activa) sale(); vista = i; pista(!i); const a = encuadre(VIS[i]), b = { e: cam.position.clone(), t: ctl.target.clone(), f: cam.fov }; pinta('vistas', i); ctl.enabled = false; vuelo = { a, b, t0: performance.now(), ms: quieto ? 1 : ms }; sucio = 9; }
function desplaza() { const u = util(), s = (u.abajo - u.arriba) / 2 * centro; cam.setViewOffset(W, Hh, 0, s, W, Hh); }
function medida() { W = innerWidth; Hh = innerHeight; const pr = Math.min(devicePixelRatio || 1, W < 700 ? 2 : 1.75) * calidad; R.setPixelRatio(pr); R.setSize(W, Hh, false); comp.setPixelRatio(pr); comp.setSize(W, Hh); talla(Math.round(W * pr), Math.round(Hh * pr)); cam.aspect = W / Hh; desplaza(); if (vuelo) vuelo.a = encuadre(VIS[vista]); else { const q = encuadre(VIS[vista]); if (!movio) { cam.position.copy(q.e); ctl.target.copy(q.t); } cam.fov = persona.activa ? persona.fov(W / Hh) : q.f; } cam.updateProjectionMatrix(); sucio = 9; }

/* ---------- estado e interacción ---------- */
// si el equipo no alcanza a moverse con fluidez, baja la resolucion por pasos
let calidad = 1, lenta = 16, movidas = 0, centro = 1;
let sucio = 9, sondaEn = 0, movio = false, exMeta = 1; const fMeta = fondo(ESC[0].f, ESC[0].ex), des = { t: 0, m: 0 };
const SEP = { techo: [0, .95, 0], altos: [0, .42, .35], piedra: [0, .5, .1], electro: [0, .1, 1.1], bajos: [0, 0, .45], isla: [.75, 0, .35], ropas: [-.0, 0, .95], adornos: [0, .85, .25], sala: [0, 0, 0], piso: [0, -.4, 0], muros: [-.3, 0, -.35] };
const pinta = (id, i) => [...$(id).children].forEach((b, k) => b.setAttribute('aria-pressed', k === i));
const botones = (id, l, fn) => l.forEach((x, i) => { const b = document.createElement('button'); b.textContent = x.n; b.id = id + '-' + i; b.onclick = () => fn(i); $(id).append(b); });
botones('vistas', VIS, i => { movio = false; ir(i); });
botones('escenas', ESC, i => escena(i));
CIRC.slice(0, 4).forEach((c, i) => { const b = document.createElement('button'), o = document.createElement('i'); b.style.setProperty('--c', c.css); b.id = 'luz-' + i; b.append(o, c.n); b.onclick = () => circuito(i); $('luces').append(b); });
const marcaLuces = () => { [...$('luces').children].forEach((b, i) => b.setAttribute('aria-pressed', meta[i] > 0)); const k = ESC.findIndex(e => e.g.every((g, i) => i === 4 || (g > 0) === (meta[i] > 0))); pinta('escenas', k); };
function circuito(i, on = !(meta[i] > 0)) { meta[i] = on ? 1 : 0; marcaLuces(); sucio = 9; }
function escena(i) { const e = ESC[i]; e.g.forEach((g, k) => meta[k] = g); fMeta.copy(fondo(e.f, e.ex)); exMeta = e.ex; document.documentElement.classList.toggle('noche', !!e.noche); marcaLuces(); sucio = 9; }
const PAL = { bajo: ['Puertas bajas', [['Gris', '#928b85', 0], ['Verde salvia', '#7f8b74', 0], ['Azul noche', '#2c3a4c', 0], ['Terracota', '#a65f45', 0], ['Nogal', '#96673f', 1]]], alto: ['Puertas altas', [['Blanco', '#faf9fd', 0], ['Arena', '#d9ccba', 0], ['Verde salvia', '#8f9a83', 0], ['Grafito', '#3b3a3b', 0], ['Nogal', '#96673f', 1]]],
  piedra: ['Piedra', [['Calacatta', '#f1eeea', '#776d68', '#cdc6c1', 1], ['Negro Marquina', '#151516', '#e2ddd6', '#2c2b2c', .8], ['Verde Alpes', '#26372f', '#cfd8cc', '#456052', .85], ['Travertino', '#dcc9ae', '#9c7a57', '#c7ab88', 1], ['Blanco liso', '#f4f3f1', '#c9c5c1', '#e6e3e0', .25]]] };
const cambios = [];
for (const [k, [n, l]] of Object.entries(PAL)) { const d = document.createElement('div'), m = document.createElement('div'), t = document.createElement('span'), e = document.createElement('span'); e.textContent = n; m.className = 'mues'; t.textContent = l[0][0]; m.setAttribute('role', 'group'); m.setAttribute('aria-label', n);
  l.forEach((x, i) => { const b = document.createElement('button'), o = document.createElement('i'); b.id = `${k}-${i}`; b.title = x[0]; b.setAttribute('aria-label', x[0]); b.setAttribute('aria-pressed', !i); o.style.setProperty('--c', k === 'piedra' ? `linear-gradient(125deg,${x[1]} 40%,${x[2]} 47%,${x[3]} 54%,${x[1]} 64%)` : x[2] ? `repeating-linear-gradient(90deg,${x[1]} 0 4px,#6d4526 5px 7px)` : x[1]); b.append(o);
    b.onclick = () => { m.querySelectorAll('button').forEach(z => z.setAttribute('aria-pressed', z === b)); t.textContent = x[0]; const a = AC[k], pon = (u, h) => cambios.push([u.value, col(h)]); cambios.length > 12 && (cambios.length = 0); pon(a.ca, x[1]); if (k === 'piedra') { pon(a.cb, x[2]); pon(a.cc, x[3]); a.veta.value = x[4]; } else { a.veta.value = x[2]; } if (k === 'bajo') { const h = col(x[1]); if (!x[2]) h.multiplyScalar(.7); cambios.push([liston.ca.value, h]); } sucio = 40; }; m.append(b); });
  m.append(t); d.append(e, m); $('acab').append(d); }
const abierto = () => Object.values(est).some(e => e.m > 0), pulsa = (id, v) => $(id).setAttribute('aria-pressed', v);
// piezas que no caben abiertas a la vez, como en la cocina real: al abrir una se cierra la otra
const CHOCA = { iz0: ['al0', 'al1'], al0: ['iz0'], al1: ['iz0'], esq1: ['isla0'], isla0: ['esq1'] }, SOLAS = ['iz0', 'esq1', 'tambor'];
const mueve = (k, v = est[k].m > 0 ? 0 : 1) => { if (k === 'tambor') return lava(); if (k === 'lavadora' && v && lavado.va) lava(false); est[k].m = v; if (v) CHOCA[k]?.forEach(q => est[q].m = 0); sucio = 9; $('abrir').textContent = abierto() ? 'Cerrar todo' : 'Abrir todo'; pulsa('abrir', abierto()); };
$('abrir').onclick = () => { const v = abierto() ? 0 : 1; Object.keys(est).filter(k => k !== 'tambor' && (!v || !SOLAS.includes(k))).forEach((k, i) => setTimeout(() => mueve(k, v && /^cajon/.test(k) ? [.55, 1][k.slice(-1)] : v), quieto ? 0 : i * 60)); };
const chorro = () => { agua.visible = !agua.visible; pulsa('agua', agua.visible); sucio = 9; }, llama = () => { fuego.visible = !fuego.visible; pulsa('fuego', fuego.visible); sucio = 9; };
// lavadora: gira con la puerta cerrada, primero despacio y a los lados, luego centrifuga
const lavado = { va: false, w: 0, a: 0, t: 0, get visible() { return this.va; } }; let espera = 0;
function lava(v = !lavado.va) { clearTimeout(espera); if (v && est.lavadora.t > .02) { mueve('lavadora', 0); espera = setTimeout(() => lava(true), 900); return; } lavado.va = v; if (v) lavado.t = 0; pulsa('lavar', v); sucio = 9; }
$('lavar').onclick = () => lava();
$('medidas').onclick = () => { cotas.si = !cotas.si; pulsa('medidas', cotas.si); $('pista').textContent = cotas.si ? 'Medidas en centímetros. Las que llevan ≈ son aproximadas.' : PISTA; if (persona.activa || !VIS[vista].maq) ir(0); pista(1); sucio = 9; };
const PISTA = $('pista').textContent;
$('agua').onclick = chorro; $('fuego').onclick = llama; $('desarmar').oninput = e => { des.m = e.target.value / 100; sucio = 9; };
const tabs = [...document.querySelectorAll('[role=tab]')], tab = b => { tabs.forEach(t => { const s = t === b; t.setAttribute('aria-selected', s); t.tabIndex = s ? 0 : -1; $(t.getAttribute('aria-controls')).hidden = !s; }); };
tabs.forEach((t, i) => { t.onclick = () => { guia(''); const p = $('panel').classList; if (persona.activa && !p.contains('plegado') && t.getAttribute('aria-selected') === 'true') p.add('plegado'); else { p.remove('plegado'); tab(t); } }; t.onkeydown = e => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { const n = tabs[(i + d + 4) % 4]; tab(n); n.focus(); } }; });
const ray = new THREE.Raycaster(), pt = new THREE.Vector2();
function bajo(e) { pt.set(e.clientX / W * 2 - 1, 1 - e.clientY / Hh * 2); ray.setFromCamera(pt, cam); const h = ray.intersectObjects(tocables.filter(m => m.parent.visible), false)[0]; if (!h) return null; const o = h.object, p = h.point.clone().sub(o.parent.position), P = o.parent.name;
  if (o.userData.nodo) return { n: nodos[o.userData.nodo].nombre, f: () => mueve(o.userData.nodo), id: o.userData.nodo };
  if (o.userData.circ !== undefined) return { n: CIRC[o.userData.circ].n, f: () => circuito(o.userData.circ) };
  if (P === 'ropas' && p.z > 1.6) return { n: 'Lavadora', f: () => lava(), id: 'lavadora' };
  if (P === 'electro') { if (p.x > 2.2 && p.y > 1.4) return { n: 'Luz de la campana', f: () => circuito(3) }; if (p.x < 1.1) return { n: 'Nevera', f: () => mueve('nevera'), id: 'nevera' }; if (p.x < 2.1) return { n: 'Grifo', f: chorro, id: 'grifo' }; if (p.y > .88) return { n: 'Estufa', f: llama, id: 'estufa' }; }
  if (P === 'techo') return { n: 'Luz del techo', f: () => circuito(0) }; return null; }
let ab = null; const et = $('nombre');
lienzo.addEventListener('pointerdown', e => { ab = [e.clientX, e.clientY, performance.now()]; et.style.opacity = 0; if (persona.activa && dedo === null) { dedo = e.pointerId; ultP = [e.clientX, e.clientY]; lejos = false; try { lienzo.setPointerCapture(dedo); } catch { } } });
lienzo.addEventListener('pointerup', e => { if (ab && Math.hypot(e.clientX - ab[0], e.clientY - ab[1]) < 7 && performance.now() - ab[2] < 500 && (!persona.activa || e.pointerId === dedo)) persona.activa ? toque(e) : bajo(e)?.f(); ab = null; if (e.pointerId === dedo) dedo = null; });
lienzo.addEventListener('pointercancel', e => { ab = null; if (e.pointerId === dedo) dedo = null; });
// en primera persona: arrastrar mueve la cabeza, tocar el piso camina, tocar un mueble se acerca y lo abre
let dedo = null, ultP = [0, 0], lejos = false;
lienzo.addEventListener('pointermove', e => { if (!persona.activa || e.pointerId !== dedo || !ab) return; if (!lejos && Math.hypot(e.clientX - ab[0], e.clientY - ab[1]) < 7) return; if (!lejos) { lejos = true; ultP = [e.clientX, e.clientY]; guia(''); } persona.arrastra(e.clientX - ultP[0], e.clientY - ultP[1], Hh); ultP = [e.clientX, e.clientY]; sucio = 3; });
function toque(e) { pt.set(e.clientX / W * 2 - 1, 1 - e.clientY / Hh * 2); ray.setFromCamera(pt, cam); const h = ray.intersectObjects([...tocables, ...partes.sala.children].filter(m => m.visible && m.parent.visible), false)[0]; if (!h) return; const q = h.object.parent.name !== 'sala' && bajo(e); guia(''); persona.toca(h.point, h.point.y < .02, q || null); sucio = 9; }
let ult = 0; lienzo.addEventListener('pointermove', e => { if (e.pointerType !== 'mouse' || e.buttons || performance.now() - ult < 40) return; ult = performance.now(); const h = bajo(e); lienzo.style.cursor = h ? 'pointer' : 'grab'; et.style.opacity = h ? 1 : 0; if (h) { et.textContent = h.n; et.style.transform = `translate(${Math.min(e.clientX + 16, W - 190)}px,${e.clientY + 16}px)`; } });
lienzo.addEventListener('pointerleave', () => et.style.opacity = 0);
lienzo.addEventListener('keydown', e => { if (persona.activa) return; const k = { ArrowLeft: [-.12, 0], ArrowRight: [.12, 0], ArrowUp: [0, -.08], ArrowDown: [0, .08] }[e.key]; if (!k || vuelo) return; e.preventDefault(); const s = new THREE.Spherical().setFromVector3(cam.position.clone().sub(ctl.target)); s.theta += k[0]; s.phi = Math.min(1.6, Math.max(.1, s.phi + k[1])); cam.position.setFromSpherical(s).add(ctl.target); movio = true; sucio = 9; });
ctl.addEventListener('start', () => { movio = true; pista(0); pinta('vistas', -1); }); ctl.addEventListener('change', () => sucio = Math.max(sucio, 3));

/* ---------- entrar como persona ---------- */
const persona = crearPersona({ THREE, M, cam, esc, nodos, pose, est, quieto, agua, fuego, lavado, alMover: () => sucio = 9,
  alLuz: i => { if (!i) { escena(0); meta[1] = 0; parpados.parpadea(false); } else meta[1] = 1; marcaLuces(); },   // primero el cielo raso, luego el panel y los focos
  alLlegar: () => { raiz.remove('llegando'); guia(matchMedia('(pointer:coarse)').matches ? 'Toque el piso para caminar. Arrastre para mirar.' : 'Haga clic en el piso para caminar y arrastre para mirar. También sirven las flechas.'); } });
const parpados = crearParpados($('parpados'), quieto), raiz = document.documentElement.classList; let entrando = false, relojGuia = 0, encendida; const arranco = new Promise(k => encendida = k);
function guia(t) { clearTimeout(relojGuia); const g = $('guia'); if (t) g.textContent = t; g.style.opacity = t ? 1 : 0; if (t) relojGuia = setTimeout(() => g.style.opacity = 0, 9000); }
async function entra() { if (entrando) return; entrando = true; persona.son.abre(); await arranco; const era = ESC[0].g.every((g, i) => (g > 0) === (meta[i] > 0)); guia(''); pista(0); await parpados.cierra();
  des.m = des.t = 0; $('desarmar').value = 0; vuelo = null; ctl.enabled = false; vista = 1; movio = true; pinta('vistas', -1); centro = 0; raiz.add('persona'); if (!quieto) raiz.add('llegando'); $('panel').classList.add('plegado'); $('entrar').textContent = 'Volver a entrar';
  if (era && !quieto) { escena(1); meta.forEach((m, i) => nivel[i] = m); esc.background.copy(fMeta); fin.uniforms.ex.value = exMeta; }   // llega de noche, con la lámpara y el nicho encendidos
  persona.entra(era); medida(); sondaEn = 1; lienzo.focus({ preventScroll: true }); await new Promise(k => setTimeout(k, 120)); parpados.despierta(); entrando = false; }
function sale() { ctl.target.copy(persona.sale()); parpados.abre(); movio = false; raiz.remove('persona', 'llegando'); $('panel').classList.remove('plegado'); $('entrar').textContent = 'Entrar a la cocina'; guia(''); dedo = null; }
$('entrar').onclick = entra; $('sonido').onclick = () => { const v = !persona.son.si; persona.son.cambia(v); pulsa('sonido', v); };
$('parpadeo').onclick = () => { parpados.si = !parpados.si; pulsa('parpadeo', parpados.si); };
$('estatura').oninput = e => { persona.estatura = e.target.value / 100; $('mide').textContent = `Estatura ${(e.target.value / 100).toFixed(2).replace('.', ',')} m`; sucio = 9; };
addEventListener('keydown', e => { if (!persona.activa || e.target.closest?.('button,input')) return; if (e.key === 'Escape') { movio = false; return ir(0); } if (persona.tecla(e, true)) { e.preventDefault(); guia(''); sucio = 9; } });
addEventListener('keyup', e => persona.activa && persona.tecla(e, false)); addEventListener('blur', () => persona.suelta());
document.addEventListener('visibilitychange', () => { if (!persona.activa) return; persona.suelta(); document.hidden ? persona.son.calla() : persona.son.si && persona.son.abre(); });

/* ---------- bucle ---------- */
let ant = 0, cuadros = 0, finDes = 0;
function paso(dt, ahora) { let vivo = false, luz = false; const k = (r) => 1 - Math.exp(-dt * r);
  CIRC.forEach((c, i) => { const d = meta[i] - nivel[i]; if (Math.abs(d) > .002) { nivel[i] += d * k(5); luz = true; } else if (nivel[i] !== meta[i]) { nivel[i] = meta[i]; luz = true; }
    const n = nivel[i] * nivel[i] ** .4 * (i === 4 ? Math.min(1, est.nevera.t * 6) : 1); uG.value[i].set(...c.c).multiplyScalar(n * c.p); matB[i].color.setRGB(...c.c.map((v, j) => v ** .6 * c.v * n + [.03, .024, .017][j] + .3 * (nivel[0] + nivel[5]))); }); matB[5].color.setRGB(.86, .94, 1).multiplyScalar(.02 + .95 * Math.min(1, nivel[0] + nivel[1]) + 2.2 * nivel[5]);
  brillo.forEach(m => m.uniforms.c.value.setScalar(.06 + .94 * Math.min(1, nivel[0] * .7 + nivel[1] * .3 + nivel[5]))); agua.material.uniforms.c.value.setScalar(.25 + .75 * Math.max(nivel[0], nivel[2] * .5, nivel[5]));
  if (cambios.length) { let r = 0; for (const [a, b] of cambios) { a.lerp(b, k(7)); r = Math.max(r, Math.abs(a.r - b.r) + Math.abs(a.g - b.g) + Math.abs(a.b - b.b)); } if (r < .002) { cambios.forEach(([a, b]) => a.copy(b)); cambios.length = 0; } luz = true; }
  const f = esc.background, df = Math.abs(f.r - fMeta.r) + Math.abs(f.g - fMeta.g); if (df > .0005) { f.lerp(fMeta, k(4)); luz = true; } const dx = exMeta - fin.uniforms.ex.value; if (Math.abs(dx) > .001) { fin.uniforms.ex.value += dx * k(4); vivo = true; }
  for (const [n, e] of Object.entries(est)) { const d = e.m - e.t; if (d > 0 && CHOCA[n]?.some(q => est[q].t > .05)) vivo = true; else if (Math.abs(d) > .0008) { e.t += quieto ? d : d * k(5.5); vivo = true; } else e.t = e.m; const m = pose(THREE, nodos[n], e.t); e.mallas.forEach(h => { h.matrix.copy(m); h.matrixWorldNeedsUpdate = true; }); }
  { const w = lavado.va ? (lavado.t < 9 ? 3.4 * Math.sin(lavado.t * Math.PI / 4.5) : Math.min(13, 1.8 * (lavado.t - 9))) : 0; if (lavado.va) lavado.t = (lavado.t + dt) % 24; lavado.w += (w - lavado.w) * k(1.8); if (Math.abs(lavado.w) > .02) { lavado.a += lavado.w * dt; vivo = true; } else if (!lavado.va) lavado.w = 0; if (lavado.va) vivo = true;
    const m = pose(THREE, nodos.tambor, lavado.a / (Math.PI * 2)); est.tambor.mallas.forEach(h => { h.matrix.copy(m); h.matrixWorldNeedsUpdate = true; }); }
  for (const q in abre) { const [m, l] = abre[q]; m.userData.u.uAbre.value = Math.max(.015, ...l.map(n => Math.min(1, est[n].t * 1.5))); }
  const d = des.m - des.t; if (Math.abs(d) > .0008) { des.t += d * k(8); vivo = true; if (VIS[vista].maq && !movio && !vuelo) { const q = encuadre(VIS[vista]); cam.position.copy(q.e); } } else des.t = des.m;
  { const m = VIS[vista].maq, v = des.t < .01 && (persona.activa || (vuelo ? (!m && partes.sala.visible) || (m ? 0 : 1) * (ahora - vuelo.t0) > vuelo.ms * .45 || (m && (ahora - vuelo.t0) < vuelo.ms * .3 && partes.sala.visible) : !m || cam.position.distanceTo(ctl.target) < 2.6)); if (partes.sala.visible !== !!v) { partes.sala.visible = !!v; marcos.forEach(q => q.visible = !v); vivo = true; } }
  partes.techo.visible = cam.position.y <= M.H + .25 + des.t;
  uni.uRell.value.setScalar(Math.max(des.t, partes.techo.visible ? 0 : 1) * .3 * Math.min(1, .12 + nivel[0] * .5 + nivel[1] * .5 + nivel[5]));
  for (const p in SEP) partes[p].position.set(...SEP[p].map(v => v * des.t)); partes.piso.userData.sombra.position.y = -.2 - .4 * des.t;
  { const m = persona.activa ? 0 : 1; if (centro !== m) { centro = Math.abs(m - centro) < .004 ? m : centro + (m - centro) * k(6); desplaza(); vivo = true; } }
  pintaCotas();
  parpados.avanza(performance.now(), persona.activa, dedo === null && !entrando, persona.cabeza());
  if (persona.activa) { if (persona.avanza(dt)) vivo = true; }
  else if (vuelo) { const t = Math.min(1, (ahora - vuelo.t0) / vuelo.ms), s = suave(t), { a, b } = vuelo; ctl.target.lerpVectors(b.t, a.t, s); const oa = new THREE.Spherical().setFromVector3(a.e.clone().sub(a.t)), ob = new THREE.Spherical().setFromVector3(b.e.clone().sub(b.t)); cam.position.setFromSphericalCoords(lerp(ob.radius, oa.radius, s), lerp(ob.phi, oa.phi, s), lerp(ob.theta, oa.theta, s)).add(ctl.target); cam.fov = lerp(b.f, a.f, s); cam.updateProjectionMatrix(); cam.lookAt(ctl.target); vivo = true; if (t >= 1) { vuelo = null; ctl.enabled = true; if (VIS[vista].maq && des.t !== finDes) { finDes = des.t; ir(vista, 500); } } }
  else if (ctl.update(dt)) vivo = true;
  if (agua.visible || fuego.visible) { tiempo.value = ahora / 1000 % 100; vivo = true; }
  return { vivo, luz }; }
function dibuja() { esc.updateMatrixWorld(); cam.updateMatrixWorld(); const e = cam.projectionMatrix.elements, a = e[8], b = e[9]; uni.uGiro.value = acum;
  if (acum) { e[8] += (halton(acum, 2) - .5) * 2.2 / sumRT.width; e[9] += (halton(acum, 3) - .5) * 2.2 / sumRT.height; }
  espejos(); comp.render(); e[8] = a; e[9] = b;
  suma.material.uniforms.t.value = comp.readBuffer.texture; suma.material.uniforms.a.value = 1 / (acum + 1); R.autoClear = false; R.setRenderTarget(sumRT); suma.render(R); copia.material.uniforms.t.value = sumRT.texture; R.setRenderTarget(null); copia.render(R); R.autoClear = true; acum++; }
function bucle(ahora) { requestAnimationFrame(bucle); const real = ahora - ant, dt = Math.min(.05, real / 1000 || .016); ant = ahora; const { vivo, luz } = paso(dt, ahora);
  if (vivo && !luz && !sondaEn && real < 250) { lenta += (real - lenta) * .06; if (++movidas > 30 && lenta > 36 && calidad > .55) { calidad *= .8; lenta = 16; movidas = 0; medida(); } }
  if (luz) { sucio = Math.max(sucio, 4); sondaEn = Math.max(sondaEn, 1); } if (vivo) sucio = Math.max(sucio, 2); if (sucio > 0 || sondaEn) acum = 0; else if (acum >= MUES) return;
  cuadros++; if (sondaEn && (!luz || cuadros % 5 === 0)) { sonda(); if (!luz) sondaEn = 0; } sucio--; dibuja(); }

/* ---------- arranque ---------- */
try {
  const [a, b, c, ...L] = await listo; uni.tPiedra.value = tex(a); uni.tPiso.value = tex(b); uni.tMad.value = tex(c);
  const cv = document.createElement('canvas'); cv.width = ATLAS; cv.height = ALTO; const x = cv.getContext('2d', { willReadFrequently: true }), T = [0, 1].map(() => new Uint8Array(ATLAS * ALTO * 4).fill(255));
  L.forEach((im, g) => { x.drawImage(im, 0, 0); const d = x.getImageData(0, 0, ATLAS, ALTO).data, t = T[g / 3 | 0], o = g % 3; for (let i = 0; i < d.length; i += 4) t[i + o] = d[i]; });
  [uni.uA, uni.uB].forEach((u, i) => { const t = new THREE.DataTexture(T[i], ATLAS, ALTO); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; u.value = t; });
  medida(); addEventListener('resize', medida); const q = encuadre(VIS[0]); cam.position.copy(q.e); ctl.target.copy(q.t); cam.fov = q.f; pinta('vistas', 0);
  if (quieto) { escena(0); CIRC.forEach((_, i) => nivel[i] = meta[i]); }
  else { esc.background.copy(fondo('#15110e')); escena(0); const g = [...meta]; meta.fill(0); nivel[3] = .3; meta[3] = 1; [[2, 500], [4, 500], [0, 1150], [1, 1650]].forEach(([i, t]) => setTimeout(() => { meta[i] = g[i]; sucio = 9; }, t)); fMeta.copy(fondo('#15110e')); setTimeout(() => fMeta.copy(fondo(ESC[0].f, ESC[0].ex)), 1000); const e = q.e.clone().sub(q.t); cam.position.copy(q.t).add(e.applyAxisAngle(v3(0, 1, 0), -.5).multiplyScalar(.86)); ir(0, 3200); }
  for (const m of vivos) m.envMap = null; sonda(); requestAnimationFrame(bucle); $('carga').style.opacity = 0; setTimeout(() => $('carga').remove(), 750); setTimeout(encendida, quieto ? 0 : 1800);
} catch (e) { console.error(e); $('cargatxt').textContent = 'No se pudo abrir la maqueta 3D en este navegador. Pruebe con Chrome, Safari o Edge actualizados.'; }
window.cocina = { lava, lavado, cotas, persona, parpados, entra, get acum() { return acum; }, get calidad() { return calidad; }, MUES, talla, uni, marcos, limpia() { acum = 0; }, THREE, comp, esc, cam, ctl, R, ir, escena, circuito, mueve, est, des, nivel, meta, CIRC, paso, dibuja, sonda, partes, uni, MAT, AC, VIS, medida, fin, halo, sala(v) { partes.sala.visible = v; marcos.forEach(q => q.visible = !v); }, foto(i) { movio = false; const q = encuadre(VIS[i]); vuelo = null; ctl.enabled = true; vista = i; cam.fov = q.f; cam.position.copy(q.e); ctl.target.copy(q.t); cam.lookAt(q.t); cam.updateProjectionMatrix(); sucio = 9; } };
