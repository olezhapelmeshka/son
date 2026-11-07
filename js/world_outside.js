'use strict';
// Улица: земля, растительность (инстансинг), провода, корпус-двойник вдоль забора, парк и площадь,
// короткая дорога к станции через теплотрассу и КПП, ЛЭП, железная дорога за больницей, силуэты Припяти.
(function () {
  const G = window.G;
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const P = () => G.props;
  const O = (G.out = {});

  // ================================================================ растительность
  const veg = { b: [], p: [], r: [], u: [] };
  const tufts = [];
  G.addTree = function (type, x, z, s) {
    const k = veg[type] ? type : 'b';
    const h = G.hashi(Math.round(x * 7.3), Math.round(z * 7.3), 71);
    veg[k].push([x, z, s || 1, h]);
    if (k !== 'u') G.col.add(x - 0.22, 0, z - 0.22, x + 0.22, 7, z + 0.22);
  };
  G.addTuft = function (x, z, s) {
    tufts.push([x, z, s || 1, G.hashi(Math.round(x * 13.1), Math.round(z * 13.1), 72)]);
  };
  G.flushVegetation = function (parent) {
    const kinds = [
      ['b', [11, 23, 37], (s) => P().birchGeos(s)],
      ['p', [5, 17, 29], (s) => P().pineGeos(s, false)],
      ['r', [8, 19, 31], (s) => P().pineGeos(s, true)],
      ['u', [3, 13], (s) => P().bushGeos(s)],
    ];
    for (const [k, seeds, make] of kinds) {
      const list = veg[k];
      if (!list.length) continue;
      const groups = seeds.map(() => ({ m: [], c: [] }));
      for (const [x, z, s, h] of list) {
        const gi = Math.min(seeds.length - 1, Math.floor(h * seeds.length));
        const f = (h * 7.77) % 1, f2 = (h * 13.3) % 1;
        groups[gi].m.push(G.mtx(x, 0, z, h * 40, s * (0.82 + f * 0.36)));
        const t = 0.8 + f2 * 0.32;
        groups[gi].c.push(new THREE.Color(t, t * (0.95 + f * 0.1), t * 0.93));
      }
      seeds.forEach((seed, i) => { if (groups[i].m.length) G.instance(parent, make(seed), groups[i].m, groups[i].c); });
      list.length = 0;
    }
    if (tufts.length) {
      const m = [], c = [];
      for (const [x, z, s, h] of tufts) {
        m.push(G.mtx(x, 0, z, h * 30, s * (0.7 + ((h * 5.1) % 1) * 0.7)));
        const t = 0.72 + ((h * 9.7) % 1) * 0.42;
        c.push(new THREE.Color(t, t, t * 0.88));
      }
      G.instance(parent, P().tuftGeos(), m, c);
      tufts.length = 0;
    }
  };

  // ================================================================ провода (линии с туманом)
  G.lineMat = function (color) {
    return new THREE.ShaderMaterial({
      uniforms: { uFogCol: G.U.uFogCol, uFogDen: G.U.uFogDen, color: { value: new THREE.Color(color) } },
      vertexShader: 'varying vec3 vWP; void main(){ vec4 wp = modelMatrix * vec4(position,1.0); vWP = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }',
      fragmentShader: 'uniform vec3 uFogCol; uniform float uFogDen; uniform vec3 color; varying vec3 vWP; void main(){ float d = length(vWP - cameraPosition); float fd = uFogDen * d * 0.9; float f = 1.0 - exp(-fd * fd); gl_FragColor = vec4(mix(color, uFogCol, f), 1.0); }',
    });
  };
  G.flushLines = function (parent, arr, color) {
    if (!arr || !arr.length) return null;
    const pos = new Float32Array(arr.length * 3);
    arr.forEach((v, i) => { pos[i * 3] = v.x; pos[i * 3 + 1] = v.y; pos[i * 3 + 2] = v.z; });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.computeBoundingSphere();
    const l = new THREE.LineSegments(g, G.lineMat(color || 0x1c1b19));
    parent.add(l);
    arr.length = 0;
    return l;
  };
  G.sagLine = function (arr, A, B, sag, n) {
    let prev = A.clone();
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      const p = new THREE.Vector3().lerpVectors(A, B, t);
      p.y -= sag * 4 * t * (1 - t);
      arr.push(prev, p.clone());
      prev = p;
    }
  };

  // ================================================================ дорога
  // От площади на север: через теплотрассу и КПП прямо к пролому саркофага (x пролома = 183 + G.PX = 46).
  const ROAD = [[46, 64], [46.6, 82], [46.2, 96], [46, 108]];
  function makeRoad() {
    const curve = new THREE.CatmullRomCurve3(ROAD.map(([x, z]) => V(x, 0, z)), false, 'centripetal');
    const L = curve.getLength();
    O.roadCurve = curve;
    O.roadLen = L;
    O.roadPts = curve.getSpacedPoints(Math.ceil(L / 4));
  }
  // расстояние до осевой дороги
  G.roadDist = function (x, z) {
    const pts = O.roadPts;
    let best = 1e9;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const dx = b.x - a.x, dz = b.z - a.z;
      const l2 = dx * dx + dz * dz;
      let t = ((x - a.x) * dx + (z - a.z) * dz) / l2;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const ex = a.x + dx * t - x, ez = a.z + dz * t - z;
      const d = ex * ex + ez * ez;
      if (d < best) best = d;
    }
    return Math.sqrt(best);
  };
  // x дороги на широте z
  G.roadXAt = function (z) {
    const pts = O.roadPts;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      if ((z >= a.z && z <= b.z) || (z <= a.z && z >= b.z)) {
        const t = (z - a.z) / (b.z - a.z || 1);
        return a.x + (b.x - a.x) * t;
      }
    }
    return pts[pts.length - 1].x;
  };
  // точка и нормаль дороги по доле длины
  function roadFrame(t) {
    const c = O.roadCurve;
    const p = c.getPointAt(G.clamp(t, 0, 1));
    const d = c.getTangentAt(G.clamp(t, 0, 1));
    return { p, d, n: V(d.z, 0, -d.x) }; // n — вправо по ходу (на восток в начале)
  }
  O.roadFrame = roadFrame;

  function buildRoad(b) {
    const sp = O.roadPts;
    const W = 3.6, S = 1.3;
    let acc = 0;
    const L = [], Rt = [], SL = [], SR = [];
    for (let i = 0; i < sp.length; i++) {
      const a = sp[Math.max(0, i - 1)], c = sp[Math.min(sp.length - 1, i + 1)];
      const d = V(c.x - a.x, 0, c.z - a.z).normalize();
      const n = V(d.z, 0, -d.x);
      const p = sp[i];
      L.push(V(p.x - n.x * W, 0.03, p.z - n.z * W));
      Rt.push(V(p.x + n.x * W, 0.03, p.z + n.z * W));
      SL.push(V(p.x - n.x * (W + S), 0.012, p.z - n.z * (W + S)));
      SR.push(V(p.x + n.x * (W + S), 0.012, p.z + n.z * (W + S)));
    }
    for (let i = 0; i < sp.length - 1; i++) {
      const seg = sp[i].distanceTo(sp[i + 1]);
      const v0 = acc * 0.25, v1 = (acc + seg) * 0.25;
      acc += seg;
      const ao = { color: (x, y, z) => { const k = 0.82 + G.noise2(x * 0.3, z * 0.3, 5) * 0.3; return [k, k, k]; } };
      b.quad('asphalt', L[i], L[i + 1], Rt[i + 1], Rt[i], Object.assign({ uvs: [[0, v0], [0, v1], [1.8, v1], [1.8, v0]] }, ao));
      b.quad('dirt', SL[i], SL[i + 1], L[i + 1], L[i], { uvs: [[0, v0], [0, v1], [0.5, v1], [0.5, v0]], color: [0.85, 0.85, 0.82] });
      b.quad('dirt', Rt[i], Rt[i + 1], SR[i + 1], SR[i], { uvs: [[0, v0], [0, v1], [0.5, v1], [0.5, v0]], color: [0.85, 0.85, 0.82] });
    }
    // площадка перед станцией (в координатах станции, со сдвигом)
    const fo = { only: 'py', uv: 0.25, seg: 8 };
    const PX = G.PX, PZ = G.PZ;
    const pad = (x0, z0, x1, z1) => {
      b.box('asphalt', x0 + PX, 0, z0 + PZ, x1 + PX, 0.035, z1 + PZ, fo);
      G.col.add(x0 + PX, 0, z0 + PZ, x1 + PX, 0.035, z1 + PZ, 'asphalt');
    };
    pad(-24, 384, 145, 430);
    pad(145, 384, 240, 426);
    pad(-205, 390, -24, 403); // проезд вдоль машзала на запад
    // съезд к калитке и к площади
    b.box('asphalt', 27.6, 0, 20.1, 31.0, 0.03, 22.5, { only: 'py', uv: 0.25 });
    G.col.add(27.6, 0, 20.1, 31.0, 0.03, 22.5, 'asphalt');
  }
  G.surfaceAt = function (x, z, surf) {
    if (surf && surf !== 'grass') return surf;
    if (z > 60 && z < O.fenceZ + 12 && G.roadDist(x, z) < 3.7) return 'asphalt';
    if (Math.abs(z - O.railZ) < 1.8 && x > -200 && x < 300) return 'rubble';
    return surf || 'grass';
  };

  // ================================================================ земля
  function ground(b) {
    const x0 = -720, x1 = 820, z0 = -700, z1 = 1300;
    const col = (x, y, z) => {
      const n = G.fbm2(x * 0.021, z * 0.021, 3, 5);
      const v = 0.72 + n * 0.42;
      return [v, v, v * 0.96];
    };
    const o = { only: 'py', seg: 20, color: col };
    b.box('ground', x0, -0.2, z0, x1, 0, -7, o);
    b.box('ground', x0, -0.2, 7, x1, 0, z1, o);
    b.box('ground', x0, -0.2, -7, -24, 0, 7, o);
    b.box('ground', 24, -0.2, -7, x1, 0, 7, o);
    G.col.add(-3000, -1, -3000, 3000, 0, 3000, 'grass');
  }

  // ================================================================ площадь
  function solidBox(b, mat, x0, y0, z0, x1, y1, z1, o, surf) {
    b.box(mat, x0, y0, z0, x1, y1, z1, o || {});
    G.col.add(x0, y0, z0, x1, y1, z1, surf);
  }
  function buildPlaza(b) {
    G.mat('granite', { map: 'terrazzo', color: 0x6c6662, spec: 0.35, shin: 40 });
    // площадь справа от корпуса-двойника: вход от калитки (x≈29), выход на дорогу к станции — на севере (x≈46)
    const x0 = 26, x1 = 74, z0 = 22.5, z1 = 70;
    const R = G.rng(220);
    for (let x = x0; x < x1 - 0.1; x += 3) {
      for (let z = z0; z < z1 - 0.1; z += 3) {
        if (R() < 0.04) { G.addTuft(x + 1.5, z + 1.5, 1.2); continue; } // выбитая плита
        const c = 0.72 + R() * 0.22;
        const lift = R() < 0.12 ? 0.03 : 0;
        b.box('concrete', x + 0.05, 0, z + 0.05, Math.min(x + 2.95, x1), 0.04 + lift, Math.min(z + 2.95, z1), { only: 'py', uv: 0.33, color: [c, c, c * 0.96], uvOff: [R() * 5, R() * 5] });
        if (R() < 0.25) G.addTuft(x + 0.02, z + R() * 3, 0.5);
      }
    }
    G.col.add(x0, 0, z0, x1, 0.04, z1, 'stone');
    // бордюр (проёмы: у калитки и к дороге)
    const cu = { color: G.groundAO(0, 0.25), uv: 1 };
    b.box('curb', 32, 0, z0 - 0.2, x1 + 0.2, 0.14, z0, cu);
    b.box('curb', x0 - 0.2, 0, z1, 41, 0.14, z1 + 0.2, cu);
    b.box('curb', 52, 0, z1, x1 + 0.2, 0.14, z1 + 0.2, cu);
    b.box('curb', x1, 0, z0, x1 + 0.2, 0.14, z1, cu);
    // пустой постамент: памятник увезли (или он ушёл)
    const px = 43;
    solidBox(b, 'granite', px - 3.5, 0, 42.5, px + 3.5, 0.38, 49.5, { uv: 0.5 });
    solidBox(b, 'granite', px - 1.8, 0.38, 44.2, px + 1.8, 3.2, 47.8, { uv: 0.5, color: G.groundAO(0.38, 0.3) });
    b.box('granite', px - 2.1, 3.2, 43.9, px + 2.1, 3.45, 48.1, { uv: 0.5 });
    b.sign('concrete', px, 2.2, 44.2, Math.PI, 2.2, 0.55, { color: [1.25, 1.22, 1.15] });
    for (const x of [px - 0.7, px + 0.7]) b.box('rust', x - 0.06, 3.45, 45.94, x + 0.06, 3.62, 46.06);
    O.pedestal = V(px, 2, 46);
    for (const [x, z] of [[37, 42], [49, 42], [37, 50], [49, 50]]) P().tireBed(b, x, z);
    // фонари и скамейки
    for (const [x, z, yaw] of [[28, 25, 0], [71, 25, Math.PI], [28, 67, 0], [71, 67, Math.PI], [43, 25, -Math.PI / 2]]) P().lampPost(b, x, z, yaw, (G.hashi(x | 0, z | 0, 4) - 0.5) * 0.05);
    for (const [x, z, yaw] of [[35, 46, Math.PI / 2], [51, 46, -Math.PI / 2], [43, 38, 0], [43, 54, Math.PI]]) P().bench(b, G.mtx(x, 0.04, z, yaw));
    // киоск «Союзпечать» с газетой
    P().kiosk(b, G.mtx(65, 0.04, 26.8, Math.PI));
    b.sign('newspaper', 65.6, 1.45, 25.64, Math.PI, 0.42, 0.56, { sky: 0.7 });
    O.newspaper = V(65.6, 1.45, 25.6);
    // таксофон
    P().phoneBooth(b, G.mtx(28.6, 0.04, 31, Math.PI / 2));
    O.phone = V(28.2, 1.45, 31);
    // громкоговорители
    O.speakers = [P().loudspeaker(b, 34, 40, Math.PI * 0.85), P().loudspeaker(b, 60, 60, -2.4), P().loudspeaker(b, 39, 77, Math.PI)];
    // детская площадка
    P().swing(b, G.mtx(31, 0.04, 60.5, 0.3));
    P().carousel(b, G.mtx(36, 0.04, 64.5, 0));
    // остановка с мозаикой и брошенный автобус — у дороги к станции
    P().busStop(b, G.mtx(54.5, 0, 79, -Math.PI / 2));
    P().bus(b, G.mtxE(40.4, 0, 80, 0, 1.47, 0.035));
    O.bus = V(40.4, 1.5, 80);
    // знаки
    P().signPost(b, 51.8, 71.5, Math.PI, 'sign_rad', 0.7, 0.7, 2.6);
    // деревья вокруг площади
    for (let i = 0; i < 9; i++) G.addTree('b', 76.5 + (i % 2) * 2, 24 + i * 5.5, 0.95);
    for (let i = 0; i < 3; i++) G.addTree('b', 28 + i * 4.5, 72.5 + (i % 2) * 1.5, 0.9);
    for (let i = 0; i < 4; i++) G.addTree('b', 58 + i * 4.2, 73 + (i % 2) * 1.8, 0.9);
    G.addTree('u', 74, 21.5); G.addTree('u', 33.5, 21.6);
  }

  // ================================================================ корпус-двойник (длинной стороной к забору, параллельно станции)
  function buildTwin(b) {
    // вплотную к забору прямо напротив больницы: x −24…24, z 21.5…35.5
    const TX = 0, TZ = 28.5;
    const M = G.mtx(TX, 0, TZ, 0);
    const bx = P().bx;
    const ao = G.groundAO(0, 0.35);
    bx(b, 'facade', M, -24, 0.9, -7, 24, 9.9, 7, { uv: 1 / 3, color: ao, skip: 'py,ny' });
    bx(b, 'plinth', M, -24.02, 0, -7.02, 24.02, 0.9, 7.02, { uv: 1 / 3, color: ao, skip: 'py,ny' });
    bx(b, 'roof', M, -23.9, 9.7, -6.9, 23.9, 9.9, 6.9, { only: 'py' });
    const par = { uv: 1 / 3, color: [0.9, 0.9, 0.88] };
    bx(b, 'facade', M, -24.15, 9.9, -7.15, 24.15, 10.45, -6.9, par);
    bx(b, 'facade', M, -24.15, 9.9, 6.9, 24.15, 10.45, 7.15, par);
    bx(b, 'facade', M, -24.15, 9.9, -6.9, -23.9, 10.45, 6.9, par);
    bx(b, 'facade', M, 23.9, 9.9, -6.9, 24.15, 10.45, 6.9, par);
    G.col.add(TX - 24.2, 0, TZ - 7.2, TX + 24.2, 10.5, TZ + 7.2);
    O.twin = [TX - 24, TZ - 7, TX + 24, TZ + 7];
    const R = G.rng(77);
    const pick = () => { const r = R(); return r < 0.14 ? 'broken' : r < 0.22 ? 'boarded' : r < 0.45 ? 'curtain' : r < 0.5 ? 'open' : ''; };
    const mul = (a, c) => new THREE.Matrix4().multiplyMatrices(a, c);
    for (let k = 0; k < 3; k++) {
      const y = 0.9 + k * 3 + 0.85;
      for (let x = -21; x <= 21; x += 6) {
        G.hosp.fakeWindow(b, mul(M, G.mtx(x, y, 7, 0)), 1.5, 1.5, pick());
        // окно ровно напротив палаты 312 — с занавеской
        G.hosp.fakeWindow(b, mul(M, G.mtx(x, y, -7, Math.PI)), 1.5, 1.5, k === 2 && x === 9 ? 'curtain' : pick());
      }
      G.hosp.fakeWindow(b, mul(M, G.mtx(24, y, 0, Math.PI / 2)), 1.3, 1.5, k === 2 ? 'curtain' : pick());
      G.hosp.fakeWindow(b, mul(M, G.mtx(-24, y, 0, -Math.PI / 2)), 1.3, 1.5, pick());
    }
    // крыльцо со стороны парка
    bx(b, 'concrete', M, -1.6, 0, 7, 1.6, 0.6, 8.4, { color: ao });
    bx(b, 'concrete', M, -1.9, 3.2, 7, 1.9, 3.35, 8.8, {});
    bx(b, 'black', M, -0.65, 0.6, 6.99, 0.65, 2.9, 7.0, { only: 'pz' });
    G.col.add(TX - 1.6, 0, TZ + 7, TX + 1.6, 0.6, TZ + 8.4);
    // лозунг на крыше — лицом к больнице, его видно из окна палаты
    for (const t of [-12, -4, 4, 12]) bx(b, 'darkMetal', M, t - 0.05, 9.9, -5.9, t + 0.05, 12.7, -5.8);
    bx(b, 'darkMetal', M, -13.5, 10.6, -5.92, 13.5, 10.7, -5.82);
    b.sign('slogan', TX, 11.7, TZ - 5.95, Math.PI, 26, 2.03, { off: 0, sky: 0.9 });
    // водостоки
    for (const x of [-23.85, 23.85]) for (const z of [-7.1, 7.1]) {
      const p = V(x, 0, z).applyMatrix4(M);
      b.cyl('paintGray', p.x, 0, p.z, p.x, 10.2, p.z, 0.06, 0.06, 6);
    }
  }

  // ================================================================ парк за двойником: берёзы, аллеи, скамейки (до теплотрассы)
  function buildPark(b) {
    const al = { only: 'py', uv: 0.25, color: [0.8, 0.8, 0.78] };
    b.box('asphalt', -1.6, 0, 36.9, 1.6, 0.025, 85, al); // от крыльца двойника на север
    b.box('asphalt', -44, 0, 51.4, 26, 0.025, 54.6, al); // поперечная — к площади
    G.col.add(-1.6, 0, 36.9, 1.6, 0.025, 85, 'asphalt');
    G.col.add(-44, 0, 51.4, 26, 0.025, 54.6, 'asphalt');
    for (const [x, z, yaw] of [[3.2, 45, -Math.PI / 2], [3.2, 70, -Math.PI / 2], [-3.2, 63, Math.PI / 2], [-15, 56.6, Math.PI], [13, 56.6, Math.PI]]) P().bench(b, G.mtx(x, 0.02, z, yaw));
    for (const [x, z, yaw] of [[2.5, 41, Math.PI], [2.5, 66, Math.PI], [-21, 50.5, -Math.PI / 2], [15, 50.5, -Math.PI / 2], [-2.5, 80, 0]]) P().lampPost(b, x, z, yaw, (G.hashi(x | 0, z | 0, 8) - 0.5) * 0.08);
    O.park = [-44, 37, 24, 85];
  }

  // ================================================================ обочины
  function buildRoadside(b, wires) {
    // мёртвые фонари вдоль дороги (восточная сторона)
    for (let t = 0.12; t < 0.97; t += 24 / O.roadLen) {
      const f = roadFrame(t);
      const x = f.p.x + f.n.x * 5.2, z = f.p.z + f.n.z * 5.2;
      const yaw = Math.atan2(f.n.z, -f.n.x);
      P().lampPost(b, x, z, yaw, (G.hashi(Math.round(t * 1000), 3, 9) - 0.5) * 0.12);
    }
    // знаки радиационной опасности
    for (const t of [0.3, 0.75]) {
      const f = roadFrame(t);
      const x = f.p.x - f.n.x * 4.9, z = f.p.z - f.n.z * 4.9;
      P().signPost(b, x, z, Math.atan2(-f.d.x, -f.d.z), 'sign_rad', 0.7, 0.7, 2.5);
    }
    // могильники — справа от площади, за берёзами
    G.mat('moundMat', { map: 'grass', ground: 'dirt', worldUV: 0.25 });
    O.mounds = [[100, 42, 9], [118, 64, 7], [93, 76, 6.5]];
    for (const [x, z, r] of O.mounds) {
      const g = new THREE.SphereGeometry(r, 18, 6, 0, Math.PI * 2, 0, Math.PI / 2);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) * 0.16 + (G.noise2(p.getX(i) * 0.5 + x, p.getZ(i) * 0.5, 2) - 0.5) * 0.25);
      g.computeVertexNormals();
      b.geo('moundMat', g, G.mtx(x, 0, z, 0), { color: [0.85, 0.82, 0.75] });
      g.dispose();
      G.col.add(x - r * 0.55, 0, z - r * 0.55, x + r * 0.55, r * 0.16, z + r * 0.55, 'grass');
      for (let i = 0; i < 14; i++) { const a = i * 2.4, rr = r * (0.2 + (i % 5) * 0.15); G.addTuft(x + Math.cos(a) * rr, z + Math.sin(a) * rr, 1.1); }
    }
    P().signPost(b, 89, 36, -Math.PI / 2, 'sign_burial', 0.8, 0.8, 1.9);
    P().signPost(b, 85.5, 62, -Math.PI / 2 - 0.3, 'sign_burial', 0.8, 0.8, 1.9);
    // КПП и забор станции
    const zf = O.fenceZ;
    const xr = G.roadXAt(zf);
    P().fence(b, -200, zf, xr - 7.5, zf, wires, { outward: -1 });
    P().fence(b, xr + 7.5, zf, 300, zf, wires, { outward: -1 });
    // будка
    const bm = G.mtx(xr + 10.5, 0, zf - 3, 0);
    const bx = P().bx;
    bx(b, 'paintWhite', bm, -1.6, 0, -1.6, 1.6, 0.9, 1.6, { color: G.groundAO(0, 0.4) });
    bx(b, 'glassOutBroken', bm, -1.55, 0.9, -1.55, 1.55, 2.0, 1.55);
    for (const [x, z] of [[-1.6, -1.6], [1.5, -1.6], [-1.6, 1.5], [1.5, 1.5]]) bx(b, 'paintWhite', bm, x, 0.9, z, x + 0.1, 2.0, z + 0.1);
    bx(b, 'paintWhite', bm, -1.6, 2.0, -1.6, 1.6, 2.6, 1.6);
    bx(b, 'roof', bm, -1.8, 2.6, -1.8, 1.8, 2.75, 1.8);
    G.col.add(xr + 8.9, 0, zf - 4.6, xr + 12.1, 2.75, zf - 1.4);
    // шлагбаум поднят
    bx(b, 'paintGray', G.mtx(xr + 5.6, 0, zf, 0), -0.15, 0, -0.15, 0.15, 1.1, 0.15);
    G.col.add(xr + 5.45, 0, zf - 0.15, xr + 5.75, 1.1, zf + 0.15);
    const boom = G.mtxE(xr + 5.6, 1.05, zf, 0, 0, Math.PI - 1.15);
    for (let i = 0; i < 8; i++) bx(b, i % 2 ? 'paintWhite' : 'paintRed', boom, i * 0.9, -0.06, -0.06, i * 0.9 + 0.9, 0.06, 0.06);
    P().signPost(b, xr - 6.2, zf - 1.5, Math.PI, 'sign_stop', 1.15, 0.86, 2.6);
    // бетонные блоки
    for (const [dx, dz, r] of [[-5.5, -4, 0.1], [5.2, -6, -0.2], [-6.4, -9, 0.4], [6.5, 4, 0]]) {
      bx(b, 'concrete', G.mtx(xr + dx, 0, zf + dz, r), -1.2, 0, -0.3, 1.2, 0.6, 0.3, { color: G.groundAO(0, 0.4) });
      P().solid(G.mtx(xr + dx, 0, zf + dz, r), -1.2, 0, -0.3, 1.2, 0.6, 0.3);
    }
    O.checkpoint = V(xr, 1.5, zf);
  }

  // ================================================================ теплотрасса с «П»-аркой над дорогой
  function buildPipes(b) {
    const z = O.fenceZ - 12, xr = G.roadXAt(z); // между парком и забором станции
    O.pipeArch = V(xr, 6, z);
    const runs = [[-62, xr - 7], [xr + 7, 162]];
    for (const [a, c] of runs) {
      for (const dz of [-0.6, 0.6]) {
        for (let x = a; x < c - 0.1; x += 12) {
          const e = Math.min(c, x + 12);
          const mat = G.hashi(x | 0, dz > 0 ? 1 : 0, 6) < 0.25 ? 'rust' : 'paintGray';
          b.cyl(mat, x, 1.25, z + dz, e, 1.25, z + dz, 0.32, 0.32, 10, { color: [0.9, 0.9, 0.88] });
        }
      }
      for (let x = a + 1; x < c; x += 6) {
        b.box('concrete', x - 0.15, 0, z - 1.1, x + 0.15, 0.85, z + 1.1, { color: G.groundAO(0, 0.4) });
        b.box('darkMetal', x - 0.1, 0.85, z - 1.1, x + 0.1, 0.93, z + 1.1);
      }
      G.col.add(a, 0, z - 1.1, c, 1.6, z + 1.1);
    }
    // арка
    for (const s of [-1, 1]) {
      const x = xr + s * 7;
      for (const dz of [-0.6, 0.6]) b.cyl('paintGray', x, 1.25, z + dz, x, 6.1, z + dz, 0.32, 0.32, 10);
      b.box('concrete', x - 0.25 + s * 0.6, 0, z - 1.2, x + 0.25 + s * 0.6, 6.6, z - 0.95, { color: G.groundAO(0, 0.3) });
      b.box('concrete', x - 0.25 + s * 0.6, 0, z + 0.95, x + 0.25 + s * 0.6, 6.6, z + 1.2, { color: G.groundAO(0, 0.3) });
      b.box('concrete', x - 0.25 + s * 0.6, 6.4, z - 1.2, x + 0.25 + s * 0.6, 6.6, z + 1.2);
      G.col.add(x - 0.5, 0, z - 1.2, x + 0.5, 6.6, z + 1.2);
      G.col.add(x - 0.25 + s * 0.6, 0, z - 1.2, x + 0.25 + s * 0.6, 6.6, z + 1.2);
    }
    for (const dz of [-0.6, 0.6]) b.cyl('paintGray', xr - 7, 6.1, z + dz, xr + 7, 6.1, z + dz, 0.32, 0.32, 10);
  }

  // ================================================================ железная дорога — за задним забором больницы
  function buildRail(b, grp) {
    const z = (O.railZ = -50), x0 = -200, x1 = 300;
    G.mat('sleeper', { map: 'planks', color: 0x5a4a3a });
    G.mat('ballast', { map: 'concreteDark', color: 0x8c8679 });
    G.mat('railMetal', { map: 'rust', color: 0xa09088, spec: 0.5, shin: 40 });
    b.box('ballast', x0, 0, z - 1.9, x1, 0.25, z + 1.9, { uv: 0.8, skip: 'ny,px,nx', seg: 25 });
    G.col.add(x0, 0, z - 1.9, x1, 0.25, z + 1.9, 'rubble');
    for (let x = x0; x < x1; x += 25) for (const dz of [-0.76, 0.76]) {
      b.box('railMetal', x, 0.39, z + dz - 0.035, Math.min(x1, x + 25), 0.53, z + dz + 0.035, { uv: 1 });
    }
    const geo = G.builderGeo((bb) => bb.box('sleeper', -0.13, 0.25, -1.3, 0.13, 0.39, 1.3, { uv: 1.5 }));
    const ms = [];
    for (let x = x0 + 0.4; x < x1; x += 0.75) ms.push(G.mtx(x, 0, z, (G.hashi(Math.round(x * 4), 2, 3) - 0.5) * 0.06));
    G.instance(grp, geo, ms);
    // брошенный состав
    P().boxcar(b, G.mtx(-58, 0.39, z, 0));
    P().boxcar(b, G.mtx(-43.5, 0.39, z, 0));
    P().boxcar(b, G.mtx(96, 0.39, z, 0.01));
  }

  // ================================================================ ЛЭП
  function buildPylons(b, wires) {
    const A = V(140, 0, -110), B = V(128, 0, O.fenceZ - 5);
    const n = 4;
    const yaw = Math.atan2(B.x - A.x, B.z - A.z);
    let prev = null;
    for (let i = 0; i < n; i++) {
      const p = new THREE.Vector3().lerpVectors(A, B, i / (n - 1));
      const pts = [];
      P().pylon(b, p.x, p.z, yaw, pts);
      if (prev) for (let k = 0; k < pts.length; k++) G.sagLine(wires, prev[k], pts[k], 3.5, 14);
      prev = pts;
    }
    // к станции и прочь в туман
    if (prev) for (const q of prev) G.sagLine(wires, q, V(q.x + 18, 18, q.z + 60), 2, 6);
    O.pylonLine = [A, B];
  }
  function nearPylon(x, z) {
    const [A, B] = O.pylonLine;
    const dx = B.x - A.x, dz = B.z - A.z;
    const t = G.clamp(((x - A.x) * dx + (z - A.z) * dz) / (dx * dx + dz * dz), 0, 1);
    return Math.hypot(A.x + dx * t - x, A.z + dz * t - z) < 9;
  }

  // ================================================================ силуэты: высотки и колесо обозрения
  function buildFar(b) {
    G.mat('farFacade', { map: 'facade', fogMul: 0.3 });
    const R = G.rng(1970);
    const blocks = [[-330, -60, 0.1], [-300, 40, -0.35], [-400, 66, 0.6], [-262, -16, 0.2], [-420, -10, 1.3], [-240, -140, -0.6], [-350, -150, 0.9]];
    for (const [x, z, yaw] of blocks) {
      const M = G.mtx(x, 0, z, yaw);
      const h = 16 * 3 + (R() < 0.5 ? 0 : -9);
      P().bx(b, 'farFacade', M, -30, 0, -6.5, 30, h, 6.5, { uv: 1 / 3, skip: 'ny' });
      P().bx(b, 'farDark', M, -4, h, -3, 4, h + 3.5, 3);
    }
    // колесо обозрения
    const cx = -175, cz = -112, cy = 17, Rw = 13;
    const M = G.mtx(cx, 0, cz, 0.6);
    const pt = (a, r, z) => V(Math.cos(a) * r, cy + Math.sin(a) * r, z).applyMatrix4(M);
    for (const zz of [-0.9, 0.9]) {
      for (let i = 0; i < 32; i++) {
        const a0 = (i / 32) * Math.PI * 2, a1 = ((i + 1) / 32) * Math.PI * 2;
        const p0 = pt(a0, Rw, zz), p1 = pt(a1, Rw, zz);
        b.cyl('lattice', p0.x, p0.y, p0.z, p1.x, p1.y, p1.z, 0.13, 0.13, 4);
        if (i % 2 === 0) {
          const h = pt(0, 0, zz);
          b.cyl('lattice', h.x, h.y, h.z, p0.x, p0.y, p0.z, 0.05, 0.05, 3);
        }
      }
      // опоры
      const hub = pt(0, 0, zz * 1.4);
      for (const s of [-1, 1]) {
        const f = V(s * 7, 0, zz * 2.6).applyMatrix4(M);
        b.cyl('lattice', f.x, 0, f.z, hub.x, hub.y, hub.z, 0.22, 0.18, 5);
      }
    }
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const p = pt(a, Rw, 0);
      const g = G.mtx(p.x, p.y - 1.5, p.z, 0.6);
      P().bx(b, 'farYellow', g, -0.9, 0, -0.75, 0.9, 1.3, 0.75);
      P().bx(b, 'farYellow', g, -1.0, 1.3, -0.85, 1.0, 1.45, 0.85);
    }
  }

  // ================================================================ лес, кусты, трава
  function scatterNature() {
    const R = G.rng(808);
    const zf = O.fenceZ;
    // рыжий лес: слева от парка и справа за могильниками (story берёт отсюда же зоны радиации)
    const reds = (O.redZones = [[-205, 22, -46, zf - 4, 2.5], [150, 24, 305, zf - 4, 2.0]]);
    const red = (x, z) => reds.some(([a, c, bb, d]) => x > a && x < bb && z > c && z < d);
    const inMound = (x, z) => O.mounds.some(([mx, mz, r]) => Math.hypot(x - mx, z - mz) < r + 4);
    const [px0, pz0, px1, pz1] = O.park;
    const inPark = (x, z) => x > px0 && x < px1 && z > pz0 && z < pz1;
    const alley = (x, z) => (Math.abs(x) < 3.6 && z > 35 && z < 86) || (Math.abs(z - 53) < 3.6 && x > -45 && x < 27);
    const blocked = (x, z) =>
      (x > -40 && x < 40 && z > -30 && z < 23) || // двор больницы
      (x > -27 && x < 27 && z > 18 && z < 38) || // корпус-двойник
      (x > 23 && x < 80 && z > 18 && z < 77) || // площадь
      G.roadDist(x, z) < 9 ||
      (Math.abs(z - O.pipeArch.z) < 4 && x > -66 && x < 166) ||
      Math.abs(z - O.railZ) < 6 ||
      z > zf - 3 ||
      nearPylon(x, z) || inMound(x, z);
    let n = 0, guard = 0;
    while (n < 900 && guard++ < 40000) {
      const x = -210 + R() * 520, z = -75 + R() * (zf + 75);
      if (blocked(x, z)) continue;
      const park = inPark(x, z);
      if (park && (alley(x, z) || R() < 0.45)) continue;
      const cl = G.fbm2(x * 0.017, z * 0.017, 3, 44);
      if (!red(x, z) && !park && cl < 0.44) continue;
      G.addTree(red(x, z) ? 'r' : park ? 'b' : R() < 0.64 ? 'b' : 'p', x, z, 0.9 + R() * 0.35);
      n++;
    }
    // кусты вдоль дороги
    for (let i = 0; i < 26; i++) {
      const f = roadFrame(0.05 + R() * 0.9);
      const s = R() < 0.5 ? -1 : 1, off = 6.5 + R() * 6;
      const x = f.p.x + f.n.x * s * off, z = f.p.z + f.n.z * s * off;
      if (z < 71 || Math.abs(z - O.pipeArch.z) < 3 || z > zf - 2) continue;
      G.addTree('u', x, z, 0.8 + R() * 0.5);
    }
    // трава: гуще вдоль дороги и вокруг площади, реже — везде до забора станции
    const grassOk = (x, z) => !(
      (x > -36.5 && x < 36.5 && z > -26.5 && z < 20.2) || // двор больницы — своя трава
      (x > -24.5 && x < 24.5 && z > 21.2 && z < 37) ||
      (x > 25.5 && x < 74.5 && z > 22.2 && z < 70.4) ||
      G.roadDist(x, z) < 4.2 || Math.abs(z - O.railZ) < 2.2 || z > zf - 0.4 ||
      (Math.abs(x) < 1.9 && z > 36 && z < 85.5) || (Math.abs(z - 53) < 1.9 && x > -44.5 && x < 26));
    for (let i = 0; i < 1500; i++) {
      const f = roadFrame(R());
      const s = R() < 0.5 ? -1 : 1, off = 4.7 + Math.pow(R(), 1.7) * 60;
      const x = f.p.x + f.n.x * s * off + (R() - 0.5) * 4, z = f.p.z + f.n.z * s * off + (R() - 0.5) * 30;
      if (grassOk(x, z)) G.addTuft(x, z, 0.8 + R() * 0.6);
    }
    for (let i = 0; i < 2400; i++) {
      const x = -150 + R() * 330, z = -66 + R() * (zf + 66);
      if (grassOk(x, z)) G.addTuft(x, z, 0.8 + R() * 0.6);
    }
    for (let i = 0; i < 260; i++) { // между забором больницы и двойником/площадью
      const x = -36 + R() * 110, z = 20.3 + R() * 2;
      if ((x > 26 && x < 32) || (x > -24.5 && x < 24.5 && z > 21.2)) continue;
      G.addTuft(x, z, 0.9);
    }
    for (let i = 0; i < 500; i++) { // бурьян вдоль забора станции
      const x = -200 + R() * 500, z = zf - 1 - Math.pow(R(), 1.5) * 14;
      if (grassOk(x, z)) G.addTuft(x, z, 0.9 + R() * 0.5);
    }
  }

  // ================================================================ сборка
  G.buildOutside = function (scene) {
    O.fenceZ = 378 + G.PZ; // забор станции — сразу за парком
    makeRoad();
    const grp = new THREE.Group();
    grp.name = 'outside';
    scene.add(grp);
    O.group = grp;
    const wires = (O.wires = []);
    let b = new G.Builder(); ground(b); b.build(grp);
    b = new G.Builder(); buildPlaza(b); buildTwin(b); buildPark(b); b.build(grp);
    b = new G.Builder(); buildRoad(b); buildRoadside(b, wires); b.build(grp);
    b = new G.Builder(); buildPipes(b); buildRail(b, grp); b.build(grp);
    b = new G.Builder(); buildPylons(b, wires); buildFar(b); b.build(grp);
    scatterNature();
    G.flushLines(grp, wires, 0x1a1918);
  };
})();
