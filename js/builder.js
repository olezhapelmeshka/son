'use strict';
// Построитель статической геометрии: копит треугольники по материалам и сливает в меши.
// Каждая вершина: позиция, нормаль, uv, цвет (запечённое AO/оттенок), aSky (видимость неба).
(function () {
  const G = window.G;

  class Batch {
    constructor(wind) {
      this.p = [];
      this.n = [];
      this.u = [];
      this.c = [];
      this.s = [];
      this.w = wind ? [] : null;
    }
  }

  // грани коробки: [нормаль, начало(через min/max), ось U, ось V]
  // U,V — единичные направления; uv считается как dot(P,U), dot(P,V)
  const FACES = {
    pz: { n: [0, 0, 1], o: (a, b) => [a[0], a[1], b[2]], U: [1, 0, 0], V: [0, 1, 0], lu: (a, b) => b[0] - a[0], lv: (a, b) => b[1] - a[1] },
    nz: { n: [0, 0, -1], o: (a, b) => [b[0], a[1], a[2]], U: [-1, 0, 0], V: [0, 1, 0], lu: (a, b) => b[0] - a[0], lv: (a, b) => b[1] - a[1] },
    px: { n: [1, 0, 0], o: (a, b) => [b[0], a[1], b[2]], U: [0, 0, -1], V: [0, 1, 0], lu: (a, b) => b[2] - a[2], lv: (a, b) => b[1] - a[1] },
    nx: { n: [-1, 0, 0], o: (a, b) => [a[0], a[1], a[2]], U: [0, 0, 1], V: [0, 1, 0], lu: (a, b) => b[2] - a[2], lv: (a, b) => b[1] - a[1] },
    py: { n: [0, 1, 0], o: (a, b) => [a[0], b[1], b[2]], U: [1, 0, 0], V: [0, 0, -1], lu: (a, b) => b[0] - a[0], lv: (a, b) => b[2] - a[2] },
    ny: { n: [0, -1, 0], o: (a, b) => [a[0], a[1], a[2]], U: [1, 0, 0], V: [0, 0, 1], lu: (a, b) => b[0] - a[0], lv: (a, b) => b[2] - a[2] },
  };
  const FACE_KEYS = ['pz', 'nz', 'px', 'nx', 'py', 'ny'];
  const v3 = new THREE.Vector3(), n3 = new THREE.Vector3();
  const nm = new THREE.Matrix3();

  class Builder {
    constructor() {
      this.batches = new Map();
    }
    batch(mat) {
      let b = this.batches.get(mat);
      if (!b) {
        const m = G.mat(mat);
        b = new Batch(m.userData.wind);
        this.batches.set(mat, b);
      }
      return b;
    }
    // вершина; P — мировая позиция, N — мировая нормаль
    _v(b, px, py, pz, nx, ny, nz, u, v, o) {
      b.p.push(px, py, pz);
      b.n.push(nx, ny, nz);
      b.u.push(u, v);
      let c = o.color;
      if (typeof c === 'function') c = c(px, py, pz, nx, ny, nz);
      if (c === undefined || c === null) b.c.push(1, 1, 1);
      else if (typeof c === 'number') b.c.push(c, c, c);
      else b.c.push(c[0], c[1], c[2]);
      let s = o.sky;
      if (typeof s === 'function') s = s(px, py, pz, nx, ny, nz);
      b.s.push(s === undefined ? 1 : s);
      if (b.w) {
        let w = o.wind;
        if (typeof w === 'function') w = w(px, py, pz, u, v);
        b.w.push(w === undefined ? 1 : w);
      }
    }

    // Коробка [x0..x1]x[y0..y1]x[z0..z1].
    // o: uv (повторов на метр, по умолчанию 0.5), skip ('pz,nx'), only, color, sky, seg (м), m (Matrix4), solid, surf, uvOff, fit (uv 0..1)
    box(mat, x0, y0, z0, x1, y1, z1, o) {
      o = o || {};
      const b = this.batch(mat);
      const a = [Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1)];
      const c = [Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1)];
      const sc = o.uv !== undefined ? o.uv : 0.5;
      const uo = o.uvOff || [0, 0];
      const seg = o.seg || 0;
      const M = o.m || null;
      if (M) nm.getNormalMatrix(M);
      for (const k of FACE_KEYS) {
        if (o.skip && o.skip.indexOf(k) >= 0) continue;
        if (o.only && o.only.indexOf(k) < 0) continue;
        const F = FACES[k];
        const O = F.o(a, c), LU = F.lu(a, c), LV = F.lv(a, c);
        if (LU <= 1e-5 || LV <= 1e-5) continue;
        const nu = seg ? Math.max(1, Math.ceil(LU / seg)) : 1;
        const nv = seg ? Math.max(1, Math.ceil(LV / seg)) : 1;
        let nx = F.n[0], ny = F.n[1], nz = F.n[2];
        if (M) {
          n3.set(nx, ny, nz).applyMatrix3(nm).normalize();
          nx = n3.x; ny = n3.y; nz = n3.z;
        }
        const base = b.p.length / 3;
        for (let j = 0; j <= nv; j++) {
          for (let i = 0; i <= nu; i++) {
            const fu = (i / nu) * LU, fv = (j / nv) * LV;
            let px = O[0] + F.U[0] * fu + F.V[0] * fv;
            let py = O[1] + F.U[1] * fu + F.V[1] * fv;
            let pz = O[2] + F.U[2] * fu + F.V[2] * fv;
            let u, v;
            if (o.fit) { u = i / nu; v = j / nv; }
            else {
              u = (px * F.U[0] + py * F.U[1] + pz * F.U[2]) * sc + uo[0];
              v = (px * F.V[0] + py * F.V[1] + pz * F.V[2]) * sc + uo[1];
            }
            if (M) {
              v3.set(px, py, pz).applyMatrix4(M);
              px = v3.x; py = v3.y; pz = v3.z;
            }
            this._v(b, px, py, pz, nx, ny, nz, u, v, o);
          }
        }
        // индексы как раздельные треугольники (неиндексированная сборка ниже)
        if (!b.idx) b.idx = [];
        for (let j = 0; j < nv; j++) {
          for (let i = 0; i < nu; i++) {
            const i0 = base + j * (nu + 1) + i, i1 = i0 + 1, i2 = i0 + (nu + 1) + 1, i3 = i0 + (nu + 1);
            b.idx.push(i0, i1, i2, i0, i2, i3);
          }
        }
      }
      if (o.solid) {
        if (M) {
          const bb = new THREE.Box3(new THREE.Vector3(a[0], a[1], a[2]), new THREE.Vector3(c[0], c[1], c[2])).applyMatrix4(M);
          G.col.add(bb.min.x, bb.min.y, bb.min.z, bb.max.x, bb.max.y, bb.max.z, o.surf);
        } else G.col.add(a[0], a[1], a[2], c[0], c[1], c[2], o.surf);
      }
      return this;
    }

    // Плоский четырёхугольник по 4 точкам (против часовой со стороны нормали), uv 0..1 или заданные
    quad(mat, p0, p1, p2, p3, o) {
      o = o || {};
      if (o.m) {
        p0 = p0.clone().applyMatrix4(o.m); p1 = p1.clone().applyMatrix4(o.m);
        p2 = p2.clone().applyMatrix4(o.m); p3 = p3.clone().applyMatrix4(o.m);
      }
      const b = this.batch(mat);
      const e1 = new THREE.Vector3().subVectors(p1, p0), e2 = new THREE.Vector3().subVectors(p3, p0);
      const n = new THREE.Vector3().crossVectors(e1, e2).normalize();
      const uvs = o.uvs || [[0, 0], [1, 0], [1, 1], [0, 1]];
      const base = b.p.length / 3;
      const ps = [p0, p1, p2, p3];
      for (let i = 0; i < 4; i++) this._v(b, ps[i].x, ps[i].y, ps[i].z, n.x, n.y, n.z, uvs[i][0], uvs[i][1], o);
      if (!b.idx) b.idx = [];
      b.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      return this;
    }

    // Вертикальная табличка/плакат: центр, направление нормали (yaw в радианах), ширина, высота
    sign(mat, cx, cy, cz, yaw, w, h, o) {
      o = o || {};
      const rx = Math.cos(yaw), rz = -Math.sin(yaw); // вектор «вправо» для нормали (sin(yaw),0,cos(yaw))
      const nx = Math.sin(yaw), nz = Math.cos(yaw);
      const off = o.off !== undefined ? o.off : 0.005;
      const x = cx + nx * off, z = cz + nz * off;
      const p0 = new THREE.Vector3(x - rx * w / 2, cy - h / 2, z - rz * w / 2);
      const p1 = new THREE.Vector3(x + rx * w / 2, cy - h / 2, z + rz * w / 2);
      const p2 = new THREE.Vector3(x + rx * w / 2, cy + h / 2, z + rz * w / 2);
      const p3 = new THREE.Vector3(x - rx * w / 2, cy + h / 2, z - rz * w / 2);
      return this.quad(mat, p0, p1, p2, p3, o);
    }

    // Добавить произвольную BufferGeometry с матрицей
    geo(mat, geometry, M, o) {
      o = o || {};
      const b = this.batch(mat);
      const g = geometry.index ? geometry.toNonIndexed() : geometry;
      const P = g.attributes.position, N = g.attributes.normal, UV = g.attributes.uv;
      if (M) nm.getNormalMatrix(M);
      const base = b.p.length / 3;
      const sc = o.uvScale || [1, 1];
      for (let i = 0; i < P.count; i++) {
        v3.set(P.getX(i), P.getY(i), P.getZ(i));
        n3.set(N.getX(i), N.getY(i), N.getZ(i));
        const ly = v3.y;
        if (M) { v3.applyMatrix4(M); n3.applyMatrix3(nm).normalize(); }
        const u = UV ? UV.getX(i) * sc[0] : 0, v = UV ? UV.getY(i) * sc[1] : 0;
        const oo = o.windByLocalY ? Object.assign({}, o, { wind: o.windByLocalY(ly) }) : o;
        this._v(b, v3.x, v3.y, v3.z, n3.x, n3.y, n3.z, u, v, oo);
      }
      if (!b.idx) b.idx = [];
      for (let i = 0; i < P.count; i++) b.idx.push(base + i);
      if (g !== geometry) g.dispose();
      return this;
    }

    // Цилиндр между двумя точками
    cyl(mat, ax, ay, az, bx, by, bz, r0, r1, seg, o) {
      const A = new THREE.Vector3(ax, ay, az), B = new THREE.Vector3(bx, by, bz);
      const len = A.distanceTo(B);
      if (len < 1e-4) return this;
      const g = new THREE.CylinderGeometry(r1, r0, len, seg || 8, 1, !(o && o.caps));
      const dir = new THREE.Vector3().subVectors(B, A).normalize();
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      const M = new THREE.Matrix4().compose(A.clone().add(B).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1));
      const oo = Object.assign({ uvScale: [Math.max(1, Math.round(2 * Math.PI * Math.max(r0, r1) * 2)), Math.max(1, len / 2)] }, o || {});
      this.geo(mat, g, M, oo);
      g.dispose();
      return this;
    }

    build(parent, opts) {
      opts = opts || {};
      const meshes = [];
      for (const [mat, b] of this.batches) {
        if (!b.p.length) continue;
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3));
        g.setAttribute('normal', new THREE.Float32BufferAttribute(b.n, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(b.u, 2));
        g.setAttribute('color', new THREE.Float32BufferAttribute(b.c, 3));
        g.setAttribute('aSky', new THREE.Float32BufferAttribute(b.s, 1));
        if (b.w) g.setAttribute('aWind', new THREE.Float32BufferAttribute(b.w, 1));
        const vcount = b.p.length / 3;
        g.setIndex(vcount > 65535 ? new THREE.Uint32BufferAttribute(b.idx, 1) : new THREE.Uint16BufferAttribute(b.idx, 1));
        g.computeBoundingSphere();
        g.computeBoundingBox();
        const mesh = new THREE.Mesh(g, G.mat(mat));
        mesh.matrixAutoUpdate = false;
        mesh.updateMatrix();
        if (opts.renderOrder !== undefined) mesh.renderOrder = opts.renderOrder;
        if (G.mat(mat).transparent) mesh.renderOrder = Math.max(mesh.renderOrder, 2);
        parent.add(mesh);
        meshes.push(mesh);
      }
      this.batches.clear();
      return meshes;
    }
  }
  G.Builder = Builder;

  // Подготовить чужую геометрию к нашему шейдеру (цвет, aSky, aWind)
  G.prepGeo = function (g, o) {
    o = o || {};
    const n = g.attributes.position.count;
    if (!g.attributes.color) {
      const c = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        let col = o.color;
        if (typeof col === 'function') col = col(g.attributes.position.getX(i), g.attributes.position.getY(i), g.attributes.position.getZ(i));
        if (col === undefined) col = 1;
        if (typeof col === 'number') col = [col, col, col];
        c[i * 3] = col[0]; c[i * 3 + 1] = col[1]; c[i * 3 + 2] = col[2];
      }
      g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    }
    if (!g.attributes.aSky) {
      const s = new Float32Array(n).fill(o.sky !== undefined ? o.sky : 1);
      g.setAttribute('aSky', new THREE.BufferAttribute(s, 1));
    }
    if (o.wind !== undefined && !g.attributes.aWind) {
      const w = new Float32Array(n);
      for (let i = 0; i < n; i++) w[i] = typeof o.wind === 'function' ? o.wind(g.attributes.position.getY(i), i) : o.wind;
      g.setAttribute('aWind', new THREE.BufferAttribute(w, 1));
    }
    return g;
  };

  // Собрать геометрию из Builder в одну BufferGeometry на материал (для инстансинга)
  G.builderGeo = function (fn) {
    const b = new Builder();
    fn(b);
    const out = {};
    for (const [mat, bt] of b.batches) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(bt.p, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(bt.n, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(bt.u, 2));
      g.setAttribute('color', new THREE.Float32BufferAttribute(bt.c, 3));
      g.setAttribute('aSky', new THREE.Float32BufferAttribute(bt.s, 1));
      if (bt.w) g.setAttribute('aWind', new THREE.Float32BufferAttribute(bt.w, 1));
      g.setIndex(bt.idx);
      g.computeBoundingSphere();
      out[mat] = g;
    }
    return out;
  };

  // Инстансинг: geos — {материал: геометрия}, mats — массив Matrix4
  G.instance = function (parent, geos, mats, colors) {
    const res = [];
    for (const mat in geos) {
      const im = new THREE.InstancedMesh(geos[mat], G.mat(mat), mats.length);
      for (let i = 0; i < mats.length; i++) im.setMatrixAt(i, mats[i]);
      if (colors) for (let i = 0; i < mats.length; i++) im.setColorAt(i, colors[i]);
      im.instanceMatrix.needsUpdate = true;
      im.computeBoundingSphere();
      parent.add(im);
      res.push(im);
    }
    return res;
  };

  // Матрица: позиция + поворот по Y + масштаб
  G.mtx = function (x, y, z, yaw, sx, sy, sz) {
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw || 0);
    return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(sx || 1, sy || sx || 1, sz || sx || 1));
  };
  G.mtxE = function (x, y, z, rx, ry, rz, s) {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx || 0, ry || 0, rz || 0, 'YXZ'));
    const sc = typeof s === 'number' || s === undefined ? new THREE.Vector3(s || 1, s || 1, s || 1) : new THREE.Vector3(s[0], s[1], s[2]);
    return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, sc);
  };

  // ---------------------------------------------------------------- освещение интерьеров
  // Видимость неба в комнате: базовый уровень + вклад окон (позиция, направление внутрь, сила)
  G.roomSky = function (base, windows) {
    return function (x, y, z, nx, ny, nz) {
      let s = base;
      for (const w of windows) {
        const dx = w.x - x, dy = w.y - y, dz = w.z - z;
        const d2 = dx * dx + dy * dy + dz * dz;
        const d = Math.sqrt(d2) + 1e-4;
        // поверхность смотрит на окно?
        const face = Math.max(0, (nx * dx + ny * dy + nz * dz) / d) * 0.7 + 0.3;
        // окно светит внутрь
        const into = w.dx !== undefined ? Math.max(0, -(w.dx * dx + w.dy * dy + w.dz * dz) / d) * 0.75 + 0.25 : 1;
        s += w.k * face * into / (1 + d2 / (w.r * w.r));
      }
      return Math.min(s, 1.1);
    };
  };
  // AO у рёбер комнаты: тёмные углы и низ стен
  G.roomAO = function (x0, y0, z0, x1, y1, z1, strength) {
    const st = strength === undefined ? 0.45 : strength;
    return function (x, y, z) {
      const ds = [x - x0, x1 - x, y - y0, y1 - y, z - z0, z1 - z].map((v) => Math.abs(v));
      ds.sort((a, b) => a - b);
      // ds[0] — плоскость самой поверхности, ds[1] — ближайшее перпендикулярное ребро
      const d = ds[1];
      const ao = 1 - st * (1 - G.smoothstep(0, 0.9, d));
      const floor = y - y0 < 0.6 ? 1 - 0.12 * (1 - (y - y0) / 0.6) : 1;
      const v = ao * floor;
      return [v, v, v];
    };
  };
  // AO для наружных стен: темнее у земли
  G.groundAO = function (y0, k) {
    const kk = k === undefined ? 0.35 : k;
    return function (x, y) {
      const v = 1 - kk * (1 - G.smoothstep(0, 1.6, y - y0));
      return [v, v, v];
    };
  };
})();
