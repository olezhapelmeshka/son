'use strict';
// Больница-хрущёвка: 3 этажа, палата 312 на третьем, коридор, лестница, двор, бетонный забор.
// Оси: x — восток, z — юг (окно палаты смотрит на юг, на забор), y — вверх.
(function () {
  const G = window.G;
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const H = (G.hosp = {});
  const FY = [0.9, 3.9, 6.9]; // уровни полов
  H.FY = FY;
  const P = () => G.props;

  // ---------------------------------------------------------------- стены с проёмами
  function face(b, mat, side, f, a, c, y0, y1, o) {
    const t = 0.02;
    const opt = Object.assign({}, o, { only: side });
    if (side === 'pz') b.box(mat, a, y0, f - t, c, y1, f, opt);
    else if (side === 'nz') b.box(mat, a, y0, f, c, y1, f + t, opt);
    else if (side === 'px') b.box(mat, f - t, y0, a, f, y1, c, opt);
    else if (side === 'nx') b.box(mat, f, y0, a, f + t, y1, c, opt);
  }
  function bands(b, side, f, a, c, ya, yb, mats, o) {
    if (typeof mats === 'string') { face(b, mats, side, f, a, c, ya, yb, o); return; }
    let y = ya;
    for (const band of mats) {
      if (y >= yb) break;
      const top = Math.min(yb, band.to);
      if (top > y + 1e-4) { face(b, band.mat, side, f, a, c, y, top, o); y = top; }
    }
  }
  // плоскость стены с дырками [a0,a1,y0,y1]
  function plane(b, side, f, a0, a1, y0, y1, holes, mats, o) {
    holes = holes || [];
    const xs = [a0, a1];
    for (const h of holes) for (const v of [h[0], h[1]]) if (v > a0 && v < a1) xs.push(v);
    xs.sort((p, q) => p - q);
    for (let i = 0; i < xs.length - 1; i++) {
      const xa = xs[i], xb = xs[i + 1];
      if (xb - xa < 1e-4) continue;
      const xm = (xa + xb) / 2;
      const cuts = holes.filter((h) => h[0] <= xm && h[1] >= xm).map((h) => [Math.max(h[2], y0), Math.min(h[3], y1)]).filter((c) => c[1] > c[0]);
      cuts.sort((p, q) => p[0] - q[0]);
      let y = y0;
      for (const c of cuts) {
        if (c[0] > y) bands(b, side, f, xa, xb, y, c[0], mats, o);
        y = Math.max(y, c[1]);
      }
      if (y < y1) bands(b, side, f, xa, xb, y, y1, mats, o);
    }
  }
  H.plane = plane;
  H.face = face;
  // комната «изнутри»: пол, потолок, 4 стены (n: z0, s: z1, w: x0, e: x1)
  function room(b, R) {
    const o = { sky: R.sky, color: R.color, seg: R.seg || 0.5, uv: R.uv || 0.5 };
    if (R.floor) b.box(R.floor, R.x0, R.y0 - 0.2, R.z0, R.x1, R.y0, R.z1, Object.assign({}, o, { only: 'py', uv: R.floorUV || 0.5 }));
    if (R.ceil) b.box(R.ceil, R.x0, R.y1, R.z0, R.x1, R.y1 + 0.2, R.z1, Object.assign({}, o, { only: 'ny' }));
    const Hh = R.holes || {};
    const sk = R.skip || '';
    const sides = [['n', 'pz', R.z0, R.x0, R.x1], ['s', 'nz', R.z1, R.x0, R.x1], ['w', 'px', R.x0, R.z0, R.z1], ['e', 'nx', R.x1, R.z0, R.z1]];
    for (const [k, side, f, a0, a1] of sides) {
      if (sk.indexOf(k) >= 0) continue;
      plane(b, side, f, a0, a1, R.y0, R.y1, Hh[k], R.walls, o);
      const inward = side === 'pz' || side === 'px' ? 1 : -1;
      if (R.stripe) plane(b, side, f + inward * 0.004, a0, a1, R.stripe - 0.018, R.stripe + 0.018, Hh[k], 'stripe', o);
      if (R.skirt) plane(b, side, f + inward * 0.014, a0, a1, R.y0, R.y0 + 0.08, Hh[k], 'skirt', o);
    }
  }
  H.room = room;
  // откосы проёма в стене вдоль x (окно/дверь в стене z∈[zA,zB])
  function revealZ(b, x0, x1, y0, y1, zA, zB, mat, o, noBottom) {
    face(b, mat, 'px', x0, zA, zB, y0, y1, o);
    face(b, mat, 'nx', x1, zA, zB, y0, y1, o);
    b.box(mat, x0, y1, zA, x1, y1 + 0.02, zB, Object.assign({}, o, { only: 'ny' }));
    if (!noBottom) b.box(mat, x0, y0 - 0.02, zA, x1, y0, zB, Object.assign({}, o, { only: 'py' }));
  }
  function revealX(b, z0, z1, y0, y1, xA, xB, mat, o, noBottom) {
    face(b, mat, 'pz', z0, xA, xB, y0, y1, o);
    face(b, mat, 'nz', z1, xA, xB, y0, y1, o);
    b.box(mat, xA, y1, z0, xB, y1 + 0.02, z1, Object.assign({}, o, { only: 'ny' }));
    if (!noBottom) b.box(mat, xA, y0 - 0.02, z0, xB, y0, z1, Object.assign({}, o, { only: 'py' }));
  }
  // плита с верхом из одного материала и боками из другого
  function slab(b, x0, y0, z0, x1, y1, z1, top, side, o, surf) {
    b.box(top, x0, y0, z0, x1, y1, z1, Object.assign({}, o, { only: 'py' }));
    b.box(side, x0, y0, z0, x1, y1, z1, Object.assign({}, o, { skip: 'py', uv: 1 }));
    G.col.add(x0, y0, z0, x1, y1, z1, surf || 'stone');
  }
  // статичная закрытая дверь в проёме (стена вдоль x), петля слева
  function staticDoor(b, cx, y0, zc, W, Ht, o, plate, plateSide) {
    const M = G.mtx(cx - W / 2, y0, zc, 0);
    const bx = P().bx;
    const th = 0.045;
    bx(b, 'doorPaint', M, 0.02, 0, -th / 2, W - 0.02, Ht, th / 2, Object.assign({ uv: 1 }, o));
    bx(b, 'doorPaint', M, 0.12, 0.25, th / 2, W - 0.12, Ht * 0.45, th / 2 + 0.008, o);
    bx(b, 'doorPaint', M, 0.12, Ht * 0.52, th / 2, W - 0.12, Ht - 0.2, th / 2 + 0.008, o);
    bx(b, 'doorPaint', M, 0.12, 0.25, -th / 2 - 0.008, W - 0.12, Ht * 0.45, -th / 2, o);
    bx(b, 'doorPaint', M, 0.12, Ht * 0.52, -th / 2 - 0.008, W - 0.12, Ht - 0.2, -th / 2, o);
    for (const s of [1, -1]) {
      bx(b, 'chrome', M, W - 0.12, 0.98, s * (th / 2), W - 0.08, 1.06, s * (th / 2 + 0.02), o);
      bx(b, 'chrome', M, W - 0.24, 1.01, s * (th / 2 + 0.02), W - 0.08, 1.035, s * (th / 2 + 0.035), o);
    }
    if (plate) {
      const s = plateSide || -1;
      b.sign(plate, cx, y0 + 1.62, zc + s * (th / 2 + 0.01), s > 0 ? 0 : Math.PI, 0.3, 0.075, o);
    }
    G.col.add(cx - W / 2, y0, zc - 0.08, cx + W / 2, y0 + Ht, zc + 0.08);
  }
  // фальш-окно на фасаде (локально: плоскость фасада z=0, наружу +z, низ по центру)
  function fakeWindow(b, M, w, h, variant) {
    const bx = P().bx;
    const glass = variant === 'broken' ? 'glassOutBroken' : variant === 'curtain' ? 'glassCurtain' : 'glassOut';
    bx(b, 'black', M, -w / 2, 0, -0.01, w / 2, h, 0.005, { only: 'pz' });
    bx(b, glass, M, -w / 2 + 0.04, 0.04, 0.006, w / 2 - 0.04, h - 0.04, 0.012, { only: 'pz' });
    const t = 0.055, d = 0.06;
    bx(b, 'frameWhite', M, -w / 2, 0, 0, w / 2, t, d);
    bx(b, 'frameWhite', M, -w / 2, h - t, 0, w / 2, h, d);
    bx(b, 'frameWhite', M, -w / 2, 0, 0, -w / 2 + t, h, d);
    bx(b, 'frameWhite', M, w / 2 - t, 0, 0, w / 2, h, d);
    bx(b, 'frameWhite', M, -0.025, 0, 0, 0.025, h, d);
    bx(b, 'frameWhite', M, 0.025, h * 0.7, 0, w / 2 - t, h * 0.7 + 0.045, d);
    bx(b, 'paintGray', M, -w / 2 - 0.05, -0.05, 0, w / 2 + 0.05, 0.0, 0.14);
    if (variant === 'boarded') {
      for (let i = 0; i < 3; i++) {
        const mm = new THREE.Matrix4().multiplyMatrices(M, G.mtxE(0, h * (0.25 + i * 0.25), 0.07, 0, 0, (i - 1) * 0.12));
        bx(b, 'planks', mm, -w / 2 - 0.08, -0.08, 0, w / 2 + 0.08, 0.08, 0.025, { uv: 1 });
      }
    }
    if (variant === 'open') { // распахнутая створка
      const mm = new THREE.Matrix4().multiplyMatrices(M, G.mtx(-w / 2, 0.05, 0.06, -1.1));
      bx(b, 'frameWhite', mm, 0, 0, 0, w / 2, h - 0.1, 0.05);
      bx(b, 'glassOut', mm, 0.05, 0.05, 0.051, w / 2 - 0.05, h - 0.15, 0.055, { only: 'pz' });
    }
  }
  H.fakeWindow = fakeWindow;

  // ================================================================ сборка
  G.buildHospital = function (scene) {
    G.mat('stripe', { color: 0x2c3a2c });
    G.mat('skirt', { map: 'veneer', color: 0x4a3426 });
    G.mat('glassCurtain', { color: 0x5d5a4e, glass: true, spec: 0.7 });
    G.mat('puddle', { color: 0x141614, glass: true, spec: 0.9 });
    const grp = new THREE.Group();
    grp.name = 'hospital';
    scene.add(grp);
    H.group = grp;
    const b = new G.Builder();
    G.lineSegs = G.lineSegs || [];

    H.glows = new G.Glows(24);
    grp.add(H.glows.points);
    buildShell(b);
    buildCorridor(b, grp);
    buildWard(b, grp);
    buildWard313(b, grp);
    buildAlcove(b);
    buildStairs(b, grp);
    buildGrounds(b, grp);
    b.build(grp);
  };

  // ---------------------------------------------------------------- коробка здания и фасады
  function buildShell(b) {
    const ext = { color: G.groundAO(0, 0.35), uv: 1 / 3 };
    const fac = [{ mat: 'plinth', to: 0.9 }, { mat: 'facade', to: 99 }];
    // южный фасад (к забору)
    plane(b, 'pz', 7, -24, 24, 0, 9.9, [[8.2, 9.8, 7.75, 9.35], [14.2, 15.8, 7.75, 9.35]], fac, ext);
    // северный (двор, вход)
    plane(b, 'nz', -7, -24, 24, 0, 9.9, [[-2.7, -1.7, 0, 2.1], [-2.1, -0.9, 3.3, 4.7], [-2.1, -0.9, 6.3, 7.7]], fac, ext);
    // торцы
    plane(b, 'px', 24, -7, 7, 0, 9.9, [[-0.7, 0.7, 7.8, 9.3]], fac, ext);
    plane(b, 'nx', -24, -7, 7, 0, 9.9, [], fac, ext);
    // карниз/парапет
    const par = { uv: 1 / 3, color: [0.9, 0.9, 0.88] };
    b.box('facade', -24.15, 9.9, -7.15, 24.15, 10.45, -6.9, par);
    b.box('facade', -24.15, 9.9, 6.9, 24.15, 10.45, 7.15, par);
    b.box('facade', -24.15, 9.9, -6.9, -23.9, 10.45, 6.9, par);
    b.box('facade', 23.9, 9.9, -6.9, 24.15, 10.45, 6.9, par);
    b.box('roof', -23.9, 9.7, -6.9, 23.9, 9.9, 6.9, { only: 'py', uv: 0.5 });
    // крыша: вентшахты и антенны
    for (const x of [-18, -6, 6, 18]) {
      b.box('brick', x - 0.5, 9.9, -0.5, x + 0.5, 11.1, 0.5, { uv: 1 });
      b.box('concrete', x - 0.65, 11.1, -0.65, x + 0.65, 11.22, 0.65);
    }
    const R = G.rng(5);
    for (let i = 0; i < 7; i++) {
      const x = -20 + i * 6.5 + R() * 2, z = (R() - 0.5) * 8;
      const tilt = (R() - 0.5) * 0.25;
      const M = G.mtxE(x, 9.9, z, tilt, R() * 3, 0);
      P().bx(b, 'darkMetal', M, -0.02, 0, -0.02, 0.02, 3.2, 0.02);
      for (let k = 0; k < 4; k++) P().bx(b, 'darkMetal', M, -0.6 + k * 0.08, 2.4 + k * 0.2, -0.01, 0.6 - k * 0.08, 2.42 + k * 0.2, 0.01);
    }
    // водостоки
    for (const [x, z] of [[-23.85, 7.1], [23.85, 7.1], [-23.85, -7.1], [23.85, -7.1], [-8, 7.1], [-8, -7.1]]) b.cyl('paintGray', x, 0, z, x, 10.2, z, 0.06, 0.06, 6);
    // плинтусная отмостка
    const apron = { only: 'py', uv: 0.5, color: [0.8, 0.8, 0.78] };
    b.box('concrete', -24.8, 0, -7.8, 24.8, 0.04, -7.0, apron);
    b.box('concrete', -24.8, 0, 7.0, 24.8, 0.04, 7.8, apron);
    b.box('concrete', -24.8, 0, -7.0, -24.0, 0.04, 7.0, apron);
    b.box('concrete', 24.0, 0, -7.0, 24.8, 0.04, 7.0, apron);
    // фальш-окна
    const southX = [-21, -15, -9, -3, 3, 9, 15, 21];
    const northX = [-21, -15, -9, -5.2, 3.5, 9.5, 15.5, 21];
    const pickV = () => { const r = R(); return r < 0.1 ? 'broken' : r < 0.17 ? 'boarded' : r < 0.42 ? 'curtain' : r < 0.47 ? 'open' : ''; };
    for (let k = 0; k < 3; k++) {
      const y = FY[k] + 0.85;
      for (const x of southX) {
        if (k === 2 && (x === 9 || x === 15)) continue;
        fakeWindow(b, G.mtx(x, y, 7, 0), 1.5, 1.5, pickV());
      }
      for (const x of northX) fakeWindow(b, G.mtx(x, y, -7, Math.PI), 1.5, 1.5, pickV());
      if (k < 2) fakeWindow(b, G.mtx(24, y, 0, Math.PI / 2), 1.3, 1.5, pickV());
      fakeWindow(b, G.mtx(-24, y, 0, -Math.PI / 2), 1.3, 1.5, pickV());
    }
    // рамы настоящих окон снаружи (подоконные отливы)
    for (const x of [9, 15]) b.box('paintGray', x - 0.85, 7.68, 6.95, x + 0.85, 7.75, 7.14);
    b.box('paintGray', 23.95, 7.73, -0.75, 24.14, 7.8, 0.75);
    for (const y of [3.3, 6.3]) b.box('paintGray', -2.15, y - 0.07, -7.14, -0.85, y, -6.95);
    // главный вход (юг) — заколочен
    slab(b, -1.6, 0, 7.0, 1.6, 0.9, 8.2, 'concrete', 'concrete', { color: G.groundAO(0, 0.3) });
    for (let i = 1; i <= 3; i++) slab(b, -1.3, 0, 8.2 + (i - 1) * 0.38, 1.3, 0.9 - i * 0.225, 8.2 + i * 0.38, 'concrete', 'concrete', {});
    b.box('black', -0.65, 0.9, 6.96, 0.65, 3.0, 7.0, { only: 'pz' });
    for (let i = 0; i < 4; i++) {
      const M = G.mtxE(0, 1.25 + i * 0.45, 7.03, 0, 0, (i % 2 ? 1 : -1) * 0.18);
      P().bx(b, 'planks', M, -0.85, -0.09, 0, 0.85, 0.09, 0.03, { uv: 1 });
    }
    b.box('concrete', -1.9, 3.3, 7.0, 1.9, 3.45, 8.7);
    for (const x of [-1.7, 1.7]) b.box('concrete', x - 0.08, 0.9, 8.5, x + 0.08, 3.3, 8.66);
    // задний вход (север): крыльцо и козырёк
    slab(b, -3.3, 0, -8.5, -1.1, 0.1, -7.0, 'concrete', 'concrete', {});
    b.box('concrete', -3.5, 2.55, -8.6, -0.9, 2.7, -7.0);
    b.sign('sign_exit', -2.2, 2.35, -7.02, Math.PI, 0.6, 0.22, {});
    H.glows.add(V(-2.2, 2.35, -7.12), 0x2a9a4c, 0.85, 0, 1);
    G.addLight({ pos: V(-2.2, 2.25, -7.5), color: 0x52ff7c, intensity: 0.22, range: 3.2, tag: 'exit' });
    H.backDoor = { hinge: V(-2.7, 0, -7.0), w: 1.0, h: 2.1 };
    // коллизия внешних стен
    G.col.add(-24, 0, 6.7, 24, 9.9, 7.0);
    G.col.add(-24, 0, -7.0, -2.7, 9.9, -6.7);
    G.col.add(-1.7, 0, -7.0, 24, 9.9, -6.7);
    G.col.add(-2.7, 2.1, -7.0, -1.7, 9.9, -6.7);
    G.col.add(23.7, 0, -7, 24, 9.9, 7);
    G.col.add(-24, 0, -7, -23.7, 9.9, 7);
    G.col.add(-24, 9.7, -7, 24, 9.9, 7);
    // цоколь — сплошной (кроме лестницы)
    G.col.add(-23.7, 0, -6.7, -3.0, 0.9, 6.7);
    G.col.add(0, 0, -6.7, 23.7, 0.9, 6.7);
    G.col.add(-3.0, 0, -1.35, 0, 0.9, 6.7);
  }

  // ---------------------------------------------------------------- коридор 3 этажа
  function buildCorridor(b, grp) {
    const y0 = FY[2], y1 = 9.7;
    const winE = { x: 23.85, y: 8.55, z: 0, dx: -1, dy: 0, dz: 0, k: 0.9, r: 2.6 };
    const doorL = (x) => ({ x, y: 8.0, z: 1.3, dx: 0, dy: 0, dz: -1, k: 0.18, r: 1.8 });
    const sky = G.roomSky(0.085, [winE, doorL(9), doorL(15), { x: -1.5, y: 8.0, z: -1.3, dx: 0, dy: 0, dz: 1, k: 0.12, r: 1.6 }]);
    const color = G.roomAO(-6, y0, -1.2, 23.7, y1, 1.2, 0.4);
    const o = { sky, color };
    const doorH = 2.05;
    const southDoors = [-3, 3, 9, 15, 21];
    const northDoors = [2.5, 12, 19];
    room(b, {
      x0: -6, x1: 23.7, z0: -1.2, z1: 1.2, y0, y1,
      floor: 'lino', ceil: 'ceiling', floorUV: 0.5,
      walls: [{ mat: 'wallCorr', to: y0 + 1.6 }, { mat: 'whitewash', to: 99 }], stripe: y0 + 1.6, skirt: true,
      holes: {
        n: [[-2.4, -0.6, y0, y0 + 2.3], [5.35, 8.65, y0, y0 + 2.4]].concat(northDoors.map((x) => [x - 0.45, x + 0.45, y0, y0 + doorH])),
        s: southDoors.map((x) => [x - 0.45, x + 0.45, y0, y0 + doorH]),
        e: [[-0.7, 0.7, 7.8, 9.3]],
        w: [[-0.9, 0.9, y0, y0 + 2.2]],
      },
      sky, color, seg: 0.6,
    });
    // пол под порогами
    b.box('lino', -6, y0 - 0.2, -1.35, 23.7, y0, -1.2, Object.assign({}, o, { only: 'py' }));
    b.box('lino', -6, y0 - 0.2, 1.2, 23.7, y0, 1.35, Object.assign({}, o, { only: 'py' }));
    G.col.add(-6, y0 - 0.2, -1.35, 23.7, y0, 1.35, 'lino');
    // откосы проёмов
    // (боковые откосы и верх проёма; сам проём остаётся открытым)
    revealZ(b, -2.4, -0.6, y0, y0 + 2.3, -1.35, -1.2, 'wallCorr', o, true);
    for (const x of southDoors) revealZ(b, x - 0.45, x + 0.45, y0, y0 + doorH, 1.2, 1.35, 'doorPaint', o, true);
    for (const x of northDoors) revealZ(b, x - 0.45, x + 0.45, y0, y0 + doorH, -1.35, -1.2, 'doorPaint', o, true);
    // за закрытыми дверями — темнота (иначе в щели виден двор)
    for (const x of [-3, 3, 21]) b.box('black', x - 0.47, y0, 1.35, x + 0.47, y0 + doorH + 0.02, 1.37, { only: 'nz' });
    for (const x of northDoors) b.box('black', x - 0.47, y0, -1.37, x + 0.47, y0 + doorH + 0.02, -1.35, { only: 'pz' });
    // перемычка над проёмом поста медсестры — со стороны поста
    face(b, 'whitewash', 'nz', -1.35, 5.35, 8.65, y0 + 2.4, y1, o);
    // наличники со стороны коридора (юг: стена z=1.2, смотрят в -z)
    for (const x of southDoors) {
      const M = G.mtx(x, y0, 1.2, Math.PI);
      P().doorTrim(b, M, 0.9, doorH, 0, o);
    }
    for (const x of northDoors) P().doorTrim(b, G.mtx(x, y0, -1.2, 0), 0.9, doorH, 0, o);
    // закрытые двери
    staticDoor(b, -3, y0, 1.28, 0.9, doorH, o, 'plate_311', -1);
    staticDoor(b, 3, y0, 1.28, 0.9, doorH, o, 'plate_proc', -1);
    staticDoor(b, 21, y0, 1.28, 0.9, doorH, o, 'plate_wc', -1);
    staticDoor(b, 2.5, y0, -1.28, 0.9, doorH, o, 'plate_ord', 1);
    staticDoor(b, 12, y0, -1.28, 0.9, doorH, o, 'plate_linen', 1);
    staticDoor(b, 19, y0, -1.28, 0.9, doorH, o, null);
    // торцевые двустворчатые двери на западе (матовое стекло)
    for (const s of [-1, 1]) {
      const M = G.mtx(-6.0, y0, s > 0 ? 0 : -0.9, Math.PI / 2);
      const bx = P().bx;
      bx(b, 'doorPaint', M, 0, 0, -0.025, 0.9, 1.0, 0.025, o);
      bx(b, 'doorPaint', M, 0, 1.0, -0.025, 0.1, 2.2, 0.025, o);
      bx(b, 'doorPaint', M, 0.8, 1.0, -0.025, 0.9, 2.2, 0.025, o);
      bx(b, 'doorPaint', M, 0, 2.1, -0.025, 0.9, 2.2, 0.025, o);
      bx(b, 'glassFrost', M, 0.1, 1.0, -0.006, 0.8, 2.1, 0.006, { sky: 0.25 });
    }
    b.box('black', -6.3, y0, -0.9, -6.1, y0 + 2.2, 0.9);
    G.col.add(-6.2, y0, -1.2, -6.0, y1, 1.2);
    // откос и окно в торце
    revealZ(b, 23.7, 24, 7.8, 9.3, -0.7, 0.7, 'whitewash', o);
    face(b, 'whitewash', 'pz', -0.7, 23.7, 24, 7.8, 9.3, o);
    face(b, 'whitewash', 'nz', 0.7, 23.7, 24, 7.8, 9.3, o);
    P().windowFrame(b, new THREE.Matrix4().multiplyMatrices(G.mtx(23.85, 7.8, 0, Math.PI / 2), new THREE.Matrix4()), 1.4, 1.5, { sky: 0.7, glassSky: 0.5 });
    b.box('paintWhite', 23.45, 7.75, -0.8, 23.75, 7.8, 0.8, o);
    P().radiator(b, G.mtx(23.55, y0, 0, Math.PI / 2), 10, o);
    // скамьи, плакаты, лампы
    for (const x of [-4.6, 14.6]) {
      const M = G.mtx(x, y0, -0.95, 0);
      P().bench(b, M);
    }
    b.sign('poster_atom', 10.5, y0 + 1.75, -1.19, 0, 0.62, 0.86, o);
    b.sign('sign_quiet', 6.0, y0 + 2.25, 1.19, Math.PI, 1.0, 0.16, o);
    b.sign('sign_exit', -1.5, y0 + 2.48, -1.19, 0, 0.5, 0.19, {});
    H.glows.add(V(-1.5, y0 + 2.48, -1.1), 0x2a9a4c, 0.75, 0, 1);
    G.addLight({ pos: V(-1.5, y0 + 2.4, -0.95), color: 0x52ff7c, intensity: 0.22, range: 3.2, tag: 'exit' });
    // двустворчатая дверь на лестницу (стекло сверху), открывается внутрь лестничной клетки
    P().doorTrim(b, G.mtx(-1.5, y0, -1.2, 0), 1.8, 2.3, 0, o);
    P().doorTrim(b, G.mtx(-1.5, y0, -1.35, Math.PI), 1.8, 2.3, 0, o);
    const dl = P().doorLeaf(0.9, 2.3, { sky: 0.3, glass: true });
    dl.position.set(-2.4, y0, -1.275);
    grp.add(dl);
    const dr = P().doorLeaf(0.9, 2.3, { sky: 0.3, glass: true });
    dr.position.set(-0.6, y0, -1.275);
    dr.rotation.y = Math.PI;
    grp.add(dr);
    H.stairDoor = { mesh: dl, mesh2: dr, open: false, openAngle: 1.45, openAngle2: Math.PI - 1.38,
      col: G.col.add(-2.4, y0, -1.35, -0.6, y0 + 2.3, -1.2), pos: V(-1.5, y0 + 1.1, -1.27) };
    b.sign('sign_post', 7.0, y0 + 2.55, -1.19, 0, 1.1, 0.19, o);
    // пожарный шкаф
    b.box('paintRed', 17.2, y0 + 1.1, 1.08, 17.9, y0 + 1.75, 1.2, o);
    b.box('glassOut', 17.3, y0 + 1.2, 1.075, 17.8, y0 + 1.65, 1.08, { sky: 0.3, only: 'nz' });
    // лампы дневного света (выключены)
    for (let x = -4; x < 23; x += 4) {
      b.box('paintWhite', x - 0.62, y1 - 0.06, -0.15, x + 0.62, y1, 0.15, o);
      b.box('lampGlass', x - 0.58, y1 - 0.08, -0.12, x + 0.58, y1 - 0.06, 0.12, Object.assign({}, o, { color: [0.55, 0.56, 0.54] }));
    }
    H.flickerLamp = V(16, y1 - 0.2, 0);
    // дежурный свет: тусклые плафоны и лампа на посту медсестры
    G.addLight({ pos: V(4, y1 - 0.3, 0), color: 0x9fb2a6, intensity: 0.3, range: 9, tag: 'corr' });
    G.addLight({ pos: V(-8, y1 - 0.3, 0), color: 0x9fb2a6, intensity: 0.24, range: 9, flicker: 0.2, tag: 'corr' });
    G.addLight({ pos: V(6.4, y0 + 1.45, -2.9), color: 0xffc27a, intensity: 0.6, range: 5.5, tag: 'corr' });
    // каталка у стены
    const gm = G.mtx(21.2, y0, -0.85, 0);
    P().bx(b, 'chrome', gm, -0.95, 0.75, -0.3, 0.95, 0.8, 0.3, o);
    P().bx(b, 'sheet', gm, -0.92, 0.8, -0.28, 0.92, 0.84, 0.28, o);
    for (const x of [-0.85, 0.85]) for (const z of [-0.25, 0.25]) P().bx(b, 'chrome', gm, x - 0.015, 0.05, z - 0.015, x + 0.015, 0.75, z + 0.015, o);
    G.col.add(20.2, y0, -1.2, 22.2, y0 + 0.85, -0.5);
    // фикус в кадке
    b.cyl('woodDark', 23.2, y0, 0.8, 23.2, y0 + 0.4, 0.8, 0.2, 0.24, 8, Object.assign({ caps: true }, o));
    b.cyl('pineBark', 23.2, y0 + 0.4, 0.8, 23.25, y0 + 1.4, 0.82, 0.02, 0.012, 4, o);
    G.col.add(22.95, y0, 0.55, 23.45, y0 + 1.4, 1.05);
    // стены коридора — коллизия
    const solidWall = (x0, x1, z0, z1, holes) => {
      let x = x0;
      const hs = holes.slice().sort((p, q) => p[0] - q[0]);
      for (const h of hs) { if (h[0] > x) G.col.add(x, y0, z0, h[0], y1, z1); x = Math.max(x, h[1]); }
      if (x < x1) G.col.add(x, y0, z0, x1, y1, z1);
    };
    solidWall(-6, 23.7, -1.35, -1.2, [[-2.4, -0.6], [5.35, 8.65]]);
    solidWall(-6, 23.7, 1.2, 1.35, [[8.55, 9.45], [14.55, 15.45]]);
  }

  // ---------------------------------------------------------------- палата 312
  function buildWard(b, grp) {
    const x0 = 6.075, x1 = 11.925, z0 = 1.35, z1 = 6.7, y0 = FY[2], y1 = 9.7;
    const win = { x: 9, y: 8.55, z: 6.85, dx: 0, dy: 0, dz: -1, k: 1.0, r: 2.3 };
    const sky = G.roomSky(0.06, [win, { x: 9, y: 7.9, z: 1.3, dx: 0, dy: 0, dz: 1, k: 0.08, r: 1.4 }]);
    const color = G.roomAO(x0, y0, z0, x1, y1, z1, 0.5);
    const o = { sky, color };
    room(b, {
      x0, x1, z0, z1, y0, y1, floor: 'floorBoards', ceil: 'ceiling',
      walls: [{ mat: 'wallGreen', to: y0 + 1.75 }, { mat: 'whitewash', to: 99 }], stripe: y0 + 1.75, skirt: true,
      holes: { n: [[8.55, 9.45, y0, y0 + 2.05]], s: [[8.2, 9.8, 7.75, 9.35]] },
      sky, color, seg: 0.4,
    });
    G.col.add(x0, y0 - 0.2, z0, x1, y0, z1, 'wood');
    G.col.add(5.925, y0, z0, 6.075, y1, z1);
    G.col.add(11.925, y0, z0, 12.075, y1, z1);
    // окно: откосы, подоконник, рама, батарея
    revealZ(b, 8.2, 9.8, 7.75, 9.35, 6.7, 7.0, 'whitewash', o, true);
    b.box('concrete', 8.2, 7.73, 6.78, 9.8, 7.75, 7.0, Object.assign({}, o, { only: 'py' }));
    b.box('paintWhite', 8.05, 7.72, 6.4, 9.95, 7.78, 6.8, Object.assign({ uv: 1 }, o));
    G.col.add(8.05, y0, 6.4, 9.95, 7.78, 6.8);
    P().windowFrame(b, G.mtx(9, 7.78, 6.88, 0), 1.6, 1.57, { sky: 0.75, glassSky: 0.35 });
    P().radiator(b, G.mtx(9, y0, 6.6, 0), 14, o);
    H.window312 = V(9, 8.55, 6.9);
    // ящик с рассадой на подоконнике
    const pm = G.mtx(9, 7.78, 6.6, 0);
    P().bx(b, 'planterWood', pm, -0.34, 0, -0.1, 0.34, 0.13, 0.1, Object.assign({ uv: 3 }, o));
    P().bx(b, 'soil', pm, -0.31, 0.05, -0.08, 0.31, 0.115, 0.08, Object.assign({ uv: 3 }, o));
    const R = G.rng(312);
    for (let i = 0; i < 7; i++) {
      const sx = -0.27 + i * 0.09 + (R() - 0.5) * 0.02, sz = (R() - 0.5) * 0.08, h = 0.07 + R() * 0.06;
      b.cyl('sprout', 9 + sx, 7.895, 6.6 + sz, 9 + sx + (R() - 0.5) * 0.02, 7.895 + h, 6.6 + sz, 0.004, 0.003, 4, o);
      for (const s of [-1, 1]) {
        const lx = 9 + sx, ly = 7.895 + h, lz = 6.6 + sz;
        b.quad('sprout', V(lx, ly, lz), V(lx + s * 0.035, ly + 0.012, lz - 0.012), V(lx + s * 0.05, ly + 0.03, lz), V(lx + s * 0.015, ly + 0.02, lz + 0.012), o);
      }
    }
    H.planter = V(9, 7.9, 6.6);
    // кровати и тумбочки
    const bed = (x, z, yaw, opt) => P().bed(b, G.mtx(x, y0, z, yaw), Object.assign({ sky, color }, opt));
    bed(10.925, 5.65, 0, { seed: 1, messy: true });
    bed(7.075, 5.65, Math.PI, { seed: 2 });
    bed(10.925, 2.55, 0, { seed: 3, messy: true, noBlanket: false });
    bed(7.075, 2.55, Math.PI, { seed: 4, noBlanket: true });
    for (const [x, z] of [[10.925, 5.65], [7.075, 5.65], [10.925, 2.55], [7.075, 2.55]]) G.col.add(x - 1.0, y0, z - 0.46, x + 1.0, y0 + 0.62, z + 0.46);
    const ns = (x, z, yaw) => P().nightstand(b, G.mtx(x, y0, z, yaw), { sky, color });
    ns(11.675, 6.43, -Math.PI / 2);
    ns(6.325, 6.43, Math.PI / 2);
    ns(11.675, 3.28, -Math.PI / 2);
    ns(6.325, 3.28, Math.PI / 2);
    H.dosiSpot = V(11.66, y0 + 0.785, 6.45);
    H.playerBed = V(10.925, y0, 5.65);
    // на тумбочках
    P().glass(b, G.mtx(11.62, y0 + 0.785, 6.28, 0), o);
    P().glass(b, G.mtx(6.35, y0 + 0.785, 3.3, 0), o);
    b.box('paper', 6.25, y0 + 0.785, 6.35, 6.45, y0 + 0.8, 6.55, o);
    // спящий на северо-западной кровати
    const sl = P().sleeper();
    sl.position.set(7.075, y0 + 0.6, 2.55);
    sl.rotation.y = Math.PI;
    grp.add(sl);
    H.sleeper = sl;
    // одеяло на этой кровати отдельно, чтобы после исчезновения лежало смятым
    const empty = new THREE.Group();
    const eb = new G.Builder();
    P().lumpy(eb, 'blanket', G.mtxE(7.35, y0, 2.62, 0, Math.PI + 0.25, 0), 1.0, 0.9, 0.66, 0.16, 9, 0.18, { sky: 0.4 });
    eb.build(empty);
    empty.visible = false;
    grp.add(empty);
    H.sleeperEmpty = empty;
    // карта больного на спинке своей кровати
    b.sign('chart', 9.93, y0 + 0.7, 5.65, -Math.PI / 2, 0.21, 0.28, o);
    H.chart = V(9.92, y0 + 0.7, 5.65);
    // раковина, радиоточка, люстра, табурет, капельница, тапки, халат
    P().sink(b, G.mtx(7.15, y0, 1.35, 0), { sky: sky });
    P().radioPoint(b, G.mtx(11.92, 8.5, 4.3, -Math.PI / 2), { sky: sky });
    H.radio = V(11.85, 8.5, 4.3);
    P().ceilingLamp(b, G.mtx(9, 9.7, 4.0, 0), { sky: sky });
    P().stool(b, G.mtx(9.35, y0, 4.65, 0.4), { sky: sky });
    P().ivStand(b, G.mtx(6.5, y0, 4.55, 0), { sky: sky });
    P().slippers(b, G.mtx(10.55, y0, 4.85, 0.1), { sky: sky });
    P().robe(b, G.mtx(10.3, y0, 1.36, 0), { sky: sky });
    // наличник и дверь
    P().doorTrim(b, G.mtx(9, y0, 1.35, 0), 0.9, 2.05, 0, o);
    P().doorTrim(b, G.mtx(9, y0, 1.2, Math.PI), 0.9, 2.05, 0, o);
    const door = P().doorLeaf(0.9, 2.05, { sky: 0.3, plate: 'plate_312', plateSide: -1 });
    door.position.set(8.55, y0, 1.275);
    grp.add(door);
    H.wardDoor = { mesh: door, col: G.col.add(8.55, y0, 1.2, 9.45, y0 + 2.05, 1.35), open: false, openAngle: -1.45, pos: V(9, y0 + 1.0, 1.27) };
    // окно — свет
    H.windowLight = G.addLight({ pos: V(9, 8.75, 6.95), color: 0xa8b2b4, intensity: 0.55, range: 8, dir: V(0, -0.3, -1), cone: 1.1, tag: 'ward' });
    H.greenLight = G.addLight({ pos: V(9, 8.0, 6.45), color: 0x60ff40, intensity: 0, range: 5, tag: 'green' });
    // светящиеся куски в земле (скрыты до события)
    const gg = new THREE.Group();
    for (let i = 0; i < 6; i++) {
      const g = P().chunkGeo(i * 7 + 1, 0.018 + R() * 0.012);
      const m = new THREE.Mesh(g, G.mat('uranium'));
      m.position.set(9 - 0.25 + i * 0.1 + (R() - 0.5) * 0.04, 7.9, 6.6 + (R() - 0.5) * 0.08);
      gg.add(m);
    }
    gg.visible = false;
    grp.add(gg);
    H.uraniumBits = gg;
  }

  // ---------------------------------------------------------------- палата 313 (дверь приоткрыта)
  function buildWard313(b, grp) {
    const x0 = 12.075, x1 = 17.925, z0 = 1.35, z1 = 6.7, y0 = FY[2], y1 = 9.7;
    const sky = G.roomSky(0.05, [{ x: 15, y: 8.55, z: 6.85, dx: 0, dy: 0, dz: -1, k: 0.95, r: 2.3 }]);
    const color = G.roomAO(x0, y0, z0, x1, y1, z1, 0.5);
    const o = { sky, color };
    room(b, {
      x0, x1, z0, z1, y0, y1, floor: 'floorBoards', ceil: 'ceiling',
      walls: [{ mat: 'wallGreen', to: y0 + 1.75 }, { mat: 'whitewash', to: 99 }], stripe: y0 + 1.75, skirt: true,
      holes: { n: [[14.55, 15.45, y0, y0 + 2.05]], s: [[14.2, 15.8, 7.75, 9.35]] },
      sky, color, seg: 0.5,
    });
    G.col.add(x0, y0 - 0.2, z0, x1, y0, z1, 'wood');
    G.col.add(17.925, y0, z0, 18.075, y1, z1);
    revealZ(b, 14.2, 15.8, 7.75, 9.35, 6.7, 7.0, 'whitewash', o, true);
    b.box('concrete', 14.2, 7.73, 6.78, 15.8, 7.75, 7.0, Object.assign({}, o, { only: 'py' }));
    b.box('paintWhite', 14.05, 7.72, 6.4, 15.95, 7.78, 6.8, Object.assign({ uv: 1 }, o));
    G.col.add(14.05, y0, 6.4, 15.95, 7.78, 6.8);
    P().windowFrame(b, G.mtx(15, 7.78, 6.88, 0), 1.6, 1.57, { sky: 0.75, glassSky: 0.35 });
    P().radiator(b, G.mtx(15, y0, 6.6, 0), 14, o);
    for (const [x, z, yaw] of [[16.925, 5.65, 0], [13.075, 5.65, Math.PI], [16.925, 2.55, 0], [13.075, 2.55, Math.PI]]) {
      P().bed(b, G.mtx(x, y0, z, yaw), { sky, color, bare: true });
      G.col.add(x - 1.0, y0, z - 0.46, x + 1.0, y0 + 0.62, z + 0.46);
    }
    P().nightstand(b, G.mtx(17.675, y0, 6.43, -Math.PI / 2), { sky, color });
    P().nightstand(b, G.mtx(12.325, y0, 3.28, Math.PI / 2), { sky, color });
    // опрокинутый табурет
    P().stool(b, G.mtxE(15.2, y0 + 0.17, 4.2, 0, 0.6, Math.PI / 2), { sky });
    P().doorTrim(b, G.mtx(15, y0, 1.35, 0), 0.9, 2.05, 0, o);
    const door = P().doorLeaf(0.9, 2.05, { sky: 0.3, plate: 'plate_313', plateSide: -1 });
    door.position.set(14.55, y0, 1.275);
    door.rotation.y = -0.55;
    grp.add(door);
    H.door313 = door;
    G.addLight({ pos: V(15, 8.75, 6.95), color: 0xa8b2b4, intensity: 0.5, range: 8, dir: V(0, -0.3, -1), cone: 1.1, tag: 'ward' });
  }

  // ---------------------------------------------------------------- пост медсестры
  function buildAlcove(b) {
    const x0 = 5.35, x1 = 8.65, z0 = -3.6, z1 = -1.2, y0 = FY[2], y1 = 9.7;
    const sky = G.roomSky(0.06, [{ x: 7, y: 8.0, z: -1.2, dx: 0, dy: 0, dz: -1, k: 0.12, r: 2 }]);
    const color = G.roomAO(x0, y0, z0, x1, y1, z1, 0.45);
    const o = { sky, color };
    room(b, {
      x0, x1, z0, z1, y0, y1, floor: 'lino', ceil: 'ceiling', skip: 's',
      walls: [{ mat: 'wallCorr', to: y0 + 1.6 }, { mat: 'whitewash', to: 99 }], stripe: y0 + 1.6, skirt: true,
      sky, color, seg: 0.5,
    });
    G.col.add(x0, y0 - 0.2, z0, x1, y0, z1, 'lino');
    G.col.add(5.2, y0, -3.75, 5.35, y1, -1.2);
    G.col.add(8.65, y0, -3.75, 8.8, y1, -1.2);
    G.col.add(5.2, y0, -3.75, 8.8, y1, -3.6);
    b.box('wallCorr', 5.35, y0 + 2.4, -1.35, 8.65, y1, -1.2, Object.assign({}, o, { only: 'ny' }));
    // стол
    const bx = P().bx;
    const M = G.mtx(6.5, y0, -3.2, 0);
    bx(b, 'veneer', M, -0.9, 0.74, -0.38, 0.9, 0.78, 0.38, Object.assign({ uv: 1.5 }, o));
    bx(b, 'veneer', M, 0.35, 0, -0.36, 0.88, 0.74, 0.36, Object.assign({ uv: 1.5 }, o));
    bx(b, 'veneer', M, -0.88, 0, -0.36, -0.82, 0.74, 0.36, o);
    for (let i = 0; i < 3; i++) bx(b, 'chrome', M, 0.58, 0.18 + i * 0.22, 0.36, 0.66, 0.2 + i * 0.22, 0.38, o);
    G.col.add(5.6, y0, -3.6, 7.4, y0 + 0.78, -2.82);
    // журнал
    b.box('journal', 6.2, y0 + 0.78, -3.22, 6.62, y0 + 0.795, -2.92, Object.assign({}, o, { only: 'py', fit: true }));
    H.journal = V(6.4, y0 + 0.8, -3.07);
    // телефон
    bx(b, 'plasticDark', G.mtx(5.9, y0 + 0.78, -3.35, 0.3), -0.1, 0, -0.08, 0.1, 0.07, 0.08, o);
    bx(b, 'plasticDark', G.mtx(5.9, y0 + 0.85, -3.35, 0.3), -0.11, 0, -0.025, 0.11, 0.035, 0.025, o);
    // настольная лампа с зелёным абажуром
    b.cyl('chrome', 7.05, y0 + 0.78, -3.4, 7.05, y0 + 1.15, -3.4, 0.012, 0.012, 6, o);
    b.geo('paintGreen', new THREE.CylinderGeometry(0.06, 0.16, 0.12, 12, 1, true), G.mtx(7.05, y0 + 1.15, -3.32, 0), Object.assign({ side: 'double' }, o));
    b.geo('woodDark', new THREE.CylinderGeometry(0.08, 0.1, 0.03, 10), G.mtx(7.05, y0 + 0.795, -3.4, 0), o);
    // стул
    P().chair(b, G.mtx(6.6, y0, -2.45, Math.PI), { sky });
    // шкаф с лекарствами
    const cm = G.mtx(8.15, y0, -3.35, 0);
    bx(b, 'paintWhite', cm, -0.45, 0, -0.24, 0.45, 1.85, 0.24, o);
    bx(b, 'glassFrost', cm, -0.4, 0.9, 0.24, 0.4, 1.78, 0.255, { sky: 0.2 });
    for (let i = 0; i < 6; i++) bx(b, i % 2 ? 'glassFrost' : 'paper', cm, -0.35 + i * 0.12, 1.25, 0.05, -0.28 + i * 0.12, 1.4, 0.15, o);
    G.col.add(7.7, y0, -3.6, 8.6, y0 + 1.85, -3.1);
    // календарь
    b.sign('calendar', 6.5, y0 + 1.6, -3.59, 0, 0.38, 0.5, o);
    H.calendar = V(6.5, y0 + 1.6, -3.55);
  }

  // ---------------------------------------------------------------- лестница
  function buildStairs(b, grp) {
    const sx0 = -2.85, sx1 = -0.15, sz0 = -6.7, sz1 = -1.35;
    const wins = [{ x: -1.5, y: 4.0, z: -6.85, dx: 0, dy: 0, dz: 1, k: 0.85, r: 2.6 }, { x: -1.5, y: 7.0, z: -6.85, dx: 0, dy: 0, dz: 1, k: 0.85, r: 2.6 }];
    const sky = G.roomSky(0.05, wins.concat([{ x: -2.2, y: 1.2, z: -6.85, dx: 0, dy: 0, dz: 1, k: 0.12, r: 1.8 }]));
    const color = G.roomAO(sx0, 0, sz0, sx1, 9.7, sz1, 0.45);
    const o = { sky, color };
    // дежурные лампы на площадках и красный отсвет таблички «ВЫХОД»
    for (const k of [0, 1, 2]) G.addLight({ pos: V(-1.5, FY[k] + 2.3, -2.1), color: 0x9fb2a6, intensity: 0.32, range: 6.5, flicker: k === 1 ? 0.3 : 0, tag: 'stair' });
    G.addLight({ pos: V(-2.2, 2.3, -6.4), color: 0x52ff7c, intensity: 0.26, range: 4.0, tag: 'stair' });
    room(b, {
      x0: sx0, x1: sx1, z0: sz0, z1: sz1, y0: 0, y1: 9.7, floor: 'terrazzo', ceil: 'ceiling',
      walls: [{ mat: 'wallCorr', to: 8.6 }, { mat: 'whitewash', to: 99 }],
      holes: {
        n: [[-2.7, -1.7, 0, 2.1], [-2.1, -0.9, 3.3, 4.7], [-2.1, -0.9, 6.3, 7.7]],
        s: [[-2.0, -1.0, 0.9, 2.95], [-2.4, -0.6, 3.9, 6.2], [-2.4, -0.6, 6.9, 9.2]],
      },
      sky, color, seg: 0.6,
    });
    G.col.add(sx0, -0.2, sz0, sx1, 0, sz1, 'stone');
    G.col.add(-3.0, 0, -6.7, -2.85, 9.9, -1.2);
    G.col.add(-0.15, 0, -6.7, 0, 9.9, -1.2);
    // стена коридоров у лестницы на 1 и 2 этажах
    for (const k of [0, 1]) {
      const yy = FY[k];
      G.col.add(-2.85, yy, -1.35, k === 0 ? -2.0 : -2.4, yy + 3, -1.2);
      G.col.add(k === 0 ? -1.0 : -0.6, yy, -1.35, -0.15, yy + 3, -1.2);
    }
    // окна лестницы
    for (const y of [3.3, 6.3]) {
      revealZ(b, -2.1, -0.9, y, y + 1.4, -7.0, -6.7, 'whitewash', o, false);
      P().windowFrame(b, G.mtx(-1.5, y, -6.85, Math.PI), 1.2, 1.4, { sky: 0.75, glassSky: 0.4 });
      b.box('paintWhite', -2.2, y - 0.05, -6.7, -0.8, y, -6.45, o);
      G.addLight({ pos: V(-1.5, y + 0.9, -6.95), color: 0x9aa4a8, intensity: 0.45, range: 7, dir: V(0, -0.35, 1), cone: 1.2, tag: 'stair' });
    }
    // проём входной двери: откосы
    revealZ(b, -2.7, -1.7, 0, 2.1, -7.0, -6.7, 'wallCorr', o, true);
    // площадки
    const tm = 'terrazzo', sm = 'concrete';
    const so = Object.assign({}, o);
    slab(b, sx0, 0, -2.9, sx1, FY[0], sz1, tm, 'wallCorr', so); // L0 — сплошной цоколь
    for (const k of [1, 2]) slab(b, sx0, FY[k] - 0.2, -2.9, sx1, FY[k], sz1, tm, sm, so);
    for (const k of [1, 2]) slab(b, sx0, FY[k] - 1.7, sz0, sx1, FY[k] - 1.5, -5.3, tm, sm, so);
    // марши
    const rise = 1.5 / 9;
    for (const k of [1, 2]) {
      const Y = FY[k];
      for (let i = 1; i <= 8; i++) { // A: запад, вниз на север
        const top = Y - i * rise;
        slab(b, sx0, top - 0.25, -2.9 - i * 0.3, -1.55, top, -2.9 - (i - 1) * 0.3, tm, sm, so);
      }
      for (let i = 1; i <= 8; i++) { // B: восток, вниз на юг
        const top = Y - 1.5 - i * rise;
        const yb = k === 1 ? 0 : top - 0.25;
        slab(b, -1.45, yb, -5.3 + (i - 1) * 0.3, sx1, top, -5.3 + i * 0.3, tm, k === 1 ? 'wallCorr' : sm, so);
      }
      // нижние плоскости маршей (наклонные)
      const soffit = (xa, xb, zA, yA, zB, yB) => {
        b.quad(sm, V(xb, yA, zA), V(xa, yA, zA), V(xa, yB, zB), V(xb, yB, zB), Object.assign({}, so, { uvs: [[0, 0], [1.3, 0], [1.3, 2.4], [0, 2.4]] }));
      };
      soffit(sx0, -1.55, -2.9, Y - 0.27, -5.3, Y - 1.72);
      if (k === 2) soffit(-1.45, sx1, -5.3, Y - 1.77, -2.9, Y - 3.22);
      // перила между маршами
      G.col.add(-1.55, Y - 3, -5.3, -1.45, Y + 0.95, -2.9);
      b.cyl('woodDark', -1.5, Y + 0.9, -2.9, -1.5, Y - 1.5 + 0.9, -5.3, 0.03, 0.03, 6, o);
      b.cyl('woodDark', -1.5, Y - 1.5 + 0.9, -5.3, -1.5, Y - 3 + 0.9, -2.9, 0.03, 0.03, 6, o);
      for (let i = 0; i <= 8; i++) {
        const z = -2.9 - i * 0.3;
        const ya = Y - i * rise, yb2 = Y - 1.5 - (8 - i) * rise;
        b.box('darkMetal', -1.52, ya, z - 0.01, -1.5, ya + 0.9, z + 0.01, o);
        b.box('darkMetal', -1.5, yb2, z - 0.01, -1.48, yb2 + 0.9, z + 0.01, o);
      }
    }
    // перила на верхней площадке
    G.col.add(-1.45, FY[2], -2.95, sx1, FY[2] + 1.0, -2.85);
    b.cyl('woodDark', -1.5, FY[2] + 0.9, -2.9, sx1, FY[2] + 0.9, -2.9, 0.03, 0.03, 6, o);
    for (let x = -1.45; x < -0.2; x += 0.2) b.box('darkMetal', x - 0.01, FY[2], -2.91, x + 0.01, FY[2] + 0.9, -2.89, o);
    // входной марш к тамбуру (L0 -> пол)
    for (let i = 1; i <= 4; i++) {
      const top = 0.9 - i * 0.18;
      slab(b, sx0, 0, -2.9 - i * 0.3, -1.55, top, -2.9 - (i - 1) * 0.3, tm, 'wallCorr', so);
    }
    // номера этажей
    b.sign('sign_floor3', -0.16, FY[2] + 1.55, -2.1, -Math.PI / 2, 0.42, 0.42, o);
    b.sign('sign_floor2', -0.16, FY[1] + 1.55, -2.1, -Math.PI / 2, 0.42, 0.42, o);
    b.sign('sign_floor1', -0.16, FY[0] + 1.55, -2.1, -Math.PI / 2, 0.42, 0.42, o);
    // дверь в коридор 1 этажа — закрыта
    staticDoor(b, -1.5, FY[0], -1.27, 1.0, 2.05, o, null);
    revealZ(b, -2.0, -1.0, FY[0], FY[0] + 2.05, -1.35, -1.18, 'wallCorr', o, true);
    b.box('black', -2.02, FY[0], -1.18, -0.98, FY[0] + 2.07, -1.16, { only: 'nz' });
    H.door1 = V(-1.5, FY[0] + 1.0, -1.35);
    // 2 этаж — баррикада из кроватей
    b.box('black', -2.6, FY[1], -0.9, -0.4, FY[1] + 2.35, -0.8);
    revealZ(b, -2.4, -0.6, FY[1], FY[1] + 2.3, -1.35, -0.9, 'wallCorr', o, true);
    b.box('terrazzo', -2.4, FY[1] - 0.02, -1.35, -0.6, FY[1], -0.9, Object.assign({}, o, { only: 'py' }));
    const bm1 = G.mtxE(-1.6, FY[1] + 0.95, -1.05, 0, 0.15, Math.PI / 2 - 0.12);
    P().bed(b, bm1, { sky, color, bare: true });
    P().bed(b, G.mtxE(-1.3, FY[1], -0.95, 0, 0.3, 0.08), { sky, color, bare: true });
    P().chair(b, G.mtxE(-2.1, FY[1] + 0.6, -1.0, 0.4, 0.6, 1.2), { sky });
    G.col.add(-2.4, FY[1], -1.35, -0.6, FY[1] + 2.3, -0.8);
    H.barricade = V(-1.5, FY[1] + 1.0, -1.35);
    // носилки на средней площадке
    const st = G.mtxE(-0.6, FY[1] - 1.5, -6.35, -0.25, 0, 0.0);
    P().bx(b, 'cloth', st, -0.25, 0, -0.05, 0.25, 1.9, 0.02, Object.assign({ color: [0.7, 0.68, 0.6] }, o));
    for (const x of [-0.27, 0.27]) P().bx(b, 'woodDark', st, x - 0.02, 0, -0.06, x + 0.02, 2.0, -0.02, o);
    // дверь на улицу (интерактивная)
    const door = P().doorLeaf(1.0, 2.1, { sky: 0.4, mat: 'paintGreen' });
    door.position.set(-2.7, 0, -6.9);
    grp.add(door);
    H.exitDoor = { mesh: door, col: G.col.add(-2.7, 0, -7.0, -1.7, 2.1, -6.7), open: false, openAngle: 1.4, pos: V(-2.2, 1.0, -6.85) };
    b.sign('sign_exit', -2.2, 2.35, -6.69, 0, 0.55, 0.2, {});
    H.glows.add(V(-2.2, 2.35, -6.6), 0x2a9a4c, 0.8, 0, 1);
    H.dripPos = V(-1.0, 5.6, -6.0);
    H.stairCenter = V(-1.5, 4.0, -4.0);
  }

  // ---------------------------------------------------------------- двор и забор
  function buildGrounds(b, grp) {
    const wires = G.lineSegs;
    const ao = G.groundAO(0, 0.3);
    // асфальтовые дорожки
    const path = (x0, z0, x1, z1) => {
      b.box('asphalt', Math.min(x0, x1), 0, Math.min(z0, z1), Math.max(x0, x1), 0.025, Math.max(z0, z1), { only: 'py', uv: 0.25 });
      G.col.add(Math.min(x0, x1), 0, Math.min(z0, z1), Math.max(x0, x1), 0.025, Math.max(z0, z1), 'asphalt');
    };
    path(-3.6, -12, -0.8, -7.8); // от крыльца
    path(-3.6, -12, 31, -9.2); // вдоль северного фасада на восток
    path(27.8, -12, 30.6, 20); // вдоль восточного торца к калитке
    path(-26, 7.8, 27.8, 10.2); // вдоль южного фасада
    path(-1.3, 9.4, 1.3, 20); // от главного входа к забору
    // лужи
    for (const [x, z, r] of [[8, -10.6, 1.4], [29.2, 4, 1.1], [-12, 9, 0.9], [29.4, 15, 1.3]]) {
      const g = new THREE.CircleGeometry(r, 14);
      g.rotateX(-Math.PI / 2);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) { const k = 0.75 + G.noise2(p.getX(i) * 2 + x, p.getZ(i) * 2, 3) * 0.5; p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k * 0.7); }
      b.geo('puddle', g, G.mtx(x, 0.03, z, 0), {});
      g.dispose();
    }
    // забор
    const F = P().fence;
    F(b, -36, 20, 24, 20, wires);
    F(b, 30.2, 20, 36, 20, wires);
    F(b, 36, -26, -36, -26, wires);
    F(b, -36, -26, -36, 20, wires);
    F(b, 36, 20, 36, -26, wires);
    // ворота и калитка
    const pillar = (x) => { b.box('brick', x - 0.25, 0, 19.75, x + 0.25, 2.9, 20.25, { uv: 1, color: ao }); b.box('concrete', x - 0.3, 2.9, 19.7, x + 0.3, 3.0, 20.3); G.col.add(x - 0.25, 0, 19.75, x + 0.25, 3, 20.25); };
    pillar(24.2); pillar(28.6); pillar(30.0);
    for (const [xa, xb] of [[24.45, 26.5], [26.5, 28.35]]) {
      b.box('paintGreen', xa, 0.15, 19.96, xb, 1.5, 20.04, { uv: 1, color: ao });
      for (let x = xa + 0.1; x < xb - 0.05; x += 0.16) b.box('paintGreen', x - 0.012, 1.5, 19.98, x + 0.012, 2.35, 20.02);
      b.box('paintGreen', xa, 2.3, 19.97, xb, 2.38, 20.03);
      b.box('paintGreen', xa, 1.45, 19.97, xb, 1.53, 20.03);
    }
    G.col.add(24.45, 0, 19.9, 28.35, 2.4, 20.1);
    b.box('chrome', 26.4, 1.05, 19.9, 26.6, 1.2, 20.1, { color: [0.5, 0.45, 0.4] });
    H.bigGate = V(26.5, 1.2, 20);
    // калитка (интерактивная) — петля на x=28.85
    const wg = new THREE.Group();
    const wb = new G.Builder();
    P().bx(wb, 'paintGreen', null, 0, 0.12, -0.03, 1.1, 1.4, 0.03, { uv: 1 });
    for (let x = 0.08; x < 1.05; x += 0.15) P().bx(wb, 'paintGreen', null, x - 0.012, 1.4, -0.02, x + 0.012, 2.2, 0.02);
    P().bx(wb, 'paintGreen', null, 0, 2.15, -0.025, 1.1, 2.22, 0.025);
    P().bx(wb, 'chrome', null, 0.95, 1.0, 0.03, 1.02, 1.1, 0.07, { color: [0.6, 0.55, 0.5] });
    wb.build(wg);
    wg.position.set(28.85, 0, 20);
    grp.add(wg);
    H.wicket = { mesh: wg, col: G.col.add(28.85, 0, 19.9, 29.75, 2.3, 20.1), open: false, openAngle: -1.5, pos: V(29.4, 1.1, 20) };
    // табличка у ворот
    b.sign('sign_cell', 27.1, 2.65, 20.31, 0, 1.4, 0.26, {});
    // двор: скамейки, контейнеры, бельё, скорая, клумбы, фонарь
    P().bench(b, G.mtx(-7, 0, -12.9, Math.PI));
    P().bench(b, G.mtx(5, 0, -12.9, Math.PI));
    P().bench(b, G.mtx(10, 0, 11.2, 0));
    P().bench(b, G.mtx(-14, 0, 11.2, 0));
    P().container(b, G.mtx(19, 0, -23.5, 0.05));
    P().container(b, G.mtx(21.2, 0, -23.6, -0.08));
    P().laundry(b, -21, -17, -11, -17, wires);
    P().ambulance(b, G.mtx(13, 0, -17.5, 0.25));
    for (const [x, z] of [[-6, -9.4], [1.6, -9.6], [-10, 12.6], [16, 13.2]]) P().tireBed(b, x, z);
    // круглая клумба на юге
    const ring = new THREE.TorusGeometry(2.2, 0.16, 6, 28);
    b.geo('concrete', ring, G.mtxE(-6, 0.1, 15, Math.PI / 2, 0, 0), { color: [0.8, 0.8, 0.78] });
    ring.dispose();
    b.geo('soil', new THREE.CircleGeometry(2.1, 24), G.mtxE(-6, 0.12, 15, -Math.PI / 2, 0, 0), { uvScale: [3, 3] });
    G.col.add(-8.3, 0, 12.7, -3.7, 0.25, 17.3);
    for (const [x, z] of [[8, -11.4], [-18, 9.2], [20, 17.5], [-30, -14]]) P().lampPost(b, x, z, Math.PI / 2 * (x > 0 ? 1 : -1), (G.hashi(x | 0, z | 0, 1) - 0.5) * 0.06);
    // деревья во дворе и вокруг забора
    const T = G.addTree;
    for (const [x, z, t] of [[-28, -20, 'b'], [-30, -9, 'b'], [5, -22, 'b'], [16, -22.8, 'p'], [-14, -23, 'b'], [26, -16, 'b'], [32, -22, 'b'],
      [33, -2, 'b'], [33, 9, 'b'], [-20, 15, 'b'], [-28, 12, 'b'], [-31, 3, 'p'], [22, 14.5, 'b'], [-33, -24, 'p'], [-2, -23, 'b']]) T(t, x, z);
    const R = G.rng(41);
    for (let i = 0; i < 140; i++) { // лес за забором (не перед окном)
      const a = R() * Math.PI * 2, r = 46 + R() * 50;
      const x = Math.cos(a) * r * 1.1, z = Math.sin(a) * r * 0.8 - 4;
      if (z > 18 && x > -20 && x < 120) continue; // юг — площадь и дорога
      T(R() < 0.6 ? 'b' : 'p', x, z, 0.85 + R() * 0.4);
    }
    // трава
    for (let i = 0; i < 380; i++) {
      const x = -35 + R() * 70, z = -25 + R() * 44;
      if (Math.abs(z) < 8.5 && Math.abs(x) < 25.5) continue;
      if (x > 27 && x < 31.5) continue;
      if (z < -8 && z > -12.5 && x > -4 && x < 31) continue;
      if (z > 7.5 && z < 10.5) continue;
      G.addTuft(x, z);
    }
  }
})();
