export const M = { L:3.40, xk:2.80, zc:.60, zp:1.60, C:.90, e:.05, Hub:1.80, H:2.40, du:.35, xu0:.35, xu1:2.85,
  xn0:.50, xn1:1.10, zL:2.40, zv0:1.765, zv1:2.36, xmin:0, xmax:3.85, zmax:2.85, XR:3.85, X1:7.6, Z1:5 };

// reflectancia media de cada material, para los rebotes de luz
export const ALB = { pared:.88, techo:.86, marco:.7, piso:.6, zocalo:.6, piedra:.8, salpica:.76, alto:.88, bajo:.3,
  liston:.24, interior:.62, ranura:.1, negro:.03, vidrio:.03, acero:.5, inox:.5, grifo:.4, perfil:.5, tina:.35, planta:.2, tierra:.06, maceta:.6, madera:.42, goma:.04, plastico:.8, ropaA:.2, ropaB:.4, ropaC:.7 };

export function construir(THREE) {
  const { L, xk, zc, zp, C, e, Hub, H, du, xu0, xu1, xn0, xn1, zL, zv0, zv1, xmin, xmax, zmax, X1, Z1 } = M;
  const caras = [], mallas = [], nodos = {}, luces = [], emisores = [];
  const V = (x, y, z) => [x, y, z];
  const FD = {
    F: (a, b) => [[a[0], a[1], b[2]], [b[0] - a[0], 0, 0], [0, b[1] - a[1], 0]],
    K: (a, b) => [[b[0], a[1], a[2]], [a[0] - b[0], 0, 0], [0, b[1] - a[1], 0]],
    R: (a, b) => [[b[0], a[1], b[2]], [0, 0, a[2] - b[2]], [0, b[1] - a[1], 0]],
    L: (a, b) => [[a[0], a[1], a[2]], [0, 0, b[2] - a[2]], [0, b[1] - a[1], 0]],
    T: (a, b) => [[a[0], b[1], b[2]], [b[0] - a[0], 0, 0], [0, 0, a[2] - b[2]]],
    B: (a, b) => [[a[0], a[1], a[2]], [b[0] - a[0], 0, 0], [0, 0, b[2] - a[2]]] };
  let parte = 'muros';
  const cara = (o, U, W, mat, op = {}) => caras.push({ o, U, V: W, mat, parte, nodo: null, abierto: false, dentro: null, ...op });
  // caja(material, x0,x1, y0,y1, z0,z1, {sin:'TB' caras omitidas})
  const caja = (mat, x0, x1, y0, y1, z0, z1, op = {}) => {
    for (const k of 'FKRLTB') if (!(op.sin || '').includes(k)) cara(...FD[k]([x0, y0, z0], [x1, y1, z1]), mat, op.por?.[k] ? { ...op, ...op.por[k] } : op);
  };
  // hueco: caja vista por dentro, sin la cara abierta
  const hueco = (mat, x0, x1, y0, y1, z0, z1, abre, op = {}) => {
    for (const k of 'FKRLTB') if (!abre.includes(k)) { const [o, U, W] = FD[k]([x0, y0, z0], [x1, y1, z1]);
      cara([o[0] + U[0], o[1] + U[1], o[2] + U[2]], U.map(v => -v), W, mat, op); }
  };
  const malla = (g, mat, op = {}) => { g = g.index ? g.toNonIndexed() : g; mallas.push({ g, mat, parte, nodo: null, abierto: false, dentro: null, ...op }); };
  const mover = (g, x, y, z, rx = 0, ry = 0, rz = 0) => { g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z)); return g; };
  const cil = (r0, r1, h, x, y, z, s = 24) => mover(new THREE.CylinderGeometry(r1, r0, h, s), x, y + h / 2, z);
  // emisor visible (y luz, si lleva potencia)
  const emisor = (grupo, o, U, W, pot, op = {}) => { emisores.push({ grupo, o, U, V: W, parte, ver: op.ver ?? 1 }); if (pot) luces.push({ grupo, o, U, V: W, pot }); };

  // en piezas móviles, los cantos se iluminan como si la puerta estuviera abierta
  const canto = f => ({ por: Object.fromEntries([...'FKRLTB'].filter(k => k !== f).map(k => [k, { abierto: true }])) });

  /* ---------- muros, piso y marco de corte ---------- */
  const g = .1, d = .019, j = .002;
  caja('pared', 0, xmax, 0, H, -g, 0, { sin: 'KRLTB' });
  caja('pared', -g, 0, 0, H, 0, zmax, { sin: 'FKLTB' });
  caja('marco', -g - .02, xmax, -.13, H, -g - .02, -g, { sin: 'F' });
  caja('marco', -g - .02, -g, -.13, H, -g, zmax, { sin: 'RK' });
  caja('marco', -g, xmax, H - .001, H, -g, 0, { sin: 'FKRLB' }); caja('marco', -g, 0, H - .001, H, 0, zmax, { sin: 'FKRLB' });   // canto de los muros, visto desde arriba
  caja('marco', xmax - .001, xmax, 0, H, -g, 0, { sin: 'FKLTB' });
  caja('marco', -g, 0, 0, H, zmax - .001, zmax, { sin: 'KRLTB' });
  parte = 'piso';
  caja('piso', 0, xmax, -.13, 0, 0, zmax, { sin: 'BKRLF' });
  caja('marco', -g, xmax, -.13, 0, -g, zmax, { sin: 'TKL' });
  const zo = (...a) => caja('zocalo', ...a);
  zo(0, .012, 0, .085, zc, zv0, { sin: 'LBK' });
  zo(0, .012, 0, .085, zL, zmax, { sin: 'LBK' });
  zo(L, xmax, 0, .085, 0, .012, { sin: 'KBL' });
  parte = 'muros';
  const toma = (x, y, z) => { caja('plastico', x - .058, x + .058, y - .036, y + .036, z, z + .008, { sin: 'K' });
    for (const s of [-.026, .026]) { caja('plastico', x + s - .019, x + s + .019, y - .021, y + .021, z + .008, z + .011, { sin: 'K' });
      for (const t of [-.007, .007]) caja('goma', x + s + t - .0015, x + s + t + .0015, y - .001, y + .011, z + .011, z + .0116, { sin: 'K' }); } };
  toma(2.03, 1.12, .012); toma(3.62, 1.12, 0);

  /* ---------- cielo raso liso: una línea de luz y focos ---------- */
  parte = 'techo';
  caja('techo', 0, xmax, H, H + .13, 0, zmax, { sin: 'TKRLF' });
  caja('marco', -g - .02, xmax, H, H + .13, -g, zmax, { sin: 'BK' });
  const linea = (x0, x1, z, pot) => { const w = .022; emisor(0, [x0, H - .006, z - w], [x1 - x0, 0, 0], [0, 0, 2 * w], pot);
    caja('plastico', x0 - .006, x1 + .006, H - .008, H, z - w - .006, z - w, { sin: 'T' }); caja('plastico', x0 - .006, x1 + .006, H - .008, H, z + w, z + w + .006, { sin: 'T' }); };
  linea(1.0, 3.3, 1.28, 1);
  const disco = (x, y, z, r, alto, grupo, pot) => {
    malla(cil(r + .008, r + .008, alto, x, y - alto, z, 40), 'plastico');
    const n = r * .886;
    luces.push({ grupo, o: [x - n, y - alto - .004, z - n], U: [2 * n, 0, 0], V: [0, 0, 2 * n], pot });
    emisores.push({ grupo, disco: [x, y - alto - .002, z, r], parte, ver: 1 }); };
  for (const [x, z] of [[1.5, .78], [2.5, .78], [.95, 1.95], [2.1, 1.95], [3.62, .8]]) disco(x, H, z, .04, .004, 1, 1);

  /* ---------- salpicadero y mesón en L ---------- */
  parte = 'piedra';
  const ZM = 660 / 700, uvS = p => [.66 + (p[0] - xn1) / 1.7, (Hub - p[1]) / 1.7];       // losas de tex-piedra.jpg; la del muro va ampliada para cubrir 90 cm de alto
  caja('salpica', xn1, xu1, C, Hub, 0, .012, { sin: 'KBTL', uv: uvS });
  caja('piedra', xu1, L, C, C + .09, 0, .018, { sin: 'KBL', uv: p => [L - p[0], ZM + .03 + p[1] - C] });
  const yb = C - e, uvT = p => [L - p[0], ZM + p[2]], uvE = (p, n = [0, 0, 1]) => [L - p[0] + n[0] * (C - p[1]), ZM + p[2] - n[2] * (C - p[1])];
  const tina = [1.22, 1.78, .115, .48];
  const P = (x0, x1, z0, z1, sin) => caja('piedra', x0, x1, yb, C, z0, z1, { sin, uv: (p, n) => Math.abs(n[1]) > .7 ? uvT(p) : uvE(p, n) });
  P(xk, L, 0, zc, 'LKF'); P(xk, L, zc, zp, 'K');
  P(xn1, xk, 0, tina[2], 'LKRF'); P(xn1, tina[0], tina[2], tina[3], 'LKRF'); P(tina[1], xk, tina[2], tina[3], 'LKRF'); P(xn1, xk, tina[3], zc, 'LKR');
  // lavaplatos
  parte = 'electro';
  hueco('tina', tina[0] + .004, tina[1] - .004, C - .2, yb + .02, tina[2] + .004, tina[3] - .004, 'T');
  hueco('piedra', tina[0], tina[1], yb, C, tina[2], tina[3], 'TB', { uv: uvE, parte: 'piedra' });
  malla(cil(.04, .04, .004, 1.5, C - .199, .3, 32), 'acero'); malla(cil(.026, .026, .004, 1.5, C - .196, .3, 24), 'negro');
  { const x = 1.5, z = .062, R = .085, pts = [];
    for (let i = 0; i <= 6; i++) pts.push(new THREE.Vector3(x, C + .02 + i * .045, z));
    for (let i = 1; i <= 14; i++) { const a = Math.PI * i / 14; pts.push(new THREE.Vector3(x, C + .29 + Math.sin(a) * R, z + R - Math.cos(a) * R)); }
    pts.push(new THREE.Vector3(x, C + .27, z + 2 * R + .003)); construir.grifo = [x, C + .1875, z + 2 * R + .003];
    malla(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 72, .0142, 20), 'grifo');
    malla(cil(.032, .03, .012, x, C, z, 40), 'grifo'); malla(cil(.0245, .0235, .115, x, C + .01, z, 36), 'grifo');
    malla(cil(.0235, .0165, .095, x, C + .185, z + 2 * R + .003, 36), 'grifo');
    malla(cil(.0175, .0175, .003, x, C + .1875, z + 2 * R + .003, 24), 'negro');
    malla(mover(new THREE.CylinderGeometry(.011, .011, .05, 18), x + .035, C + .075, z, 0, 0, Math.PI / 2), 'grifo');
    malla(mover(new THREE.CapsuleGeometry(.006, .075, 4, 12), x + .058, C + .115, z, 0, 0, -.12), 'grifo'); }
  // estufa de cuatro puestos, centrada bajo la campana
  { const x0 = 2.22, x1 = 2.80, z0 = .075, z1 = .525, y = C + .008;
    caja('vidrio', x0, x1, C, y, z0, z1, { sin: 'B' });
    const quem = (x, z, r) => {
      malla(cil(r * .98, r * .94, .021, x, y, z, 28), 'acero'); malla(cil(r * .84, r * .78, .008, x, y + .021, z, 28), 'negro');
      malla(mover(new THREE.TorusGeometry(r + .027, .0075, 8, 40), x, y + .01, z, Math.PI / 2), 'goma');
      for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4, c = Math.cos(a), sn = Math.sin(a), q = r + .022;
        malla(mover(new THREE.BoxGeometry(.06, .017, .015), x + c * q, y + .034, z + sn * q, 0, -a), 'goma');
        malla(mover(new THREE.BoxGeometry(.018, .044, .02), x + c * (q + .024), y + .022, z + sn * (q + .024), 0, -a), 'goma'); } };
    construir.quemadores = [[2.36, .18, .034], [2.66, .18, .042], [2.36, .375, .042], [2.66, .375, .03]].map(([x, z, r]) => (quem(x, z, r), { x, y: y + .017, z, r: r * .97 }));
    for (let i = 0; i < 4; i++) { malla(cil(.0175, .015, .026, 2.435 + i * .05, y, .482, 32), 'acero'); malla(mover(new THREE.BoxGeometry(.004, .003, .024), 2.435 + i * .05, y + .0275, .482), 'negro'); } }

  /* ---------- muebles bajos ---------- */
  parte = 'bajos';
  const zf = zc - .025, yz = .08, yt = yb - .006;                        // plano de puertas, zócalo y tope de puertas
  const nodo = (id, n) => { nodos[id] = n; return id; };
  const bisagra = (id, eje, piv, ang, nombre) => nodo(id, { tipo: 'giro', eje, piv, max: ang, nombre });
  // manija de barra: a = 'x','y','z' dirección de la barra; hacia: normal de la puerta [x, z]
  const manija = (x, y, z, a, largo, [nx, nz], op) => { const s = .028, r = .0052, c = new THREE.CylinderGeometry(r, r, largo, 14), q = largo / 2 - .018, X = x + nx * s, Z = z + nz * s;
    malla(mover(c, X, y, Z, a === 'z' ? Math.PI / 2 : 0, 0, a === 'x' ? Math.PI / 2 : 0), 'grifo', op);
    for (const t of [-q, q]) malla(mover(new THREE.CylinderGeometry(.004, .004, s, 10), x + nx * s / 2 + (a === 'x' ? t : 0), y + (a === 'y' ? t : 0), z + nz * s / 2 + (a === 'z' ? t : 0), nz ? Math.PI / 2 : 0, 0, nx ? Math.PI / 2 : 0), 'grifo', op); };
  const cuerpoZ = (id, x0, x1, y0, y1, z0, z1) => hueco('interior', x0, x1, y0, y1, z0, z1, 'F', { abierto: true, dentro: id });
  const puertaZ = (id, x0, x1, y0, y1, z, mat, piv, eje, ang, nombre) => { const op = { nodo: bisagra(id, eje, piv, ang, nombre) };
    caja(mat, x0 + j, x1 - j, y0, y1, z - d, z, { ...op, ...canto('F'), sin: 'K' }); caja('interior', x0 + j, x1 - j, y0, y1, z - d - .0005, z - d, { ...op, sin: 'FRLTB', abierto: true }); return op; };
  const puertaX = (id, z0, z1, y0, y1, x, mat, piv, ang, nombre) => { const op = { nodo: bisagra(id, 'y', piv, ang, nombre) };
    caja(mat, x - d, x, y0, y1, z0 + j, z1 - j, { ...op, ...canto('R'), sin: 'L' }); caja('interior', x - d - .0005, x - d, y0, y1, z0 + j, z1 - j, { ...op, sin: 'RKFTB', abierto: true }); return op; };
  caja('bajo', xn1, xk + .04, 0, yz - .006, zf - .06, zf - .05, { sin: 'KBLRT' });
  caja('ranura', xn1, xk + .025, yb - .012, yb, zf - .03, zf - .026, { sin: 'KRLTB' });
  const ALTOM = .16, ym0 = yt - .15;
  // dos puertas bajo el lavaplatos
  { const a = xn1 + .004, m = 1.5, b = 1.9; cuerpoZ('lav', a, b - .009, yz, yt, .03, zf - d - .002);
    let o = puertaZ('lav1', a, m, yz, yt, zf, 'bajo', [a, 0, zf], 'y', -1.45, 'Puerta del lavaplatos'); manija(m - .04, ym0, zf, 'y', ALTOM, [0, 1], o);
    o = puertaZ('lav2', m, b, yz, yt, zf, 'bajo', [b, 0, zf], 'y', 1.35, 'Puerta del lavaplatos'); manija(m + .04, ym0, zf, 'y', ALTOM, [0, 1], o);
    const op = { abierto: true, dentro: 'lav' }; malla(cil(.02, .02, .22, 1.5, .46, .3, 18), 'plastico', op); malla(mover(new THREE.TorusGeometry(.045, .02, 10, 20, Math.PI), 1.545, .46, .3, Math.PI, 0, 0), 'plastico', op);
    malla(mover(new THREE.CylinderGeometry(.02, .02, .27, 18), 1.59, .5, .165, Math.PI / 2), 'plastico', op); }
  
  { const x0 = 1.9 + j, x1 = 2.4 - j, ys = [[yz, .452], [.474, yt]];
    hueco('interior', 1.909, 2.391, yz, yt, .05, zf - d - .002, 'F', { abierto: true, dentro: 'cajones' });
    ys.forEach(([a, b], i) => { const op = { nodo: nodo('cajon' + i, { tipo: 'riel', eje: 'z', max: .4, nombre: 'Cajón ' + ['de abajo', 'de arriba'][i] }) }, ab = { ...op, abierto: true };
      caja('bajo', x0, x1, a, b, zf - d, zf, { ...op, ...canto('F'), sin: 'K' });
      caja('interior', x0, x1, a, b, zf - d - .001, zf - d, { ...ab, sin: 'FRLTB' });
      const y0 = a + .02, yy = b - .12, z0 = .12, z1 = zf - d - .001, p = .014;
      caja('interior', x0 + .02, x0 + .02 + p, y0, yy, z0, z1, { ...ab, sin: 'BF' }); caja('interior', x1 - .02 - p, x1 - .02, y0, yy, z0, z1, { ...ab, sin: 'BF' });
      caja('interior', x0 + .034, x1 - .034, y0, yy, z0, z0 + p, { ...ab, sin: 'BRL' }); caja('interior', x0 + .034, x1 - .034, y0, y0 + .008, z0 + p, z1, { ...ab, sin: 'BRLKF' });
      const yo = y0 + .008; if (i) { for (let k = 0; k < 5; k++) malla(cil(.05, .1, .012, 2.04, yo + k * .01, .43, 28), 'plastico', ab); malla(cil(.055, .075, .07, 2.26, yo, .44, 28), 'maceta', ab); }
      else { malla(cil(.105, .11, .11, 2.05, yo, .42, 32), 'acero', ab); malla(cil(.112, .112, .008, 2.05, yo + .11, .42, 32), 'acero', ab); malla(cil(.012, .016, .02, 2.05, yo + .118, .42, 16), 'negro', ab); malla(cil(.075, .08, .08, 2.27, yo, .43, 28), 'grifo', ab); }
      if (!i) caja('ranura', 1.9, 2.4, b, b + .022, zf - .03, zf - .026, { sin: 'KRLTB' }); }); }
  // puertas angostas junto a la península
  { const a = 2.4, m = 2.6, b = 2.8; cuerpoZ('esq', a + .009, b - .009, yz, yt, .03, zf - d - .002);
    let o = puertaZ('esq0', a, m, yz, yt, zf, 'bajo', [a, 0, zf], 'y', -1.25, 'Puerta bajo la estufa'); manija(m - .035, ym0, zf, 'y', ALTOM, [0, 1], o);
    o = puertaZ('esq1', m, b, yz, yt, zf, 'bajo', [b, 0, zf], 'y', 1.4, 'Puerta bajo la estufa'); manija(m + .035, ym0, zf, 'y', ALTOM, [0, 1], o);
    const op = { abierto: true, dentro: 'esq' }; malla(cil(.035, .035, .24, 2.5, yz, .4, 24), 'madera', op); malla(cil(.03, .03, .2, 2.58, yz, .42, 24), 'maceta', op); malla(cil(.03, .03, .27, 2.68, yz, .38, 24), 'grifo', op); }

  /* ---------- península: puertas hacia la cocina, listones hacia afuera ---------- */
  parte = 'isla';
  const xf = xk + .025, z0i = zf + .065, z1i = zp - .015, xs = L - .012;
  caja('bajo', xf, xf + .02, yz, yb, zf - d, z0i, { sin: 'RKTB' });
  caja('bajo', xk, xf, yz, yb, zf - d, zf, { sin: 'KRTBL' });
  caja('bajo', xf + .05, xf + .06, 0, yz - .006, zf - .05, z1i - d, { sin: 'KBRFT' });
  caja('ranura', xf + .026, xf + .03, yb - .012, yb, z0i, z1i - d, { sin: 'RKFTB' });
  { const zz = z1i - d, a = (zz - z0i) / 2; hueco('interior', xf + d + .002, xs - .05, yz, yt, z0i + .009, zz - .009, 'L', { abierto: true, dentro: 'isla' });
    caja('interior', xf + .09, xs - .05, .44, .458, z0i + .009, zz - .009, { sin: 'RKF', abierto: true, dentro: 'isla' });
    for (let i = 0; i < 2; i++) { const za = z0i + a * i, zb = za + a, op = { nodo: bisagra('isla' + i, 'y', [xf, 0, zb], 1.55, 'Puerta de la península') };
      caja('bajo', xf, xf + d, yz, yt, za + j, zb - j, { ...op, ...canto('L'), sin: 'R' }); caja('interior', xf + d, xf + d + .0005, yz, yt, za + j, zb - j, { ...op, sin: 'LKFTB', abierto: true });
      manija(xf, ym0, za + .04, 'y', ALTOM, [-1, 0], op); }
    const op = { abierto: true, dentro: 'isla' }; for (let i = 0; i < 4; i++) malla(cil(.055, .1, .035, 3.02, .458 + i * .018, .9, 28), i % 2 ? 'maceta' : 'plastico', op); malla(cil(.09, .1, .13, 3.03, yz, 1.3, 32), 'acero', op); malla(cil(.05, .05, .2, 3.0, .458, 1.32, 24), 'madera', op); }
  caja('bajo', xf, xs, 0, yb, z1i - d, z1i, { sin: 'TB' });                 
  { const n = 32, z1 = z1i - d, paso = z1 / n; caja('liston', xs - .036, xs - .026, .06, yb, 0, z1, { sin: 'LKFTB' }); caja('zocalo', xs - .05, xs - .04, 0, .06, 0, z1, { sin: 'LKFTB' });
    for (let i = 0; i < n; i++) caja('liston', xs - .026, xs, .06, yb, i * paso + .002, i * paso + paso * .66, { sin: 'LT' }); }

  
  parte = 'altos';
  const y0 = Hub, y1 = H - .004, za = du, xc = [.38, .69, 1.0, 1.305, 1.61, 1.91, 2.21], hc = [2.21, 2.81], hy = Hub + .1, ma = y0 + .13;
  const izq = Array.from({ length: 6 }, (_, i) => .38 + (zL - .03 - .38) * i / 5);
  caja('alto', 0, xc[6], y0, y0 + .018, 0, za - d - .002, { sin: 'KTRLF' }); caja('alto', 0, du - d - .002, y0, y0 + .018, za - d - .002, zL - .03, { sin: 'KTRLF' });
  caja('alto', 0, xu1, y1 - .001, y1, 0, za - d, { sin: 'KRLBF' }); caja('alto', 0, du - d, y1 - .001, y1, za - d, zL - .03, { sin: 'KRLBF' });
  caja('alto', xu0 - d, xc[0], y0, y1, za - d, za, { sin: 'KLTR' }); caja('alto', du - d, du, y0, y1, za, izq[0], { sin: 'KLTF' });   // regletas de la esquina
  caja('alto', hc[1], xu1, y0, y1, 0, za, { sin: 'KTL' });
  for (let k = 0; k < 3; k++) { const a = xc[2 * k], m = xc[2 * k + 1], b = xc[2 * k + 2], id = 'alt' + 'ABC'[k]; cuerpoZ(id, a, b - .009, y0 + .018, y1, .012, za - d - .002);
    caja('interior', a, b - .009, 2.09, 2.106, .012, za - .05, { sin: 'KRL', abierto: true, dentro: id });
    let o = puertaZ('al' + 2 * k, a, m, y0, y1, za, 'alto', [a, 0, za], 'y', -1.35, 'Puerta alta'); manija(m - .035, ma, za, 'y', ALTOM, [0, 1], o);
    o = puertaZ('al' + (2 * k + 1), m, b, y0, y1, za, 'alto', [b, 0, za], 'y', 1.35, 'Puerta alta'); manija(m + .035, ma, za, 'y', ALTOM, [0, 1], o); }
  [['izA', 0, 2], ['izB', 2, 3], ['izC', 3, 4], ['izD', 4, 5]].forEach(([id, a, b]) => { hueco('interior', .012, du - d - .002, y0 + .018, y1, izq[a], izq[b] - .009, 'R', { abierto: true, dentro: id }); caja('interior', .012, du - .05, 2.09, 2.106, izq[a], izq[b] - .009, { sin: 'LKF', abierto: true, dentro: id }); });
  for (let i = 0; i < 5; i++) { const a = izq[i], b = izq[i + 1], der = i > 0, o = puertaX('iz' + i, a, b, y0, y1, du, 'alto', [du, 0, der ? b : a], der ? -1.4 : 1.35, 'Puerta de la zona de ropas');
    manija(du, ma, der ? a + .035 : b - .035, 'y', ALTOM, [1, 0], o); }
  { const op = id => ({ abierto: true, dentro: id }), y = y0 + .018, r = 2.106;
    for (let i = 0; i < 6; i++) malla(cil(.05, .11, .012, .86, y + i * .009, .17, 32), 'plastico', op('altA')); for (let i = 0; i < 3; i++) malla(cil(.03, .038, .1, .6 + i * .09, r, .17, 24), 'maceta', op('altA'));
    for (let i = 0; i < 4; i++) malla(cil(.045, .045, .17 - i * .02, 1.14 + i * .12, y, .17, 28), i % 2 ? 'madera' : 'maceta', op('altB')); for (let i = 0; i < 2; i++) malla(cil(.06, .1, .07, 1.2 + i * .24, r, .17, 28), 'plastico', op('altB'));
    for (let i = 0; i < 4; i++) malla(cil(.034, .03, .11, 1.72 + i * .11, y, .17, 24), 'plastico', op('altC')); malla(cil(.07, .08, .1, 1.92, r, .17, 28), 'grifo', op('altC'));
    // ropa doblada y frascos de lavandería
    const pila = (z, id, y) => ['ropaA', 'ropaC', 'ropaB', 'ropaC'].forEach((m, i) => malla(mover(new THREE.CapsuleGeometry(.02, .19 - i * .012, 4, 10).applyMatrix4(new THREE.Matrix4().makeScale(1, 1, 5.2)), .17, y + .02 + i * .04, z, 0, 0, Math.PI / 2), m, op(id)));
    pila(1.4, 'izB', y); pila(1.78, 'izC', y); pila(1.78, 'izC', r);
    malla(cil(.05, .05, .2, .17, y, .95, 24), 'ropaA', op('izA')); malla(cil(.022, .022, .035, .17, y + .2, .95, 16), 'plastico', op('izA')); malla(cil(.045, .045, .17, .18, y, 1.08, 24), 'plastico', op('izA')); malla(cil(.05, .05, .19, .17, y, 2.1, 24), 'ropaB', op('izD')); malla(cil(.05, .05, .15, .17, y, 2.24, 24), 'plastico', op('izD')); }
  // panel que baja al piso y tapa el costado de la lavadora
  caja('alto', 0, .60, 0, y1, zL - .03, zL, { sin: 'LB' });
  // luz bajo los muebles
  emisor(2, [xn1 + .03, y0 - .004, .05], [hc[0] - xn1 - .06, 0, 0], [0, 0, .012], 1);
  emisor(2, [.05, y0 - .004, .5], [.012, 0, 0], [0, 0, zL - .6], .8);

  /* ---------- campana empotrada: puerta que sube y extractor debajo ---------- */
  { const [a, b] = hc; cuerpoZ('campana', a + .001, b - .001, hy + .004, y1, .012, za - d - .002);
    const o = puertaZ('campana', a, b, hy + .003, y1, za, 'alto', [0, y1, za - d], 'x', -1.42, 'Puerta de la campana'); manija((a + b) / 2, hy + .045, za, 'x', .22, [0, 1], o);
    malla(cil(.06, .06, y1 - hy - .01, (a + b) / 2, hy + .004, .16, 32), 'acero', { abierto: true, dentro: 'campana' });
    parte = 'electro'; const zh = za + .012;
    caja('acero', a, b, y0 - .004, hy, 0, zh, { sin: 'KTB' }); caja('negro', a, b, y0 - .004, y0 - .003, 0, zh, { sin: 'TFKRL' });
    for (let i = 0; i < 4; i++) caja('negro', a + .03, b - .03, y0 + .022 + i * .015, y0 + .029 + i * .015, zh, zh + .0008, { sin: 'K' });
    for (const [p, q] of [[a + .05, a + .29], [a + .31, b - .05]]) { caja('acero', p, q, y0 - .008, y0 - .004, .06, .25, { sin: 'T' }); for (let i = 0; i < 9; i++) caja('negro', p + .01, q - .01, y0 - .0095, y0 - .008, .071 + i * .02, .08 + i * .02, { sin: 'T' }); }
    for (const x of [a + .13, b - .13]) { emisores.push({ grupo: 3, disco: [x, y0 - .0062, .3, .026], parte, ver: 1 }); luces.push({ grupo: 3, o: [x - .023, y0 - .007, .277], U: [.046, 0, 0], V: [0, 0, .046], pot: 1 }); } }

  /* ---------- nevera ---------- */
  parte = 'electro';
  { const a = xn0 + .012, b = xn1 - .012, z = .55, zd = .615, h = 1.775, y = .035;
    caja('inox', a, b, y, h, .02, z, { sin: 'KBF' }); caja('goma', a + .02, b - .02, 0, y, .06, z - .03, { sin: 'KTB' });
    const op = { abierto: true, dentro: 'nevera' }, i0 = a + .03, i1 = b - .03, k0 = .1, k1 = h - .04;
    hueco('plastico', i0, i1, k0, k1, .09, z, 'F', op);
    for (const [p, q, r, s] of [[a, i0, y, h], [i1, b, y, h], [i0, i1, k1, h], [i0, i1, y, k0]]) caja('plastico', p, q, r, s, z - .001, z, { ...op, sin: 'KRLTB' });
    for (const s of [.52, .82, 1.1, 1.38]) caja('plastico', i0, i1, s, s + .01, .09, z - .04, { ...op, sin: 'KRL' });
    for (const x of [i0 + .006, (i0 + i1) / 2 + .003]) caja('ropaC', x, x + (i1 - i0) / 2 - .009, .11, .34, .12, z - .02, { ...op, sin: 'KB' });
    emisor(4, [i0 + .06, k1 - .004, .2], [i1 - i0 - .12, 0, 0], [0, 0, .06], 1);
    const F = (r0, r1, al, x, yy, zz, m) => malla(cil(r0, r1, al, x, yy + .01, zz, 26), m, op);
    F(.04, .04, .19, .62, .52, .4, 'ropaC'); F(.036, .036, .2, .72, .52, .38, 'madera'); F(.1, .11, .1, .93, .52, .34, 'ropaB'); F(.05, .05, .13, .63, .82, .4, 'ropaB'); F(.045, .045, .11, .76, .82, .4, 'ropaA'); F(.09, .1, .08, .94, .82, .36, 'maceta'); F(.1, .12, .06, .72, 1.1, .34, 'ropaC'); F(.045, .045, .15, .95, 1.1, .38, 'madera'); F(.04, .04, .1, .64, 1.38, .4, 'ropaA'); F(.04, .04, .12, .76, 1.38, .4, 'ropaC'); F(.05, .05, .09, .93, 1.38, .4, 'ropaB');
    for (let i = 0; i < 5; i++) malla(mover(new THREE.SphereGeometry(.036, 18, 12), .6 + i * .042, .375, .34 + (i % 2) * .06), i % 2 ? 'ropaB' : 'planta', op);
    const n = { nodo: bisagra('nevera', 'y', [a, 0, zd - .02], -1.6, 'Nevera') }, pa = { ...n, abierto: true };
    caja('inox', a, b, y + .01, h, z + .006, zd, { ...n, sin: 'K' }); caja('plastico', a + .004, b - .004, y + .014, h - .004, z + .005, z + .006, { ...pa, sin: 'FRLTB' });
    for (const s of [.45, .85, 1.25]) { caja('plastico', a + .05, b - .05, s, s + .012, z - .075, z + .005, { ...pa, sin: 'F' }); caja('plastico', a + .05, b - .05, s + .012, s + .075, z - .075, z - .067, { ...pa, sin: 'B' }); }
    for (const [x, s, m] of [[.62, .45, 'ropaB'], [.72, .45, 'ropaC'], [.84, .85, 'madera'], [.68, .85, 'planta']]) malla(cil(.03, .026, .17, x, s + .012, z - .032, 20), m, pa);
    manija(b - .045, 1.0, zd, 'y', .46, [0, 1], n); caja('grifo', (a + b) / 2 - .03, (a + b) / 2 + .03, 1.62, 1.632, zd, zd + .001, { ...n, sin: 'K' }); }

  /* ---------- zona de ropas: lavadero y lavadora ---------- */
  parte = 'ropas';
  { const a = .004, b = xn0 - .004, y = .70, t = .9, z = zc - .005, q = [.045, .455, .1, .53], xr = .205;
    const tp = (x0, x1, z0, z1, s) => caja('plastico', x0, x1, t - .03, t, z0, z1, { sin: 'KRLBF' + s });
    tp(a, b, 0, q[2], ''); tp(a, q[0], q[2], q[3], ''); tp(q[1], b, q[2], q[3], ''); tp(a, b, q[3], z, '');
    caja('plastico', a, b, y, t, .0, z, { sin: 'KTL' }); caja('plastico', a, b, t, t + .05, 0, .014, { sin: 'KB' });
    hueco('plastico', q[0], q[1], .64, t, q[2], q[3], 'T');
    caja('plastico', q[0], xr, .64, t - .045, q[2], q[3], { sin: 'KLBF' });             // refregadero con estrías
    for (let i = 0; i < 9; i++) malla(mover(new THREE.CylinderGeometry(.0065, .0065, xr - q[0] - .02, 10), (q[0] + xr) / 2, t - .045, q[2] + .045 + i * .0425, 0, 0, Math.PI / 2), 'plastico');
    malla(cil(.024, .024, .003, .34, .64, .32, 24), 'acero');
    { const x = .33, h = 1.09; malla(mover(new THREE.CylinderGeometry(.024, .024, .008, 24), x, h, .004, Math.PI / 2), 'grifo');
      const c = new THREE.CatmullRomCurve3([[x, h, 0], [x, h, .06], [x, h, .12], [x, h - .012, .15], [x, h - .05, .158]].map(q => new THREE.Vector3(...q))); malla(new THREE.TubeGeometry(c, 30, .0105, 14), 'grifo');
      malla(cil(.013, .013, .035, x, h + .004, .07, 18), 'grifo'); malla(mover(new THREE.CapsuleGeometry(.0055, .05, 4, 10), x, h + .042, .07, 0, 0, Math.PI / 2), 'grifo'); }
    cuerpoZ('ropero', a + .009, b - .009, yz, y - .02, .03, zf - d - .002); caja('bajo', a, b, 0, yz - .006, zf - .06, zf - .05, { sin: 'KBLRT' });
    const o = puertaZ('ropero', a, b, yz, y - .008, zf, 'bajo', [a, 0, zf], 'y', -1.5, 'Puerta del lavadero'); manija(b - .04, y - .16, zf, 'y', ALTOM, [0, 1], o);
    const op = { abierto: true, dentro: 'ropero' }; malla(cil(.11, .14, .2, .2, yz, .36, 28), 'ropaA', op); malla(cil(.045, .045, .24, .4, yz, .4, 24), 'ropaB', op); }
  { const x0 = .03, x1 = .585, z0 = zv0, z1 = zv1, y0 = .02, y1 = .85, yc = .43, zm = (z0 + z1) / 2, h = .18, r = .172; construir.lavadora = [x1, yc, zm, r];
    caja('plastico', x0, x1, y0, y1, z0, z1, { sin: 'LBR' }); caja('goma', x0 + .03, x1 - .03, 0, y0, z0 + .03, z1 - .03, { sin: 'LTB' });
    // frente con hueco para la escotilla
    const f = (a, b, c, e) => cara([x1, a, e], [0, 0, c - e], [0, b - a, 0], 'plastico'); f(y0, yc - h, z0, z1); f(yc + h, y1, z0, z1); f(yc - h, yc + h, z0, zm - h); f(yc - h, yc + h, zm + h, z1);
    caja('vidrio', x1, x1 + .002, .755, .815, zm - .03, zm + .16, { sin: 'L' }); malla(mover(new THREE.CylinderGeometry(.026, .029, .022, 36), x1 + .011, .785, zm - .1, 0, 0, -Math.PI / 2), 'acero'); caja('goma', x1, x1 + .0006, .742, .744, z0 + .01, z1 - .01, { sin: 'L' }); caja('goma', x1, x1 + .0006, .744, y1 - .01, zm + .185, zm + .187, { sin: 'L' });
    const giroX = (g, x) => mover(g, x, yc, zm, 0, Math.PI / 2, 0), al = (g) => { const p = g.toNonIndexed(), A = p.attributes; for (const k in A) { const s = A[k].itemSize, v = A[k].array; for (let i = 0; i < v.length; i += 3 * s) for (let q = 0; q < s; q++) { const w = v[i + s + q]; v[i + s + q] = v[i + 2 * s + q]; v[i + 2 * s + q] = w; } } const n = A.normal.array; for (let i = 0; i < n.length; i++) n[i] = -n[i]; return p; };
    malla(giroX(new THREE.RingGeometry(r, h * 1.46, 72, 3), x1 + .004), 'plastico'); malla(mover(new THREE.TorusGeometry(h * 1.46, .004, 8, 72), x1 + .001, yc, zm, 0, Math.PI / 2, 0), 'perfil');
    malla(mover(al(new THREE.CylinderGeometry(r, r, .07, 56, 2, true)), x1 - .034, yc, zm, 0, 0, Math.PI / 2), 'goma');
    // tambor con aspas y ropa
    const R = .225, xt = .14, tb = { nodo: nodo('tambor', { tipo: 'giro', eje: 'x', piv: [0, yc, zm], max: Math.PI * 2, nombre: 'Lavadora' }) };
    malla(mover(al(new THREE.CylinderGeometry(R, R, x1 - .07 - xt, 56, 6, true)), (xt + x1 - .07) / 2, yc, zm, 0, 0, Math.PI / 2), 'acero', tb); malla(giroX(new THREE.CircleGeometry(R, 56), xt), 'acero', tb); malla(giroX(al(new THREE.RingGeometry(r, R, 56, 1)), x1 - .07), 'acero');
    for (let i = 0; i < 3; i++) { const a = i * Math.PI * 2 / 3 + .5; malla(mover(new THREE.CapsuleGeometry(.018, x1 - .2 - xt, 4, 12), (xt + x1 - .07) / 2, yc + Math.sin(a) * (R - .012), zm + Math.cos(a) * (R - .012), 0, 0, Math.PI / 2), 'acero', tb); }
    let s = 11; const az = () => (s = (s * 16807) % 2147483647) / 2147483647;
    ['ropaA', 'ropaC', 'ropaB', 'ropaA', 'ropaC', 'ropaB', 'ropaC'].forEach((m, i) => { const b = new THREE.SphereGeometry(.075, 26, 18), p = b.attributes.position, f1 = az() * 6, f2 = az() * 6; for (let k = 0; k < p.count; k++) { const x = p.getX(k), y = p.getY(k), z = p.getZ(k), q = 1 + .16 * Math.sin(x * 60 + f1) * Math.cos(z * 52 + f2) + .1 * Math.sin(y * 85 + f2); p.setXYZ(k, x * q * 1.15, y * q * .72, z * q); } b.computeVertexNormals();
      const a = -Math.PI / 2 + (i - 3) * .36, rr = .13 - (i % 2) * .035; malla(mover(b, .3 + (i % 3) * .075, yc + Math.sin(a) * rr, zm + Math.cos(a) * rr, az() * 3, az() * 3, 0), m, tb); });
    // puerta redonda; el vidrio lo pone la página
    const n = { nodo: bisagra('lavadora', 'y', [x1 + .02, 0, zm + .235], -1.62, 'Puerta de la lavadora') };
    malla(mover(new THREE.TorusGeometry(r + .026, .026, 18, 72), x1 + .022, yc, zm, 0, Math.PI / 2, 0), 'inox', n); malla(giroX(new THREE.RingGeometry(r - .012, r + .012, 64, 1), x1 + .034), 'negro', { ...n }); malla(giroX(al(new THREE.RingGeometry(r - .012, r + .03, 64, 1)), x1 + .008), 'plastico', { ...n, abierto: true });
    malla(mover(new THREE.CapsuleGeometry(.007, .06, 4, 12), x1 + .05, yc, zm - r - .026), 'negro', n); }

  /* ---------- decoración ---------- */
  parte = 'adornos';
  { const x = 3.12, z = .22, perfil = [[0, 0], [.036, 0], [.047, .012], [.052, .035], [.05, .06], [.044, .082], [.047, .09], [.043, .09], [.04, .08], [0, .078]].map(q => new THREE.Vector2(...q));
    malla(mover(new THREE.LatheGeometry(perfil, 40), x, C, z), 'maceta'); malla(cil(.04, .04, .002, x, C + .078, z, 24), 'tierra');
    let sem = 7; const rnd = () => (sem = (sem * 16807) % 2147483647) / 2147483647;
    const pos = [], hoja = (c, d, l, w, up) => { const s = new THREE.Vector3().crossVectors(d, up).normalize(), m = c.clone().addScaledVector(d, l * .45).addScaledVector(up, l * .08), t = c.clone().addScaledVector(d, l).addScaledVector(up, -l * .1), a = m.clone().addScaledVector(s, w), b = m.clone().addScaledVector(s, -w);
      for (const q of [c, a, m, a, t, m, c, m, b, m, t, b]) pos.push(q.x, q.y, q.z); };
    for (let i = 0; i < 34; i++) { const a = i * 2.4 + rnd() * .6, r = .045 + rnd() * .1, alto = .165 - r * .6 + rnd() * .055, o = new THREE.Vector3(x + Math.cos(a) * .012, C + .08, z + Math.sin(a) * .012), D = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
      const pt = t => o.clone().addScaledVector(D, r * t ** 1.25).add(new THREE.Vector3(0, alto * Math.sin(t * 1.9) / .95, 0));
      malla(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([0, .25, .5, .75, 1].map(pt)), 8, .0008, 4), 'planta');
      for (let k = 3; k <= 15; k++) { const t = k / 15, c = pt(t), dir = pt(Math.min(1, t + .03)).sub(pt(t - .03)).normalize(), S = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize(), up = new THREE.Vector3().crossVectors(S, dir).normalize(), l = .026 * Math.sin(Math.min(1, t * 1.02) * 2.6 + .25) + .005 + rnd() * .004;
        for (const s of [-1, 1]) for (const q of [.15, .75]) hoja(c, S.clone().multiplyScalar(s).addScaledVector(dir, q).normalize(), l * (q > .5 ? .8 : 1), l * .3, up); } }
    const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); gg.computeVertexNormals(); gg.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); malla(gg, 'planta', { doble: true });
    // tabla de madera
    const sh = new THREE.Shape(), a = .15, b = .085, r = .02; sh.moveTo(-a + r, -b); sh.lineTo(a - r, -b); sh.quadraticCurveTo(a, -b, a, -b + r); sh.lineTo(a, b - r); sh.quadraticCurveTo(a, b, a - r, b); sh.lineTo(-a + r, b); sh.quadraticCurveTo(-a, b, -a, b - r); sh.lineTo(-a, .03); sh.quadraticCurveTo(-a - .02, .017, -a - .05, .017); sh.lineTo(-a - .09, .019); sh.absarc(-a - .09, 0, .019, Math.PI / 2, Math.PI * 1.5, false); sh.lineTo(-a - .05, -.017); sh.quadraticCurveTo(-a - .02, -.017, -a, -.03); sh.lineTo(-a, -b + r); sh.quadraticCurveTo(-a, -b, -a + r, -b);
    const ag = new THREE.Path(); ag.absarc(-a - .088, 0, .006, 0, Math.PI * 2, true); sh.holes.push(ag);
    malla(mover(new THREE.ExtrudeGeometry(sh, { depth: .016, bevelEnabled: true, bevelSize: .002, bevelThickness: .002, bevelSegments: 2, curveSegments: 16 }), 2.0, C + .02, .36, Math.PI / 2, 0, -1.4), 'madera'); }


  /* ---------- resto del apartamento: solo se ve desde adentro ---------- */
  parte = 'sala';
  { const S = { d: 26 }, F = { d: 60 }, p = (...a) => caja('pared', ...a), t = (...a) => caja('techo', ...a);
    p(xmax, X1, 0, H, -.1, 0, { sin: 'KRLTB', ...F }); p(-.1, 0, 0, H, zmax, Z1, { sin: 'FKLTB', ...F }); p(0, X1, 0, H, Z1, Z1 + .1, { sin: 'FRLTB', ...S });
    const v0 = .9, v1 = 3.3, w0 = .5, w1 = 2.15; for (const [a, b, c, e] of [[0, w0, 0, Z1], [w1, H, 0, Z1], [w0, w1, 0, v0], [w0, w1, v1, Z1]]) p(X1, X1 + .1, a, b, c, e, { sin: 'FKRTB', ...S });
    for (const z of [v0, (v0 + v1) / 2, v1]) caja('perfil', X1 + .01, X1 + .05, w0, w1, z - .02, z + .02, { sin: 'RTB', ...S }); for (const y of [w0, w1]) caja('perfil', X1 + .01, X1 + .05, y - .02, y + .02, v0, v1, { sin: 'RFK', ...S });
    caja('piso', xmax, X1, -.1, 0, 0, Z1, { sin: 'BKRLF', d: 40 }); caja('piso', 0, xmax, -.1, 0, zmax, Z1, { sin: 'BKRLF', d: 40 });
    zo(xmax, X1, 0, .085, 0, .012, { sin: 'KBRL', ...S }); zo(0, .012, 0, .085, zmax, Z1, { sin: 'LBKF', ...S }); zo(X1 - .012, X1, 0, .085, 0, Z1, { sin: 'RBKF', ...S }); zo(0, X1, 0, .085, Z1 - .012, Z1, { sin: 'FBRL', ...S });
    t(xmax, X1, H, H + .1, 0, Z1, { sin: 'TFKRL', ...F }); t(0, xmax, H, H + .1, zmax, Z1, { sin: 'TFKRL', ...F });
    linea(4.4, 6.9, 1.28, 1); linea(1.0, 3.3, 3.7, 1); linea(4.4, 6.9, 3.7, 1);
    for (const [x, z] of [[4.8, .8], [6.2, .8], [1.4, 4.3], [3.2, 4.3], [5, 4.3], [6.6, 4.3]]) disco(x, H, z, .04, .004, 1, 1);
    // claridad de dia: el ventanal de la sala y el que queda detras de quien mira
    luces.push({ grupo: 5, o: [X1 - .02, w0, v0], U: [0, 0, v1 - v0], V: [0, w1 - w0, 0], pot: 1.6 }, { grupo: 5, o: [7.0, .5, Z1 - .02], U: [-6.2, 0, 0], V: [0, 1.6, 0], pot: 1 });
    emisores.push({ grupo: 5, o: [X1 + .09, w0, v0], U: [0, 0, v1 - v0], V: [0, w1 - w0, 0], parte, ver: 1 }); }

  separar(caras);
  return { caras, mallas, nodos, luces, emisores };
}

