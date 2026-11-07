'use strict';
// Модели предметов из примитивов: кровати, тумбочки, окна, двери, батареи, дозиметр,
// деревья, фонари, ЛЭП, транспорт, заборы, черепа, каски, противогазы, статуи.
(function () {
  const G = window.G;
  const P = (G.props = {});
  const V = (x, y, z) => new THREE.Vector3(x, y, z);

  // локальная коробка с матрицей размещения
  function bx(b, mat, M, x0, y0, z0, x1, y1, z1, o) {
    return b.box(mat, x0, y0, z0, x1, y1, z1, Object.assign({ m: M }, o || {}));
  }
  P.bx = bx;
  // твёрдое тело по локальным границам
  function solid(M, x0, y0, z0, x1, y1, z1, surf) {
    const bb = new THREE.Box3(V(x0, y0, z0), V(x1, y1, z1)).applyMatrix4(M);
    return G.col.add(bb.min.x, bb.min.y, bb.min.z, bb.max.x, bb.max.y, bb.max.z, surf);
  }
  P.solid = solid;
  function tubeX(b, mat, M, x0, x1, y, z, r, o) { bx(b, mat, M, x0, y - r, z - r, x1, y + r, z + r, o); }
  function tubeY(b, mat, M, x, y0, y1, z, r, o) { bx(b, mat, M, x - r, y0, z - r, x + r, y1, z + r, o); }
  function tubeZ(b, mat, M, x, y, z0, z1, r, o) { bx(b, mat, M, x - r, y - r, z0, x + r, y + r, z1, o); }

  // мятое одеяло / ткань: плоскость с шумом и свисающими краями
  P.lumpy = function (b, mat, M, w, d, y, amp, seed, drape, o) {
    const sw = Math.max(4, Math.round(w * 8)), sd = Math.max(4, Math.round(d * 8));
    const g = new THREE.PlaneGeometry(w, d, sw, sd);
    g.rotateX(-Math.PI / 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i);
      let h = y + (G.noise2(x * 3.1 + seed, z * 3.1, seed) - 0.5) * amp + (G.noise2(x * 7 + seed, z * 7, seed + 3) - 0.5) * amp * 0.4;
      const ex = Math.max(0, Math.abs(x) - (w / 2 - 0.12)) / 0.12, ez = Math.max(0, Math.abs(z) - (d / 2 - 0.12)) / 0.12;
      h -= Math.max(ex * (o && o.noDrapeX ? 0 : 1), ez) * drape;
      p.setY(i, h);
    }
    g.computeVertexNormals();
    b.geo(mat, g, M, Object.assign({ uvScale: [w * 1.5, d * 1.5] }, o || {}));
    g.dispose();
  };

  // ---------------------------------------------------------------- больничная кровать (голова на +x)
  P.bed = function (b, M, o) {
    o = o || {};
    const e = { sky: o.sky, color: o.color };
    const F = 'bedFrame', r = 0.018;
    for (const z of [-0.43, 0.43]) {
      tubeY(b, F, M, 0.97, 0, 1.0, z, r, e);
      tubeY(b, F, M, -0.97, 0, 0.82, z, r, e);
      tubeX(b, F, M, -0.97, 0.97, 0.43, z, r, e);
    }
    for (const [x, top] of [[0.97, 1.0], [-0.97, 0.82]]) {
      tubeZ(b, F, M, x, top, -0.43, 0.43, r, e);
      tubeZ(b, F, M, x, 0.55, -0.43, 0.43, r, e);
      for (let i = -2; i <= 2; i++) tubeY(b, F, M, x, 0.55, top, i * 0.15, 0.009, e);
    }
    // колёсики
    for (const x of [-0.97, 0.97]) for (const z of [-0.43, 0.43]) bx(b, 'black', M, x - 0.03, 0, z - 0.02, x + 0.03, 0.05, z + 0.02, e);
    bx(b, 'darkMetal', M, -0.95, 0.42, -0.42, 0.95, 0.44, 0.42, e);
    if (o.bare) {
      // свёрнутый матрас
      b.geo('mattress', new THREE.CylinderGeometry(0.2, 0.2, 0.86, 10), new THREE.Matrix4().multiplyMatrices(M, G.mtxE(0.6, 0.64, 0, Math.PI / 2, 0, 0)), Object.assign({ uvScale: [3, 2] }, e));
      return;
    }
    bx(b, 'mattress', M, -0.95, 0.44, -0.43, 0.95, 0.57, 0.43, Object.assign({ uv: 1.4 }, e));
    bx(b, 'sheet', M, -0.96, 0.57, -0.44, 0.96, 0.585, 0.44, Object.assign({ uv: 1.2, skip: 'ny' }, e));
    if (!o.noBlanket) P.lumpy(b, 'blanket', new THREE.Matrix4().multiplyMatrices(M, G.mtx(-0.22, 0, 0)), 1.45, 1.0, 0.64, o.messy ? 0.12 : 0.05, o.seed || 1, 0.22, e);
    // подушка
    const pm = new THREE.Matrix4().multiplyMatrices(M, G.mtxE(0.72, 0.64, 0, 0, 0.08 * (o.seed || 1), 0, [0.2, 0.07, 0.32]));
    b.geo('pillow', new THREE.SphereGeometry(1, 12, 8), pm, e);
  };
  // спящий под одеялом (отдельный меш, чтобы «дышал» и исчез)
  P.sleeper = function () {
    const grp = new THREE.Group();
    const b = new G.Builder();
    const e = { sky: 0.35 };
    P.lumpy(b, 'blanket', G.mtx(-0.15, 0, 0), 1.55, 1.0, 0.0, 0.05, 7, 0.2, e);
    b.geo('blanket', new THREE.SphereGeometry(1, 14, 8), G.mtxE(-0.05, 0.0, 0.02, 0, 0, 0, [0.8, 0.2, 0.27]), e);
    b.geo('black', new THREE.SphereGeometry(1, 10, 8), G.mtxE(0.68, 0.02, 0.05, 0, 0, 0, [0.12, 0.1, 0.11]), { sky: 0.3, color: [0.22, 0.18, 0.15] });
    b.build(grp);
    return grp;
  };

  // ---------------------------------------------------------------- тумбочка (фасад к +z)
  P.nightstand = function (b, M, o) {
    o = o || {};
    const e = { sky: o.sky, color: o.color };
    bx(b, 'black', M, -0.2, 0, -0.17, 0.2, 0.06, 0.17, e);
    bx(b, 'veneer', M, -0.225, 0.06, -0.2, 0.225, 0.755, 0.2, Object.assign({ uv: 2 }, e));
    bx(b, 'veneer', M, -0.24, 0.755, -0.215, 0.24, 0.785, 0.215, Object.assign({ uv: 2 }, e));
    // ящик
    bx(b, 'veneer', M, -0.21, 0.6, 0.2, 0.21, 0.74, 0.212, Object.assign({ uv: 2.4, uvOff: [0.3, 0.1] }, e));
    bx(b, 'chrome', M, -0.05, 0.665, 0.212, 0.05, 0.68, 0.226, e);
    // щель и дверца
    bx(b, 'black', M, -0.215, 0.585, 0.2, 0.215, 0.595, 0.205, e);
    bx(b, 'veneer', M, -0.21, 0.08, 0.2, 0.21, 0.58, 0.212, Object.assign({ uv: 2.2, uvOff: [0.6, 0.4] }, e));
    bx(b, 'chrome', M, 0.15, 0.48, 0.212, 0.165, 0.55, 0.228, e);
    if (o.solid !== false) solid(M, -0.24, 0, -0.215, 0.24, 0.785, 0.215);
  };

  // ---------------------------------------------------------------- батарея МС-140
  P.radiator = function (b, M, n, o) {
    const e = { sky: o && o.sky, color: o && o.color };
    const w = n * 0.1;
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + i * 0.1 + 0.01;
      bx(b, 'radiator', M, x, 0.12, -0.06, x + 0.08, 0.66, 0.06, Object.assign({ uv: 3 }, e));
    }
    bx(b, 'radiator', M, -w / 2, 0.16, -0.03, w / 2, 0.2, 0.03, e);
    bx(b, 'radiator', M, -w / 2, 0.58, -0.03, w / 2, 0.62, 0.03, e);
    tubeY(b, 'radiator', M, -w / 2 - 0.08, 0, 0.62, -0.02, 0.014, e);
  };

  // ---------------------------------------------------------------- окно в проёме
  // Проём в плоскости x/y, нормаль окна +z (наружу), центр низа (0,0,0), ширина W, высота H
  P.windowFrame = function (b, M, W, H, o) {
    o = o || {};
    const e = { sky: o.sky, color: o.color };
    const fm = o.frameMat || 'frameWhite';
    const t = 0.06;
    for (const zc of [-0.08, 0.06]) { // внутренняя и наружная рамы
      bx(b, fm, M, -W / 2, 0, zc - 0.03, W / 2, t, zc + 0.03, e);
      bx(b, fm, M, -W / 2, H - t, zc - 0.03, W / 2, H, zc + 0.03, e);
      bx(b, fm, M, -W / 2, 0, zc - 0.03, -W / 2 + t, H, zc + 0.03, e);
      bx(b, fm, M, W / 2 - t, 0, zc - 0.03, W / 2, H, zc + 0.03, e);
      bx(b, fm, M, -0.03, 0, zc - 0.03, 0.03, H, zc + 0.03, e);
      bx(b, fm, M, 0.03, H * 0.72, zc - 0.03, W / 2 - t, H * 0.72 + 0.05, zc + 0.03, e); // форточка
      if (!o.noGlass) {
        const g = o.glassMat || 'glassIn';
        bx(b, g, M, -W / 2 + t, t, zc - 0.004, W / 2 - t, H - t, zc + 0.004, { sky: o.glassSky !== undefined ? o.glassSky : 0.6, only: 'pz,nz', uv: 0.7 });
      }
    }
    if (o.solid !== false) solid(M, -W / 2, 0, -0.12, W / 2, H, 0.1);
  };

  // ---------------------------------------------------------------- дверь (возвращает группу с петлёй)
  // Петля в (0,0,0), створка уходит по +x, ширина W; лицевая сторона — +z
  P.doorLeaf = function (W, H, o) {
    o = o || {};
    const grp = new THREE.Group();
    const b = new G.Builder();
    const e = { sky: o.sky !== undefined ? o.sky : 0.4, color: o.color };
    const th = 0.045;
    const mat = o.mat || 'doorPaint';
    if (o.glass) {
      bx(b, mat, null, 0.02, 0, -th / 2, W - 0.02, H * 0.55, th / 2, Object.assign({ uv: 1 }, e));
      bx(b, mat, null, 0.02, H * 0.55, -th / 2, 0.14, H, th / 2, e);
      bx(b, mat, null, W - 0.14, H * 0.55, -th / 2, W - 0.02, H, th / 2, e);
      bx(b, mat, null, 0.14, H - 0.12, -th / 2, W - 0.14, H, th / 2, e);
      bx(b, 'glassFrost', null, 0.14, H * 0.55, -0.006, W - 0.14, H - 0.12, 0.006, { sky: 0.5 });
    } else {
      bx(b, mat, null, 0.02, 0, -th / 2, W - 0.02, H, th / 2, Object.assign({ uv: 1 }, e));
      bx(b, mat, null, 0.12, 0.25, th / 2, W - 0.12, H * 0.45, th / 2 + 0.008, e);
      bx(b, mat, null, 0.12, H * 0.52, th / 2, W - 0.12, H - 0.2, th / 2 + 0.008, e);
    }
    // ручка с обеих сторон
    for (const s of [1, -1]) {
      bx(b, 'chrome', null, W - 0.12, 0.98, s * (th / 2), W - 0.08, 1.06, s * (th / 2 + 0.02), e);
      bx(b, 'chrome', null, W - 0.24, 1.01, s * (th / 2 + 0.02), W - 0.08, 1.035, s * (th / 2 + 0.035), e);
    }
    if (o.plate) {
      const s = o.plateSide || 1;
      b.sign(o.plate, W / 2, 1.62, s * (th / 2 + 0.002), s > 0 ? 0 : Math.PI, 0.24, 0.12, { sky: e.sky });
    }
    b.build(grp);
    return grp;
  };
  // наличник вокруг проёма в стене (плоскость стены — z, проём по x [-W/2,W/2], высота H)
  P.doorTrim = function (b, M, W, H, z, o) {
    const e = { sky: o && o.sky, color: o && o.color };
    const t = 0.07, d = 0.02;
    bx(b, 'doorPaint', M, -W / 2 - t, 0, z, -W / 2, H + t, z + d, e);
    bx(b, 'doorPaint', M, W / 2, 0, z, W / 2 + t, H + t, z + d, e);
    bx(b, 'doorPaint', M, -W / 2 - t, H, z, W / 2 + t, H + t, z + d, e);
  };

  // ---------------------------------------------------------------- мелочи интерьера
  P.sink = function (b, M, o) {
    const e = { sky: o && o.sky };
    bx(b, 'tilesWhite', M, -0.35, 0.75, -0.01, 0.35, 1.45, 0.005, Object.assign({ uv: 4 }, e));
    bx(b, 'paintWhite', M, -0.26, 0.68, 0, 0.26, 0.85, 0.42, e);
    bx(b, 'darkMetal', M, -0.2, 0.83, 0.06, 0.2, 0.851, 0.36, e);
    bx(b, 'chrome', M, -0.015, 0.85, 0.04, 0.015, 1.0, 0.07, e);
    bx(b, 'chrome', M, -0.015, 0.97, 0.04, 0.015, 1.0, 0.18, e);
    tubeY(b, 'chrome', M, 0, 0.1, 0.68, 0.2, 0.025, e);
    bx(b, 'darkMetal', M, -0.24, 1.55, -0.005, 0.24, 1.95, 0.01, e); // старое тёмное зеркало
    bx(b, 'glassOut', M, -0.22, 1.57, 0.01, 0.22, 1.93, 0.012, { sky: 0.5 });
    solid(M, -0.26, 0.68, 0, 0.26, 0.85, 0.42);
  };
  P.radioPoint = function (b, M, o) {
    const e = { sky: o && o.sky };
    bx(b, 'plastic', M, -0.11, -0.075, 0, 0.11, 0.075, 0.075, Object.assign({ fit: true }, e));
    bx(b, 'plasticDark', M, 0.11, 0.02, 0.025, 0.125, 0.045, 0.05, e);
    bx(b, 'black', M, -0.004, -0.6, 0.01, 0.004, -0.075, 0.018, e);
  };
  P.ceilingLamp = function (b, M, o) {
    const e = { sky: o && o.sky };
    tubeY(b, 'darkMetal', M, 0, -0.25, 0, 0, 0.01, e);
    b.geo('lampGlass', new THREE.SphereGeometry(0.19, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.62), new THREE.Matrix4().multiplyMatrices(M, G.mtxE(0, -0.27, 0, Math.PI, 0, 0)), e);
  };
  P.stool = function (b, M, o) {
    const e = { sky: o && o.sky };
    b.geo('woodDark', new THREE.CylinderGeometry(0.17, 0.17, 0.03, 14), new THREE.Matrix4().multiplyMatrices(M, G.mtx(0, 0.45, 0)), e);
    for (const [x, z] of [[0.11, 0.11], [-0.11, 0.11], [0.11, -0.11], [-0.11, -0.11]]) bx(b, 'darkMetal', M, x - 0.012, 0, z - 0.012, x + 0.012, 0.44, z + 0.012, e);
    solid(M, -0.17, 0, -0.17, 0.17, 0.46, 0.17);
  };
  P.chair = function (b, M, o) {
    const e = { sky: o && o.sky };
    bx(b, 'woodDark', M, -0.21, 0.44, -0.2, 0.21, 0.47, 0.2, e);
    bx(b, 'woodDark', M, -0.21, 0.6, -0.22, 0.21, 0.88, -0.19, e);
    for (const [x, z] of [[0.18, 0.17], [-0.18, 0.17], [0.18, -0.19], [-0.18, -0.19]]) bx(b, 'darkMetal', M, x - 0.014, 0, z - 0.014, x + 0.014, z < 0 ? 0.88 : 0.45, z + 0.014, e);
    solid(M, -0.22, 0, -0.22, 0.22, 0.9, 0.21);
  };
  P.ivStand = function (b, M, o) {
    const e = { sky: o && o.sky };
    tubeY(b, 'chrome', M, 0, 0.05, 1.85, 0, 0.012, e);
    for (const a of [0, 1.57, 3.14, 4.71]) {
      const mm = new THREE.Matrix4().multiplyMatrices(M, G.mtx(0, 0, 0, a));
      bx(b, 'chrome', mm, 0, 0.02, -0.012, 0.28, 0.045, 0.012, e);
    }
    bx(b, 'chrome', M, -0.14, 1.8, -0.008, 0.14, 1.815, 0.008, e);
    b.geo('glassFrost', new THREE.CylinderGeometry(0.045, 0.045, 0.18, 10), new THREE.Matrix4().multiplyMatrices(M, G.mtx(0.12, 1.62, 0)), { sky: 0.6 });
    solid(M, -0.15, 0, -0.15, 0.15, 1.85, 0.15);
  };
  P.slippers = function (b, M, o) {
    const e = { sky: o && o.sky, color: [0.55, 0.38, 0.3] };
    bx(b, 'rubber', M, -0.13, 0, -0.05, 0.13, 0.04, 0.04, e);
    bx(b, 'rubber', M, -0.13, 0, 0.07, 0.13, 0.04, 0.16, e);
  };
  P.glass = function (b, M, o) {
    b.geo('glassFrost', new THREE.CylinderGeometry(0.035, 0.03, 0.11, 8, 1, true), new THREE.Matrix4().multiplyMatrices(M, G.mtx(0, 0.055, 0)), { sky: o && o.sky });
  };
  P.robe = function (b, M, o) {
    const e = { sky: o && o.sky };
    bx(b, 'chrome', M, -0.02, 1.7, 0, 0.02, 1.74, 0.06, e);
    const g = new THREE.CylinderGeometry(0.16, 0.26, 1.15, 10, 4, true);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) * 0.45 + 0.06 + (G.noise2(p.getX(i) * 9, p.getY(i) * 6, 4) - 0.5) * 0.05);
    g.computeVertexNormals();
    b.geo('robe', g, new THREE.Matrix4().multiplyMatrices(M, G.mtx(0, 1.12, 0.02)), Object.assign({ uvScale: [2, 2] }, e));
    g.dispose();
  };

  // ---------------------------------------------------------------- дозиметр
  P.makeDosimeter = function () {
    const grp = new THREE.Group();
    const c = G.tex.canvas(128, 64);
    const tex = new THREE.CanvasTexture(c);
    tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false;
    const lcdMat = new THREE.ShaderMaterial({
      uniforms: { map: { value: tex }, uLight: { value: 1 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'uniform sampler2D map; uniform float uLight; varying vec2 vUv; void main(){ gl_FragColor = vec4(texture2D(map, vUv).rgb * uLight, 1.0); }',
    });
    const b = new G.Builder();
    const e = { sky: 0.7 };
    bx(b, 'dosiBody', null, -0.08, 0, -0.05, 0.08, 0.055, 0.05, Object.assign({ uv: 6 }, e));
    bx(b, 'black', null, -0.07, 0.055, -0.04, 0.07, 0.058, 0.035, e);
    bx(b, 'plasticDark', null, 0.045, 0.055, 0.038, 0.06, 0.07, 0.048, e);
    bx(b, 'chrome', null, -0.075, 0.02, -0.065, -0.05, 0.035, -0.05, e);
    b.geo('darkMetal', new THREE.CylinderGeometry(0.014, 0.014, 0.13, 8), G.mtxE(-0.02, 0.018, -0.075, 0, 0, Math.PI / 2), e);
    b.build(grp);
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.13, 0.065), lcdMat);
    screen.rotation.x = -Math.PI / 2;
    screen.position.set(0, 0.0595, -0.003);
    grp.add(screen);
    const led = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.006, 0.008), new THREE.MeshBasicMaterial({ color: 0x401010 }));
    led.position.set(-0.06, 0.06, 0.042);
    grp.add(led);
    let lastDraw = -1, lastTxt = '';
    grp.userData = {
      led, screen, lcdMat,
      draw(rate, alive) {
        const t = G.realTime;
        if (t - lastDraw < 0.12) return;
        lastDraw = t;
        const ctx = c.getContext('2d');
        let txt, unit, bar;
        if (!alive) { txt = alive === null ? '- - - -' : ''; unit = ''; bar = 0; }
        else if (rate >= 99999) { txt = 'ПЕРЕГР'; unit = ''; bar = 1; }
        else if (rate >= 1000) { txt = (rate / 1000).toFixed(rate >= 10000 ? 0 : 1); unit = 'Р/ч'; bar = G.clamp(Math.log10(rate) / 5, 0, 1); }
        else { txt = rate < 1 ? rate.toFixed(3) : rate < 10 ? rate.toFixed(2) : rate < 100 ? rate.toFixed(1) : rate.toFixed(0); unit = 'мР/ч'; bar = G.clamp((Math.log10(rate) + 2) / 7, 0, 1); }
        const key = txt + unit + bar.toFixed(2);
        if (key === lastTxt) return;
        lastTxt = key;
        ctx.fillStyle = '#9aa77c'; ctx.fillRect(0, 0, 128, 64);
        ctx.fillStyle = 'rgba(0,0,0,0.08)'; ctx.fillRect(2, 2, 124, 60);
        ctx.fillStyle = '#1d2416';
        ctx.font = 'bold 30px "PT Mono", Menlo, monospace'; ctx.textAlign = 'right';
        ctx.fillText(txt, 100, 36);
        ctx.font = 'bold 12px "PT Sans", Arial, sans-serif'; ctx.textAlign = 'left';
        ctx.fillText(unit, 102, 36);
        for (let i = 0; i < 20; i++) {
          ctx.fillStyle = i / 20 < bar ? '#1d2416' : 'rgba(29,36,22,0.12)';
          ctx.fillRect(8 + i * 5.6, 46, 4, 10);
        }
        tex.needsUpdate = true;
      },
    };
    grp.userData.draw(0.012, true);
    return grp;
  };

  // ---------------------------------------------------------------- деревья (геометрии для инстансинга)
  function crossQuads(b, mat, cx, cy, cz, w, h, n, yaw0, tilt, o) {
    for (let i = 0; i < n; i++) {
      const a = yaw0 + (i / n) * Math.PI;
      const dx = Math.cos(a) * w / 2, dz = Math.sin(a) * w / 2;
      const ty = tilt || 0;
      b.quad(mat, V(cx - dx, cy - h / 2 - ty, cz - dz), V(cx + dx, cy - h / 2 + ty, cz + dz), V(cx + dx, cy + h / 2 + ty, cz + dz), V(cx - dx, cy + h / 2 - ty, cz - dz), o);
    }
  }
  P.birchGeos = function (seed) {
    const R = G.rng(seed);
    return G.builderGeo((b) => {
      const H = 8 + R() * 4;
      let x = 0, z = 0;
      const segs = 4;
      const ao = (px, py) => { const v = 0.55 + 0.45 * G.smoothstep(0, 1.5, py); return [v, v, v]; };
      for (let i = 0; i < segs; i++) {
        const y0 = (H * i) / segs, y1 = (H * (i + 1)) / segs;
        const nx = x + (R() - 0.5) * 0.35, nz = z + (R() - 0.5) * 0.35;
        b.cyl('birchBark', x, y0, z, nx, y1, nz, 0.14 * (1 - i / segs) + 0.04, 0.14 * (1 - (i + 1) / segs) + 0.03, 7, { color: ao });
        x = nx; z = nz;
      }
      const nb = 6 + ((R() * 4) | 0);
      for (let i = 0; i < nb; i++) {
        const y = H * (0.45 + R() * 0.45), a = R() * Math.PI * 2, L = 1.2 + R() * 1.6;
        b.cyl('pineBark', x * 0.6, y, z * 0.6, x * 0.6 + Math.cos(a) * L, y + L * 0.7, z * 0.6 + Math.sin(a) * L, 0.035, 0.012, 4, { color: [0.6, 0.6, 0.6] });
      }
      const nc = 7 + ((R() * 4) | 0);
      for (let i = 0; i < nc; i++) {
        const a = R() * Math.PI * 2, r = R() * 1.6;
        const cy = H * (0.55 + R() * 0.45);
        crossQuads(b, 'leaves', x + Math.cos(a) * r, cy, z + Math.sin(a) * r, 2.2 + R() * 1.4, 2.0 + R() * 1.2, 2, R() * 3, 0, { wind: 1, color: [0.9 + R() * 0.2, 0.9 + R() * 0.2, 0.9] });
      }
    });
  };
  P.pineGeos = function (seed, red) {
    const R = G.rng(seed);
    return G.builderGeo((b) => {
      const H = 12 + R() * 6;
      const ao = (px, py) => { const v = 0.55 + 0.45 * G.smoothstep(0, 2, py); return [v, v, v]; };
      b.cyl('pineBark', 0, 0, 0, (R() - 0.5) * 0.4, H, (R() - 0.5) * 0.4, 0.22, 0.06, 7, { color: ao });
      const nc = 8 + ((R() * 5) | 0);
      for (let i = 0; i < nc; i++) {
        const t = i / nc;
        const cy = H * (0.58 + t * 0.4);
        const a = R() * Math.PI * 2, r = (1 - t) * 1.4 * R();
        const w = (2.8 - t * 1.6) * (0.8 + R() * 0.4);
        crossQuads(b, red ? 'needlesRed' : 'needles', Math.cos(a) * r, cy, Math.sin(a) * r, w, 1.4 + R() * 0.8, 2, R() * 3, 0.15, { wind: 0.5 });
        if (R() < 0.6) b.cyl('pineBark', 0, cy - 0.3, 0, Math.cos(a) * w * 0.45, cy, Math.sin(a) * w * 0.45, 0.04, 0.015, 4, { color: [0.6, 0.6, 0.6] });
      }
    });
  };
  P.bushGeos = function (seed) {
    const R = G.rng(seed);
    return G.builderGeo((b) => {
      for (let i = 0; i < 5; i++) {
        const a = R() * 6.28, r = R() * 0.6;
        crossQuads(b, 'leaves', Math.cos(a) * r, 0.7 + R() * 0.5, Math.sin(a) * r, 1.6 + R(), 1.4 + R() * 0.6, 2, R() * 3, 0, { wind: 0.6, color: [0.75, 0.8, 0.7] });
      }
    });
  };
  P.tuftGeos = function () {
    return G.builderGeo((b) => {
      crossQuads(b, 'grassTuft', 0, 0.25, 0, 0.7, 0.5, 2, 0.3, 0, { wind: (x, y) => G.clamp(y / 0.5, 0, 1) * 0.5 });
    });
  };

  // ---------------------------------------------------------------- улица
  P.lampPost = function (b, x, z, yaw, lean) {
    const M = G.mtxE(x, 0, z, lean || 0, yaw, 0);
    bx(b, 'concrete', M, -0.11, 0, -0.11, 0.11, 7.5, 0.11, { uv: 1, color: G.groundAO(0, 0.3) });
    bx(b, 'darkMetal', M, -0.04, 7.2, -0.04, 1.6, 7.3, 0.04);
    bx(b, 'darkMetal', M, 1.3, 7.05, -0.12, 1.95, 7.25, 0.12);
    bx(b, 'lampGlass', M, 1.35, 7.0, -0.1, 1.9, 7.06, 0.1, { color: [0.5, 0.5, 0.48] });
    G.col.add(x - 0.15, 0, z - 0.15, x + 0.15, 7.5, z + 0.15);
  };
  P.pylon = function (b, x, z, yaw, lines) {
    const M = G.mtx(x, 0, z, yaw);
    const H = 30, w0 = 3.2, w1 = 0.9;
    const legs = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    const at = (h, sx, sz) => { const w = G.lerp(w0, w1, h / H); return V(sx * w, h, sz * w).applyMatrix4(M); };
    const strut = (A, B, r) => b.cyl('lattice', A.x, A.y, A.z, B.x, B.y, B.z, r, r, 4, { color: [0.75, 0.75, 0.72] });
    for (const [sx, sz] of legs) strut(at(0, sx, sz), at(H, sx, sz), 0.09);
    const lv = [0, 5, 10, 15, 20, 25, 30];
    for (let i = 0; i < lv.length - 1; i++) {
      for (let k = 0; k < 4; k++) {
        const [ax, az] = legs[k], [bx2, bz] = legs[(k + 1) % 4];
        strut(at(lv[i], ax, az), at(lv[i + 1], bx2, bz), 0.04);
        strut(at(lv[i + 1], ax, az), at(lv[i], bx2, bz), 0.04);
        strut(at(lv[i + 1], ax, az), at(lv[i + 1], bx2, bz), 0.04);
      }
    }
    // траверсы
    for (const [h, w] of [[22, 7], [27, 5]]) {
      const A = V(-w, h, 0).applyMatrix4(M), B = V(w, h, 0).applyMatrix4(M);
      strut(A, B, 0.12);
      strut(V(-w, h, 0).applyMatrix4(M), at(h - 3, -1, 0), 0.05);
      strut(V(w, h, 0).applyMatrix4(M), at(h - 3, 1, 0), 0.05);
      for (const s of [-1, 1]) {
        const I = V(s * (w - 0.4), h - 0.2, 0).applyMatrix4(M), I2 = V(s * (w - 0.4), h - 1.8, 0).applyMatrix4(M);
        b.cyl('lattice', I.x, I.y, I.z, I2.x, I2.y, I2.z, 0.12, 0.12, 6, { color: [0.5, 0.55, 0.5] });
        if (lines) lines.push(I2);
      }
    }
    G.col.add(x - 3.4, 0, z - 3.4, x + 3.4, 4, z + 3.4);
  };
  P.bench = function (b, M) {
    for (const x of [-0.75, 0.75]) bx(b, 'concrete', M, x - 0.06, 0, -0.2, x + 0.06, 0.42, 0.2, { color: G.groundAO(0, 0.4) });
    for (let i = 0; i < 3; i++) bx(b, 'planks', M, -0.95, 0.42, -0.22 + i * 0.15, 0.95, 0.46, -0.1 + i * 0.15, { uv: 1 });
    for (let i = 0; i < 2; i++) bx(b, 'planks', M, -0.95, 0.6 + i * 0.16, -0.26, 0.95, 0.72 + i * 0.16, -0.22, { uv: 1 });
    solid(M, -0.95, 0, -0.26, 0.95, 0.9, 0.24);
  };
  P.container = function (b, M) {
    bx(b, 'paintGreen', M, -0.8, 0.12, -0.55, 0.8, 1.2, 0.55, { uv: 1, color: G.groundAO(0, 0.4) });
    bx(b, 'rust', M, -0.82, 1.1, -0.57, 0.82, 1.2, 0.57);
    for (const x of [-0.6, 0.6]) bx(b, 'black', M, x - 0.06, 0, -0.5, x + 0.06, 0.12, 0.5);
    solid(M, -0.82, 0, -0.57, 0.82, 1.2, 0.57);
  };
  P.tireBed = function (b, x, z) {
    const g = new THREE.TorusGeometry(0.42, 0.13, 6, 14);
    b.geo('rubber', g, G.mtxE(x, 0.12, z, Math.PI / 2, 0, 0), { color: [0.85, 0.85, 0.8] });
    b.geo('paintWhite', g, G.mtxE(x, 0.13, z, Math.PI / 2, 0, 0, [1.01, 1.01, 0.7]), {});
    g.dispose();
    bx(b, 'soil', null, x - 0.32, 0.05, z - 0.32, x + 0.32, 0.18, z + 0.32, { uv: 2 });
  };
  P.laundry = function (b, x0, z0, x1, z1, lines) {
    const posts = [[x0, z0], [x1, z1]];
    for (const [x, z] of posts) {
      bx(b, 'darkMetal', null, x - 0.04, 0, z - 0.04, x + 0.04, 2.4, z + 0.04);
      bx(b, 'darkMetal', null, x - 0.04, 2.3, z - 0.7, x + 0.04, 2.36, z + 0.7);
      G.col.add(x - 0.06, 0, z - 0.06, x + 0.06, 2.4, z + 0.06);
    }
    const R = G.rng(77);
    for (const off of [-0.5, 0, 0.5]) {
      lines.push(V(x0, 2.3, z0 + off), V(x1, 2.3, z1 + off));
      const n = 3;
      for (let i = 0; i < n; i++) {
        if (R() < 0.35) continue;
        const t0 = 0.12 + (i / n) * 0.8, t1 = t0 + 0.18 + R() * 0.05;
        const ax = G.lerp(x0, x1, t0), az = G.lerp(z0, z1, t0) + off, bx2 = G.lerp(x0, x1, t1), bz = G.lerp(z0, z1, t1) + off;
        const h = 1.1 + R() * 0.4;
        b.quad('laundry', V(ax, 2.28 - h, az), V(bx2, 2.28 - h, bz), V(bx2, 2.28, bz), V(ax, 2.28, az), { wind: (x, y, z, u, v) => (1 - v) * 1.4 });
      }
    }
  };
  P.loudspeaker = function (b, x, z, yaw) {
    const M = G.mtx(x, 0, z, yaw);
    bx(b, 'concrete', M, -0.1, 0, -0.1, 0.1, 6.6, 0.1, { uv: 1, color: G.groundAO(0, 0.3) });
    for (const s of [-1, 1]) {
      const mm = new THREE.Matrix4().multiplyMatrices(M, G.mtxE(0, 6.2, 0.05, -0.25, s * 0.5, 0));
      const g = new THREE.CylinderGeometry(0.06, 0.32, 0.6, 10, 1, true);
      g.rotateX(Math.PI / 2);
      g.translate(0, 0, 0.35);
      b.geo('paintGray', g, mm, { side: 'double' });
      g.dispose();
    }
    G.col.add(x - 0.15, 0, z - 0.15, x + 0.15, 6.6, z + 0.15);
    return V(x, 6.2, z);
  };
  P.signPost = function (b, x, z, yaw, mat, w, h, top) {
    const M = G.mtx(x, 0, z, yaw);
    bx(b, 'darkMetal', M, -0.03, 0, -0.03, 0.03, top, 0.03);
    b.sign(mat, x + Math.sin(yaw) * 0.035, top - h / 2, z + Math.cos(yaw) * 0.035, yaw, w, h, { off: 0 });
    bx(b, 'paintGray', M, -w / 2, top - h, -0.03, w / 2, top, 0.03, { skip: 'pz' });
    G.col.add(x - 0.08, 0, z - 0.08, x + 0.08, top, z + 0.08);
  };
  P.phoneBooth = function (b, M) {
    bx(b, 'paintRed', M, -0.5, 2.25, -0.5, 0.5, 2.4, 0.5);
    for (const [x, z] of [[-0.48, -0.48], [0.48, -0.48], [-0.48, 0.48], [0.48, 0.48]]) bx(b, 'darkMetal', M, x - 0.025, 0, z - 0.025, x + 0.025, 2.25, z + 0.025);
    bx(b, 'glassIn', M, -0.46, 0.3, -0.49, 0.46, 2.2, -0.47, { sky: 0.8 });
    bx(b, 'glassIn', M, -0.49, 0.3, -0.46, -0.47, 2.2, 0.46, { sky: 0.8 });
    bx(b, 'glassIn', M, 0.47, 0.3, -0.46, 0.49, 2.2, 0.46, { sky: 0.8 });
    bx(b, 'paintGray', M, -0.5, 0, -0.5, 0.5, 0.3, -0.47);
    bx(b, 'darkMetal', M, -0.14, 1.2, -0.46, 0.14, 1.6, -0.36);
    bx(b, 'black', M, -0.05, 1.45, -0.36, 0.05, 1.5, -0.33);
    solid(M, -0.5, 0, -0.5, 0.5, 2.4, -0.4);
    solid(M, -0.5, 0, -0.5, -0.42, 2.4, 0.5);
    solid(M, 0.42, 0, -0.5, 0.5, 2.4, 0.5);
  };
  P.kiosk = function (b, M) {
    bx(b, 'paintBlue', M, -1.6, 0, -1.1, 1.6, 1.0, 1.1, { color: G.groundAO(0, 0.4) });
    bx(b, 'glassOut', M, -1.55, 1.0, -1.05, 1.55, 2.2, 1.05);
    for (const x of [-1.6, -0.5, 0.5, 1.55]) bx(b, 'darkMetal', M, x, 1.0, 1.05, x + 0.05, 2.2, 1.1);
    bx(b, 'paintBlue', M, -1.8, 2.2, -1.3, 1.8, 2.45, 1.3);
    b.sign('kiosk', 0, 2.33, 0, 0, 2.4, 0.2, { m: M, off: 1.31 });
    solid(M, -1.6, 0, -1.1, 1.6, 2.45, 1.1);
  };
  P.busStop = function (b, M) {
    bx(b, 'concrete', M, -2.6, 0, -0.9, 2.6, 2.6, -0.7, { color: G.groundAO(0, 0.3) });
    b.sign('mosaic', 0, 1.55, 0, 0, 4.6, 2.0, { m: M, off: -0.695 });
    bx(b, 'concrete', M, -2.8, 2.6, -1.0, 2.8, 2.85, 1.1);
    bx(b, 'concrete', M, -2.6, 0, -0.9, -2.4, 2.6, 0.8);
    bx(b, 'planks', M, -2.2, 0.42, -0.65, 2.2, 0.47, -0.3, { uv: 1 });
    for (const x of [-1.8, 1.8]) bx(b, 'concrete', M, x - 0.08, 0, -0.6, x + 0.08, 0.42, -0.35);
    b.sign('sign_busstop', 2.0, 3.3, 1.1, 0, 1.3, 0.3, { m: M });
    bx(b, 'darkMetal', M, 1.97, 2.85, 1.05, 2.03, 3.45, 1.1);
    solid(M, -2.6, 0, -0.9, 2.6, 2.85, -0.6);
    solid(M, -2.6, 0, -0.9, -2.4, 2.85, 0.8);
  };
  P.swing = function (b, M) {
    for (const x of [-1.2, 1.2]) {
      bx(b, 'rust', M, x - 0.05, 0, -0.6, x + 0.05, 2.4, -0.5, { m: new THREE.Matrix4().multiplyMatrices(M, G.mtxE(0, 0, 0, 0.22, 0, 0)) });
      bx(b, 'rust', M, x - 0.05, 0, 0.5, x + 0.05, 2.4, 0.6, { m: new THREE.Matrix4().multiplyMatrices(M, G.mtxE(0, 0, 0, -0.22, 0, 0)) });
    }
    bx(b, 'rust', M, -1.3, 2.3, -0.05, 1.3, 2.4, 0.05);
    for (const x of [-0.45, 0.45]) bx(b, 'darkMetal', M, x - 0.01, 0.55, -0.01, x + 0.01, 2.3, 0.01);
    bx(b, 'planks', M, -0.5, 0.5, -0.15, 0.5, 0.55, 0.15, { color: [0.6, 0.55, 0.5] });
    solid(M, -1.3, 0, -0.7, 1.3, 2.4, 0.7);
  };
  P.carousel = function (b, M) {
    const g = new THREE.CylinderGeometry(1.4, 1.4, 0.08, 16);
    b.geo('rust', g, new THREE.Matrix4().multiplyMatrices(M, G.mtx(0, 0.35, 0)));
    g.dispose();
    tubeY(b, 'rust', M, 0, 0, 1.1, 0, 0.06);
    for (let i = 0; i < 4; i++) {
      const mm = new THREE.Matrix4().multiplyMatrices(M, G.mtx(0, 0, 0, i * Math.PI / 2 + 0.3));
      bx(b, 'paintRed', mm, 0, 0.95, -0.03, 1.3, 1.0, 0.03);
      bx(b, 'paintRed', mm, 1.25, 0.39, -0.03, 1.3, 1.0, 0.03);
    }
    solid(M, -1.4, 0, -1.4, 1.4, 1.1, 1.4);
  };

  // ---------------------------------------------------------------- бетонный забор ПО-2 с колючкой
  // от (x0,z0) до (x1,z1), пропуская отрезки gaps [[t0,t1]] (в метрах вдоль)
  P.fence = function (b, x0, z0, x1, z1, wires, opts) {
    opts = opts || {};
    const dx = x1 - x0, dz = z1 - z0;
    const L = Math.hypot(dx, dz);
    const ux = dx / L, uz = dz / L;
    const nx = -uz, nz = ux; // нормаль (наружу — слева от направления)
    const H = 2.5, PW = 4;
    const n = Math.round(L / PW);
    const pw = L / n;
    const yaw = Math.atan2(ux, uz) - Math.PI / 2;
    const out = opts.outward === undefined ? 1 : opts.outward;
    for (let i = 0; i < n; i++) {
      const s0 = i * pw, s1 = (i + 1) * pw;
      const gap = (opts.gaps || []).some(([g0, g1]) => s1 > g0 + 0.01 && s0 < g1 - 0.01);
      const cx = x0 + ux * (s0 + s1) / 2, cz = z0 + uz * (s0 + s1) / 2;
      const M = G.mtx(cx, 0, cz, yaw);
      if (!gap) {
        bx(b, 'fence', M, -pw / 2 + 0.12, 0.05, -0.08, pw / 2 - 0.12, H, 0.08, { uv: 0.5, color: G.groundAO(0, 0.3), uvOff: [i * 0.37, 0] });
        G.col.add(Math.min(cx - ux * pw / 2, cx + ux * pw / 2) - Math.abs(nx) * 0.1, 0, Math.min(cz - uz * pw / 2, cz + uz * pw / 2) - Math.abs(nz) * 0.1,
          Math.max(cx - ux * pw / 2, cx + ux * pw / 2) + Math.abs(nx) * 0.1, H + 0.6, Math.max(cz - uz * pw / 2, cz + uz * pw / 2) + Math.abs(nz) * 0.1);
      }
      // столб
      const px = x0 + ux * s0, pz = z0 + uz * s0;
      const PM = G.mtx(px, 0, pz, yaw);
      bx(b, 'fence', PM, -0.14, 0, -0.14, 0.14, H + 0.15, 0.14, { uv: 0.5, color: G.groundAO(0, 0.3) });
      // кронштейн колючки (наклон наружу)
      const top = H + 0.1;
      const bxx = px + nx * 0.45 * out, bzz = pz + nz * 0.45 * out;
      b.cyl('darkMetal', px, top - 0.1, pz, bxx, top + 0.55, bzz, 0.02, 0.02, 4);
      if (wires && !gap) {
        for (let k = 0; k < 4; k++) {
          const t = k / 3;
          const ax = G.lerp(px, bxx, t), ay = G.lerp(top - 0.05, top + 0.52, t), az = G.lerp(pz, bzz, t);
          const ex = ax + ux * pw, ez = az + uz * pw;
          const sag = 0.04;
          addBarbed(wires, V(ax, ay, az), V(ex, ay - sag, ez));
        }
      }
    }
    const ex = x1, ez = z1;
    bx(b, 'fence', G.mtx(ex, 0, ez, yaw), -0.14, 0, -0.14, 0.14, H + 0.15, 0.14, { uv: 0.5 });
  };
  function addBarbed(arr, A, B) {
    arr.push(A, B);
    const L = A.distanceTo(B);
    const n = Math.floor(L / 0.18);
    const d = new THREE.Vector3().subVectors(B, A).normalize();
    for (let i = 1; i < n; i++) {
      const p = A.clone().addScaledVector(d, i * 0.18);
      const s = 0.035;
      arr.push(V(p.x - d.z * s, p.y - s, p.z + d.x * s), V(p.x + d.z * s, p.y + s, p.z - d.x * s));
    }
  }
  P.addBarbed = addBarbed;

  // ---------------------------------------------------------------- транспорт
  P.bus = function (b, M) {
    const ao = G.groundAO(0, 0.3);
    bx(b, 'paintBus', M, -5, 0.45, -1.25, 5, 1.5, 1.25, { uv: 0.5, color: ao });
    bx(b, 'glassOutBroken', M, -4.7, 1.5, -1.26, 4.6, 2.35, 1.26);
    for (let x = -4.7; x <= 4.6; x += 1.15) bx(b, 'paintBus', M, x, 1.5, -1.27, x + 0.1, 2.35, 1.27);
    bx(b, 'glassOutBroken', M, 4.95, 1.2, -1.1, 5.02, 2.4, 1.1);
    bx(b, 'paintBus', M, -5, 2.35, -1.25, 5, 2.75, 1.25, { color: [1.05, 1.05, 1.02] });
    bx(b, 'rust', M, -4.9, 2.75, -1.1, 4.9, 2.85, 1.1);
    bx(b, 'black', M, 3.3, 0.45, 1.25, 4.3, 2.3, 1.27);
    bx(b, 'black', M, -1.0, 0.45, 1.25, 0.0, 2.3, 1.27);
    bx(b, 'darkMetal', M, -5.1, 0.35, -1.2, -4.95, 0.7, 1.2);
    bx(b, 'darkMetal', M, 4.95, 0.35, -1.2, 5.1, 0.7, 1.2);
    const wg = new THREE.CylinderGeometry(0.48, 0.48, 0.3, 12);
    wg.rotateX(Math.PI / 2);
    for (const x of [-3.2, 3.2]) for (const z of [-1.1, 1.1]) b.geo('rubber', wg, new THREE.Matrix4().multiplyMatrices(M, G.mtxE(x, 0.48, z, 0, 0, 0.1)));
    wg.dispose();
    solid(M, -5.1, 0, -1.3, 5.1, 2.85, 1.3);
  };
  P.truck = function (b, M, mat) {
    const ao = G.groundAO(0, 0.3);
    mat = mat || 'paintBlue';
    bx(b, mat, M, 1.6, 0.9, -1.05, 3.4, 2.3, 1.05, { color: ao });
    bx(b, mat, M, 3.4, 0.9, -0.85, 4.4, 1.6, 0.85, { color: ao });
    bx(b, 'glassOutBroken', M, 3.35, 1.7, -0.95, 3.42, 2.2, 0.95);
    bx(b, 'darkMetal', M, -3.2, 0.6, -0.5, 4.3, 0.9, 0.5);
    bx(b, 'rust', M, -3.4, 0.9, -1.15, 1.5, 1.05, 1.15);
    bx(b, 'paintGreen', M, -3.4, 1.05, -1.15, 1.5, 1.8, -1.08);
    bx(b, 'paintGreen', M, -3.4, 1.05, 1.08, 1.5, 1.8, 1.15);
    bx(b, 'paintGreen', M, -3.4, 1.05, -1.15, -3.33, 1.8, 1.15);
    const wg = new THREE.CylinderGeometry(0.5, 0.5, 0.32, 12);
    wg.rotateX(Math.PI / 2);
    for (const x of [-2.2, 3.4]) for (const z of [-0.95, 0.95]) b.geo('rubber', wg, new THREE.Matrix4().multiplyMatrices(M, G.mtx(x, 0.5, z)));
    wg.dispose();
    solid(M, -3.4, 0, -1.15, 4.4, 2.3, 1.15);
  };
  P.fireTruck = function (b, M) {
    P.truck(b, M, 'paintRed');
    const g = new THREE.CylinderGeometry(0.85, 0.85, 4.6, 14);
    g.rotateZ(Math.PI / 2);
    b.geo('paintRed', g, new THREE.Matrix4().multiplyMatrices(M, G.mtx(-0.9, 1.75, 0)), { uvScale: [3, 2] });
    g.dispose();
    for (const z of [-0.35, 0.35]) bx(b, 'chrome', M, -3.3, 2.65, z - 0.03, 1.4, 2.7, z + 0.03);
    for (let x = -3.1; x < 1.4; x += 0.35) bx(b, 'chrome', M, x, 2.64, -0.35, x + 0.03, 2.68, 0.35);
    bx(b, 'paintWhite', M, 1.6, 1.7, -1.06, 3.4, 1.8, 1.06);
  };
  P.ambulance = function (b, M) {
    const ao = G.groundAO(0, 0.3);
    bx(b, 'paintCream', M, -2.0, 0.45, -0.95, 1.6, 2.15, 0.95, { color: ao });
    bx(b, 'paintCream', M, 1.6, 0.45, -0.9, 2.3, 1.6, 0.9, { color: ao });
    bx(b, 'glassOut', M, 1.58, 1.6, -0.85, 1.75, 2.05, 0.85);
    bx(b, 'glassOut', M, 0.6, 1.4, -0.96, 1.5, 1.95, 0.96);
    bx(b, 'glassOut', M, -1.4, 1.5, -0.96, -0.5, 1.95, 0.96);
    for (const z of [-0.965, 0.965]) {
      bx(b, 'paintRed', M, -0.35, 0.9, z - 0.004, -0.05, 1.3, z + 0.004);
      bx(b, 'paintRed', M, -0.4, 1.05, z - 0.004, 0.0, 1.15, z + 0.004);
    }
    const wg = new THREE.CylinderGeometry(0.38, 0.38, 0.25, 12);
    wg.rotateX(Math.PI / 2);
    for (const x of [-1.3, 1.4]) for (const z of [-0.85, 0.85]) b.geo('rubber', wg, new THREE.Matrix4().multiplyMatrices(M, G.mtx(x, 0.38, z)));
    wg.dispose();
    solid(M, -2.0, 0, -1.0, 2.3, 2.15, 1.0);
  };
  P.boxcar = function (b, M) {
    bx(b, 'rust', M, -7, 1.1, -1.5, 7, 4.2, 1.5, { uv: 0.5 });
    bx(b, 'darkMetal', M, -7.2, 0.9, -1.4, 7.2, 1.1, 1.4);
    bx(b, 'black', M, -1, 1.2, 1.5, 1, 3.9, 1.52);
    for (const x of [-5, -3.8, 3.8, 5]) for (const z of [-0.8, 0.8]) {
      const g = new THREE.CylinderGeometry(0.45, 0.45, 0.15, 10); g.rotateX(Math.PI / 2);
      b.geo('darkMetal', g, new THREE.Matrix4().multiplyMatrices(M, G.mtx(x, 0.45, z)));
      g.dispose();
    }
    solid(M, -7.2, 0, -1.55, 7.2, 4.2, 1.55);
  };

  // ---------------------------------------------------------------- финал: черепа, каски, противогазы
  P.skullGeo = function () {
    const g = new THREE.SphereGeometry(0.1, 12, 10);
    const p = g.attributes.position;
    const col = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      z *= 1.18; y *= 0.95;
      if (y < -0.02) { const k = 1 - G.smoothstep(-0.02, -0.1, y) * 0.35; x *= k; z = z > 0 ? z * (1 - G.smoothstep(-0.02, -0.1, y) * 0.15) : z * k; }
      if (z > 0.06 && y > -0.03 && y < 0.04) z -= 0.012;
      p.setXYZ(i, x, y, z);
      let c = 1;
      const front = z > 0.07;
      if (front) {
        for (const sx of [-0.035, 0.035]) { const d = Math.hypot(x - sx, y - 0.01); if (d < 0.026) c = Math.min(c, 0.08 + d * 6); }
        if (Math.abs(x) < 0.012 && y < -0.01 && y > -0.045) c = 0.12;
        if (y < -0.055 && y > -0.075) c = Math.min(c, 0.55 + 0.35 * Math.abs(Math.sin(x * 220)));
      }
      col[i * 3] = c; col[i * 3 + 1] = c; col[i * 3 + 2] = c;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    G.prepGeo(g, {});
    return g;
  };
  P.helmet = function (b, M) {
    b.geo('helmet', new THREE.SphereGeometry(0.15, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), M, {});
    const ring = new THREE.CylinderGeometry(0.2, 0.2, 0.012, 14);
    b.geo('helmet', ring, M, {});
    ring.dispose();
    bx(b, 'helmet', M, -0.01, 0.05, -0.16, 0.01, 0.17, 0.16);
  };
  P.gasmask = function (b, M) {
    b.geo('gasmask', new THREE.SphereGeometry(1, 12, 9), new THREE.Matrix4().multiplyMatrices(M, G.mtxE(0, 0, 0, 0, 0, 0, [0.1, 0.13, 0.1])), {});
    for (const s of [-1, 1]) {
      const g = new THREE.CylinderGeometry(0.032, 0.032, 0.02, 12); g.rotateX(Math.PI / 2);
      b.geo('lens', g, new THREE.Matrix4().multiplyMatrices(M, G.mtx(s * 0.042, 0.03, 0.09)), {});
      g.dispose();
    }
    const h = new THREE.CylinderGeometry(0.025, 0.025, 0.3, 8);
    b.geo('rubber', h, new THREE.Matrix4().multiplyMatrices(M, G.mtxE(0, -0.15, 0.12, 0.6, 0, 0)), {});
    b.geo('paintKhaki', new THREE.CylinderGeometry(0.05, 0.05, 0.12, 10), new THREE.Matrix4().multiplyMatrices(M, G.mtx(0, -0.3, 0.2)), {});
    h.dispose();
  };
  P.boot = function (b, M) {
    bx(b, 'boot', M, -0.05, 0, -0.06, 0.05, 0.35, 0.06);
    bx(b, 'boot', M, -0.05, 0, 0.06, 0.05, 0.1, 0.22);
  };
  P.jacket = function (b, M, seed) {
    P.lumpy(b, 'cloth', M, 0.9, 0.7, 0.05, 0.14, seed, 0.06, { color: [0.95, 0.9, 0.8] });
  };

  // ---------------------------------------------------------------- фигура ликвидатора (призрак)
  P.phantomGeo = function () {
    return G.builderGeo((b) => {
      const m = 'phantom';
      b.box(m, -0.17, 0, -0.1, -0.03, 0.85, 0.1);
      b.box(m, 0.03, 0, -0.1, 0.17, 0.85, 0.1);
      b.geo(m, new THREE.CylinderGeometry(0.2, 0.24, 0.75, 8), G.mtx(0, 1.2, 0));
      b.cyl(m, -0.25, 1.52, 0, -0.32, 0.85, 0.05, 0.06, 0.05, 6);
      b.cyl(m, 0.25, 1.52, 0, 0.32, 0.85, 0.05, 0.06, 0.05, 6);
      b.geo(m, new THREE.SphereGeometry(0.15, 10, 8), G.mtxE(0, 1.72, 0, 0, 0, 0, [1, 1.1, 1]));
      b.geo(m, new THREE.CylinderGeometry(0.05, 0.06, 0.12, 8), G.mtxE(0, 1.64, 0.14, Math.PI / 2, 0, 0));
    });
  };

  // ---------------------------------------------------------------- урановые глыбы
  P.chunkGeo = function (seed, size) {
    const g = new THREE.IcosahedronGeometry(size || 0.12, 1);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const k = 0.7 + G.noise2(x * 20 + seed, z * 20 + y * 13, seed) * 0.6;
      p.setXYZ(i, x * k, y * k * 0.8, z * k);
    }
    g.computeVertexNormals();
    return G.prepGeo(g, {});
  };
})();
