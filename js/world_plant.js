'use strict';
// ЧАЭС: машзал во всю длину, деаэраторная этажерка, реакторные отделения 1–3 блоков, трубы ВТ-1 и ВТ-2
// с фермами, саркофаг 4-го блока (каскадная стена, трубный накат, контрфорсы, южные щиты) с проломом,
// АБК с буквами и переходом в машзал, трансформаторы, ОРУ и ЛЭП, эстакада труб, пожарные машины,
// градирни 5–6 блоков. Строится в «родных» координатах и целиком сдвигается к больнице на (G.PX, G.PZ):
// группа, коллизии, свет и экспортируемые точки.
(function () {
  const G = window.G;
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const P = () => G.props;
  const S = (G.plant = {});

  const MX0 = -250, MX1 = 148; // главный корпус 1–3 блоков по x (4-й блок — саркофаг правее)
  const TZ0 = 428, TZ1 = 452; // машзал
  const DZ1 = 462; // деаэраторная этажерка
  const RZ1 = 508; // реакторные отделения

  G.buildPlant = function (scene) {
    const PX = G.PX || 0, PZ = G.PZ || 0;
    G.mat('sarcoRust', { map: 'rust', color: 0x8a7a6a, fogMul: 0.45 });
    G.mat('sarcoPanel', { map: 'metal', color: 0x666864, fogMul: 0.4, spec: 0.2, shin: 20 });
    G.mat('plantRoof', { map: 'roof', fogMul: 0.42 });
    G.mat('towerConcrete', { map: 'concrete', color: 0xb0aea4, fogMul: 0.3, side: 'double' });
    G.mat('rubbleMat', { map: 'concreteDark', color: 0x9a968c });
    G.mat('breachInside', { map: 'concreteDark', color: 0x7a7c74 });
    G.mat('trafo', { map: 'metal', color: 0x4a5048, spec: 0.3, shin: 30, fogMul: 0.6 });
    G.mat('porcelain', { color: 0xb4ae9e, spec: 0.5, shin: 60, fogMul: 0.6 });
    const grp = new THREE.Group();
    grp.name = 'plant';
    grp.position.set(PX, 0, PZ);
    scene.add(grp);
    S.group = grp;
    S.glows = new G.Glows(360);
    grp.add(S.glows.points);
    S.blink = [];
    const wires = [];
    // всё, что строится ниже, уезжает вместе с группой — коллизии и свет тоже
    const addLight0 = G.addLight;
    const colAdd = Object.getPrototypeOf(G.col).add;
    G.col.add = function (x0, y0, z0, x1, y1, z1, s) { return colAdd.call(this, x0 + PX, y0, z0 + PZ, x1 + PX, y1, z1 + PZ, s); };
    G.addLight = function (o) { const L = addLight0(o); L.pos.x += PX; L.pos.z += PZ; return L; };
    try {
      let b = new G.Builder(); buildMain(b); buildAnnexes(b); b.build(grp);
      b = new G.Builder(); buildStack(b, 138.5, 485, 70, 150, true); buildStack(b, -150, 485, 70, 150, false); b.build(grp);
      b = new G.Builder(); buildSarcophagus(b, grp); b.build(grp);
      b = new G.Builder(); buildAdmin(b); buildYard(b); buildLiquidation(b, grp); buildSwitchyard(b, wires); b.build(grp);
      b = new G.Builder(); buildFar(b); b.build(grp);
      if (wires.length) G.flushLines(grp, wires, 0x1c1c1a);
    } finally {
      delete G.col.add;
      G.addLight = addLight0;
    }
    // экспорт — в мировых координатах
    const W = (v) => { v.x += PX; v.z += PZ; return v; };
    S.center = V(183 + PX, 0, 482 + PZ);
    S.breach.x0 += PX; S.breach.x1 += PX;
    S.breach.z0 += PZ; S.breach.z1 += PZ;
    W(S.breach.center); W(S.breach.deep);
    for (const v of S.graphite) W(v);
    for (const v of S.fireTrucks) W(v);
    W(S.stackTop);
    for (const it of S.yardItems) W(it.pos);
    for (const v of S.hot) W(v);
  };

  function redLight(p, size, blink, fogM) {
    const h = S.glows.add(p, 0xff3a22, size || 2.2, 0, fogM !== undefined ? fogM : 0.2);
    if (h && blink) S.blink.push({ h, ph: G.hashi(p.x | 0, p.z | 0, 3) * 6.28, rate: blink });
    return h;
  }
  // мигание красных огней (вызывается из story)
  S.update = function (t) {
    for (const L of S.blink) L.h.setIntensity(Math.sin(t * L.rate + L.ph) > 0.1 ? 1 : 0.06);
  };
  // оттенок секции панелей + затемнение у земли
  function tone(seed, k) {
    const v = 0.9 + G.hashi(seed, 7, 11) * (k || 0.12);
    return (x, y) => { const g = 1 - 0.18 * (1 - G.smoothstep(0, 14, y)); return [v * g, v * g, v * g * 0.985]; };
  }

  // ---------------------------------------------------------------- главный корпус
  function buildMain(b) {
    const Wm = 'plantWall', uv = 1 / 6;
    // машзал: секции по 48 м с чуть разным тоном панелей
    for (let x = MX0, i = 0; x < MX1; x += 48, i++) {
      const xb = Math.min(x + 48, MX1);
      const skip = ['ny', 'py'];
      if (x > MX0) skip.push('nx');
      if (xb < MX1) skip.push('px');
      b.box(Wm, x, 0, TZ0, xb, 31, TZ1, { skip: skip.join(','), uv, color: tone(i) });
    }
    b.box('plantRoof', MX0, 31, TZ0, MX1, 31.3, TZ1, { only: 'py', uv: 0.1 });
    b.box(Wm, MX0 - 0.3, 31, TZ0 - 0.4, MX1, 32.5, TZ0 + 0.4, { uv }); // парапет
    b.box('plantDark', MX0, 0, TZ0 - 0.06, MX1, 2.2, TZ0, { only: 'nz', uv: 0.25 }); // цоколь
    // ленточное остекление с переплётами
    for (const [y0, y1] of [[5.5, 11.5], [15, 25.5]]) {
      b.box('plantGlass', MX0 + 1.5, y0, TZ0 - 0.07, MX1 - 1.5, y1, TZ0, { only: 'nz' });
      for (let x = MX0 + 1.5; x <= MX1 - 1.5; x += 3) b.box('plantDark', x - 0.11, y0, TZ0 - 0.22, x + 0.11, y1, TZ0, { uv: 0.5 });
      b.box('plantDark', MX0 + 1.5, y0 - 0.3, TZ0 - 0.3, MX1 - 1.5, y0, TZ0, { uv: 0.5 }); // отлив
    }
    // пилястры
    for (let x = MX0; x <= MX1; x += 12) b.box(Wm, x - 0.45, 0, TZ0 - 0.65, x + 0.45, 31.6, TZ0, { uv, color: G.groundAO(0, 0.3) });
    // ворота машзала
    for (const x of [-196, -88, 22, 112]) {
      b.box('plantDark', x - 4, 0, TZ0 - 0.12, x + 4, 9, TZ0, { only: 'nz', uv: 0.25, color: [0.7, 0.7, 0.68] });
      b.box('rust', x - 4.3, 9, TZ0 - 0.5, x + 4.3, 9.5, TZ0, {});
      for (let k = 1; k < 8; k++) b.box('darkMetal', x - 4, k * 1.12, TZ0 - 0.16, x + 4, k * 1.12 + 0.06, TZ0 - 0.1, {});
    }
    // аэрационный фонарь и вентиляторы на крыше
    b.box(Wm, MX0 + 8, 31.3, 436, MX1 - 8, 34.6, 444, { uv, skip: 'ny' });
    b.box('plantGlass', MX0 + 8, 32, 435.93, MX1 - 8, 34, 436, { only: 'nz' });
    b.box('plantRoof', MX0 + 8, 34.6, 436, MX1 - 8, 34.8, 444, { only: 'py', uv: 0.1 });
    const R = G.rng(1401);
    for (let i = 0; i < 26; i++) {
      const x = MX0 + 12 + R() * (MX1 - MX0 - 24), z = R() < 0.5 ? 430 + R() * 4 : 446 + R() * 4;
      b.box('darkMetal', x - 1.2, 31.3, z - 1.2, x + 1.2, 32.4 + R() * 1.2, z + 1.2, {});
    }
    G.col.add(MX0, 0, TZ0, MX1, 34.8, TZ1);
    // деаэраторная этажерка: окна видны над машзалом
    b.box(Wm, MX0, 0, TZ1, MX1, 46, DZ1, { skip: 'ny', uv, color: tone(31, 0.06) });
    b.box('plantRoof', MX0, 46, TZ1, MX1, 46.3, DZ1, { only: 'py', uv: 0.1 });
    for (const y of [33.5, 37.5, 41.5]) {
      b.box('plantGlass', MX0 + 2, y, TZ1 - 0.07, MX1 - 2, y + 1.7, TZ1, { only: 'nz' });
      for (let x = MX0 + 2; x <= MX1 - 2; x += 6) b.box('plantDark', x - 0.12, y, TZ1 - 0.2, x + 0.12, y + 1.7, TZ1, { uv: 0.5 });
    }
    for (let x = MX0; x <= MX1; x += 12) b.box(Wm, x - 0.4, 31, TZ1 - 0.5, x + 0.4, 46.4, TZ1, { uv });
    // реакторные отделения: первая и вторая очередь выше, перемычка между ними ниже
    for (const [x0, x1, h] of [[MX0, -60, 42], [-60, 60, 30], [60, MX1, 42]]) {
      b.box(Wm, x0, 0, DZ1, x1, h, RZ1, { skip: 'ny', uv, color: tone(x0 | 0, 0.08) });
      b.box('plantRoof', x0, h, DZ1, x1, h + 0.3, RZ1, { only: 'py', uv: 0.1 });
    }
    // центральные залы 1, 2, 3 блоков
    for (const [x0, x1] of [[-232, -180], [-120, -68], [76, 128]]) {
      b.box(Wm, x0, 42, 466, x1, 71, 504, { skip: 'ny', uv, color: tone(x1 | 0, 0.05) });
      b.box('plantRoof', x0, 71, 466, x1, 71.3, 504, { only: 'py', uv: 0.1 });
      for (let x = x0 + 3; x < x1 - 1; x += 6.5) b.box(Wm, x - 0.35, 42, 465.5, x + 0.35, 71.4, 466, { uv }); // рёбра
      b.box('plantGlass', x0 + 2, 64, 465.93, x1 - 2, 67, 466, { only: 'nz' });
      redLight(V(x0 + 0.5, 72, 466.5), 2.4, 0);
      redLight(V(x1 - 0.5, 72, 466.5), 2.4, 0);
    }
    // блоки «В» с трубами
    b.box(Wm, -180, 42, 470, -120, 66, 500, { skip: 'ny', uv, color: tone(77, 0.05) });
    b.box('plantRoof', -180, 66, 470, -120, 66.3, 500, { only: 'py', uv: 0.1 });
    b.box(Wm, 128, 42, 466, MX1, 66, 504, { skip: 'ny', uv, color: tone(78, 0.05) });
    b.box('plantRoof', 128, 66, 466, MX1, 66.3, 504, { only: 'py', uv: 0.1 });
    b.box(Wm, MX1, 0, 455, 150, 52, RZ1, { skip: 'ny', uv }); // стык с саркофагом
    G.col.add(MX0, 0, TZ1, 150, 71.3, RZ1);
  }

  // ---------------------------------------------------------------- пристройки, трансформаторы, эстакада
  function buildAnnexes(b) {
    const Wm = 'plantWall';
    for (const [x0, x1, h, z0] of [[-214, -178, 9, 416], [-112, -96, 6, 420], [52, 76, 12, 414], [100, 128, 7, 419]]) {
      b.box(Wm, x0, 0, z0, x1, h, TZ0, { skip: 'ny', uv: 1 / 6, color: G.groundAO(0, 0.35) });
      b.box('plantRoof', x0, h, z0, x1, h + 0.2, TZ0, { only: 'py', uv: 0.1 });
      for (let y = 1.6; y < h - 1.5; y += 3.2) b.box('plantGlass', x0 + 1, y, z0 - 0.06, x1 - 1, y + 1.4, z0, { only: 'nz' });
      b.box('plantDark', (x0 + x1) / 2 - 1, 0, z0 - 0.08, (x0 + x1) / 2 + 1, 2.2, z0, { only: 'nz' });
      G.col.add(x0, 0, z0, x1, h, TZ0);
    }
    // трансформаторы блоков с противопожарными стенками
    for (const xc of [-158, -36, 88]) {
      for (const dx of [-7, 7]) {
        const x = xc + dx, z = 416;
        b.box('trafo', x - 2.4, 0, z - 2.2, x + 2.4, 4, z + 2.2, { uv: 1, color: G.groundAO(0, 0.4) });
        for (let k = -2; k <= 2; k++) for (const s of [-1, 1]) b.box('trafo', x + k * 0.9 - 0.06, 0.6, z + s * 2.2, x + k * 0.9 + 0.06, 3.6, z + s * 3.1, {}); // радиаторы
        b.cyl('trafo', x - 2, 4.9, z + 1.2, x + 2, 4.9, z + 1.2, 0.6, 0.6, 10, { caps: true }); // расширитель
        for (const sx of [-1.4, 1.4]) b.box('trafo', x + sx - 0.08, 4, z + 1.12, x + sx + 0.08, 4.4, z + 1.28, {});
        for (let k = -1; k <= 1; k++) b.cyl('porcelain', x + k * 1.3, 4, z - 0.8, x + k * 1.3, 6.4, z - 0.8, 0.22, 0.12, 8);
        G.col.add(x - 2.5, 0, z - 3.2, x + 2.5, 5.5, z + 3.2);
      }
      b.box('concrete', xc - 0.25, 0, 411, xc + 0.25, 8, 421, { uv: 0.33, color: G.groundAO(0, 0.4) });
      G.col.add(xc - 0.25, 0, 411, xc + 0.25, 8, 421);
    }
    // эстакада труб вдоль машзала от АБК на запад
    for (let x = -186; x < -14; x += 9) {
      b.box('darkMetal', x - 0.2, 0, 406.3, x + 0.2, 6.2, 406.7, {});
      b.box('darkMetal', x - 0.2, 6.2, 405.3, x + 0.2, 6.5, 408.3, {});
      G.col.add(x - 0.25, 0, 406.2, x + 0.25, 6.2, 406.8);
    }
    for (const [z, y, r, m] of [[405.8, 7.0, 0.42, 'paintGray'], [406.9, 7.0, 0.42, 'paintGray'], [407.9, 6.85, 0.3, 'rust']]) {
      b.cyl(m, -188, y, z, -12, y, z, r, r, 8);
    }
  }

  // ---------------------------------------------------------------- вентиляционная труба с фермой
  function buildStack(b, cx, cz, y0, y1, striped) {
    // Как на ЧАЭС: стальной ствол Ø9 м (7 царг) на крыше блока «В», верх — 150 м над землёй.
    // Вокруг — восьмигранная решётчатая опорная башня, сужается кверху, с поясами, крестовыми
    // раскосами, распорками к стволу и площадками. ВТ-2 — ферма в красно-белых поясах; ВТ-1 — серая.
    G.mat('stackTube', { map: 'metal', color: 0xb6b5ad, fogMul: 0.32 });
    G.mat('stackTubeGrey', { map: 'metal', color: 0x9c9d98, fogMul: 0.32 });
    G.mat('stackGrey', { map: 'metal', color: 0x8e908a, fogMul: 0.32 });
    G.mat('stackGrate', { map: 'metal', color: 0x5a5c58, fogMul: 0.32, side: 'double' });
    const NS = 8, rTube = 4.5, rb = 9.4, rt = 5.7;
    const yT = y1 - 2.6; // верх фермы чуть ниже оголовка ствола
    const HT = yT - y0;
    const LV = 14; // ярусов фермы: по два на пояс окраски
    const BANDS = 7;
    const rad = (h) => G.lerp(rb, rt, Math.pow(G.clamp((h - y0) / HT, 0, 1), 0.8));
    const ang = (k) => (k / NS) * Math.PI * 2 + Math.PI / NS;
    const cor = (h, k, dr) => { const r = rad(h) + (dr || 0); return V(cx + Math.cos(ang(k)) * r, h, cz + Math.sin(ang(k)) * r); };
    const bandMat = (h) => {
      if (!striped) return 'stackGrey';
      const i = Math.min(BANDS - 1, Math.floor(((h - y0) / HT) * BANDS));
      return i % 2 === 0 ? 'stackRed' : 'stackWhite';
    };
    const st = (A, B, r, mat) => b.cyl(mat || bandMat((A.y + B.y) / 2), A.x, A.y, A.z, B.x, B.y, B.z, r, r, 4, { color: [0.92, 0.92, 0.9] });
    // бетонный стакан-основание на крыше
    b.cyl('concrete', cx, y0 - 4, cz, cx, y0, cz, rb + 1.2, rb + 1.2, 16, { caps: true, color: [0.78, 0.78, 0.75] });
    // ствол: 7 царг с поясами-рёбрами; верх закопчён
    const tubeM = striped ? 'stackTube' : 'stackTubeGrey';
    for (let i = 0; i < 7; i++) {
      const a = y0 + ((y1 - y0) * i) / 7, c = y0 + ((y1 - y0) * (i + 1)) / 7;
      const k = 0.94 + G.hashi(i, cx | 0, 5) * 0.08;
      b.cyl(tubeM, cx, a, cz, cx, c, cz, rTube, rTube, 24, { color: [k, k, k * 0.99] });
      b.cyl('darkMetal', cx, c - 0.25, cz, cx, c + 0.25, cz, rTube + 0.12, rTube + 0.12, 24, {});
    }
    b.cyl('darkMetal', cx, y1 - 3, cz, cx, y1, cz, rTube + 0.05, rTube + 0.05, 24, { color: [0.55, 0.55, 0.55] });
    b.cyl('darkMetal', cx, y1, cz, cx, y1 + 0.5, cz, rTube + 0.35, rTube + 0.35, 24, { caps: true }); // оголовок
    // ферма: ноги, пояса, крестовые раскосы по граням
    const dh = HT / LV;
    for (let l = 0; l < LV; l++) {
      const ha = y0 + l * dh, hb = ha + dh;
      for (let k = 0; k < NS; k++) {
        const k2 = (k + 1) % NS;
        st(cor(ha, k), cor(hb, k), 0.42);
        st(cor(hb, k), cor(hb, k2), 0.2);
        st(cor(ha, k), cor(hb, k2), 0.13);
        st(cor(ha, k2), cor(hb, k), 0.13);
      }
    }
    for (let k = 0; k < NS; k++) st(cor(y0, k), cor(y0, (k + 1) % NS), 0.24);
    // распорки к стволу на каждом втором ярусе
    for (let l = 2; l <= LV; l += 2) {
      const h = y0 + l * dh;
      for (let k = 0; k < NS; k++) {
        const a = ang(k);
        st(V(cx + Math.cos(a) * (rTube + 0.1), h, cz + Math.sin(a) * (rTube + 0.1)), cor(h, k), 0.15);
      }
    }
    // площадки обслуживания с ограждением; красные заградительные огни
    const plat = (h, lights, blink) => {
      const ro = rad(h) + 0.9;
      const ring = new THREE.RingGeometry(rTube + 0.1, ro, 32, 1);
      ring.rotateX(-Math.PI / 2);
      b.geo('stackGrate', ring, G.mtx(cx, h + 0.05, cz, 0), {});
      ring.dispose();
      let prev = null;
      for (let k = 0; k <= 32; k++) {
        const a = (k / 32) * Math.PI * 2;
        const p = V(cx + Math.cos(a) * ro, h + 1.1, cz + Math.sin(a) * ro);
        if (prev) st(prev, p, 0.05, 'stackGrey');
        if (k % 4 === 0) st(V(p.x, h, p.z), p, 0.04, 'stackGrey');
        prev = p;
      }
      if (lights) for (let k = 0; k < 4; k++) {
        const a = (k / 4) * Math.PI * 2 + 0.3;
        redLight(V(cx + Math.cos(a) * (ro + 0.3), h + 1.5, cz + Math.sin(a) * (ro + 0.3)), 3.2, blink, 0.18);
      }
    };
    plat(y0 + 4 * dh, true, 0);
    plat(y0 + 8 * dh, false, 0);
    plat(y0 + 11 * dh, true, 0);
    plat(yT, false, 0);
    plat(y1 - 0.4, true, 2.1);
    // лестница по стволу (вертикальные марши с клеткой)
    const la = Math.PI / NS * 3;
    const lx = cx + Math.cos(la) * (rTube + 0.6), lz = cz + Math.sin(la) * (rTube + 0.6);
    b.box('stackGrey', lx - 0.45, y0, lz - 0.45, lx + 0.45, y1 - 0.4, lz + 0.45, { skip: 'py,ny', color: [0.5, 0.5, 0.5] });
    if (striped) S.stackTop = V(cx, y1, cz);
  }

  // ---------------------------------------------------------------- саркофаг 4-го блока
  function buildSarcophagus(b, grp) {
    const so = { uv: 1 / 8 };
    const X0 = 150, X1 = 215, Z0 = 455, Z1 = 512, H = 50, RZ = 484, RY = 63;
    const ao = G.groundAO(0, 0.25);
    b.box('sarco', X0, 0, Z0, X1, H, Z1, { skip: 'py,ny', color: ao, uv: 1 / 8 });
    G.col.add(X0, 0, Z0, X1, RY, Z1);
    // кровля: профиль (север — уступ и подъём к коньку, юг — спуск), выдавленный вдоль x
    const shape = new THREE.Shape([
      new THREE.Vector2(-Z0, H), new THREE.Vector2(-Z1, H), new THREE.Vector2(-RZ, RY), new THREE.Vector2(-Z0, H + 4),
    ]);
    const roof = new THREE.ExtrudeGeometry(shape, { depth: X1 - X0, bevelEnabled: false });
    b.geo('sarco', roof, new THREE.Matrix4().makeTranslation(X0, 0, 0).multiply(new THREE.Matrix4().makeRotationY(Math.PI / 2)), { uvScale: [1 / 8, 1 / 8] });
    roof.dispose();
    // трубный накат на северном скате
    const north = (z) => G.lerp(H + 4, RY, (z - Z0) / (RZ - Z0));
    for (let z = Z0 + 1.2; z < RZ - 0.5; z += 1.45) b.cyl('sarcoRust', X0 - 1.5, north(z) + 0.62, z, X1 + 1.5, north(z) + 0.62, z, 0.62, 0.62, 10, { color: [0.85 + G.hashi(z | 0, 1, 2) * 0.25, 0.9, 0.9] });
    // южные щиты: рёбра по скату и наклонные щиты у южной стены
    const south = (z) => G.lerp(RY, H, (z - RZ) / (Z1 - RZ));
    for (let x = X0 + 3; x < X1; x += 6.5) b.cyl('sarcoRust', x, south(RZ + 0.5) + 0.3, RZ + 0.5, x, H + 0.3, Z1, 0.28, 0.28, 4, {});
    b.quad('sarcoPanel', V(X0, 18, Z1 + 12), V(X1, 18, Z1 + 12), V(X1, H - 4, Z1), V(X0, H - 4, Z1), { uvs: [[0, 0], [13, 0], [13, 6], [0, 6]] });
    for (let x = X0 + 2; x < X1; x += 8) b.cyl('rust', x, 0, Z1 + 11.5, x, 18.2, Z1 + 11.5, 0.35, 0.35, 6);
    b.box('sarco', X0, 0, Z1, X1, 18, Z1 + 12, Object.assign({ only: 'pz,nx,px', color: ao }, so));
    G.col.add(X0, 0, Z1, X1, 18, Z1 + 12);
    for (const [x, z, y] of [[X0, Z0, H + 4], [X1, Z0, H + 4], [X0, RZ, RY], [X1, RZ, RY], [X0, Z1, H], [X1, Z1, H]]) redLight(V(x, y + 1.4, z), 2.8, 0, 0.2);
    // каскадная стена (северная): четыре уступа, через нижние три — пролом
    const BX0 = 179, BX1 = 187, BH = 7;
    const steps = [[427, 434, 12], [434, 441, 24], [441, 448, 36], [448, 455, 48]];
    let prevTop = 0;
    for (const [z0, z1, top] of steps) {
      const parts = z0 < 446 ? [[MX1, BX0], [BX1, 213]] : [[MX1, 213]];
      for (const [xa, xb] of parts) {
        b.box('sarco', xa, 0, z0, xb, top, z1, Object.assign({ skip: 'ny', color: ao }, so));
        G.col.add(xa, 0, z0, xb, top, z1);
      }
      if (parts.length > 1) { // перемычка над проломом
        b.box('sarco', BX0, BH, z0, BX1, top, z1, Object.assign({ skip: 'ny' }, so));
        G.col.add(BX0, BH, z0, BX1, top, z1);
      }
      // стальные рёбра-опалубки на подступенке
      for (let x = MX1 + 1.5; x < 212; x += 4.6) {
        if (z0 < 446 && x > BX0 - 1 && x < BX1 + 1 && prevTop < BH) continue;
        b.box('sarcoPanel', x - 0.3, prevTop, z0 - 0.45, x + 0.3, top, z0, { uv: 0.5 });
      }
      // балки на уступе
      for (let x = MX1 + 2; x < 212; x += 7.5) b.box('sarcoRust', x, top, z0 + 0.3, x + 0.6, top + 0.9, z1 - 0.3);
      prevTop = top;
    }
    // пролом: коридор внутрь (до z=446) и стенка в конце
    const io = { sky: 0.15 };
    b.box('breachInside', BX0, 0, 427, BX0 + 0.02, BH, 446, Object.assign({ only: 'px' }, io));
    b.box('breachInside', BX1 - 0.02, 0, 427, BX1, BH, 446, Object.assign({ only: 'nx' }, io));
    b.box('breachInside', BX0, BH - 0.02, 427, BX1, BH, 446, Object.assign({ only: 'ny' }, io));
    b.box('rubbleMat', BX0, 0, 427, BX1, 0.04, 446, Object.assign({ only: 'py', uv: 0.5 }, io));
    G.col.add(BX0, 0, 427, BX1, 0.04, 446, 'rubble');
    b.box('black', BX0, 0, 445.9, BX1, BH, 446, { only: 'nz' });
    G.col.add(BX0, 0, 446, BX1, BH, 447);
    for (let i = 0; i < 9; i++) { // рваные края
      const x = G.lerp(BX0, BX1, i / 8), h = BH - 0.2 - G.hashi(i, 1, 2) * 1.6;
      b.box('sarco', x - 0.5, h, 426.4, x + 0.5, BH + 0.4, 427.2, so);
    }
    S.breach = { x0: BX0, x1: BX1, z0: 427, z1: 446, center: V(183, 2.5, 436), deep: V(183, 1.7, 443) };
    G.addLight({ pos: V(183, 3.6, 441), color: 0x5aff38, intensity: 1.6, range: 18, tag: 'breach' });
    G.addLight({ pos: V(183, 2.2, 429), color: 0x48d830, intensity: 0.7, range: 12, tag: 'breach' });
    // светящиеся куски в глубине пролома
    const R = G.rng(4444);
    const mats = [];
    for (let i = 0; i < 60; i++) {
      const x = BX0 + 0.5 + R() * (BX1 - BX0 - 1), z = 434 + R() * 11.5;
      mats.push(G.mtxE(x, 0.03, z, R() * 3, R() * 3, R() * 3, 1.2 + R() * 2.5));
    }
    G.instance(grp, { uranium: P().chunkGeo(11, 0.12) }, mats);
    for (let i = 0; i < 16; i++) S.glows.add(V(BX0 + 0.5 + R() * 7, 0.3 + R() * 0.6, 435 + R() * 10.5), 0x6cff40, 1.4 + R() * 1.4, 0.3, 0.8);
    // восточная контрфорсная стена: ступенчатые контрфорсы и стенка между ними
    b.box('sarco', X1, 0, 459, X1 + 4, 38, 509, Object.assign({ skip: 'ny', color: ao }, so));
    for (let z = 461; z <= 508; z += 9.4) {
      for (const [x0, x1, top] of [[X1 + 4, X1 + 9, 44], [X1 + 9, X1 + 14, 30], [X1 + 14, X1 + 19, 15]]) {
        b.box('sarco', x0 - 4, 0, z - 1.1, x1, top, z + 1.1, Object.assign({ skip: 'ny', color: ao }, so));
      }
    }
    G.col.add(X1, 0, 459, X1 + 19, 44, 509);
    // обломки и графит на площадке
    for (let i = 0; i < 46; i++) {
      const x = 152 + R() * 82, z = 404 + R() * 20;
      if (x > BX0 - 4 && x < BX1 + 4 && z > 409) continue;
      const s = 0.4 + R() * 1.6;
      const M = G.mtxE(x, s * 0.3, z, R() * 0.6, R() * 6, R() * 0.6);
      P().bx(b, 'rubbleMat', M, -s, -s * 0.4, -s * 0.7, s, s * 0.4, s * 0.7, { uv: 0.5 });
      if (s > 1.0) G.col.add(x - s * 0.7, 0, z - s * 0.7, x + s * 0.7, s * 0.65, z + s * 0.7, 'rubble');
      if (R() < 0.5) b.cyl('rust', x, s * 0.5, z, x + (R() - 0.5) * 2, s * 0.5 + R() * 1.5, z + (R() - 0.5) * 2, 0.03, 0.03, 3);
    }
    S.graphite = [];
    for (let i = 0; i < 22; i++) {
      const x = 158 + R() * 70, z = 402 + R() * 22;
      if (x > BX0 - 2 && x < BX1 + 2 && z > 416) continue;
      P().bx(b, 'graphite', G.mtxE(x, 0.13, z, 0, R() * 6, (R() - 0.5) * 0.5), -0.13, -0.13, -0.3, 0.13, 0.13, 0.3, { uv: 2 });
      S.graphite.push(V(x, 0.2, z));
    }
    // пожарные машины, брошенные в ту ночь
    P().fireTruck(b, G.mtx(166, 0.03, 414, 0.35));
    P().fireTruck(b, G.mtx(202, 0.03, 410, -0.55));
    S.fireTrucks = [V(166, 1, 414), V(202, 1, 410)];
    // башенный кран у контрфорсов
    const cx = 244, cz = 452;
    const leg = (h, sx, sz) => V(cx + sx * 2, h, cz + sz * 2);
    const Lg = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (const [sx, sz] of Lg) { const A = leg(0, sx, sz), B = leg(78, sx, sz); b.cyl('lattice', A.x, 0, A.z, B.x, 78, B.z, 0.16, 0.16, 4); }
    for (let h = 0; h < 78; h += 6) for (let k = 0; k < 4; k++) {
      const [ax, az] = Lg[k], [bx, bz] = Lg[(k + 1) % 4];
      const A = leg(h, ax, az), B = leg(h + 6, bx, bz);
      b.cyl('lattice', A.x, A.y, A.z, B.x, B.y, B.z, 0.06, 0.06, 3);
    }
    b.box('farYellow', cx - 64, 78, cz - 1, cx + 16, 80, cz + 1);
    b.box('farDark', cx + 8, 76, cz - 2, cx + 16, 80, cz + 2);
    b.cyl('wire', cx - 46, 78, cz, cx - 46, 44, cz, 0.04, 0.04, 3);
    b.box('darkMetal', cx - 47, 42.5, cz - 1, cx - 45, 44, cz + 1);
    G.col.add(cx - 2.2, 0, cz - 2.2, cx + 2.2, 78, cz + 2.2);
    redLight(V(cx - 64, 80.6, cz), 2.6, 1.7, 0.2);
    redLight(V(cx, 82, cz), 2.6, 1.7, 0.2);
  }

  // ---------------------------------------------------------------- АБК с буквами и переходом в машзал
  function buildAdmin(b) {
    const x0 = -12, x1 = 50, z0 = 396, z1 = 416, h = 19;
    b.box('plantWall', x0, 0, z0, x1, h, z1, { uv: 1 / 6, skip: 'ny', color: tone(5) });
    b.box('plantRoof', x0, h, z0, x1, h + 0.25, z1, { only: 'py', uv: 0.1 });
    for (let k = 0; k < 5; k++) {
      const y = 1.6 + k * 3.4;
      b.box('plantGlass', x0 + 1, y, z0 - 0.06, x1 - 1, y + 1.7, z0, { only: 'nz' });
      for (let x = x0 + 1; x <= x1 - 1; x += 3) b.box('plantDark', x - 0.12, y, z0 - 0.12, x + 0.12, y + 1.7, z0, { uv: 0.5 });
    }
    G.col.add(x0, 0, z0, x1, h, z1);
    // буквы на крыше
    for (let x = x0 + 4; x < x1 - 2; x += 6) {
      b.box('lattice', x - 0.08, h, z0 + 1.0, x + 0.08, h + 5.4, z0 + 1.2);
      b.box('lattice', x - 0.08, h, z0 + 3.0, x + 0.08, h + 0.2, z0 + 1.2);
    }
    b.sign('letters', (x0 + x1) / 2, h + 2.9, z0 + 0.9, Math.PI, 56, 5.25, { off: 0, sky: 1 });
    // вход
    b.box('concrete', 14, 0, z0 - 4, 26, 0.3, z0, {});
    b.box('concrete', 13, 4, z0 - 5, 27, 4.4, z0, {});
    G.col.add(14, 0, z0 - 4, 26, 0.3, z0, 'stone');
    for (const x of [13.6, 26.4]) { b.box('concrete', x - 0.25, 0.3, z0 - 4.85, x + 0.25, 4, z0 - 4.35, {}); G.col.add(x - 0.25, 0, z0 - 4.85, x + 0.25, 4, z0 - 4.35); }
    // переход в машзал на уровне второго этажа
    b.box('plantWall', 18, 6.5, z1, 24, 10.5, TZ0, { uv: 1 / 6 });
    b.box('plantGlass', 17.94, 7.6, z1 + 0.5, 18, 9.6, TZ0 - 0.5, { only: 'nx' });
    b.box('plantGlass', 24, 7.6, z1 + 0.5, 24.06, 9.6, TZ0 - 0.5, { only: 'px' });
  }

  // ---------------------------------------------------------------- площадка: фонари, знаки, техника
  function buildYard(b) {
    for (const [x, z] of [[62, 391], [92, 391], [122, 391], [150, 391], [230, 393]]) P().lampPost(b, x, z, -Math.PI / 2, (G.hashi(x, z, 5) - 0.5) * 0.1);
    P().signPost(b, 172, 421, Math.PI, 'sign_rad', 0.8, 0.8, 2.2);
    P().signPost(b, 194, 422, Math.PI, 'sign_rad', 0.8, 0.8, 2.2);
    P().truck(b, G.mtx(66, 0.03, 405, 1.2), 'paintKhaki');
    P().bus(b, G.mtxE(124, 0.03, 402, 0, 0.4, 0.02));
    // бетонные блоки и мешки с песком у пролома
    const R = G.rng(1402);
    for (let i = 0; i < 9; i++) {
      const x = 150 + R() * 12, z = 398 + R() * 20, r = R() * 3;
      P().bx(b, 'concrete', G.mtx(x, 0, z, r), -1.2, 0, -0.6, 1.2, 1.1, 0.6, { color: G.groundAO(0, 0.4) });
      P().solid(G.mtx(x, 0, z, r), -1.2, 0, -0.6, 1.2, 1.1, 0.6);
    }
  }

  // ---------------------------------------------------------------- ликвидация: техника, склады, ПУСО, могильники, прожекторы
  // Всё в «родных» координатах станции; проход от КПП к пролому (x 172–194) остаётся свободным.
  function buildLiquidation(b, grp) {
    const R = G.rng(8642);
    const ao = G.groundAO(0, 0.35);
    const bx = P().bx, solid = P().solid;
    const L = (M, x, y, z) => V(x, y, z).applyMatrix4(M);
    const mm = (M, x, y, z, rx, ry, rz) => new THREE.Matrix4().multiplyMatrices(M, G.mtxE(x, y, z, rx || 0, ry || 0, rz || 0));
    const cylM = (mat, M, a, c, r0, r1, seg, o) => {
      const A = L(M, a[0], a[1], a[2]), B = L(M, c[0], c[1], c[2]);
      b.cyl(mat, A.x, A.y, A.z, B.x, B.y, B.z, r0, r1, seg || 8, o);
    };
    const wheels = (M, xs, zs, r, w, mat) => {
      const g = new THREE.CylinderGeometry(r, r, w, 12); g.rotateX(Math.PI / 2);
      for (const x of xs) for (const z of zs) b.geo(mat || 'rubber', g, mm(M, x, r, z));
      g.dispose();
    };
    // ферма из четырёх поясов с раскосами (стрела крана, мачта прожектора)
    const truss = (A, B, w0, w1, n, mat, rc, rd) => {
      const u = B.clone().sub(A).normalize();
      const v = new THREE.Vector3().crossVectors(u, V(0, 1, 0));
      if (v.lengthSq() < 1e-4) v.set(1, 0, 0);
      v.normalize();
      const w = new THREE.Vector3().crossVectors(v, u).normalize();
      const corner = (t, k) => {
        const hw = (w0 + (w1 - w0) * t) / 2;
        return A.clone().lerp(B, t).addScaledVector(v, (k === 0 || k === 3 ? -1 : 1) * hw).addScaledVector(w, (k < 2 ? -1 : 1) * hw);
      };
      const c = (p, q, r) => b.cyl(mat, p.x, p.y, p.z, q.x, q.y, q.z, r, r, 4);
      for (let k = 0; k < 4; k++) c(corner(0, k), corner(1, k), rc);
      for (let i = 0; i <= n; i++) {
        const t = i / n, t2 = (i + 1) / n;
        for (let k = 0; k < 4; k++) {
          const k2 = (k + 1) % 4;
          c(corner(t, k), corner(t, k2), rd);
          if (i < n) c(corner(t, i % 2 ? k : k2), corner(t2, i % 2 ? k2 : k), rd);
        }
      }
    };
    S.yardItems = [];
    const itemAt = (id, p, name, line, r) => S.yardItems.push({ id, pos: p, name, line, r: r || 4.5 });

    // ---- автокран «Демаг»: стрела поднята, крюк висит над могильником
    {
      const M = G.mtx(104, 0, 418, -0.15), yo = { color: ao };
      bx(b, 'darkMetal', M, -7.2, 0.7, -1.2, 6.6, 1.05, 1.2);
      bx(b, 'paintYellow', M, -7.4, 1.05, -1.45, 6.6, 2.0, 1.45, yo);
      bx(b, 'paintYellow', M, 6.6, 0.9, -1.45, 8.4, 3.1, 0.15, yo);
      bx(b, 'glassOutBroken', M, 8.38, 2.1, -1.35, 8.44, 2.9, 0.05);
      bx(b, 'glassOut', M, 6.8, 2.1, -1.47, 8.2, 2.9, -1.43);
      wheels(M, [-6.0, -4.6, -3.2, 3.6, 5.0], [-1.25, 1.25], 0.62, 0.5);
      for (const ox of [-6.6, 5.6]) for (const s of [-1, 1]) {
        bx(b, 'darkMetal', M, ox - 0.2, 1.1, s > 0 ? 1.45 : -3.7, ox + 0.2, 1.5, s > 0 ? 3.7 : -1.45);
        bx(b, 'darkMetal', M, ox - 0.12, 0.2, s * 3.5 - 0.12, ox + 0.12, 1.2, s * 3.5 + 0.12);
        bx(b, 'woodDark', M, ox - 0.5, 0, s * 3.5 - 0.5, ox + 0.5, 0.2, s * 3.5 + 0.5);
      }
      bx(b, 'darkMetal', M, -2.4, 2.0, -1.0, 0.6, 2.3, 1.0);
      bx(b, 'paintYellow', M, -5.2, 2.3, -1.5, 1.6, 3.9, 1.5, yo);
      bx(b, 'darkMetal', M, -6.4, 2.3, -1.4, -5.2, 4.3, 1.4);
      bx(b, 'paintYellow', M, 0.2, 2.3, 1.5, 1.9, 4.2, 2.5, yo);
      bx(b, 'glassOut', M, 1.88, 3.1, 1.6, 1.94, 4.0, 2.4);
      const el = 1.02, len = 46;
      const base = L(M, 1.0, 3.6, 0), tip = L(M, 1.0 + Math.cos(el) * len, 3.6 + Math.sin(el) * len, 0);
      truss(base, tip, 1.5, 0.75, 22, 'paintYellow', 0.1, 0.045);
      const fr = L(M, -3.6, 8.2, 0);
      for (const s of [-1, 1]) { const f0 = L(M, -1.2, 3.9, s * 1.1); b.cyl('darkMetal', f0.x, f0.y, f0.z, fr.x, fr.y, fr.z, 0.12, 0.1, 6); }
      for (const s of [-0.3, 0.3]) { const q = L(M, -3.6, 8.2, s); b.cyl('wire', q.x, q.y, q.z, tip.x, tip.y + 0.4, tip.z, 0.03, 0.03, 3); }
      b.box('darkMetal', tip.x - 0.5, tip.y - 0.5, tip.z - 0.5, tip.x + 0.5, tip.y + 0.5, tip.z + 0.5);
      const hookY = 13;
      b.cyl('wire', tip.x, tip.y - 0.5, tip.z, tip.x, hookY + 0.9, tip.z, 0.03, 0.03, 3);
      b.box('paintYellow', tip.x - 0.4, hookY, tip.z - 0.25, tip.x + 0.4, hookY + 0.9, tip.z + 0.25);
      b.cyl('darkMetal', tip.x, hookY, tip.z, tip.x, hookY - 0.6, tip.z, 0.08, 0.05, 6);
      solid(M, -7.4, 0, -1.5, 8.4, 4.3, 1.5);
      redLight(tip.clone().add(V(0, 0.8, 0)), 2.2, 1.9, 0.25);
      itemAt('crane', L(M, 2, 1.6, 0), 'Кран «Демаг»', 'Немецкий автокран. Такими ставили стены саркофага. В кабине на сиденье — свинцовый фартук.', 6);
    }

    // ---- бетономешалки
    const mixer = (x, z, yaw, cab) => {
      const M = G.mtx(x, 0, z, yaw);
      bx(b, 'darkMetal', M, -3.7, 0.6, -0.55, 3.6, 0.95, 0.55);
      bx(b, cab, M, 2.3, 0.95, -1.15, 3.9, 2.75, 1.15, { color: ao });
      bx(b, 'glassOutBroken', M, 3.88, 1.85, -1.05, 3.94, 2.55, 1.05);
      bx(b, 'darkMetal', M, -3.6, 0.95, -1.0, 2.1, 1.2, 1.0);
      cylM('paintGray', M, [-3.3, 1.75, 0], [1.9, 2.6, 0], 1.25, 0.75, 14, { caps: true });
      cylM('paintGray', M, [-3.3, 1.75, 0], [-3.9, 1.6, 0], 1.25, 0.55, 14, { caps: true });
      cylM('black', M, [-3.9, 1.6, 0], [-3.95, 1.59, 0], 0.45, 0.45, 10, { caps: true });
      for (const s of [-1, 1]) cylM('darkMetal', M, [-1.4, 1.2, s * 0.9], [-1.4, 2.6, s * 0.5], 0.08, 0.08, 5);
      bx(b, 'rust', mm(M, -4.3, 1.1, 0, 0, 0, -0.5), -0.6, -0.05, -0.25, 0.6, 0.05, 0.25);
      wheels(M, [-2.7, -1.5, 2.9], [-1.0, 1.0], 0.55, 0.42);
      solid(M, -4.2, 0, -1.25, 3.9, 3.0, 1.25);
      return M;
    };
    const mx = mixer(136, 388, 0.12, 'paintBlue');
    mixer(145, 392.5, 0.2, 'paintYellow');
    itemAt('mixer', L(mx, 0, 1.6, 0), 'Бетономешалка', 'Барабан ещё медленно проворачивается. Внутри что-то стучит, как камень. Или не камень.');

    // ---- БТР химразведки и инженерная машина
    {
      const M = G.mtx(214, 0, 392, -1.2), k = 'paintKhaki', o = { color: ao };
      bx(b, k, M, -3.3, 0.55, -1.4, 2.4, 1.85, 1.4, o);
      bx(b, k, mm(M, 2.95, 1.42, 0, 0, 0, -0.62), -0.75, -0.07, -1.35, 0.75, 0.07, 1.35, o);
      bx(b, k, M, 2.4, 0.6, -1.3, 3.25, 1.2, 1.3, o);
      bx(b, k, mm(M, -3.5, 1.45, 0, 0, 0, 0.55), -0.4, -0.07, -1.35, 0.4, 0.07, 1.35, o);
      cylM(k, M, [0.6, 1.85, 0], [0.6, 2.35, 0], 0.6, 0.5, 10, { caps: true });
      cylM('darkMetal', M, [1.0, 2.15, 0], [3.0, 2.2, 0], 0.06, 0.05, 6);
      for (const [hx, hz] of [[1.6, -0.6], [1.6, 0.6], [-1.8, 0]]) bx(b, 'darkMetal', M, hx - 0.35, 1.85, hz - 0.3, hx + 0.35, 1.9, hz + 0.3);
      bx(b, 'black', M, 2.42, 1.4, -0.9, 2.5, 1.7, -0.2); bx(b, 'black', M, 2.42, 1.4, 0.2, 2.5, 1.7, 0.9);
      cylM('darkMetal', M, [-2.6, 1.85, 1.0], [-2.6, 3.6, 1.0], 0.02, 0.015, 3); // антенна
      wheels(M, [-2.4, -0.9, 0.7, 2.2], [-1.42, 1.42], 0.56, 0.4);
      solid(M, -3.6, 0, -1.65, 3.4, 2.4, 1.65);
      itemAt('btr', L(M, 0, 1.2, 0), 'БТР химразведки', 'На броне мелом: «Фон — 30». Люки задраены изнутри.');
    }
    {
      const M = G.mtx(238, 0, 414, -2.0), k = 'paintKhaki', o = { color: ao };
      for (const s of [-1, 1]) {
        bx(b, 'rubber', M, -3.6, 0.05, s > 0 ? 1.0 : -1.7, 3.5, 0.95, s > 0 ? 1.7 : -1.0);
        for (let i = 0; i < 6; i++) cylM('darkMetal', M, [-2.7 + i * 1.08, 0.42, s * 1.7], [-2.7 + i * 1.08, 0.42, s * 1.76], 0.36, 0.36, 10, { caps: true });
        bx(b, k, M, -3.4, 0.95, s > 0 ? 1.0 : -1.75, 3.3, 1.05, s > 0 ? 1.75 : -1.0, o);
      }
      bx(b, k, M, -3.4, 0.6, -1.0, 3.0, 1.8, 1.0, o);
      bx(b, k, mm(M, 3.3, 1.25, 0, 0, 0, -0.9), -0.68, -0.06, -1.0, 0.68, 0.06, 1.0, o);
      bx(b, k, M, -0.8, 1.8, -0.9, 1.0, 2.6, 0.9, o);
      bx(b, 'black', M, 0.98, 2.1, -0.7, 1.04, 2.45, 0.7);
      bx(b, 'darkMetal', mm(M, 4.25, 0.65, 0, 0, 0, 0.12), -0.12, -0.6, -2.0, 0.12, 0.6, 2.0);
      for (const s of [-1, 1]) cylM('darkMetal', M, [2.6, 1.0, s * 1.2], [4.1, 0.7, s * 1.2], 0.09, 0.09, 6);
      cylM(k, M, [0.2, 2.5, -0.3], [3.8, 5.6, -0.3], 0.2, 0.16, 8);
      cylM(k, M, [3.8, 5.6, -0.3], [5.6, 3.6, -0.3], 0.16, 0.13, 8);
      cylM('darkMetal', M, [1.0, 2.6, -0.3], [2.6, 4.4, -0.3], 0.08, 0.08, 6);
      for (const a of [-0.5, 0, 0.5]) bx(b, 'darkMetal', mm(M, 5.65, 3.4, -0.3, a, 0, 0.3), -0.05, -0.6, -0.05, 0.05, 0.05, 0.05);
      solid(M, -3.6, 0, -1.8, 4.4, 2.6, 2.0);
      itemAt('imr', L(M, 0, 1.2, 0), 'ИМР-2', 'Инженерная машина. Клешнёй собирали графит. Стрела застыла на полпути, будто ждёт команды.');
    }

    // ---- вагончики дозиметристов
    const cabin = (x, z, yaw, mat) => {
      const M = G.mtx(x, 0, z, yaw);
      for (const cx of [-2.4, 0, 2.4]) bx(b, 'concrete', M, cx - 0.3, 0, -1.0, cx + 0.3, 0.45, 1.0, { color: ao });
      bx(b, mat, M, -3, 0.45, -1.25, 3, 2.95, 1.25, { color: G.groundAO(0.45, 0.25) });
      bx(b, 'rust', M, -3.1, 2.95, -1.35, 3.1, 3.05, 1.35);
      for (const wx of [-1.9, 1.5]) {
        bx(b, 'plantDark', M, wx - 0.55, 1.5, 1.25, wx + 0.55, 2.3, 1.29);
        bx(b, 'darkMetal', M, wx - 0.6, 1.44, 1.25, wx + 0.6, 1.5, 1.32);
      }
      bx(b, 'doorPaint', M, -0.35, 0.5, 1.25, 0.45, 2.55, 1.3);
      bx(b, 'darkMetal', M, -0.45, 0, 1.3, 0.55, 0.22, 1.9);
      bx(b, 'darkMetal', M, -0.45, 0.22, 1.3, 0.55, 0.42, 1.6);
      solid(M, -3.1, 0, -1.35, 3.1, 3.05, 1.35);
      return M;
    };
    const cb = cabin(72, 383.6, 0, 'paintGreen');
    cabin(79.6, 383.6, 0, 'paintBlue');
    itemAt('cabin', L(cb, 0, 1.4, 1.6), 'Вагончик дозиметристов', 'На столе журнал замеров. Последняя запись обрывается на середине цифры.');

    // ---- склад: блоки ФБС, трубы, кабельные барабаны
    const fbs = (x, z, yaw, rows) => {
      const M = G.mtx(x, 0, z, yaw);
      for (let r = 0; r < rows; r++) for (let k = 0; k < 3; k++) {
        if (r === rows - 1 && R() < 0.35) continue;
        bx(b, 'concrete', mm(M, (R() - 0.5) * 0.15, r * 0.6, -0.68 + k * 0.68, 0, (R() - 0.5) * 0.05, 0), -1.2, 0, -0.3, 1.2, 0.58, 0.3, { color: ao, uv: 0.8 });
      }
      solid(M, -1.3, 0, -1.05, 1.3, rows * 0.6, 1.05);
    };
    fbs(88, 397, 0.1, 3); fbs(94, 399.5, -0.05, 2); fbs(91, 387, 1.5, 3); fbs(97.5, 386.5, 1.45, 1);
    {
      const M = G.mtx(262, 0, 398, 0.3), r = 0.42;
      for (const cx of [-3, 0, 3]) bx(b, 'woodDark', M, cx - 0.12, 0, -1.4, cx + 0.12, 0.14, 1.4);
      for (let row = 0; row < 3; row++) for (let k = 0; k <= 2 - row; k++) {
        const zz = (k - (2 - row) / 2) * 0.86, yy = 0.14 + r + row * 0.745;
        cylM('rust', M, [-4.5, yy, zz], [4.5, yy, zz], r, r, 12);
        for (const ex of [-4.47, 4.45]) cylM('black', M, [ex, yy, zz], [ex + 0.02, yy, zz], r * 0.9, r * 0.9, 10, { caps: true });
      }
      solid(M, -4.5, 0, -1.3, 4.5, 2.4, 1.3);
    }
    const reel = (x, z, yaw, lying) => {
      const M = G.mtx(x, 0, z, yaw);
      const ax = lying ? (t) => [0, 0.62 + t, 0] : (t) => [0, 1.15, t];
      cylM('woodDark', M, ax(-0.62), ax(-0.54), 1.15, 1.15, 14, { caps: true });
      cylM('woodDark', M, ax(0.54), ax(0.62), 1.15, 1.15, 14, { caps: true });
      cylM('black', M, ax(-0.54), ax(0.54), 0.85, 0.85, 14);
      solid(M, -1.15, 0, lying ? -1.15 : -0.62, 1.15, lying ? 1.24 : 2.3, lying ? 1.15 : 0.62);
    };
    reel(114, 395, 0.3, false); reel(117.5, 397.8, 1.2, true); reel(111.6, 399.2, 2.0, false);

    // ---- бетонные отбойники вдоль прохода к пролому
    for (const x of [171.5, 194.5]) for (const z of [381.5, 386, 390.5]) {
      const M = G.mtx(x + (R() - 0.5) * 0.3, 0, z, Math.PI / 2 + (R() - 0.5) * 0.12);
      bx(b, 'concrete', M, -1.0, 0, -0.32, 1.0, 0.28, 0.32, { color: ao });
      bx(b, 'concrete', M, -1.0, 0.28, -0.14, 1.0, 0.82, 0.14, { color: ao });
      for (let i = 0; i < 4; i++) bx(b, i % 2 ? 'paintWhite' : 'paintRed', M, -1.0 + i * 0.5, 0.6, -0.145, -0.5 + i * 0.5, 0.75, 0.145);
      solid(M, -1.0, 0, -0.32, 1.0, 0.82, 0.32);
    }
    P().loudspeaker(b, 196.6, 386, -Math.PI / 2);
    P().loudspeaker(b, 169.4, 404, Math.PI / 2);

    // ---- ПУСО: рамка с форсунками над съездом, бак, табличка
    {
      const M = G.mtx(282, 0, 393, 0);
      for (const s of [-1, 1]) {
        for (const ox of [-1.5, 1.5]) cylM('rust', M, [ox, 0, s * 2.4], [ox, 4.6, s * 2.4], 0.1, 0.1, 6);
        cylM('rust', M, [-1.5, 1.2, s * 2.4], [1.5, 1.2, s * 2.4], 0.07, 0.07, 6);
        for (let i = 0; i < 6; i++) cylM('darkMetal', M, [-1.25 + i * 0.5, 1.2, s * 2.4], [-1.25 + i * 0.5, 1.2, s * 2.22], 0.03, 0.02, 4);
        solid(M, -1.65, 0, s * 2.4 - 0.15, -1.35, 4.7, s * 2.4 + 0.15);
        solid(M, 1.35, 0, s * 2.4 - 0.15, 1.65, 4.7, s * 2.4 + 0.15);
      }
      for (const ox of [-1.5, 1.5]) cylM('rust', M, [ox, 4.6, -2.5], [ox, 4.6, 2.5], 0.1, 0.1, 6);
      for (let i = 0; i < 7; i++) cylM('rust', M, [-1.5, 4.5, -2.1 + i * 0.7], [1.5, 4.5, -2.1 + i * 0.7], 0.04, 0.04, 4);
      bx(b, 'concrete', M, -3.5, 0, -2.2, 3.5, 0.12, 2.2, { color: ao });
      bx(b, 'black', M, -2.5, 0.12, -0.3, 2.5, 0.13, 0.3);
      bx(b, 'paintGray', M, -1.66, 4.75, -1.0, -1.58, 5.45, 1.0);
      const sp = L(M, -1.68, 5.1, 0);
      b.sign('sign_puso', sp.x, sp.y, sp.z, -Math.PI / 2, 1.9, 0.66, { off: 0 });
      cylM('paintGreen', M, [0, 0, 5.4], [0, 2.6, 5.4], 1.2, 1.2, 14, { caps: true });
      cylM('rust', M, [0, 1.0, 4.2], [0, 1.0, 2.6], 0.06, 0.06, 5);
      solid(M, -1.25, 0, 4.15, 1.25, 2.6, 6.65);
      P().signPost(b, 286.5, 389.2, -Math.PI / 2, 'sign_dirty', 1.4, 0.3, 2.0);
      itemAt('puso', L(M, 0, 1.2, 0), 'ПУСО', 'Пункт специальной обработки. Здесь отмывали машины. С форсунок до сих пор капает.');
    }

    // ---- железнодорожный тупик: рельсы, платформы, крытый вагон
    {
      const z = 384, x0 = 236, x1 = 336;
      for (const dz of [-0.76, 0.76]) b.box('darkMetal', x0, 0.14, z + dz - 0.04, x1, 0.28, z + dz + 0.04, { uv: 0.5 });
      const sm = [];
      for (let x = x0 + 0.3; x < x1; x += 0.6) sm.push(G.mtx(x, 0, z, (R() - 0.5) * 0.06));
      G.instance(grp, G.builderGeo((bb) => bb.box('woodDark', -0.12, 0, -1.3, 0.12, 0.14, 1.3, { uv: 1 })), sm);
      b.box('darkMetal', x1 - 0.2, 0, z - 1.0, x1, 1.1, z + 1.0); // упор
      const bogie = (M, bxp) => {
        bx(b, 'darkMetal', M, bxp - 1.2, 0.35, -1.0, bxp + 1.2, 0.75, 1.0);
        const g = new THREE.CylinderGeometry(0.45, 0.45, 0.12, 12); g.rotateX(Math.PI / 2);
        for (const ox of [-0.85, 0.85]) for (const s of [-0.76, 0.76]) b.geo('darkMetal', g, mm(M, bxp + ox, 0.73, s));
        g.dispose();
      };
      const flat = (x, load) => {
        const M = G.mtx(x, 0, z, 0);
        bx(b, 'darkMetal', M, -6.6, 0.75, -1.4, 6.6, 1.1, 1.4);
        bx(b, 'woodDark', M, -6.6, 1.1, -1.45, 6.6, 1.18, 1.45, { uv: 0.6 });
        for (const p of [-4.6, 4.6]) bogie(M, p);
        if (load === 'blocks') for (let i = 0; i < 4; i++) bx(b, 'concrete', M, -5.7 + i * 2.9, 1.18, -1.2, -3.5 + i * 2.9, 2.1, 1.2, { uv: 0.6 });
        else { cylM('rust', M, [-5.8, 2.35, 0], [5.8, 2.35, 0], 1.15, 1.15, 16); for (const ex of [-5.78, 5.76]) cylM('black', M, [ex, 2.35, 0], [ex + 0.02, 2.35, 0], 1.05, 1.05, 14, { caps: true }); }
        solid(M, -6.6, 0, -1.45, 6.6, load === 'blocks' ? 2.1 : 3.5, 1.45);
      };
      flat(266, 'blocks'); flat(296, 'pipe');
      const M = G.mtx(318, 0, z, 0);
      bx(b, 'darkMetal', M, -7, 0.75, -1.4, 7, 1.1, 1.4);
      bx(b, 'paintRed', M, -7, 1.1, -1.5, 7, 4.1, 1.5, { color: [0.5, 0.36, 0.32] });
      bx(b, 'rust', M, -7.1, 4.1, -1.6, 7.1, 4.3, 1.6);
      for (const s of [-1, 1]) bx(b, 'rust', M, -1.0, 1.2, s > 0 ? 1.5 : -1.56, 1.0, 3.7, s > 0 ? 1.56 : -1.5);
      for (const p of [-5, 5]) bogie(M, p);
      solid(M, -7.1, 0, -1.6, 7.1, 4.3, 1.6);
    }

    // ---- могильники: курганы снятого грунта под табличками
    S.hot = [];
    const heap = (x, z, w, d, h, seed) => {
      const g = new THREE.SphereGeometry(1, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const px = p.getX(i), py = p.getY(i), pz = p.getZ(i);
        const n = 1 + (G.noise2(px * 2.3 + seed, pz * 2.3, seed) - 0.5) * 0.4;
        p.setXYZ(i, px * w * n, py * h * (0.8 + n * 0.2), pz * d * n);
      }
      g.computeVertexNormals();
      b.geo('dirt', g, G.mtx(x, -0.2, z, R() * 6), { uvScale: [w * 0.8, d * 0.8] });
      g.dispose();
      G.col.add(x - w * 0.55, 0, z - d * 0.55, x + w * 0.55, h * 0.7, z + d * 0.55, 'rubble');
      S.hot.push(V(x, 1, z));
    };
    heap(128, 423, 7, 4.5, 2.2, 3);
    heap(304, 412, 9, 6, 2.6, 7);
    P().signPost(b, 121.5, 418.5, Math.PI, 'sign_burial', 0.8, 0.62, 1.9);
    P().signPost(b, 296, 405.5, Math.PI, 'sign_burial', 0.8, 0.62, 1.9);
    P().signPost(b, 301, 404.8, Math.PI, 'sign_dirty', 1.4, 0.3, 1.6);
    itemAt('heap', V(304, 1, 405.8), 'Могильник', 'Под плёнкой — земля, снятая вместе с травой. Счётчик захлёбывается.', 5);

    // ---- прожекторные мачты: светят на саркофаг, один прожектор моргает
    const mast = (x, z, broken) => {
      truss(V(x, 0, z), V(x, 27, z), 2.4, 1.0, 9, 'lattice', 0.09, 0.04);
      b.box('darkMetal', x - 1.1, 27, z - 1.1, x + 1.1, 27.15, z + 1.1);
      for (const s of [-1, 1]) b.box('lattice', x - 1.1, 27.15, z + s * 1.1 - 0.02, x + 1.1, 28.1, z + s * 1.1 + 0.02);
      const aim = Math.atan2(183 - x, 440 - z);
      for (let i = 0; i < 4; i++) {
        const M = G.mtxE(x + (i - 1.5) * 0.5, 28.4, z, 0.3, aim, 0);
        bx(b, 'darkMetal', M, -0.22, -0.22, -0.2, 0.22, 0.22, 0.2);
        bx(b, 'lampGlass', M, -0.19, -0.19, 0.2, 0.19, 0.19, 0.22);
        if (!(broken && i === 2)) S.glows.add(L(M, 0, 0, 0.4), 0xfff2d8, 2.6, broken && i === 1 ? 0.6 : 0.05, 0.35);
      }
      G.col.add(x - 1.2, 0, z - 1.2, x + 1.2, 27, z + 1.2);
    };
    mast(156, 383, false);
    mast(262, 424, true);

    // ---- мёртвые сосны по краям площадки
    for (const [seed, pts] of [[8, [[53, 381], [57, 388.5], [54, 394], [318, 392], [324, 401], [270, 423]]], [19, [[320, 421], [330, 410], [308, 389], [333, 390], [284, 421], [61, 380]]]]) {
      const ms = [], cs = [];
      for (const [x, z] of pts) {
        ms.push(G.mtx(x, 0, z, R() * 6, 0.8 + R() * 0.35));
        const t = 0.7 + R() * 0.25; cs.push(new THREE.Color(t, t * 0.92, t * 0.85));
        G.col.add(x - 0.3, 0, z - 0.3, x + 0.3, 8, z + 0.3);
      }
      G.instance(grp, P().pineGeos(seed, true), ms, cs);
    }
  }

  // ---------------------------------------------------------------- ОРУ: порталы, шины, ЛЭП на запад
  function buildSwitchyard(b, wires) {
    const xs = [], zA = 386, zB = 404;
    for (let i = 0; i < 6; i++) {
      const x = -244 + i * 11;
      xs.push(x);
      for (const z of [zA, zB]) {
        b.box('lattice', x - 0.35, 0, z - 0.35, x + 0.35, 17, z + 0.35, {});
        G.col.add(x - 0.4, 0, z - 0.4, x + 0.4, 17, z + 0.4);
      }
      b.box('lattice', x - 0.3, 16.4, zA, x + 0.3, 17, zB, {});
      // аппараты на стойках
      for (let k = 0; k < 3; k++) {
        const z = zA + 4 + k * 5;
        b.box('concrete', x - 0.25, 0, z - 0.25, x + 0.25, 2.4, z + 0.25, {});
        b.cyl('porcelain', x, 2.4, z, x, 5, z, 0.2, 0.14, 8);
        b.box('trafo', x - 0.5, 5, z - 0.4, x + 0.5, 5.8, z + 0.4, {});
      }
    }
    for (const z of [zA + 2, zB - 2]) b.cyl('wire', xs[0], 15.5, z, xs[xs.length - 1], 15.5, z, 0.05, 0.05, 3);
    // линия уходит в туман
    let prev = null;
    for (const [x, z] of [[-290, 395], [-345, 397], [-400, 399], [-455, 401]]) {
      const pts = [];
      P().pylon(b, x, z, Math.PI / 2 + 0.04, pts);
      if (prev) for (let k = 0; k < pts.length; k++) G.sagLine(wires, prev[k], pts[k], 3.5, 12);
      else for (const q of pts) G.sagLine(wires, V(-233, 16.5, zA), q, 2, 8);
      prev = pts;
    }
  }

  // ---------------------------------------------------------------- градирни 5–6 блоков
  function hypR(rBase, rWaist, rTop, H, yWaist, y) {
    if (y < yWaist) { const t = (yWaist - y) / yWaist; return rWaist + (rBase - rWaist) * t * t; }
    const t = (y - yWaist) / Math.max(1e-3, H - yWaist);
    return rWaist + (rTop - rWaist) * t * t;
  }
  function hyperboloid(rBase, rWaist, rTop, H, yWaist) {
    const pts = [];
    for (let i = 0; i <= 24; i++) {
      const y = (H * i) / 24;
      pts.push(new THREE.Vector2(hypR(rBase, rWaist, rTop, H, yWaist, y), y));
    }
    return new THREE.LatheGeometry(pts, 40);
  }
  function buildFar(b) {
    const t1 = hyperboloid(46, 30, 33, 150, 115);
    b.geo('towerConcrete', t1, G.mtx(440, 0, 690, 0), { uvScale: [24, 8], color: (x, y) => { const v = 0.8 + 0.2 * G.smoothstep(0, 40, y); return [v, v, v]; } });
    t1.dispose();
    const t2 = hyperboloid(46, 32, 38, 92, 115);
    b.geo('towerConcrete', t2, G.mtx(580, 0, 630, 0), { uvScale: [24, 5] });
    t2.dispose();
    // строительные леса на недостроенной
    for (let h = 10; h <= 90; h += 16) {
      const ring = new THREE.TorusGeometry(hypR(46, 32, 38, 92, 115, h) + 1.2, 0.35, 4, 40);
      b.geo('lattice', ring, G.mtxE(580, h, 630, Math.PI / 2, 0, 0));
      ring.dispose();
    }
    redLight(V(440, 151, 690 - 33), 4, 1.2, 0.15);
    redLight(V(440, 151, 690 + 33), 4, 1.2, 0.15);
    // кран у градирни
    b.box('farYellow', 625, 0, 600, 628, 110, 603);
    b.box('farYellow', 560, 108, 600, 640, 111, 603);
    redLight(V(626.5, 112, 601.5), 3.5, 1.5, 0.15);
  }
})();