// dos caras en el mismo plano y mirando al mismo lado parpadean: la última en construirse se adelanta 0,8 mm, sin cambiar de tamaño
function separar(caras) {
  const hechas = [];
  for (const c of caras) { const n = [1, 2, 0].map((a, k) => { const b = [2, 0, 1][k]; return c.U[a] * c.V[b] - c.U[b] * c.V[a]; }), m = Math.hypot(...n), eje = n.findIndex(x => Math.abs(x) > .9999 * m); if (eje < 0) continue;
    const s = Math.sign(n[eje]), pol = (c.poli || [[0, 0], [1, 0], [1, 1], [0, 1]]).map(([a, b]) => c.o.map((o, k) => o + c.U[k] * a + c.V[k] * b)), mn = [0, 1, 2].map(k => Math.min(...pol.map(p => p[k]))), mx = [0, 1, 2].map(k => Math.max(...pol.map(p => p[k])));
    const yo = { eje, s, mn, mx, nodo: c.nodo, z: c.o[eje] }, k = [0, 1, 2].filter(q => q !== eje), choca = q => q.eje === eje && q.s === s && !(c.nodo && q.nodo === c.nodo) && Math.abs(q.z - yo.z) < .0006 && k.every(j => Math.min(mx[j], q.mx[j]) - Math.max(mn[j], q.mn[j]) > .002);
    for (let v = 0; v < 6 && hechas.some(choca); v++) yo.z += s * .0008;
    if (yo.z !== c.o[eje]) { c.o = [...c.o]; c.o[eje] = yo.z; }
    hechas.push(yo); }
}

