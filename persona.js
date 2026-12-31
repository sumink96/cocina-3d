const RADIO = .24;                       // medio ancho de hombros, para no atravesar nada
const OJOS = .935;                       // altura de los ojos respecto a la estatura
const PASO = .68;                        // largo de un paso, en metros

/* ---------- párpados: una abertura en forma de ojo sobre la imagen (no toca los controles) ---------- */
export function crearParpados(el, quieto) {
  let a = 1, tramos = [], ini = 0, desde = 1, prox = 0, ultimo = 0, fin = null; const o = { si: true };
  const pinta = () => { if (a > .999) { el.style.visibility = 'hidden'; return; } const h = innerHeight, w = innerWidth, ry = a ** 1.25 * h * 1.35, rx = w * (.8 + .35 * a);
    el.style.visibility = 'visible'; el.style.background = a < .004 ? '#120b08' : `radial-gradient(ellipse ${rx}px ${ry}px at 50% ${60 - 4 * a}%,#120b0800 ${64 + 8 * a}%,#120b08b0 ${82 + 6 * a}%,#120b08 100%)`; };
  // tramos: [abertura a la que llega, milisegundos]
  o.sigue = l => { fin?.(); fin = null; if (quieto) { a = l[l.length - 1][0]; pinta(); return Promise.resolve(); } tramos = l.slice(); desde = a; ini = performance.now(); return new Promise(k => fin = k); };
  o.cierra = () => o.sigue([[0, 260]]);
  o.despierta = () => o.sigue([[.3, 420], [.22, 120], [0, 150], [0, 90], [.62, 380], [.5, 160], [1, 620]]);
  o.parpadea = (doble = Math.random() < .12) => { if (quieto || !o.si || tramos.length || a < 1) return; const uno = [[0, 85], [0, 35], [1, 190]]; ultimo = performance.now(); o.sigue(doble ? [[0, 85], [0, 30], [.8, 130], ...uno] : uno); };
  // al girar rápido la cabeza también se parpadea
  o.avanza = (t, activa, libre, giro) => { if (tramos.length) { while (tramos.length && t - ini >= tramos[0][1]) { const [b, ms] = tramos.shift(); a = desde = b; ini += ms; }   // si el equipo va lento se salta cuadros, no se alarga
      if (tramos.length) { const [b, ms] = tramos[0], k = Math.max(0, t - ini) / ms; a = desde + (b - desde) * (b < desde ? 1 - (1 - k) ** 2 : k * k * (3 - 2 * k)); }
      else { prox = t + 2600 + Math.random() * 3800; const f = fin; fin = null; f?.(); } pinta(); return; }
    if (!activa || !libre) return; if (!prox) prox = t + 3000; if (t > prox || (giro > 1.5 && t - ultimo > 2600)) o.parpadea(); };
  o.abre = () => { tramos = []; a = 1; prox = 0; fin?.(); fin = null; pinta(); };
  return o;
}

/* ---------- lo que se adapta a cada espacio ---------- */
// por dónde llega (x, z) y qué va mirando (avance 0..1, punto)
const LLEGADA = [[6.3, 4.0], [5.4, 3.75], [4.5, 3.2], [3.7, 2.72], [2.85, 2.5], [2.15, 2.38], [1.78, 2.2]];
const MIRADA = [[0, 3.6, 1.05, 1.2], [.2, 3.2, 1.0, 1.1], [.4, 2.7, 1.0, .5], [.58, 1.6, 1.25, .3], [.72, .4, 1.15, 1.6], [.86, .8, 1.25, .5], [1, 1.75, 1.14, .2]];
// momentos en que la casa "la siente" llegar
const LUCES = [.3, .5];
// planta: rectángulos que no se pueden pisar [x0, x1, z0, z1]
const muros = M => [
  [-9, 0, -3, 9], [-9, 9, -3, 0], [6.9, 9, -3, 9], [-9, 9, 4.7, 9],                          // paredes y hasta donde llega el paseo
  [0, M.xn1, 0, .62], [M.xn1, M.xk, 0, M.zc], [M.xk, M.L, 0, M.zp], [0, .6, M.zv0, M.zL]];  // lavadero y nevera, mesón, península, lavadora
