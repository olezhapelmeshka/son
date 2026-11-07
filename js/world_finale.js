'use strict';
// Финал: под саркофагом — центр активной зоны. Коридор, зал с ураном и кориумом,
// опрокинутая крышка реактора, две бронзовые статуи с руками на шарнирах, гора черепов и касок,
// луч света сверху. Всё строится в локальных координатах группы, поставленной в точку F.
(function () {
  const G = window.G;
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const P = () => G.props;
  const FIN = (G.fin = {});
  const F = V(183, -120, 470);
  FIN.F = F;
  FIN.w = (x, y, z) => V(F.x + x, F.y + y, F.z + z); // локальное → мировое
  const col = (x0, y0, z0, x1, y1, z1, s) => G.col.add(F.x + x0, F.y + y0, F.z + z0, F.x + x1, F.y + y1, F.z + z1, s);

  G.buildFinale = function (scene) {
    G.mat('bronzeD', { map: 'bronze', spec: 0.45, shin: 26, side: 'double' });
    G.mat('beamMat', { map: 'beam', additive: true, unlit: true, side: 'double', fogMul: 0.25, color: 0xd8e6c8 });
    G.mat('holeSky', { color: 0xe4ecd8, unlit: true, fogMul: 0.1 });
    G.mat('shaftMat', { map: 'beam', additive: true, unlit: true, side: 'double', fogMul: 0.35, color: 0x5a6452 });
    G.mat('lampLit', { color: 0xfff0c8, unlit: true, fogMul: 0.3 });
    G.mat('finWall', { map: 'concreteDark', color: 0xaaaca2 });
    G.mat('candleWax', { color: 0xe8dcc0 });
    G.mat('flame', { color: 0xffc070, unlit: true });
    G.mat('skullCore', { map: 'bone', color: 0x6a6258 });
    G.mat('grating', { map: 'grating', alphaTest: 0.5, side: 'double', color: 0xa8a69a });
    G.mat('hazard', { map: 'hazard', color: 0x8a8a84 });
    for (const t of ['stencil_2172', 'stencil_bshu', 'stencil_pvk']) G.mat(t, { map: t, transparent: true, alphaTest: 0.3, polyOffset: true, color: 0x9a9890 });
    const grp = new THREE.Group();
    grp.name = 'finale';
    grp.position.copy(F);
    scene.add(grp);
    FIN.group = grp;
    FIN.glows = new G.Glows(440);
    grp.add(FIN.glows.points);
    let b = new G.Builder(); buildRooms(b, grp); b.build(grp);
    b = new G.Builder(); buildCore(b, grp); b.build(grp);
    b = new G.Builder(); buildMound(b, grp); b.build(grp);
    buildStatues(grp);
    buildBeam(grp);
    FIN.spawn = { pos: FIN.w(0, 0, -42), yaw: Math.PI };
    FIN.mound = FIN.w(0, 0, 19);
    grp.visible = false;
  };

  // ---------------------------------------------------------------- помощники объёма
  const PIT = { x0: 9, x1: 14, z0: -9, z1: -4 }; // шахта в полу зала
  const inPit = (x, z, m) => x > PIT.x0 - m && x < PIT.x1 + m && z > PIT.z0 - m && z < PIT.z1 + m;
  FIN.inPit = inPit;
  // базис «вдоль отрезка»: локальная z — по AB
  function along(A, B, upHint) {
    const z = new THREE.Vector3().subVectors(B, A);
    const L = z.length();
    z.divideScalar(L || 1);
    const up = upHint || (Math.abs(z.y) > 0.9 ? V(1, 0, 0) : V(0, 1, 0));
    const x = new THREE.Vector3().crossVectors(up, z).normalize();
    const y = new THREE.Vector3().crossVectors(z, x);
    return { M: new THREE.Matrix4().makeBasis(x, y, z).setPosition(A), L, x, y, z };
  }
  function boxAlong(b, mat, A, B, w, h, o, up) {
    const r = along(A, B, up);
    P().bx(b, mat, r.M, -w / 2, -h / 2, 0, w / 2, h / 2, r.L, o);
    return r;
  }
  // двутавр между точками
  function iBeam(b, mat, A, B, Hh, Wf, o, up) {
    const r = along(A, B, up);
    const t = 0.035;
    P().bx(b, mat, r.M, -Wf / 2, Hh / 2 - t, 0, Wf / 2, Hh / 2, r.L, o);
    P().bx(b, mat, r.M, -Wf / 2, -Hh / 2, 0, Wf / 2, -Hh / 2 + t, r.L, o);
    P().bx(b, mat, r.M, -0.02, -Hh / 2 + t, 0, 0.02, Hh / 2 - t, r.L, o);
    return r;
  }
  // откосы проёма: стена вдоль z (толщина по x) и стена вдоль x (толщина по z)
  function jambX(b, z0, z1, y0, y1, xA, xB, mat, o) {
    b.box(mat, xA, y0, z0 - 0.02, xB, y1, z0, Object.assign({}, o, { only: 'pz' }));
    b.box(mat, xA, y0, z1, xB, y1, z1 + 0.02, Object.assign({}, o, { only: 'nz' }));
    b.box(mat, xA, y1, z0, xB, y1 + 0.02, z1, Object.assign({}, o, { only: 'ny' }));
  }
  function jambZ(b, x0, x1, y0, y1, zA, zB, mat, o) {
    b.box(mat, x0 - 0.02, y0, zA, x0, y1, zB, Object.assign({}, o, { only: 'px' }));
    b.box(mat, x1, y0, zA, x1 + 0.02, y1, zB, Object.assign({}, o, { only: 'nx' }));
    b.box(mat, x0, y1, zA, x1, y1 + 0.02, zB, Object.assign({}, o, { only: 'ny' }));
  }
  // труба с фланцами
  function pipe(b, mat, A, B, r, o, step) {
    b.cyl(mat, A.x, A.y, A.z, B.x, B.y, B.z, r, r, 10, o);
    if (!step) return;
    const d = A.distanceTo(B), n = Math.max(1, Math.round(d / step));
    const dir = new THREE.Vector3().subVectors(B, A).normalize().multiplyScalar(0.045);
    for (let i = 1; i < n; i++) {
      const p = new THREE.Vector3().lerpVectors(A, B, i / n);
      b.cyl('darkMetal', p.x - dir.x, p.y - dir.y, p.z - dir.z, p.x + dir.x, p.y + dir.y, p.z + dir.z, r * 1.4, r * 1.4, 10, o);
    }
  }
  // штурвал задвижки: обод и три спицы в плоскости, перпендикулярной n
  function handwheel(b, p, n, r, o) {
    const nn = n.clone().normalize();
    const g = new THREE.TorusGeometry(r, Math.max(0.012, r * 0.08), 5, 16);
    const q = new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), nn);
    b.geo('darkMetal', g, new THREE.Matrix4().compose(p, q, V(1, 1, 1)), o);
    g.dispose();
    const u = V(1, 0, 0).applyQuaternion(q), w = V(0, 1, 0).applyQuaternion(q);
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2;
      const e2 = p.clone().addScaledVector(u, Math.cos(a) * r).addScaledVector(w, Math.sin(a) * r);
      b.cyl('darkMetal', p.x, p.y, p.z, e2.x, e2.y, e2.z, r * 0.05, r * 0.05, 4, o);
    }
  }
  // подвесной светильник (плафон-колпак)
  function lamp(b, lines, x, yTop, y, z, o) {
    lines.push(V(x, yTop, z), V(x, y + 0.14, z));
    b.cyl('darkMetal', x, y + 0.14, z, x, y, z, 0.04, 0.2, 10, o);
    const g = new THREE.SphereGeometry(0.11, 8, 4, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
    b.geo('lampGlass', g, G.mtx(x, y + 0.02, z, 0), o);
    g.dispose();
  }
  // арматура из рваного края
  function rebar(b, R, p, dir, n, len, o) {
    for (let i = 0; i < n; i++) {
      const q = p.clone().add(V((R() - 0.5) * 0.5, (R() - 0.5) * 0.3, (R() - 0.5) * 0.5));
      const e2 = q.clone().addScaledVector(dir, len * (0.4 + R() * 0.8)).add(V((R() - 0.5) * 0.3, -R() * 0.3, (R() - 0.5) * 0.3));
      b.cyl('rust', q.x, q.y, q.z, e2.x, e2.y, e2.z, 0.014, 0.012, 4, o);
    }
  }

  // ---------------------------------------------------------------- коридор и зал
  // Объём как в настоящих помещениях блока: пилястры и ниши с пучками труб на кронштейнах, кабельные
  // лотки, короб вентиляции, решётка над кабельным каналом, гермодверь, боковая насосная, пролом в
  // соседнее помещение; в зале — ярусы галерей, мостовой кран, рухнувшие балки и плиты, шкафы,
  // шахта в полу, рёбра перекрытия, свисающие кабели.
  function buildRooms(b, grp) {
    const room = G.hosp.room, plane = G.hosp.plane;
    const R = G.rng(9090);
    const lines = [];
    // ====================== коридор (проход x ±1.6 свободен; стены отодвинуты до ±2.7)
    const CX = 2.7, CY = 4.0, CZ0 = -44, CZ1 = -22.6;
    const DOOR = [-35.8, -34.3], GAP = [-27.1, -24.9];
    const cSky = G.roomSky(0.12, [{ x: 0, y: 2, z: -22, dx: 0, dy: 0, dz: -1, k: 0.3, r: 7 }]);
    const cCol = G.roomAO(-CX, 0, CZ0, CX, CY, CZ1, 0.55);
    const co = { sky: cSky, color: cCol };
    const cWalls = [{ mat: 'finWall', to: 1.2 }, { mat: 'wallCorr', to: 99 }];
    room(b, { x0: -CX, x1: CX, z0: CZ0, z1: CZ1, y0: 0, y1: CY, floor: null, ceil: 'finWall', walls: cWalls, skip: 's',
      holes: { w: [[DOOR[0], DOOR[1], 0, 2.4]], e: [[GAP[0], GAP[1], 0.5, 3.1]] }, sky: cSky, color: cCol, seg: 0.6 });
    // торец у зала и откосы проёма до стены зала
    plane(b, 'nz', CZ1, -CX, CX, 0, CY, [[-1.6, 1.6, 0, 3.6]], cWalls, co);
    jambZ(b, -1.6, 1.6, 0, 3.6, CZ1, -22, 'finWall', co);
    // пол вокруг кабельного канала
    const fo = Object.assign({}, co, { only: 'py', uv: 0.5 });
    const TX = 0.7, TZ0 = -43.5, TZ1 = -23.2;
    b.box('finWall', -CX, -0.2, CZ0, -TX, 0, CZ1, fo);
    b.box('finWall', TX, -0.2, CZ0, CX, 0, CZ1, fo);
    b.box('finWall', -TX, -0.2, CZ0, TX, 0, TZ0, fo);
    b.box('finWall', -TX, -0.2, TZ1, TX, 0, CZ1, fo);
    b.box('finWall', -1.6, -0.2, CZ1, 1.6, 0, -22, fo);
    b.box('finWall', -2.9, -0.2, DOOR[0], -CX, 0, DOOR[1], fo);
    // канал: стенки, вода на дне, трубы на опорах, сверху решётка
    const to = { sky: 0.02, color: [0.42, 0.42, 0.4] };
    b.box('finWall', -TX - 0.02, -0.7, TZ0, -TX, 0, TZ1, Object.assign({}, to, { only: 'px' }));
    b.box('finWall', TX, -0.7, TZ0, TX + 0.02, 0, TZ1, Object.assign({}, to, { only: 'nx' }));
    b.box('finWall', -TX, -0.7, TZ0 - 0.02, TX, 0, TZ0, Object.assign({}, to, { only: 'pz' }));
    b.box('finWall', -TX, -0.7, TZ1, TX, 0, TZ1 + 0.02, Object.assign({}, to, { only: 'nz' }));
    b.box('puddle', -TX, -0.72, TZ0, TX, -0.7, TZ1, { only: 'py', sky: 0.05 });
    for (const [x, y, r] of [[-0.38, -0.5, 0.12], [0.08, -0.54, 0.09], [0.44, -0.4, 0.07]]) b.cyl(r > 0.1 ? 'rust' : 'darkMetal', x, y, TZ0, x, y, TZ1, r, r, 8, to);
    for (let z = TZ0 + 1.2; z < TZ1; z += 2.4) b.box('darkMetal', -TX, -0.64, z - 0.05, TX, -0.6, z + 0.05, to);
    b.box('grating', -TX - 0.04, -0.04, TZ0, TX + 0.04, 0, TZ1, { only: 'py', sky: 0.06, color: cCol, uv: 1.6 });
    for (const x of [-TX, TX]) b.box('darkMetal', x - 0.05, -0.06, TZ0, x + 0.05, 0.006, TZ1, co);
    // пилястры и балки перекрытия через 3 м
    const wo = Object.assign({ uv: 0.5 }, co);
    for (let z = CZ0 + 1.5; z < CZ1 - 0.5; z += 3) {
      b.box('finWall', -CX, CY - 0.45, z - 0.25, CX, CY, z + 0.25, wo);
      b.box('finWall', -CX, 0, z - 0.3, -CX + 0.5, CY - 0.45, z + 0.3, wo);
      b.box('finWall', CX - 0.5, 0, z - 0.3, CX, CY - 0.45, z + 0.3, wo);
    }
    // трубы вдоль стен (в нишах между пилястрами), кронштейны, уходы в стену у проёмов
    const run = (x, y, r, mat, gaps, flange) => {
      let z = CZ0;
      const xs = Math.sign(x) * CX;
      for (const g of (gaps || []).concat([[CZ1, CZ1]])) {
        const za = z, zb = Math.min(g[0] - 0.25, CZ1);
        if (zb > za + 0.3) {
          pipe(b, mat, V(x, y, za), V(x, y, zb), r, co, flange);
          if (zb < CZ1) b.cyl(mat, x, y, zb, xs, y, zb, r, r, 10, co);
          if (za > CZ0) b.cyl(mat, x, y, za, xs, y, za, r, r, 10, co);
          for (let zz = za + 0.75; zz < zb; zz += 1.5) b.box('darkMetal', Math.min(x, xs), y - r - 0.04, zz - 0.03, Math.max(x, xs), y - r, zz + 0.03, co);
        }
        z = g[1] + 0.25;
      }
    };
    run(-2.45, 3.15, 0.16, 'paintGreen', [], 3);
    run(-2.45, 2.75, 0.12, 'rust', [], 0);
    run(-2.45, 1.25, 0.09, 'paintGray', [DOOR], 0);
    run(2.45, 3.4, 0.18, 'paintGray', [], 3);
    run(2.45, 0.3, 0.12, 'rust', [], 0);
    run(2.45, 1.65, 0.1, 'paintGreen', [GAP], 0);
    run(2.45, 2.2, 0.08, 'darkMetal', [GAP], 0);
    // задвижки со штурвалами
    for (const z of [-40.2, -31.2]) {
      b.cyl('paintGreen', 2.45, 1.65, z, 2.0, 1.65, z, 0.12, 0.12, 10, co);
      b.box('paintGreen', 1.86, 1.48, z - 0.16, 2.06, 1.82, z + 0.16, co);
      b.cyl('darkMetal', 1.86, 1.65, z, 1.7, 1.65, z, 0.02, 0.02, 4, co);
      handwheel(b, V(1.7, 1.65, z), V(-1, 0, 0), 0.2, co);
    }
    // кабельные лотки под балками; восточный обрушен у z -31…-29
    for (const s of [-1, 1]) {
      const segs = s < 0 ? [[CZ0, CZ1]] : [[CZ0, -31.6], [-29.2, CZ1]];
      for (const [za, zb] of segs) {
        b.box('darkMetal', s > 0 ? 1.35 : -2.05, 3.46, za, s > 0 ? 2.05 : -1.35, 3.5, zb, co);
        for (const xl of s > 0 ? [1.35, 2.03] : [-2.05, -1.37]) b.box('darkMetal', xl, 3.5, za, xl + 0.02, 3.58, zb, co);
        for (let k = 0; k < 4; k++) { const xc = s * (1.45 + k * 0.15); b.cyl('rubber', xc, 3.53, za, xc, 3.53, zb, 0.022, 0.022, 4, co); }
      }
    }
    const fall = boxAlong(b, 'darkMetal', V(1.7, 3.48, -31.6), V(0.95, 0.06, -29.3), 0.7, 0.05, co);
    for (let k = 0; k < 4; k++) G.sagLine(lines, V(1.45 + k * 0.15, 3.53, -31.6), V(0.8 + k * 0.12, 0.04, -28.9 + k * 0.2), 0.4, 6);
    col(0.55, 0, -29.8, 1.45, 0.5, -28.8);
    // короб вентиляции под потолком у западной стены
    b.box('paintGray', -2.1, 2.98, CZ0, -1.2, 3.42, CZ1, co);
    for (let z = CZ0 + 1; z < CZ1; z += 2) b.box('darkMetal', -2.14, 2.94, z - 0.04, -1.16, 3.46, z + 0.04, co);
    // гермодверь в северном торце
    b.box('darkMetal', -1.15, 0, CZ0, 1.15, 2.55, CZ0 + 0.14, co);
    b.box('paintGray', -0.9, 0.12, CZ0 + 0.14, 0.9, 2.3, CZ0 + 0.24, co);
    for (const [x, y] of [[-0.95, 0.55], [-0.95, 1.85], [0.95, 0.55], [0.95, 1.85]]) b.box('darkMetal', x - 0.1, y - 0.07, CZ0 + 0.14, x + 0.1, y + 0.07, CZ0 + 0.3, co);
    b.cyl('darkMetal', 0, 1.25, CZ0 + 0.24, 0, 1.25, CZ0 + 0.42, 0.03, 0.03, 4, co);
    handwheel(b, V(0, 1.25, CZ0 + 0.42), V(0, 0, 1), 0.3, co);
    // подвесные светильники; у входа один ещё мигает
    for (const z of [-40, -34, -28]) lamp(b, lines, 0, CY, 3.2, z, co);
    G.addLight({ pos: FIN.w(0, 3.0, -40), color: 0xb8c4b4, intensity: 0.55, range: 8, flicker: 0.6, tag: 'fin' });
    FIN.glows.add(V(0, 3.18, -40), 0xc8d4c4, 0.5, 0.6, 1.0);
    // красная аварийная лампа
    b.box('redLamp', -0.12, 3.85, -33.1, 0.12, 4.0, -32.9);
    FIN.redLamp = G.addLight({ pos: FIN.w(0, 3.6, -33), color: 0xff3020, intensity: 0.9, range: 9, flicker: 0.5, tag: 'fin' });
    // трафареты и знаки
    b.sign('stencil_2172', -CX + 0.01, 2.55, -23.5, Math.PI / 2, 0.7, 0.35, co);
    b.sign('stencil_bshu', CX - 0.01, 2.5, -41.0, -Math.PI / 2, 0.9, 0.24, co);
    b.sign('sign_rad', -2.19, 1.75, -36.5, Math.PI / 2, 0.4, 0.4, co);
    // мусор: обломки у стен, упавшая потолочная панель, опрокинутый шкаф, каска, противогаз, бумаги
    for (let i = 0; i < 16; i++) {
      const s = R() < 0.5 ? -1 : 1, z = CZ0 + 1 + R() * 20, sz = 0.08 + R() * 0.16;
      P().bx(b, 'finWall', G.mtxE(s * (1.85 + R() * 0.3), sz * 0.4, z, R(), R() * 6, R()), -sz, -sz * 0.5, -sz, sz, sz * 0.5, sz, co);
    }
    P().bx(b, 'finWall', G.mtxE(1.25, 0.07, -37.2, 0.06, 0.3, 0.12), -0.6, -0.04, -0.9, 0.6, 0.04, 0.9, co);
    P().bx(b, 'paintGray', G.mtx(-1.75, 0, -26.2, 0.08), -0.32, 0, -1.0, 0.32, 0.62, 1.0, co);
    col(-2.15, 0, -27.3, -1.35, 0.62, -25.1);
    P().helmet(b, G.mtxE(-1.9, 0.02, -36.6, 0.2, 1.2, 0.1, 1.15));
    P().gasmask(b, G.mtxE(-1.5, 0.1, -33.4, -1.3, 2.0, 0));
    for (let i = 0; i < 9; i++) b.box('paper', -1.4 + R() * 2.8, 0.004, CZ0 + 3 + R() * 17, -1.2 + R() * 2.8, 0.006, CZ0 + 3.3 + R() * 17, co);
    // коллизии коридора
    col(-CX - 0.15, 0, CZ0 - 0.2, -2.25, CY, DOOR[0]);
    col(-CX - 0.15, 0, DOOR[1], -2.25, CY, CZ1);
    col(2.25, 0, CZ0 - 0.2, CX + 0.15, CY, CZ1);
    col(-CX, 0, CZ0 - 0.2, CX, CY, CZ0 + 0.3);
    col(-CX, 0, CZ1, -1.6, CY, -22);
    col(1.6, 0, CZ1, CX, CY, -22);

    // ====================== насосная (дверной проём в западной стене)
    const PR = { x0: -9, x1: -2.9, z0: -38.5, z1: -30.5, y1: 4.4 };
    const pSky = G.roomSky(0.02, [{ x: -2.8, y: 1.2, z: -35, dx: -1, dy: 0, dz: 0, k: 0.1, r: 2.5 }]);
    const pCol = G.roomAO(PR.x0, 0, PR.z0, PR.x1, PR.y1, PR.z1, 0.6);
    const po = { sky: pSky, color: pCol };
    room(b, { x0: PR.x0, x1: PR.x1, z0: PR.z0, z1: PR.z1, y0: 0, y1: PR.y1, floor: 'finWall', ceil: 'finWall',
      walls: [{ mat: 'tilesWhite', to: 1.6 }, { mat: 'wallCorr', to: 99 }], holes: { e: [[DOOR[0], DOOR[1], 0, 2.4]] }, sky: pSky, color: pCol, seg: 0.5 });
    jambX(b, DOOR[0], DOOR[1], 0, 2.4, -2.9, -CX, 'finWall', co);
    const pmx = -6.0, pmz = -34.5;
    b.box('concrete', pmx - 0.8, 0, pmz - 1.6, pmx + 0.8, 0.45, pmz + 1.7, po);
    b.box('paintGreen', pmx - 0.45, 0.45, pmz - 1.2, pmx + 0.45, 0.62, pmz - 0.3, po);
    b.cyl('paintGreen', pmx, 1.15, pmz - 1.4, pmx, 1.15, pmz - 0.1, 0.62, 0.62, 18, Object.assign({ caps: true }, po));
    b.cyl('darkMetal', pmx, 1.12, pmz - 0.1, pmx, 1.12, pmz + 0.3, 0.24, 0.24, 10, po);
    b.cyl('paintGray', pmx, 1.1, pmz + 0.3, pmx, 1.1, pmz + 1.6, 0.55, 0.55, 16, Object.assign({ caps: true }, po));
    for (let k = 0; k < 6; k++) { const z = pmz + 0.45 + k * 0.2; b.cyl('paintGray', pmx, 1.1, z, pmx, 1.1, z + 0.05, 0.6, 0.6, 16, po); }
    b.box('paintGray', pmx - 0.5, 0.45, pmz + 0.4, pmx + 0.5, 0.6, pmz + 1.5, po);
    pipe(b, 'paintGreen', V(pmx, 1.7, pmz - 0.75), V(pmx, PR.y1, pmz - 0.75), 0.26, po, 1.2);
    b.box('paintGreen', pmx - 0.32, 2.6, pmz - 1.07, pmx + 0.32, 3.15, pmz - 0.43, po);
    b.cyl('darkMetal', pmx, 3.15, pmz - 0.75, pmx, 3.65, pmz - 0.75, 0.03, 0.03, 4, po);
    handwheel(b, V(pmx, 3.66, pmz - 0.75), V(0, 1, 0), 0.32, po);
    pipe(b, 'rust', V(pmx, 1.15, pmz - 1.4), V(pmx, 1.15, PR.z0), 0.3, po, 1.4);
    for (const [y, r] of [[3.95, 0.15], [3.6, 0.11]]) pipe(b, 'rust', V(PR.x0, y, -31.2), V(PR.x1, y, -31.2), r, po, 2);
    // шкаф с приоткрытой дверцей, пульт с приборами, лестница, стул, бумаги
    b.box('paintGray', PR.x0, 0, -37.6, PR.x0 + 0.6, 2.0, -36.4, po);
    b.box('black', PR.x0 + 0.58, 0.1, -37.55, PR.x0 + 0.6, 1.9, -36.45, { only: 'px' });
    for (let k = 0; k < 5; k++) b.box('plasticDark', PR.x0 + 0.45, 0.3 + k * 0.32, -37.4, PR.x0 + 0.58, 0.5 + k * 0.32, -36.6, po);
    P().bx(b, 'paintGray', G.mtx(PR.x0 + 0.62, 0.05, -37.6, 0.95), 0, 0, 0, 0.03, 1.9, 1.2, po);
    b.box('paintGray', -8.2, 0, PR.z0, -5.0, 0.95, PR.z0 + 0.6, po);
    b.box('paintGray', -8.2, 0.95, PR.z0, -5.0, 2.1, PR.z0 + 0.2, po);
    for (let k = 0; k < 6; k++) {
      const x = -7.85 + k * 0.52, y = 1.55 + (k % 2) * 0.25;
      b.cyl('chrome', x, y, PR.z0 + 0.2, x, y, PR.z0 + 0.25, 0.09, 0.09, 12, Object.assign({ caps: true }, po));
      b.box('paper', x - 0.065, y - 0.065, PR.z0 + 0.252, x + 0.065, y + 0.065, PR.z0 + 0.255, po);
    }
    const lm = G.mtxE(-4.3, 0.04, -31.3, 0, 1.45, 0.12);
    for (const zz of [-0.22, 0.22]) P().bx(b, 'woodDark', lm, -1.4, 0, zz - 0.03, 1.4, 0.06, zz + 0.03, po);
    for (let k = 0; k < 9; k++) P().bx(b, 'woodDark', lm, -1.25 + k * 0.31, 0.01, -0.22, -1.22 + k * 0.31, 0.05, 0.22, po);
    P().chair(b, G.mtxE(-4.1, 0.22, -37.2, 1.45, 0.7, 0.1), { sky: pSky });
    for (let i = 0; i < 6; i++) b.box('paper', PR.x0 + 1 + R() * 4, 0.004, PR.z0 + 1 + R() * 6, PR.x0 + 1.25 + R() * 4, 0.006, PR.z0 + 1.3 + R() * 6, po);
    lamp(b, lines, -6, PR.y1, 3.55, -32.6, po);
    G.addLight({ pos: FIN.w(-6, 3.35, -32.6), color: 0xc4d0c4, intensity: 0.38, range: 7, flicker: 0.75, tag: 'fin' });
    FIN.glows.add(V(-6, 3.5, -32.6), 0xc8d4c4, 0.45, 0.75, 1.0);
    FIN.glows.add(V(pmx + 0.3, 0.52, pmz - 1.0), 0x62ff3c, 0.7, 0.3, 1.4);
    col(PR.x0 - 0.15, 0, PR.z0 - 0.15, PR.x0, PR.y1, PR.z1 + 0.15);
    col(PR.x0, 0, PR.z0 - 0.15, PR.x1, PR.y1, PR.z0);
    col(PR.x0, 0, PR.z1, PR.x1, PR.y1, PR.z1 + 0.15);
    col(pmx - 0.8, 0, pmz - 1.65, pmx + 0.8, 1.75, pmz + 1.7);
    col(pmx - 0.35, 0, PR.z0, pmx + 0.35, 1.5, pmz - 1.6);
    col(PR.x0, 0, -37.6, PR.x0 + 0.65, 2.0, -36.4);
    col(-8.2, 0, PR.z0, -5.0, 0.95, PR.z0 + 0.6);

    // ====================== соседнее помещение за проломом (тёмное, не пройти)
    const EV = { x0: 2.9, x1: 5.8, z0: -28.8, z1: -23.2 };
    const eSky = G.roomSky(0.008, []);
    const eo = { sky: eSky, color: [0.36, 0.36, 0.35] };
    room(b, { x0: EV.x0, x1: EV.x1, z0: EV.z0, z1: EV.z1, y0: 0, y1: CY, floor: 'finWall', ceil: 'finWall', walls: 'finWall',
      holes: { w: [[GAP[0], GAP[1], 0.5, 3.1]] }, sky: eSky, color: [0.36, 0.36, 0.35], seg: 0.6 });
    jambX(b, GAP[0], GAP[1], 0.5, 3.1, CX, EV.x0, 'finWall', co);
    b.box('finWall', CX, 0.48, GAP[0], EV.x0, 0.5, GAP[1], Object.assign({}, co, { only: 'py' }));
    for (const [x, z, r] of [[3.6, -27.9, 0.22], [4.4, -27.5, 0.16], [5.2, -26.2, 0.25], [3.8, -24.1, 0.18], [4.9, -23.8, 0.14]]) pipe(b, 'rust', V(x, 0, z), V(x, CY, z), r, eo, 1.3);
    pipe(b, 'darkMetal', V(EV.x0, 2.6, -25.9), V(EV.x1, 2.6, -25.9), 0.2, eo, 1.2);
    iBeam(b, 'rust', V(5.6, 0.1, -28.4), V(3.2, 3.9, -23.6), 0.4, 0.22, eo);
    for (let i = 0; i < 10; i++) { const sz = 0.15 + R() * 0.35; P().bx(b, 'finWall', G.mtxE(3.4 + R() * 2.2, sz * 0.3, -28.4 + R() * 5, R(), R() * 6, R()), -sz, -sz * 0.5, -sz, sz, sz * 0.5, sz, eo); }
    for (let i = 0; i < 16; i++) {
      const t = i / 16, per = 2 * (GAP[1] - GAP[0]) + 2 * 2.6;
      let d = t * per, z, y;
      if (d < GAP[1] - GAP[0]) { z = GAP[0] + d; y = 3.1; } else if ((d -= GAP[1] - GAP[0]) < 2.6) { z = GAP[1]; y = 3.1 - d; } else if ((d -= 2.6) < GAP[1] - GAP[0]) { z = GAP[1] - d; y = 0.5; } else { d -= GAP[1] - GAP[0]; z = GAP[0]; y = 0.5 + d; }
      const sz = 0.1 + R() * 0.16;
      P().bx(b, 'finWall', G.mtxE(CX + 0.05, y, z, R(), R(), R()), -sz, -sz, -sz, sz, sz, sz, co);
    }
    rebar(b, R, V(CX + 0.1, 3.05, -26), V(0, -0.6, 0.1), 5, 0.5, co);
    rebar(b, R, V(CX + 0.1, 1.8, GAP[0] + 0.05), V(0, 0, 1), 4, 0.4, co);
    rebar(b, R, V(CX + 0.1, 1.8, GAP[1] - 0.05), V(0, 0, -1), 4, 0.4, co);
    FIN.glows.add(V(5.0, 0.3, -25.6), 0x62ff3c, 1.1, 0.3, 1.4);
    col(CX, 0, GAP[0], EV.x0 + 0.05, CY, GAP[1]);

    // ====================== зал
    const HX = 22, Z0 = -22, Z1 = 34, H = 30;
    // щели в перекрытии: косые лучи серого дневного света (t — щель на потолке, f — пятно на полу)
    const SHAFTS = [
      { t: V(-9.5, H - 0.05, -9), f: V(-13.5, 0, -2.5), w: 0.32 },
      { t: V(10.5, H - 0.05, 28), f: V(14.5, 0, 22.5), w: 0.4 },
      { t: V(-3.5, H - 0.05, 0.5), f: V(-6.2, 0, 4.2), w: 0.18 },
    ];
    // рабочие лампы: [x, y, z у стены, нормаль nx, nz, цвет, сила, мигание]
    const WORK = [
      [-HX + 1.2, 12.2, 20, 1, 0, 0xd8cca4, 0.8, 0.12],
      [HX - 1.2, 12.2, -7, -1, 0, 0xd8cca4, 0.65, 0.55],
      [-8, 8.2, Z0, 0, 1, 0xbcc8bc, 0.55, 0.25],
      [HX - 1.2, 19.6, 29, -1, 0, 0xd0c49c, 0.5, 0.2],
      [-HX + 1.2, 19.6, -16, 1, 0, 0xbcc8bc, 0.5, 0.35],
      [6, 8.2, Z1, 0, -1, 0xd8cca4, 0.6, 0.15],
    ];
    const hSky = G.roomSky(0.2, [{ x: 0, y: 29, z: 19, dx: 0, dy: -1, dz: 0, k: 2.2, r: 24 },
      ...SHAFTS.map((sh) => ({ x: sh.f.x, y: 0.6, z: sh.f.z, k: 2.6 * sh.w, r: 2.8 })),
      ...WORK.map(([x, y, z, nx, nz, , k]) => ({ x: x + nx * 0.7, y: y - 0.4, z: z + nz * 0.7, k: 2.2 * k, r: 5.5 })),
      { x: -HX + 1.75, y: 6.4, z: -7, k: 0.5, r: 3.5 }, { x: HX - 1.75, y: 6.4, z: 11, k: 0.5, r: 3.5 }]);
    const hAO = G.roomAO(-HX, 0, Z0, HX, H, Z1, 0.5);
    // запечённые пятна света (умножают цвет вершины): лампы, пятна под лучами, красные аварийные огни
    const POOLS = [
      ...WORK.map(([x, y, z, nx, nz, c, k]) => ({ p: V(x + nx * 0.7, y - 0.3, z + nz * 0.7), c: new THREE.Color(c), a: 3.2 * k, r: 4.5 })),
      ...SHAFTS.map((sh) => ({ p: V(sh.f.x, 0.4, sh.f.z), c: new THREE.Color(0xdce6cc), a: 7 * sh.w, r: 1.9 })),
      { p: V(-HX + 1.75, 6.4, -7), c: new THREE.Color(0xff4a30), a: 1.6, r: 3 },
      { p: V(HX - 1.75, 6.4, 11), c: new THREE.Color(0xff4a30), a: 1.6, r: 3 },
    ];
    const hCol = (x, y, z, nx, ny, nz) => {
      const ao = hAO(x, y, z)[0];
      let r = 1, g = 1, bl = 1;
      for (const L of POOLS) {
        const dx = L.p.x - x, dy = L.p.y - y, dz = L.p.z - z, d2 = dx * dx + dy * dy + dz * dz;
        const face = nx === undefined ? 1 : Math.max(0, (nx * dx + ny * dy + nz * dz) / (Math.sqrt(d2) + 1e-4)) * 0.8 + 0.2;
        const k = L.a * face / (1 + d2 / (L.r * L.r));
        r += k * L.c.r; g += k * L.c.g; bl += k * L.c.b;
      }
      return [ao * r, ao * g, ao * bl];
    };
    const ho = { sky: hSky, color: hCol };
    const NICH = [-11.5, 6.5, 24.5];
    room(b, { x0: -HX, x1: HX, z0: Z0, z1: Z1, y0: 0, y1: H, floor: null, ceil: null, walls: 'finWall',
      holes: { n: [[-1.6, 1.6, 0, 3.6]], w: NICH.map((z) => [z - 1.5, z + 1.5, 11, 14]), e: NICH.map((z) => [z - 1.5, z + 1.5, 11, 14]) },
      sky: hSky, color: hCol, seg: 2, uv: 0.25, floorUV: 0.3 });
    // пол с шахтой
    const hfo = { only: 'py', sky: hSky, color: hCol, uv: 0.3, seg: 2 };
    b.box('finWall', -HX, -0.2, Z0, HX, 0, PIT.z0, hfo);
    b.box('finWall', -HX, -0.2, PIT.z1, HX, 0, Z1, hfo);
    b.box('finWall', -HX, -0.2, PIT.z0, PIT.x0, 0, PIT.z1, hfo);
    b.box('finWall', PIT.x1, -0.2, PIT.z0, HX, 0, PIT.z1, hfo);
    // потолок с проломом над горой
    const ceo = { only: 'ny', sky: hSky, color: hCol, uv: 0.25, seg: 3 };
    b.box('finWall', -HX, H, Z0, HX, H + 0.5, 15.5, ceo);
    b.box('finWall', -HX, H, 22.5, HX, H + 0.5, Z1, ceo);
    b.box('finWall', -HX, H, 15.5, -3.5, H + 0.5, 22.5, ceo);
    b.box('finWall', 3.5, H, 15.5, HX, H + 0.5, 22.5, ceo);
    for (const [x0, x1, z0, z1] of [[-3.5, 3.5, 15.5, 15.7], [-3.5, 3.5, 22.3, 22.5], [-3.5, -3.3, 15.5, 22.5], [3.3, 3.5, 15.5, 22.5]]) b.box('finWall', x0, H, z0, x1, H + 4, z1, { sky: 0.4 });
    const disk = new THREE.CircleGeometry(4.2, 20); disk.rotateX(Math.PI / 2);
    b.geo('holeSky', disk, G.mtx(0, H + 4, 19, 0), {});
    disk.dispose();
    for (let i = 0; i < 26; i++) { // арматура по краю пролома
      const k = R(), side = (R() * 4) | 0;
      const p = side === 0 ? V(-3.5 + k * 7, H, 15.5) : side === 1 ? V(-3.5 + k * 7, H, 22.5) : side === 2 ? V(-3.5, H, 15.5 + k * 7) : V(3.5, H, 15.5 + k * 7);
      const dir = side === 0 ? V(0, -0.8, 0.6) : side === 1 ? V(0, -0.8, -0.6) : side === 2 ? V(0.6, -0.8, 0) : V(-0.6, -0.8, 0);
      rebar(b, R, p, dir, 1, 1.4, { sky: 0.3 });
    }
    // рёбра перекрытия и стальные балки
    for (const x of [-16, -8, 8, 16]) b.box('finWall', x - 0.45, H - 1.8, Z0, x + 0.45, H, Z1, { sky: hSky, color: hCol, uv: 0.3 });
    for (let z = Z0 + 6; z < Z1; z += 9) b.box('rust', -HX, H - 1.4, z - 0.35, HX, H - 0.6, z + 0.35, { sky: 0.1 });
    // лучи из щелей: два скрещённых полотна, рваная щель на потолке, пылинки в луче
    for (const sh of SHAFTS) {
      for (const a of [0.4, 0.4 + Math.PI / 2]) {
        const d = V(Math.cos(a), 0, Math.sin(a));
        b.quad('shaftMat', sh.f.clone().addScaledVector(d, -sh.w * 2.6), sh.f.clone().addScaledVector(d, sh.w * 2.6),
          sh.t.clone().addScaledVector(d, sh.w), sh.t.clone().addScaledVector(d, -sh.w), { uvs: [[0, 0], [1, 0], [1, 1], [0, 1]] });
      }
      const crack = new THREE.CircleGeometry(sh.w * 1.6, 7); crack.rotateX(Math.PI / 2); crack.scale(1, 1, 2.2);
      b.geo('holeSky', crack, G.mtx(sh.t.x, H - 0.02, sh.t.z, R() * 3), {});
      crack.dispose();
      for (let i = 0; i < 10; i++) {
        const p = sh.f.clone().lerp(sh.t, R() * 0.8).add(V((R() - 0.5) * sh.w * 2, 0, (R() - 0.5) * sh.w * 2));
        FIN.glows.add(p, 0xf0f8e0, 0.04 + R() * 0.05, 0.6, 0.7);
      }
    }
    col(-HX, -0.2, -44, HX, 0, Z1, 'rubble');
    col(-HX - 0.2, 0, Z0, -HX, H, Z1);
    col(HX, 0, Z0, HX + 0.2, H, Z1);
    col(-HX, 0, Z1, HX, H, Z1 + 0.2);
    col(-HX, 0, Z0 - 0.2, -1.6, H, Z0);
    col(1.6, 0, Z0 - 0.2, HX, H, Z0);
    // колонны, пояса, ниши
    const COLZ = [];
    for (let z = Z0 + 6; z < Z1; z += 9) COLZ.push(z);
    for (const x of [-HX + 0.6, HX - 0.6]) for (const z of COLZ) {
      b.box('finWall', x - 0.6, 0, z - 0.6, x + 0.6, H, z + 0.6, { sky: hSky, color: hCol, uv: 0.3, seg: 1.5 });
      col(x - 0.6, 0, z - 0.6, x + 0.6, H, z + 0.6);
    }
    const hos = Object.assign({ seg: 2 }, ho);
    for (const y of [9, 18, 26]) {
      b.box('finWall', -HX, y - 0.3, Z0, -HX + 0.4, y + 0.3, Z1, hos);
      b.box('finWall', HX - 0.4, y - 0.3, Z0, HX, y + 0.3, Z1, hos);
      b.box('finWall', -HX, y - 0.3, Z0, HX, y + 0.3, Z0 + 0.4, hos);
      b.box('finWall', -HX, y - 0.3, Z1 - 0.4, HX, y + 0.3, Z1, hos);
    }
    const nd = { sky: 0.015, color: [0.38, 0.38, 0.37] };
    for (const z of NICH) for (const s of [-1, 1]) {
      const xw = s * HX, xb = s * (HX + 1.6), xa = Math.min(xw, xb), xc = Math.max(xw, xb);
      b.box('black', s < 0 ? xb - 0.02 : xb, 11, z - 1.5, s < 0 ? xb : xb + 0.02, 14, z + 1.5, { only: s < 0 ? 'px' : 'nx' });
      b.box('finWall', xa, 11, z - 1.52, xc, 14, z - 1.5, Object.assign({}, nd, { only: 'pz' }));
      b.box('finWall', xa, 11, z + 1.5, xc, 14, z + 1.52, Object.assign({}, nd, { only: 'nz' }));
      b.box('finWall', xa, 14, z - 1.5, xc, 14.02, z + 1.5, Object.assign({}, nd, { only: 'ny' }));
      b.box('finWall', xa, 10.98, z - 1.5, xc, 11, z + 1.5, Object.assign({}, nd, { only: 'py' }));
      b.cyl('rust', s * (HX + 0.9), 12.2, z - 1.5, s * (HX + 0.9), 12.2, z + 1.5, 0.18, 0.18, 8, nd);
    }
    // галереи: западная на двух ярусах, восточная нижняя с рухнувшим пролётом
    const gallery = (s, y, z0, z1) => {
      const xi = s * (HX - 2.6), xw = s * HX;
      const xa = Math.min(xi, xw), xb = Math.max(xi, xw);
      b.box('grating', xa, y - 0.04, z0, xb, y, z1, { only: 'py', sky: hSky, color: hCol, uv: 1.2, seg: 2 });
      b.box('darkMetal', xi - 0.08, y - 0.3, z0, xi + 0.08, y, z1, hos);
      for (let z = z0 + 0.75; z < z1; z += 1.5) b.box('darkMetal', xa, y - 0.12, z - 0.04, xb, y - 0.04, z + 0.04, ho);
      for (let z = z0 + 0.2; z <= z1; z += 1.5) b.box('darkMetal', xi - 0.025, y, z - 0.025, xi + 0.025, y + 1.1, z + 0.025, ho);
      for (const yy of [y + 0.55, y + 1.08]) b.box('darkMetal', xi - 0.03, yy - 0.03, z0, xi + 0.03, yy + 0.03, z1, ho);
      for (const z of COLZ) if (z > z0 && z < z1) boxAlong(b, 'darkMetal', V(s * (HX - 0.3), y - 1.6, z + 0.7), V(xi, y - 0.2, z + 0.7), 0.12, 0.12, ho);
    };
    gallery(-1, 9.4, Z0 + 0.5, Z1 - 0.5);
    gallery(-1, 18.4, Z0 + 0.5, Z1 - 0.5);
    gallery(1, 9.4, Z0 + 0.5, 4.5);
    gallery(1, 9.4, 12.5, Z1 - 0.5);
    boxAlong(b, 'grating', V(HX - 1.3, 9.38, 4.5), V(HX - 1.3, 0.3, 11.4), 2.6, 0.04, ho);
    boxAlong(b, 'darkMetal', V(HX - 2.6, 9.2, 4.5), V(HX - 2.7, 0.25, 11.3), 0.16, 0.3, ho);
    G.sagLine(lines, V(HX - 2.6, 10.48, 4.5), V(HX - 2.9, 2.0, 12.4), 1.2, 8);
    col(HX - 2.8, 0, 9.6, HX, 1.4, 11.8);
    // ломаная лестница на западную галерею (нижний марш рухнул)
    for (const x of [-19.3, -18.3]) boxAlong(b, 'darkMetal', V(x, 9.25, 1.0), V(x, 2.85, -7.0), 0.06, 0.26, ho);
    for (let i = 0; i < 32; i++) { const y = 9.4 - i * 0.2, z = 1.0 - i * 0.25; b.box('darkMetal', -19.27, y - 0.03, z - 0.25, -18.33, y, z, ho); }
    boxAlong(b, 'darkMetal', V(-18.3, 10.3, 1.0), V(-18.3, 3.9, -7.0), 0.04, 0.04, ho);
    const fl = along(V(-19.6, 0.12, -12.6), V(-17.9, 1.3, -8.6));
    for (const xx of [-0.5, 0.5]) P().bx(b, 'darkMetal', fl.M, xx - 0.03, -0.13, 0, xx + 0.03, 0.13, fl.L, ho);
    for (let k = 0; k < 13; k++) P().bx(b, 'darkMetal', fl.M, -0.47, 0.1, 0.15 + k * 0.32, 0.47, 0.13, 0.4 + k * 0.32, ho);
    col(-19.8, 0, -12.8, -17.6, 1.4, -8.4);
    // мостовой кран: подкрановые пути, мост с перекосом, тележка, кабина, крюк
    for (const s of [-1, 1]) {
      const segs = s < 0 ? [[Z0, Z1]] : [[Z0, 3.6], [9.2, Z1]];
      for (const [za, zb] of segs) b.box('darkMetal', s < 0 ? -HX : HX - 1.05, 23.0, za, s < 0 ? -HX + 1.05 : HX, 23.6, zb, ho);
      for (const z of COLZ) b.box('finWall', s < 0 ? -HX : HX - 1.2, 22.0, z - 0.6, s < 0 ? -HX + 1.2 : HX, 23.0, z + 0.6, ho);
    }
    const CM = G.mtxE(0, 22.7, 6.2, 0, 0.05, -0.085);
    for (const [za, zb] of [[-1.9, -0.9], [0.9, 1.9]]) P().bx(b, 'paintYellow', CM, -21.2, -0.9, za, 21.2, 0.9, zb, Object.assign({ uv: 0.5 }, ho));
    for (const xa of [-21.2, 19.8]) P().bx(b, 'hazard', CM, xa, -1.1, -2.6, xa + 1.4, 0.2, 2.6, Object.assign({ uv: 0.6 }, ho));
    P().bx(b, 'grating', CM, -21, 0.9, -0.9, 21, 0.94, 0.9, { sky: hSky, color: hCol, uv: 1.2 });
    P().bx(b, 'paintYellow', CM, -9.6, 0.94, -2.2, -6.4, 2.1, 2.2, ho);
    const dA = V(-8, 1.6, -1.6).applyMatrix4(CM), dB = V(-8, 1.6, 1.6).applyMatrix4(CM);
    b.cyl('darkMetal', dA.x, dA.y, dA.z, dB.x, dB.y, dB.z, 0.55, 0.55, 12, Object.assign({ caps: true }, ho));
    P().bx(b, 'paintGray', CM, -19.6, -3.0, 1.0, -17.8, -0.9, 2.6, ho);
    P().bx(b, 'black', CM, -19.62, -2.4, 2.6, -17.78, -1.4, 2.62, {});
    const hk = V(-8, -0.9, 0).applyMatrix4(CM);
    for (const dx of [-0.25, 0.25]) for (const dz of [-0.12, 0.12]) lines.push(V(hk.x + dx, hk.y, hk.z + dz), V(hk.x + dx * 0.6, 11.1, hk.z + dz * 0.6));
    b.box('darkMetal', hk.x - 0.35, 10.2, hk.z - 0.2, hk.x + 0.35, 11.1, hk.z + 0.2, ho);
    const hookG = new THREE.TorusGeometry(0.28, 0.06, 5, 10, Math.PI * 1.4);
    b.geo('darkMetal', hookG, G.mtxE(hk.x, 9.8, hk.z, 0, 0.4, 2.2), ho);
    hookG.dispose();
    // рухнувшие балки и плиты с арматурой
    iBeam(b, 'rust', V(-14.6, 0.25, -15.2), V(-21.2, 12.6, -12.4), 0.6, 0.32, ho);
    col(-15.3, 0, -15.8, -14.0, 1.2, -14.6);
    iBeam(b, 'rust', V(16.2, 0.25, 27.8), V(21.3, 11.2, 24.6), 0.6, 0.32, ho);
    col(15.6, 0, 27.2, 16.8, 1.2, 28.4);
    const lyingA = V(5.8, 0.3, -17.4), lyingB = V(14.2, 0.55, -13.2);
    iBeam(b, 'darkMetal', lyingA, lyingB, 0.5, 0.3, ho);
    for (let k = 0; k <= 4; k++) { const p = new THREE.Vector3().lerpVectors(lyingA, lyingB, k / 4); col(p.x - 0.5, 0, p.z - 0.4, p.x + 0.5, 0.6, p.z + 0.4); }
    const sl1 = boxAlong(b, 'finWall', V(17.4, 0.15, -16.4), V(21.5, 6.4, -16.4), 3.2, 0.3, ho);
    rebar(b, R, V(21.4, 6.5, -16.4), sl1.z, 8, 0.6, ho);
    col(17.0, 0, -18.0, 19.6, 2.4, -14.8);
    const sl2 = boxAlong(b, 'finWall', V(-11.5, 0.15, 25.8), V(-6.4, 1.7, 23.6), 3.0, 0.3, ho);
    rebar(b, R, V(-6.4, 1.75, 23.6), sl2.z, 6, 0.5, ho);
    col(-11.8, 0, 22.6, -6.2, 1.8, 26.6);
    const sl3 = boxAlong(b, 'finWall', V(5.5, 29.6, 14.8), V(8.6, 22.6, 13.2), 2.6, 0.3, ho);
    rebar(b, R, V(5.5, 29.8, 14.8), V(0, 1, 0), 6, 0.6, ho);
    rebar(b, R, V(8.6, 22.5, 13.2), sl3.z, 5, 0.5, ho);
    // трубопроводы на западной стене: два магистральных, стояки, задвижки
    for (const [y, r, mat] of [[4.0, 0.42, 'paintGreen'], [5.2, 0.36, 'paintGray']]) {
      pipe(b, mat, V(-HX + 0.75, y, Z0 + 0.3), V(-HX + 0.75, y, Z1 - 0.3), r, ho, 4.5);
      for (const z of COLZ) b.box('darkMetal', -HX + 0.2, y - r - 0.12, z + 0.8, -HX + 1.3, y - r, z + 1.2, ho);
    }
    for (const z of [-10, 14]) {
      pipe(b, 'paintGray', V(-HX + 0.8, 0, z), V(-HX + 0.8, H - 1.8, z), 0.32, ho, 3);
      b.box('paintGray', -HX + 0.3, 0.9, z - 0.45, -HX + 1.3, 1.9, z + 0.45, ho);
      b.cyl('darkMetal', -HX + 1.3, 1.4, z, -HX + 1.75, 1.4, z, 0.04, 0.04, 4, ho);
      handwheel(b, V(-HX + 1.78, 1.4, z), V(1, 0, 0), 0.45, ho);
      col(-HX, 0, z - 0.5, -HX + 1.85, 1.95, z + 0.5);
    }
    b.sign('stencil_pvk', -HX + 0.02, 6.8, -2.5, Math.PI / 2, 1.0, 0.5, ho);
    b.sign('stencil_2172', HX - 0.02, 3.2, -18.5, -Math.PI / 2, 0.8, 0.4, ho);
    // короба вентиляции на восточной стене, один пролёт сорван и висит
    for (const [za, zb] of [[Z0 + 0.3, 16.4], [23.2, Z1 - 0.3]]) {
      b.box('paintGray', HX - 1.6, 14.6, za, HX - 0.05, 15.7, zb, ho);
      for (let z = za + 1.5; z < zb; z += 3) b.box('darkMetal', HX - 1.66, 14.54, z - 0.05, HX - 0.05, 15.76, z + 0.05, ho);
    }
    boxAlong(b, 'paintGray', V(HX - 0.8, 15.15, 16.6), V(17.6, 6.6, 21.8), 1.55, 1.1, ho);
    // шкафы управления у северной стены, один опрокинут; пульт у входа
    for (let i = 0; i < 12; i++) {
      const x = 5.4 + i * 0.82;
      if (i === 6) continue;
      const k = 0.85 + R() * 0.2;
      b.box('paintGray', x - 0.4, 0, Z0, x + 0.4, 2.1, Z0 + 0.6, Object.assign({}, ho, { color: [k, k, k] }));
      for (const y of [1.45, 1.72]) {
        b.cyl('chrome', x - 0.15, y, Z0 + 0.6, x - 0.15, y, Z0 + 0.64, 0.07, 0.07, 10, Object.assign({ caps: true }, ho));
        b.box('plasticDark', x + 0.08, y - 0.04, Z0 + 0.6, x + 0.22, y + 0.04, Z0 + 0.64, ho);
      }
      if (R() < 0.35) P().bx(b, 'paintGray', G.mtx(x + 0.4, 0.05, Z0 + 0.6, -Math.PI / 2 - 0.7 - R() * 0.6), 0, 0, 0, 0.02, 1.95, 0.78, ho);
    }
    P().bx(b, 'paintGray', G.mtx(10.3, 0, -20.4, 0.2), -0.4, 0, -1.05, 0.4, 0.6, 1.05, ho);
    col(5.0, 0, Z0, 15.3, 2.1, Z0 + 0.65);
    col(9.7, 0, -21.5, 10.9, 0.6, -19.3);
    b.box('paintGray', -12, 0, -20.6, -6, 0.85, -19.6, ho);
    b.quad('paintGray', V(-12, 0.85, -19.6), V(-6, 0.85, -19.6), V(-6, 1.25, -20.6), V(-12, 1.25, -20.6), ho);
    for (let k = 0; k < 10; k++) b.box(k % 3 ? 'plasticDark' : 'redLamp', -11.6 + k * 0.55, 1.0, -20.15, -11.5 + k * 0.55, 1.06, -20.05, {});
    col(-12, 0, -20.6, -6, 1.25, -19.6);
    // шахта в полу с ограждением; на дне — зелёное
    const pd = { sky: 0.01, color: [0.3, 0.3, 0.29] };
    b.box('finWall', PIT.x0 - 0.02, -9, PIT.z0, PIT.x0, 0, PIT.z1, Object.assign({}, pd, { only: 'px' }));
    b.box('finWall', PIT.x1, -9, PIT.z0, PIT.x1 + 0.02, 0, PIT.z1, Object.assign({}, pd, { only: 'nx' }));
    b.box('finWall', PIT.x0, -9, PIT.z0 - 0.02, PIT.x1, 0, PIT.z0, Object.assign({}, pd, { only: 'pz' }));
    b.box('finWall', PIT.x0, -9, PIT.z1, PIT.x1, 0, PIT.z1 + 0.02, Object.assign({}, pd, { only: 'nz' }));
    b.box('black', PIT.x0, -9.02, PIT.z0, PIT.x1, -9, PIT.z1, { only: 'py' });
    for (const [x, r] of [[9.6, 0.22], [10.4, 0.16]]) pipe(b, 'rust', V(x, -9, PIT.z0 + 0.35), V(x, 0, PIT.z0 + 0.35), r, pd, 1.5);
    for (let y = -8.6; y < 0; y += 0.3) b.box('darkMetal', 12.4, y, PIT.z1 - 0.12, 13.2, y + 0.03, PIT.z1 - 0.09, pd);
    for (const x of [12.35, 13.2]) b.box('darkMetal', x, -9, PIT.z1 - 0.14, x + 0.05, 0, PIT.z1 - 0.06, pd);
    b.box('grating', PIT.x0, -4.5, PIT.z0, PIT.x0 + 1.6, -4.46, PIT.z1, { only: 'py', sky: 0.01, color: [0.4, 0.4, 0.4] });
    for (let i = 0; i < 5; i++) FIN.glows.add(V(9.5 + R() * 4, -8.8, PIT.z0 + 0.5 + R() * 4), 0x62ff3c, 1.0 + R(), 0.3, 1.4);
    const rx0 = PIT.x0 - 0.3, rx1 = PIT.x1 + 0.3, rz0 = PIT.z0 - 0.3, rz1 = PIT.z1 + 0.3;
    for (const [ax, az, bx2, bz] of [[rx0, rz0, rx1, rz0], [rx0, rz1, rx1, rz1], [rx0, rz0, rx0, rz1], [rx1, rz0, rx1, rz1]]) {
      const n = Math.round(Math.hypot(bx2 - ax, bz - az) / 1.2);
      for (let k = 0; k <= n; k++) { const x = G.lerp(ax, bx2, k / n), z = G.lerp(az, bz, k / n); b.box('paintYellow', x - 0.03, 0, z - 0.03, x + 0.03, 1.1, z + 0.03, ho); }
      for (const y of [0.55, 1.07]) b.box('paintYellow', Math.min(ax, bx2) - 0.03, y - 0.03, Math.min(az, bz) - 0.03, Math.max(ax, bx2) + 0.03, y + 0.03, Math.max(az, bz) + 0.03, ho);
      col(Math.min(ax, bx2) - 0.06, 0, Math.min(az, bz) - 0.06, Math.max(ax, bx2) + 0.06, 1.1, Math.max(az, bz) + 0.06);
    }
    for (const [x0, z0, x1, z1] of [[PIT.x0 - 0.2, PIT.z0 - 0.2, PIT.x1 + 0.2, PIT.z0], [PIT.x0 - 0.2, PIT.z1, PIT.x1 + 0.2, PIT.z1 + 0.2], [PIT.x0 - 0.2, PIT.z0, PIT.x0, PIT.z1], [PIT.x1, PIT.z0, PIT.x1 + 0.2, PIT.z1]]) b.box('hazard', x0, 0, z0, x1, 0.012, z1, { only: 'py', sky: hSky, color: hCol, uv: 2 });
    // аварийные красные лампы на колоннах
    for (const [x, z] of [[-HX + 1.25, -7], [HX - 1.25, 11]]) {
      b.box('redLamp', x - 0.06, 6.4, z - 0.12, x + 0.06, 6.62, z + 0.12);
      FIN.glows.add(V(x + Math.sign(-x) * 0.1, 6.5, z), 0xff3a22, 0.9, 0.4, 1.0);
      G.addLight({ pos: FIN.w(x + Math.sign(-x) * 0.5, 6.4, z), color: 0xff3020, intensity: 0.6, range: 14, flicker: 0.35, tag: 'fin' });
    }
    // рабочие лампы на колоннах и северной стене: тусклые, одна мигает
    for (const [px, y, pz, nx, nz, c, k, fl] of WORK) {
      const hx = nx ? 0.2 : 0.03, hz = nz ? 0.2 : 0.03, gx = px + nx * 0.42, gz = pz + nz * 0.42;
      b.box('darkMetal', px + nx * 0.2 - hx, y + 0.08, pz + nz * 0.2 - hz, px + nx * 0.2 + hx, y + 0.14, pz + nz * 0.2 + hz, ho);
      b.cyl('darkMetal', gx, y + 0.14, gz, gx, y - 0.02, gz, 0.05, 0.2, 10, ho);
      const g = new THREE.SphereGeometry(0.12, 8, 4, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
      b.geo('lampLit', g, G.mtx(gx, y, gz, 0), {});
      g.dispose();
      FIN.glows.add(V(gx, y - 0.08, gz), c, 2.0, fl * 0.7, 0.8);
      G.addLight({ pos: FIN.w(gx + nx * 0.3, y - 0.3, gz + nz * 0.3), color: c, intensity: k, range: 15, flicker: fl, prio: 3, tag: 'fin' });
    }
    // свисающие кабели: с перекрытия, вдоль стен, с крана
    for (let i = 0; i < 12; i++) {
      const x = (R() - 0.5) * 34, z = Z0 + 3 + R() * 34;
      if (Math.abs(x) < 5 && z > 13 && z < 25) continue;
      const len = 6 + R() * 18;
      G.sagLine(lines, V(x, H - 1.8, z), V(x + (R() - 0.5) * 0.6, H - 1.8 - len, z + (R() - 0.5) * 0.6), (R() - 0.5) * 0.4, 6);
    }
    for (const s of [-1, 1]) for (let k = 0; k < COLZ.length - 1; k++) G.sagLine(lines, V(s * (HX - 0.7), 19.6 + R(), COLZ[k] + 0.6), V(s * (HX - 0.7), 19.6 + R(), COLZ[k + 1] - 0.6), 1 + R() * 1.4, 8);
    for (let k = 0; k < 4; k++) { const p = V(-14 + k * 7, 0, 0.9).applyMatrix4(CM); G.sagLine(lines, p, V(p.x + (R() - 0.5) * 2, 4 + R() * 9, p.z + (R() - 0.5) * 2), 0.3, 6); }
    // рваный край пролома в стене зала
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI;
      const x = Math.cos(a) * 2.2, y = 0.3 + Math.sin(a) * 3.6;
      P().bx(b, 'finWall', G.mtxE(x, y, Z0 + 0.15, R(), R(), R()), -0.4, -0.3, -0.3, 0.4, 0.3, 0.3, { sky: 0.08 });
    }
    // лужи в коридоре
    for (const [x, z, r] of [[1.4, -38, 0.6], [-1.2, -29, 0.8], [1.6, -25, 0.45]]) {
      const g = new THREE.CircleGeometry(r, 12); g.rotateX(-Math.PI / 2);
      b.geo('puddle', g, G.mtx(x, 0.012, z, 0), { sky: 0.2 });
      g.dispose();
    }
    G.flushLines(grp, lines, 0x161614);
  }

  // ---------------------------------------------------------------- активная зона: уран, кориум, графит, крышка
  function buildCore(b, grp) {
    const R = G.rng(1986);
    // опрокинутая верхняя плита («Елена») с торчащими каналами — за горой
    const lid = G.mtxE(0, 7.2, 29.6, -1.18, 0, 0.06);
    b.geo('rust', new THREE.CylinderGeometry(7.6, 7.6, 2.6, 36), lid, { sky: 0.15, uvScale: [6, 1] });
    for (let i = 0; i < 230; i++) {
      const a = R() * Math.PI * 2, r = Math.sqrt(R()) * 7.1;
      const len = 0.4 + R() * 2.4;
      const p0 = V(Math.cos(a) * r, 1.3, Math.sin(a) * r).applyMatrix4(lid);
      const p1 = V(Math.cos(a) * r + (R() - 0.5) * 0.3, 1.3 + len, Math.sin(a) * r + (R() - 0.5) * 0.3).applyMatrix4(lid);
      b.cyl(R() < 0.7 ? 'darkMetal' : 'rust', p0.x, p0.y, p0.z, p1.x, p1.y, p1.z, 0.055, 0.05, 5, { sky: 0.12 });
    }
    col(-7.6, 0, 26, 7.6, 15, 33.5);
    // «пятак»: разбросанные квадратные блоки настила верхней плиты
    const pm = [];
    for (let i = 0; i < 160; i++) {
      const a = R() * Math.PI * 2, d = 3 + R() * 11;
      const x = Math.cos(a) * d * 1.35, z = 27 + Math.sin(a) * d * 0.55;
      if ((Math.abs(x) < 2.8 && z < 24.5) || z > 33.4 || Math.abs(x) > 21) continue;
      pm.push(G.mtxE(x, 0.12 + R() * 0.25, z, (R() - 0.5) * 1.3, R() * 6, (R() - 0.5) * 1.3));
    }
    G.instance(grp, G.builderGeo((bb) => {
      bb.box('darkMetal', -0.2, -0.12, -0.2, 0.2, 0.12, 0.2, { sky: 0.15 });
      bb.cyl('rust', 0, 0.12, 0, 0, 0.17, 0, 0.11, 0.11, 8, { sky: 0.15, caps: true });
    }), pm);
    // трубы пароводяных коммуникаций: гнутые, оборванные, торчат из завала вокруг плиты
    for (let i = 0; i < 18; i++) {
      const a = R() * Math.PI * 2, d = 6 + R() * 7;
      const x = Math.cos(a) * d * 1.2, z = 27 + Math.sin(a) * d * 0.45;
      if ((Math.abs(x) < 3 && z < 24.5) || z > 33.4 || Math.abs(x) > 20) continue;
      const r = 0.1 + R() * 0.09, h1 = 1.5 + R() * 3.5;
      const p1 = V(x + (R() - 0.5) * 1.2, h1, z + (R() - 0.5) * 1.2);
      const p2 = p1.clone().add(V((R() - 0.5) * 3, (R() - 0.4) * 2.2, (R() - 0.5) * 3));
      const m = R() < 0.6 ? 'rust' : 'darkMetal';
      b.cyl(m, x, 0, z, p1.x, p1.y, p1.z, r, r, 8, { sky: 0.12 });
      b.cyl(m, p1.x, p1.y, p1.z, p2.x, p2.y, p2.z, r, r * 0.9, 8, { sky: 0.12 });
    }
    // кориум — «слоновья нога» и потёки
    const foot = new THREE.SphereGeometry(1, 22, 14);
    const fp = foot.attributes.position;
    for (let i = 0; i < fp.count; i++) {
      const x = fp.getX(i), y = fp.getY(i), z = fp.getZ(i);
      const k = 1 + (G.noise2(x * 3 + 5, z * 3 + y * 2, 8) - 0.5) * 0.45 + (y < 0 ? -y * 0.25 : 0);
      fp.setXYZ(i, x * k, Math.max(y, -0.15) * k, z * k);
    }
    foot.computeVertexNormals();
    b.geo('corium', foot, G.mtxE(-12.5, 0.28, 5, 0, 0.3, 0, [2.0, 1.7, 1.9]), { sky: 0.2, uvScale: [3, 2] });
    foot.dispose();
    col(-14.4, 0, 3.2, -10.6, 2.4, 6.8);
    for (let i = 0; i < 6; i++) P().lumpy(b, 'corium', G.mtx(-12.5 + Math.cos(i) * 3.2, 0.02, 5 + Math.sin(i * 1.7) * 3, i), 2.2, 1.2, 0.05, 0.12, i + 3, 0.02, { sky: 0.2 });
    // графитовые блоки
    const gm = [];
    for (let i = 0; i < 70; i++) {
      const x = (R() - 0.5) * 40, z = -18 + R() * 44;
      if ((Math.abs(x) < 1.4 && z < 15) || inPit(x, z, 0.6)) continue;
      gm.push(G.mtxE(x, 0.13 + R() * 0.1, z, (R() - 0.5) * 0.7, R() * 6, (R() - 0.5) * 0.7));
    }
    G.instance(grp, G.builderGeo((bb) => bb.box('graphite', -0.125, -0.125, -0.3, 0.125, 0.125, 0.3, { uv: 2, sky: 0.15 })), gm);
    // каналы, торчащие из завала
    for (let i = 0; i < 28; i++) {
      const x = (R() - 0.5) * 38, z = -16 + R() * 40;
      if ((Math.abs(x) < 2 && z < 16) || inPit(x, z, 1.5)) continue;
      b.cyl(R() < 0.5 ? 'rust' : 'darkMetal', x, 0, z, x + (R() - 0.5) * 3, 0.8 + R() * 3.5, z + (R() - 0.5) * 3, 0.06, 0.05, 5, { sky: 0.1 });
    }
    // бетонный завал
    for (let i = 0; i < 60; i++) {
      const x = (R() - 0.5) * 42, z = -20 + R() * 52;
      if ((Math.abs(x) < 2.4 && z < 26) || inPit(x, z, 2.2)) continue;
      const s = 0.3 + R() * 1.3;
      P().bx(b, 'finWall', G.mtxE(x, s * 0.25, z, R(), R() * 6, R()), -s, -s * 0.4, -s * 0.7, s, s * 0.4, s * 0.7, { sky: 0.08, uv: 0.4 });
      if (s > 0.9) col(x - s * 0.6, 0, z - s * 0.6, x + s * 0.6, s * 0.6, z + s * 0.6, 'rubble');
    }
    // уран: много светящихся кусков
    const um = [], uc = [];
    const place = (x, z, s) => {
      um.push(G.mtxE(x, 0.02, z, R() * 3, R() * 3, R() * 3, s));
      const k = 0.75 + R() * 0.5;
      uc.push(new THREE.Color(k, k, k));
    };
    for (let i = 0; i < 760; i++) {
      let x, z;
      const r = R();
      if (r < 0.35) { const a = R() * 6.28, d = 4.5 + R() * 5; x = Math.cos(a) * d; z = 19 + Math.sin(a) * d * 0.8; } // вокруг горы
      else if (r < 0.5) { const a = R() * 6.28, d = 2 + R() * 4; x = -12.5 + Math.cos(a) * d; z = 5 + Math.sin(a) * d; } // у кориума
      else if (r < 0.62) { x = (R() < 0.5 ? -1 : 1) * (1.3 + R() * 2.5); z = -21 + R() * 34; } // вдоль тропы
      else { x = (R() - 0.5) * 42; z = -20 + R() * 52; }
      if ((Math.abs(x) < 1.05 && z < 14) || inPit(x, z, 0.5)) continue;
      place(x, z, 0.8 + Math.pow(R(), 2) * 3.2);
    }
    for (let i = 0; i < 26; i++) place((R() - 0.5) * 2.4, -43 + R() * 20, 0.6 + R()); // в коридоре
    G.instance(grp, { uranium: P().chunkGeo(23, 0.12) }, um, uc);
    // ореолы и зелёный свет
    for (let i = 0; i < 170; i++) {
      const e = um[(R() * um.length) | 0].elements;
      FIN.glows.add(V(e[12], 0.25 + R() * 0.5, e[14]), R() < 0.8 ? 0x62ff3c : 0xb8ff80, 0.8 + R() * 2.2, R() * 0.4, 1.4);
    }
    FIN.greenLights = [];
    for (const [x, z, k] of [[0, -38, 0.6], [0, -26, 0.8], [-9, -8, 1.0], [9, -6, 1.0], [-12.5, 5, 1.2], [10, 12, 1.0], [-6, 21, 1.1], [6, 23, 1.1], [0, 8, 0.7]]) {
      FIN.greenLights.push(G.addLight({ pos: FIN.w(x, 1.4, z), color: 0x5aff36, intensity: k, range: 13, flicker: 0.12, tag: 'fin' }));
    }
  }

  // ---------------------------------------------------------------- гора черепов, каски, одежда
  function buildMound(b, grp) {
    const R = G.rng(426);
    const cx = 0, cz = 19, Rm = 4.2, Hm = 3.4;
    const core = new THREE.ConeGeometry(Rm * 0.96, Hm * 0.94, 28, 5, true);
    const cp = core.attributes.position;
    for (let i = 0; i < cp.count; i++) {
      const x = cp.getX(i), y = cp.getY(i), z = cp.getZ(i);
      const k = 1 + (G.noise2(x * 1.7, z * 1.7 + y, 3) - 0.5) * 0.25;
      cp.setXYZ(i, x * k, y, z * k);
    }
    core.computeVertexNormals();
    b.geo('skullCore', core, G.mtx(cx, Hm * 0.47, cz, 0), { sky: 0.3, uvScale: [6, 2] });
    core.dispose();
    for (const [r, h] of [[3.6, 1.0], [2.6, 2.0], [1.4, 3.0]]) col(cx - r, 0, cz - r, cx + r, h, cz + r);
    // черепа
    const sm = [], sc = [];
    for (let i = 0; i < 980; i++) {
      const a = R() * Math.PI * 2;
      const r = Rm * Math.sqrt(R()) * 1.02;
      const h = Hm * Math.pow(Math.max(0, 1 - r / Rm), 1.1) + (R() - 0.3) * 0.12;
      const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
      const yaw = Math.atan2(Math.cos(a), Math.sin(a)) + (R() - 0.5) * 1.2;
      const s = 1.25 + R() * 0.45;
      sm.push(G.mtxE(x, Math.max(0.1, h) + 0.05, z, (R() - 0.5) * 0.9, yaw, (R() - 0.5) * 0.9, s));
      const t = 0.62 + R() * 0.4;
      sc.push(new THREE.Color(t, t * 0.97, t * 0.9));
    }
    for (let i = 0; i < 70; i++) { // раскатившиеся
      const a = R() * Math.PI * 2, r = Rm + R() * 3.5;
      sm.push(G.mtxE(cx + Math.cos(a) * r, 0.1, cz + Math.sin(a) * r, (R() - 0.5) * 0.6, R() * 6, (R() - 0.5) * 0.6, 1.3 + R() * 0.4));
      const t = 0.6 + R() * 0.4;
      sc.push(new THREE.Color(t, t * 0.97, t * 0.9));
    }
    G.instance(grp, { bone: P().skullGeo() }, sm, sc);
    // каски, противогазы, сапоги, брезентовые куртки
    const onMound = (r) => Hm * Math.pow(Math.max(0, 1 - r / Rm), 1.1);
    for (let i = 0; i < 34; i++) {
      const a = R() * 6.28, r = R() < 0.6 ? Rm * (0.3 + R() * 0.7) : Rm + R() * 3;
      const y = r < Rm ? onMound(r) + 0.05 : 0.02;
      P().helmet(b, G.mtxE(cx + Math.cos(a) * r, y, cz + Math.sin(a) * r, (R() - 0.5) * 1.2, R() * 6, (R() - 0.5) * 1.2, 1.15));
    }
    for (let i = 0; i < 18; i++) {
      const a = R() * 6.28, r = Rm * (0.2 + R() * 1.4);
      const y = r < Rm ? onMound(r) + 0.12 : 0.12;
      P().gasmask(b, G.mtxE(cx + Math.cos(a) * r, y, cz + Math.sin(a) * r, -1.2 + (R() - 0.5), R() * 6, (R() - 0.5)));
    }
    for (let i = 0; i < 22; i++) {
      const a = R() * 6.28, r = Rm + 0.3 + R() * 3;
      P().boot(b, G.mtxE(cx + Math.cos(a) * r, 0.02, cz + Math.sin(a) * r, R() < 0.5 ? Math.PI / 2 : 0, R() * 6, 0));
    }
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * 6.28 + R() * 0.3, r = Rm * (0.75 + R() * 0.6);
      const y = r < Rm ? onMound(r) * 0.9 : 0.02;
      P().jacket(b, G.mtxE(cx + Math.cos(a) * r, y, cz + Math.sin(a) * r, (R() - 0.5) * 0.5, a, 0), 40 + i);
    }
    // свечи у подножия
    FIN.candles = [];
    for (let i = 0; i < 14; i++) {
      const a = Math.PI + (i / 13 - 0.5) * 2.4, r = Rm + 1.6 + R() * 0.8;
      const x = cx + Math.sin(a) * r, z = cz + Math.cos(a) * r, h = 0.12 + R() * 0.16;
      b.cyl('candleWax', x, 0, z, x, h, z, 0.025, 0.025, 6, { caps: true, sky: 0.5 });
      b.box('flame', x - 0.008, h, z - 0.008, x + 0.008, h + 0.03, z + 0.008);
      FIN.candles.push(FIN.glows.add(V(x, h + 0.04, z), 0xffb860, 0.35, 0.6, 1.0));
    }
    FIN.candleLight = G.addLight({ pos: FIN.w(0, 0.6, 19 - Rm - 2), color: 0xffb060, intensity: 0.7, range: 7, flicker: 0.3, prio: 15, tag: 'fin' });
  }

  // ---------------------------------------------------------------- статуи
  // Локально: лицо к +z, рост ~1.8 м; группа масштабируется.
  function statue(kind) {
    const root = new THREE.Group();
    const body = new G.Builder();
    const e = { sky: 0.35 };
    const B = 'bronzeD';
    const mtx = G.mtxE;
    if (kind === 'lenin') {
      for (const s of [-1, 1]) {
        body.box(B, s * 0.1 - 0.06, 0, -0.06, s * 0.1 + 0.06, 0.08, 0.2, e);
        body.cyl(B, s * 0.1, 0.06, 0.02, s * 0.1, 0.9, 0.0, 0.07, 0.08, 8, e);
      }
      body.geo(B, new THREE.CylinderGeometry(0.27, 0.38, 0.95, 16, 1, true, 0.55, Math.PI * 2 - 1.1), mtx(0, 0.95, 0, 0, 0, 0), e); // распахнутое пальто
      body.geo(B, new THREE.CylinderGeometry(0.24, 0.27, 0.44, 14), mtx(0, 1.32, 0, 0, 0, 0), e);
      body.box(B, -0.15, 0.95, 0.12, 0.15, 1.42, 0.22, e); // жилет
      body.geo(B, new THREE.SphereGeometry(0.25, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), mtx(0, 1.5, 0, 0, 0, 0, [1.05, 0.35, 0.65]), e);
      body.cyl(B, 0, 1.5, 0, 0, 1.62, 0.01, 0.06, 0.055, 8, e);
      for (const s of [-1, 1]) body.box(B, s * 0.05, 1.18, 0.22, s * 0.15, 1.52, 0.27, e); // лацканы
    } else {
      for (const s of [-1, 1]) body.cyl(B, s * 0.11, 0, 0.02, s * 0.11, 0.5, 0.0, 0.085, 0.09, 8, Object.assign({ caps: true }, e)); // сапоги
      body.geo(B, new THREE.CylinderGeometry(0.29, 0.43, 1.2, 16), mtx(0, 0.9, 0, 0, 0, 0), e); // шинель
      body.geo(B, new THREE.CylinderGeometry(0.26, 0.29, 0.3, 14), mtx(0, 1.36, 0, 0, 0, 0), e);
      body.box(B, -0.33, 1.44, -0.13, 0.33, 1.52, 0.13, e); // плечи с погонами
      for (let i = 0; i < 5; i++) for (const s of [-1, 1]) body.box(B, s * 0.09 - 0.015, 0.75 + i * 0.15, 0.27 + i * 0.004, s * 0.09 + 0.015, 0.78 + i * 0.15, 0.31, e);
      body.box(B, -0.04, 0.4, 0.2, 0.04, 1.4, 0.36, e); // борт
      body.cyl(B, 0, 1.5, 0, 0, 1.63, 0.01, 0.065, 0.06, 8, e);
      body.box(B, -0.14, 1.48, 0.06, 0.14, 1.58, 0.16, e); // воротник
    }
    body.build(root);
    // голова на шарнире
    const head = new THREE.Group();
    head.position.set(0, 1.62, 0);
    root.add(head);
    const hb = new G.Builder();
    hb.geo(B, new THREE.SphereGeometry(0.118, 16, 12), mtx(0, 0.12, 0, 0, 0, 0, [1, 1.1, 1.05]), e);
    for (const s of [-1, 1]) hb.geo(B, new THREE.SphereGeometry(0.03, 6, 5), mtx(s * 0.118, 0.11, -0.01, 0, 0, 0, [0.5, 1, 0.8]), e);
    hb.box(B, -0.06, 0.15, 0.1, 0.06, 0.17, 0.125, e); // надбровье
    hb.box(B, -0.012, 0.085, 0.11, 0.012, 0.135, 0.14, e); // нос
    if (kind === 'lenin') {
      hb.geo(B, new THREE.ConeGeometry(0.055, 0.13, 10), mtx(0, -0.0, 0.085, Math.PI + 0.35, 0, 0), e); // бородка
      hb.box(B, -0.045, 0.06, 0.105, 0.045, 0.075, 0.13, e); // усы
      hb.geo(B, new THREE.SphereGeometry(0.122, 14, 6, Math.PI * 1.1, Math.PI * 0.8, Math.PI * 0.45, Math.PI * 0.3), mtx(0, 0.12, 0, 0, 0, 0, [1, 1.1, 1.05]), e); // волосы на затылке
    } else {
      hb.geo(B, new THREE.SphereGeometry(0.128, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.42), mtx(0, 0.13, -0.012, -0.2, 0, 0, [1, 1.1, 1.08]), e); // зачёсанные волосы
      hb.box(B, -0.065, 0.05, 0.1, 0.065, 0.075, 0.14, e); // усы
    }
    hb.build(head);
    // правая рука (к игроку) на плечевом шарнире
    const arm = new THREE.Group();
    arm.position.set(-0.3, 1.46, 0.02);
    root.add(arm);
    const ab = new G.Builder();
    ab.cyl(B, 0, 0, 0, 0, -0.32, 0.0, 0.07, 0.062, 8, e);
    ab.cyl(B, 0, -0.32, 0, 0, -0.6, 0.02, 0.06, 0.05, 8, e);
    ab.box(B, -0.035, -0.72, -0.01, 0.035, -0.6, 0.06, e); // ладонь
    for (let i = 0; i < 4; i++) ab.box(B, -0.03 + i * 0.02, -0.8, 0.0, -0.018 + i * 0.02, -0.72, 0.03, e);
    ab.box(B, 0.03, -0.7, 0.04, 0.045, -0.64, 0.08, e);
    ab.build(arm);
    // левая рука: у Ленина с кепкой, у Сталина заложена за борт
    const arm2 = new THREE.Group();
    arm2.position.set(0.3, 1.46, 0.02);
    root.add(arm2);
    const a2 = new G.Builder();
    if (kind === 'lenin') {
      a2.cyl(B, 0, 0, 0, 0.03, -0.34, 0.03, 0.07, 0.062, 8, e);
      a2.cyl(B, 0.03, -0.34, 0.03, 0.02, -0.62, 0.1, 0.06, 0.05, 8, e);
      a2.geo(B, new THREE.CylinderGeometry(0.11, 0.11, 0.05, 12), mtx(0.02, -0.66, 0.14, 1.2, 0, 0), e);
    } else {
      a2.cyl(B, 0, 0, 0, 0.02, -0.32, 0.06, 0.075, 0.066, 8, e);
      a2.cyl(B, 0.02, -0.32, 0.06, -0.2, -0.36, 0.26, 0.065, 0.055, 8, e);
      a2.box(B, -0.26, -0.4, 0.24, -0.18, -0.32, 0.3, e);
    }
    a2.build(arm2);
    return { root, head, arm, arm2 };
  }
  function buildStatues(grp) {
    const b = new G.Builder();
    FIN.statues = [];
    for (const [kind, x, plate] of [['lenin', -3.5, 'ped_lenin'], ['stalin', 3.5, 'ped_stalin']]) {
      const z = 2;
      b.box('granite', x - 0.85, 0, z - 0.85, x + 0.85, 1.3, z + 0.85, { sky: 0.3, uv: 0.6 });
      b.box('granite', x - 1.0, 1.3, z - 1.0, x + 1.0, 1.45, z + 1.0, { sky: 0.3, uv: 0.6 });
      b.sign(plate, x, 0.75, z - 0.85, Math.PI, 1.2, 0.3, { sky: 0.5 });
      col(x - 1.0, 0, z - 1.0, x + 1.0, 5.2, z + 1.0);
      // холодный свет сверху-спереди: статуи видны издалека
      G.addLight({ pos: FIN.w(x * 0.85, 5.4, z - 2.6), color: 0xc8dcc0, intensity: 2.4, range: 9, prio: 30, tag: 'fin' });
      const s = statue(kind);
      s.root.position.set(x, 1.45, z);
      s.root.rotation.y = Math.PI; // лицом к входу
      s.root.scale.setScalar(2.0);
      grp.add(s.root);
      s.kind = kind;
      s.baseYaw = Math.PI;
      s.eyes = [];
      for (const ex of [-0.04, 0.04]) {
        const lp = V(ex, 0.13, 0.115); // в координатах головы
        s.eyes.push({ lp, h: FIN.glows.add(V(0, 0, 0), 0x9bff6a, 0.12, 0, 1.4) });
      }
      s.armQ = new THREE.Quaternion();
      FIN.statues.push(s);
    }
    b.build(grp);
  }

  // ---------------------------------------------------------------- луч света и пылинки
  function buildBeam(grp) {
    const b = new G.Builder();
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI;
      const dx = Math.cos(a) * 2.6, dz = Math.sin(a) * 2.6;
      b.quad('beamMat', V(-dx, 0, 19 - dz), V(dx, 0, 19 + dz), V(dx * 1.4, 34, 19 + dz * 1.4), V(-dx * 1.4, 34, 19 - dz * 1.4), { uvs: [[0, 0], [1, 0], [1, 1], [0, 1]] });
    }
    const meshes = b.build(grp);
    for (const m of meshes) m.renderOrder = 12;
    FIN.beamMeshes = meshes;
    FIN.beamLight = G.addLight({ pos: FIN.w(0, 9, 19), color: 0xe8f0dc, intensity: 0.9, range: 16, dir: V(0, -1, 0), cone: 2.5, prio: 40, tag: 'fin' });
    FIN.motes = [];
    const R = G.rng(5150);
    for (let i = 0; i < 70; i++) {
      const p = V((R() - 0.5) * 4, R() * 26, 19 + (R() - 0.5) * 4);
      FIN.motes.push({ p, h: FIN.glows.add(p, 0xfafff0, 0.05 + R() * 0.06, 0.5, 0.6), ph: R() * 6.28, sp: 0.15 + R() * 0.35 });
    }
  }

  // ---------------------------------------------------------------- анимация (из story)
  const tmpV = new THREE.Vector3(), tmpQ = new THREE.Quaternion(), down = V(0, -1, 0);
  const inv = new THREE.Matrix4();
  FIN.update = function (dt, t, playerHead, camFwd, s) {
    // пылинки
    for (const m of FIN.motes) {
      m.p.y -= dt * m.sp * 0.3;
      if (m.p.y < 0) m.p.y = 26;
      m.p.x += Math.sin(t * 0.3 + m.ph) * dt * 0.05;
      m.h.setPos(m.p);
    }
    for (const c of FIN.candles) c.setIntensity(0.75 + Math.sin(t * 9 + c.i) * 0.15 + Math.sin(t * 23 + c.i * 2) * 0.1);
    // статуи
    for (const st of FIN.statues) {
      st.root.updateMatrixWorld(true);
      // голова следит
      inv.copy(st.root.matrixWorld).invert();
      tmpV.copy(playerHead).applyMatrix4(inv).sub(st.head.position);
      const yaw = G.clamp(Math.atan2(tmpV.x, tmpV.z), -1.25, 1.25);
      const pitch = G.clamp(-Math.atan2(tmpV.y - 0.1, Math.hypot(tmpV.x, tmpV.z)), -0.6, 0.6);
      st.head.rotation.y = G.damp(st.head.rotation.y, yaw * s.track, 2.2, dt);
      st.head.rotation.x = G.damp(st.head.rotation.x, pitch * s.track, 2.2, dt);
      // рука тянется
      tmpV.copy(playerHead).applyMatrix4(inv).sub(st.arm.position).normalize();
      tmpQ.setFromUnitVectors(down, tmpV);
      st.armQ.identity().slerp(tmpQ, s.reach * 0.92);
      st.arm.quaternion.slerp(st.armQ, 1 - Math.exp(-1.6 * dt));
      // глаза
      st.head.updateMatrixWorld(true);
      for (const eye of st.eyes) {
        eye.h.setPos(tmpV.copy(eye.lp).applyMatrix4(st.head.matrixWorld).sub(FIN.F));
        eye.h.setIntensity(s.eyes);
      }
    }
  };
})();