// matriz de un nodo abierto en proporción t (0..1)
export function pose(THREE, n, t) {
  const m = new THREE.Matrix4(), a = n.max * t;
  if (n.tipo === 'riel') return m.makeTranslation(n.eje === 'x' ? a : 0, 0, n.eje === 'z' ? a : 0);
  m[{ x: 'makeRotationX', y: 'makeRotationY', z: 'makeRotationZ' }[n.eje]](a);
  return new THREE.Matrix4().makeTranslation(...n.piv).multiply(m).multiply(new THREE.Matrix4().makeTranslation(...n.piv.map(v => -v)));
}

// reparte las caras en el atlas de luz; mismo resultado en Node y en el navegador
export const ATLAS = 2048;
export function atlas(caras) {
  const len = v => Math.hypot(...v), D = 174, dens = c => (c.mat === 'marco' ? 40 : c.mat === 'ranura' ? 60 : c.d || (c.dentro ? 80 : D));
  const it = caras.map((c, i) => ({ i, w: Math.max(2, Math.ceil(len(c.U) * dens(c))), h: Math.max(2, Math.ceil(len(c.V) * dens(c))) }));
  for (const r of it) if (r.h > r.w) { r.giro = true; [r.w, r.h] = [r.h, r.w]; }
  it.sort((a, b) => b.h - a.h || b.w - a.w || a.i - b.i);
  const est = []; let y = 0;
  for (const r of it) { const w = r.w + 4, h = r.h + 4; let e = est.find(s => s.h >= h && s.x + w <= ATLAS);
    if (!e) { e = { x: 0, y, h }; est.push(e); y += h; }
    r.x = e.x + 2; r.y = e.y + 2; e.x += w; }
  if (y > ATLAS) throw Error('atlas lleno: ' + y);
  const out = []; for (const r of it) out[r.i] = r; out.alto = y; return out;
}