// dónde se para uno para usar cada cosa [x, z]
const FRENTE = { cajon: M => [1.95, M.zc + .85], lav: M => [1.5, M.zc + .72], esq: M => [2.3, M.zc + .62], isla: (M, c) => [M.xk - .75, c.z + .1], al: (M, c) => [Math.min(c.x + .1, 2.3), M.zc + .55], iz: (M, c) => [1.15, Math.max(c.z, 1.15)], campana: M => [2.35, M.zc + .5], nevera: M => [1.2, M.zc + .95], ropero: M => [.75, M.zc + .8], lavadora: M => [1.45, 1.95], grifo: M => [1.5, M.zc + .34], estufa: M => [2.4, M.zc + .34] };

const giro = a => Math.atan2(Math.sin(a), Math.cos(a)), tope = (x, a, b) => Math.min(b, Math.max(a, x));

export function crearPersona({ THREE, M, cam, esc, nodos, pose, est, quieto, agua, fuego, lavado, alLlegar, alLuz, alMover }) {
  const V = (...a) => new THREE.Vector3(...a), fijos = muros(M);
  const y = { activa: false, estatura: 1.65 };
  let px = 0, pz = 0, vel = 0, dirX = 0, dirZ = 1, ojos = y.estatura * OJOS, fase = 0, pie = 0;
  let yaw = 0, pit = 0, vy = 0, vp = 0, yO = 0, pO = 0, guiada = false;       // cabeza: dónde mira y a dónde quiere mirar
  let ruta = null, punto = null, luego = null, llegada = null; const teclas = new Set();

  /* ---------- piezas abiertas: también estorban ---------- */
  const caja0 = {}; for (const k in est) { const b = new THREE.Box3(), v = V(); est[k].mallas.forEach(h => { const p = h.geometry.attributes.position; for (let i = 0; i < p.count; i++) b.expandByPoint(v.fromBufferAttribute(p, i)); }); caja0[k] = b; }
  const bajas = Object.keys(est).filter(k => caja0[k].min.y < 1.4), tmp = new THREE.Box3();
  const abiertas = () => bajas.filter(k => est[k].t > .05).map(k => { tmp.copy(caja0[k]).applyMatrix4(pose(THREE, nodos[k], est[k].t)); return [tmp.min.x, tmp.max.x, tmp.min.z, tmp.max.z]; });
  const cerca = ([a, b, c, d], x, z, r) => { const qx = x - tope(x, a, b), qz = z - tope(z, c, d); return qx * qx + qz * qz < r * r; };
  const libre = (R, x, z, r = RADIO) => !R.some(q => cerca(q, x, z, r));
  function despeja() { // saca el cuerpo de lo que esté pisando, por el lado más corto
    const R = [...abiertas(), ...fijos]; let movio = false;
    for (let n = 0; n < 4; n++) for (const [a, b, c, d] of R) { const qx = tope(px, a, b), qz = tope(pz, c, d), ex = px - qx, ez = pz - qz, l = Math.hypot(ex, ez);
      if (l >= RADIO - 1e-6) continue; movio = true;
      if (l > 1e-6) { px = qx + ex / l * RADIO; pz = qz + ez / l * RADIO; }
      else { const s = [[px - a, -1, 0], [b - px, 1, 0], [pz - c, 0, -1], [d - pz, 0, 1]].sort((u, w) => u[0] - w[0])[0]; px += s[1] * (s[0] + RADIO); pz += s[2] * (s[0] + RADIO); } }
    return movio; }

  /* ---------- camino: rodea muebles y puertas abiertas ---------- */
  const X0 = 0, Z0 = 0, D = .1, NX = 71, NZ = 49;
  function camino(tx, tz) {
    const R = [...fijos, ...abiertas()], ok = new Uint8Array(NX * NZ), g = new Float32Array(NX * NZ).fill(1e9), de = new Int32Array(NX * NZ).fill(-1), pos = i => [X0 + (i % NX) * D, Z0 + (i / NX | 0) * D];
    for (let i = 0; i < ok.length; i++) ok[i] = +libre(R, ...pos(i));
    let ini = -1, m = 1e9; for (let i = 0; i < ok.length; i++) if (ok[i]) { const [x, z] = pos(i), d = Math.hypot(x - px, z - pz); if (d < m) { m = d; ini = i; } } if (ini < 0) return null;
    g[ini] = 0; let borde = [ini], fin = ini, mejor = 1e9;
    while (borde.length) { let k = 0; for (let j = 1; j < borde.length; j++) if (g[borde[j]] < g[borde[k]]) k = j; const i = borde[k]; borde[k] = borde[borde.length - 1]; borde.pop();
      const [x, z] = pos(i), d = Math.hypot(x - tx, z - tz); if (d < mejor) { mejor = d; fin = i; }
      const cx = i % NX, cz = i / NX | 0; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) { const nx = cx + a, nz = cz + b, j = nz * NX + nx; if (!a && !b || nx < 0 || nz < 0 || nx >= NX || nz >= NZ || !ok[j]) continue; const c = g[i] + Math.hypot(a, b); if (c < g[j] - 1e-4) { if (g[j] > 1e8) borde.push(j); g[j] = c; de[j] = i; } } }
    const P = []; for (let i = fin; i >= 0; i = de[i]) P.unshift(pos(i)); if (libre(R, tx, tz)) P.push([tx, tz]); P.unshift([px, pz]);
    const recto = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.ceil(l / .04); for (let k = 1; k < n; k++) if (!libre(R, a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n, RADIO - .015)) return false; return true; };
    const S = [P[0]]; for (let i = 0; i < P.length - 1;) { let j = P.length - 1; while (j > i + 1 && !recto(P[i], P[j])) j--; S.push(P[j]); i = j; }
    return S.length > 1 ? S : null; }
  const largo = r => { let l = Math.hypot(r[0][0] - px, r[0][1] - pz); for (let i = 1; i < r.length; i++) l += Math.hypot(r[i][0] - r[i - 1][0], r[i][1] - r[i - 1][1]); return l; };
  function vaA(x, z, mirar, al) { const r = camino(x, z); punto = mirar || null; luego = al || null; guiada = true; if (!r || largo(r.slice(1)) < .06) { ruta = null; llega(); return; }
    if (quieto) { [px, pz] = r[r.length - 1]; ruta = null; llega(); alMover(); return; } ruta = r.slice(1); }
  const llega = () => { const f = luego; luego = null; if (f) f(); };
  const mirarA = p => { const dx = p.x - px, dy = p.y - ojos, dz = p.z - pz; yO = yaw + giro(Math.atan2(dx, dz) - yaw); pO = tope(Math.atan2(dy, Math.hypot(dx, dz)), -1.35, 1.2); };

  /* ---------- la llegada ---------- */
  const curva = new THREE.CatmullRomCurve3(LLEGADA.map(([x, z]) => V(x, 0, z)), false, 'centripetal'); curva.arcLengthDivisions = 400; const LARGO = curva.getLength();
  const foco = u => { let i = 0; while (i < MIRADA.length - 2 && u > MIRADA[i + 1][0]) i++; const a = MIRADA[i], b = MIRADA[i + 1], t = tope((u - a[0]) / (b[0] - a[0]), 0, 1), s = t * t * (3 - 2 * t); return V(...[1, 2, 3].map(k => a[k] + (b[k] - a[k]) * s)); };
  y.entra = (conLuces) => { y.activa = true; teclas.clear(); ruta = punto = luego = null; vel = fase = pie = vy = vp = 0; ojos = y.estatura * OJOS;
    const u = quieto ? 1 : 0, p = curva.getPointAt(u); px = p.x; pz = p.z; mirarA(foco(u)); yaw = yO; pit = pO; llegada = quieto ? null : { s: 0, n: 0, conLuces }; if (quieto) { if (conLuces) LUCES.forEach((_, i) => alLuz(i)); alLlegar(); } else guiada = true; pon(); };
  const cierraLlegada = () => { if (!llegada) return; if (llegada.conLuces) for (let i = llegada.n; i < LUCES.length; i++) alLuz(i); llegada = null; alLlegar(); };
  y.llegando = () => !!llegada;
  y.sale = () => { cierraLlegada(); y.activa = false; aro.visible = false; teclas.clear(); ruta = luego = null; son.calla(); cam.rotation.z = 0; return V(px, cam.position.y, pz).add(V(Math.sin(yaw) * Math.cos(pit), Math.sin(pit), Math.cos(yaw) * Math.cos(pit)).multiplyScalar(1.6)); };

  /* ---------- cada cuadro ---------- */
  y.avanza = dt => { let vivo = false; const x0 = px, z0 = pz;
    if (llegada) { const q = llegada, falta = LARGO - q.s; vel = Math.min(vel + .6 * dt, .84, Math.sqrt(2 * .55 * falta) + .03); q.s = Math.min(LARGO, q.s + vel * dt); const u = q.s / LARGO, p = curva.getPointAt(u); px = p.x; pz = p.z; if (guiada) mirarA(foco(u));
      if (q.conLuces) while (q.n < LUCES.length && u > LUCES[q.n]) alLuz(q.n++); if (falta < .012) { vel = 0; cierraLlegada(); } vivo = true; }
    else { let fx = 0, fz = 0, meta = 0; const s = Math.sin(yaw), c = Math.cos(yaw), t = k => +teclas.has(k), ad = t('ad') - t('at'), la = t('de') - t('iz'), gi = t('gi') - t('gd');
      if (gi) { yO += gi * 1.7 * dt; guiada = false; vivo = true; }
      if (ad || la) { ruta = luego = null; fx = s * ad - c * la; fz = c * ad + s * la; const l = Math.hypot(fx, fz); fx /= l; fz /= l; meta = 1.25; }
      else if (ruta) { while (ruta.length > 1 && Math.hypot(ruta[0][0] - px, ruta[0][1] - pz) < .16) ruta.shift(); const [a, b] = ruta[0], l = Math.hypot(a - px, b - pz), falta = largo(ruta); fx = (a - px) / (l || 1); fz = (b - pz) / (l || 1); meta = Math.min(falta > 2.5 ? 1.45 : 1.15, Math.sqrt(2 * 1.3 * falta) + .04);
        if (guiada) { if (punto && falta < 1.6) mirarA(punto); else if (falta > .5) { yO = yaw + giro(Math.atan2(fx, fz) - yaw); pO = -.16; } }
        if (falta < .035) { ruta = null; meta = 0; if (guiada && punto) mirarA(punto); llega(); } }
      if (meta) { const k = 1 - Math.exp(-dt * 9), nx = dirX + (fx - dirX) * k, nz = dirZ + (fz - dirZ) * k, l = Math.hypot(nx, nz) || 1; if (vel < .05) { dirX = fx; dirZ = fz; } else { dirX = nx / l; dirZ = nz / l; } }
      vel += tope(meta - vel, -3.2 * dt, 2.2 * dt); if (vel > .004) { px += dirX * vel * dt; pz += dirZ * vel * dt; vivo = true; } else vel = 0;
      if (despeja()) vivo = true;
      if (ruta) { y.atasco = Math.hypot(px - x0, pz - z0) < .1 * dt ? (y.atasco || 0) + dt : 0; if (y.atasco > .8) { ruta = null; y.atasco = 0; llega(); } } }
    // pasos: la cabeza sube y baja con cada pisada
    const av = Math.hypot(px - x0, pz - z0); fase += Math.min(av, .1) / PASO; if (Math.floor(fase) !== pie) { pie = Math.floor(fase); son.paso(pie, Math.min(1, vel / 1.1)); }
    const e = y.estatura * OJOS - ojos; if (Math.abs(e) > .0004) { ojos += e * (1 - Math.exp(-dt * 5)); vivo = true; } else ojos += e;
    // cuello: resorte amortiguado, más lento cuando la mirada va sola
    const w = guiada ? 3.1 : 17, gy = yO - yaw, gp = pO - pit, n = Math.ceil(dt * 120); for (let i = 0; i < n; i++) { const h = dt / n; vy += ((yO - yaw) * w * w - 2 * w * vy) * h; vp += ((pO - pit) * w * w - 2 * w * vp) * h; yaw += vy * h; pit += vp * h; }
    if (Math.abs(gy) + Math.abs(gp) > .0006 || Math.abs(vy) + Math.abs(vp) > .002) vivo = true; else { yaw = yO; pit = pO; vy = vp = 0; }
    if (pulso > 0) { pulso = Math.max(0, pulso - dt * 1.6); aro.material.opacity = pulso * .8; aro.scale.setScalar(1.35 - .35 * pulso); if (!pulso) aro.visible = false; vivo = true; }
    son.sigue(px, pz); pon(); return vivo; };
  function pon() { const f = quieto ? 0 : Math.min(1, vel / 1.1), a = fase * Math.PI, lado = Math.sin(a) * .009 * f; cam.position.set(px - Math.cos(yaw) * lado, ojos + (Math.cos(a * 2) - 1) * .009 * f, pz + Math.sin(yaw) * lado); cam.rotation.set(pit, yaw + Math.PI, Math.sin(a) * .0022 * f, 'YXZ'); }
  y.fov = asp => tope(2 * Math.atan(.6 / asp) * 180 / Math.PI, 62, 82);

  /* ---------- manos: arrastrar, tocar, teclas ---------- */
  y.arrastra = (dx, dy, alto) => { const k = cam.fov * Math.PI / 180 / alto; if (guiada) { guiada = false; yO = yaw; pO = pit; } yO += dx * k; pO = tope(pO + dy * k, -1.35, 1.25); };
  y.toca = (p, piso, que) => { // p: punto tocado; que: {f, id} si es algo que se usa
    if (llegada) { cierraLlegada(); vel = 0; }
    if (que && !que.id) return que.f();
    if (que) { const k = que.id.replace(/\d.*/, ''), c = caja0[que.id] ? caja0[que.id].getCenter(V()) : p, [x, z] = FRENTE[k](M, c); if (Math.hypot(p.x - px, p.z - pz) < 1.35 || Math.hypot(x - px, z - pz) < .3) return que.f(); return vaA(x, z, p.clone(), que.f); }
    if (piso) { aro.position.set(p.x, .004, p.z); aro.visible = true; pulso = 1; return vaA(p.x, p.z); }
    const l = Math.hypot(p.x - px, p.z - pz); if (l > 1.1) vaA(p.x + (px - p.x) / l * .8, p.z + (pz - p.z) / l * .8, p.clone()); };
  const TEC = { ArrowUp: 'ad', w: 'ad', ArrowDown: 'at', s: 'at', ArrowLeft: 'gi', ArrowRight: 'gd', a: 'iz', d: 'de' };
  y.tecla = (e, baja) => { const k = TEC[e.key] || TEC[e.key?.toLowerCase?.()]; if (!k || (baja && (e.metaKey || e.ctrlKey || e.altKey))) return false; if (baja) { if (llegada) { cierraLlegada(); vel = Math.min(vel, .9); } if (guiada) { yO = yaw; pO = pit; } guiada = false; teclas.add(k); } else teclas.delete(k); return true; };
  y.suelta = () => teclas.clear();
  // marca en el piso; va en otra capa para no salir en los reflejos
  let pulso = 0; const aro = new THREE.Mesh(new THREE.RingGeometry(.085, .11, 56).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xc4552b, transparent: true, opacity: 0, depthWrite: false })); aro.layers.set(1); cam.layers.enable(1); aro.visible = false; aro.renderOrder = 4; esc.add(aro);
  y.cabeza = () => Math.abs(vy); y.donde = () => ({ x: px, z: pz, yaw, pit, ojos, vel, ruta: ruta?.length || 0, llegando: !!llegada }); y.pisa = () => libre([...fijos, ...abiertas()], px, pz, RADIO - .02);
  y.pon = (x, z, p) => { px = x; pz = z; llegada = null; ruta = null; vel = 0; mirarA(p); yaw = yO; pit = pO; vy = vp = 0; };

  /* ---------- sonido: todo sintetizado, sin archivos ---------- */
  const son = y.son = sonido({ est, agua, fuego, lavado, M }); return y;
}

export function sonido({ est, agua, fuego, lavado, M }, Ctx = globalThis.AudioContext || globalThis.webkitAudioContext) {
  let c = null, sal, eco, ruido, chorro, llama, motor; const s = { si: true }, antes = {};
  const alAzar = (a, b) => a + Math.random() * (b - a);
  s.abre = (ctx) => { if (!s.si || !Ctx && !ctx) return; if (!c) { c = ctx || new Ctx(); sal = c.createGain(); sal.gain.value = .55; sal.connect(c.destination);
      ruido = c.createBuffer(1, c.sampleRate * 2, c.sampleRate); const d = ruido.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      const ir = c.createBuffer(2, c.sampleRate * .7, c.sampleRate); for (let k = 0; k < 2; k++) { const q = ir.getChannelData(k); for (let i = 0; i < q.length; i++) q[i] = (Math.random() * 2 - 1) * Math.exp(-i / c.sampleRate * 8.5) * (i < c.sampleRate * .008 ? 0 : 1); }
      const con = c.createConvolver(); con.buffer = ir; eco = c.createGain(); eco.gain.value = .3; eco.connect(con).connect(sal);
      const lazo = (tipo, f, q) => { const b = c.createBufferSource(), g = c.createGain(), l = c.createBiquadFilter(); b.buffer = ruido; b.loop = true; l.type = tipo; l.frequency.value = f; l.Q.value = q; g.gain.value = 0; b.connect(l).connect(g); g.connect(sal); g.connect(eco); b.start(); return g; };
      chorro = lazo('bandpass', 2600, .45); llama = lazo('lowpass', 420, .3); motor = lazo('bandpass', 150, 1.4); } c.resume?.(); };
  s.calla = () => { if (c) { chorro.gain.value = llama.gain.value = motor.gain.value = 0; c.suspend?.(); } };
  const golpe = (f, q, vol, dura, pan = 0, tipo = 'bandpass') => { const t = c.currentTime, b = c.createBufferSource(), l = c.createBiquadFilter(), g = c.createGain(), p = c.createStereoPanner(); b.buffer = ruido; l.type = tipo; l.frequency.value = f; l.Q.value = q; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .003); g.gain.exponentialRampToValueAtTime(1e-4, t + dura); p.pan.value = pan; b.connect(l).connect(g).connect(p); p.connect(sal); p.connect(eco); b.start(t, Math.random()); b.stop(t + dura + .02); };
  const bajo = (f0, f1, vol, dura) => { const t = c.currentTime, o = c.createOscillator(), g = c.createGain(); o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dura); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .004); g.gain.exponentialRampToValueAtTime(1e-4, t + dura); o.connect(g); g.connect(sal); g.connect(eco); o.start(t); o.stop(t + dura + .02); };
  s.paso = (n, v) => { if (!c || !s.si) return; const p = n % 2 ? .16 : -.16, k = .35 + .65 * v; bajo(alAzar(100, 116), 62, .16 * k, .085); golpe(alAzar(850, 1250), .9, .15 * k, .05, p); golpe(alAzar(3000, 4200), .7, .035 * k, .03, p); };
  s.sigue = (x, z) => { if (!c || !s.si) return; const t = c.currentTime, cerca = (a, b) => 1 / (1 + ((x - a) ** 2 + (z - b) ** 2) * .9); chorro.gain.setTargetAtTime(agua.visible ? .16 * cerca(1.5, .3) : 0, t, .12); llama.gain.setTargetAtTime(fuego.visible ? .22 * cerca(2.5, .3) : 0, t, .12); motor.gain.setTargetAtTime(Math.min(.3, Math.abs(lavado.w) * .03) * cerca(.4, 2.05), t, .15);
    for (const k in est) { const e = est[k], a = antes[k] ?? e.t; if (a > .035 && e.t <= .035) { bajo(170, 85, .13, .07); golpe(620, .8, .1, .045); } else if (a < .01 && e.t >= .01) golpe(1500, 1.2, .045, .03); antes[k] = e.t; } };
  s.cambia = v => { s.si = v; if (v) s.abre(); else s.calla(); };
  return s;
}
