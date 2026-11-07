'use strict';
// Столкновения (AABB + пространственный хэш) и контроллер игрока.
(function () {
  const G = window.G;

  class ColWorld {
    constructor(cell) {
      this.cell = cell || 4;
      this.map = new Map();
      this.boxes = [];
      this.stamp = 1;
    }
    key(ix, iz) { return ix * 100003 + iz; }
    add(x0, y0, z0, x1, y1, z1, surf) {
      const b = { x0, y0, z0, x1, y1, z1, surf: surf || null, on: true, _s: 0 };
      this.boxes.push(b);
      this._insert(b);
      return b;
    }
    _insert(b) {
      const c = this.cell;
      const ix0 = Math.floor(b.x0 / c), ix1 = Math.floor(b.x1 / c);
      const iz0 = Math.floor(b.z0 / c), iz1 = Math.floor(b.z1 / c);
      if ((ix1 - ix0 + 1) * (iz1 - iz0 + 1) > 4000) { // огромные (земля) — в отдельный список
        (this.huge || (this.huge = [])).push(b);
        return;
      }
      for (let ix = ix0; ix <= ix1; ix++) for (let iz = iz0; iz <= iz1; iz++) {
        const k = this.key(ix, iz);
        let a = this.map.get(k);
        if (!a) { a = []; this.map.set(k, a); }
        a.push(b);
      }
    }
    query(x0, z0, x1, z1, out) {
      out.length = 0;
      const s = ++this.stamp;
      const c = this.cell;
      const ix0 = Math.floor(x0 / c), ix1 = Math.floor(x1 / c);
      const iz0 = Math.floor(z0 / c), iz1 = Math.floor(z1 / c);
      for (let ix = ix0; ix <= ix1; ix++) for (let iz = iz0; iz <= iz1; iz++) {
        const a = this.map.get(this.key(ix, iz));
        if (!a) continue;
        for (const b of a) {
          if (b._s === s || !b.on) continue;
          b._s = s;
          if (b.x1 < x0 || b.x0 > x1 || b.z1 < z0 || b.z0 > z1) continue;
          out.push(b);
        }
      }
      if (this.huge) for (const b of this.huge) if (b.on && !(b.x1 < x0 || b.x0 > x1 || b.z1 < z0 || b.z0 > z1)) out.push(b);
      return out;
    }
    // луч против коробок: ближайшее t (или Infinity)
    raycast(o, d, maxT) {
      const tmp = [];
      const x0 = Math.min(o.x, o.x + d.x * maxT), x1 = Math.max(o.x, o.x + d.x * maxT);
      const z0 = Math.min(o.z, o.z + d.z * maxT), z1 = Math.max(o.z, o.z + d.z * maxT);
      this.query(x0 - 0.1, z0 - 0.1, x1 + 0.1, z1 + 0.1, tmp);
      let best = Infinity;
      for (const b of tmp) {
        const t = rayBox(o, d, b.x0, b.y0, b.z0, b.x1, b.y1, b.z1);
        if (t >= 0 && t < best) best = t;
      }
      return best;
    }
  }
  function rayBox(o, d, x0, y0, z0, x1, y1, z1) {
    let tmin = -Infinity, tmax = Infinity;
    const O = [o.x, o.y, o.z], D = [d.x, d.y, d.z], A = [x0, y0, z0], B = [x1, y1, z1];
    for (let i = 0; i < 3; i++) {
      if (Math.abs(D[i]) < 1e-9) {
        if (O[i] < A[i] || O[i] > B[i]) return -1;
      } else {
        let t1 = (A[i] - O[i]) / D[i], t2 = (B[i] - O[i]) / D[i];
        if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
        if (t1 > tmin) tmin = t1;
        if (t2 < tmax) tmax = t2;
        if (tmin > tmax) return -1;
      }
    }
    if (tmax < 0) return -1;
    return tmin >= 0 ? tmin : 0;
  }
  G.rayBox = rayBox;
  G.ColWorld = ColWorld;

  // ---------------------------------------------------------------- игрок
  const STEP = 0.38, RADIUS = 0.27, HEIGHT = 1.72, EYE = 1.6;
  const tmp = [];

  G.makePlayer = function () {
    const P = {
      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      yaw: 0,
      pitch: 0,
      onGround: true,
      eyeY: 0,
      bob: 0,
      bobAmt: 0,
      stepDist: 0,
      speedMul: 1, // сонливость / усталость
      sprintAllowed: true,
      stamina: 1,
      frozen: false,
      noclip: false,
      surf: 'wood',
      moved: 0,
      lookSmooth: { yaw: 0, pitch: 0 },
      lookInertia: 0, // 0..1 — «тяжёлая» голова в начале
      roll: 0,
      height: HEIGHT,
      eye: EYE,
      bounds: null, // функция ограничения мира
    };

    P.teleport = function (x, y, z, yaw, pitch) {
      P.pos.set(x, y, z);
      P.vel.set(0, 0, 0);
      P.eyeY = y + EYE;
      if (yaw !== undefined) { P.yaw = yaw; P.lookSmooth.yaw = yaw; }
      if (pitch !== undefined) { P.pitch = pitch; P.lookSmooth.pitch = pitch; }
    };

    P.update = function (dt, input) {
      // ---- взгляд
      const sens = G.settings.sens * 0.0021;
      P.yaw -= input.mx * sens;
      P.pitch -= input.my * sens * (G.settings.invertY ? -1 : 1);
      P.pitch = G.clamp(P.pitch, -1.45, 1.45);
      input.mx = 0; input.my = 0;
      const inert = P.lookInertia;
      const k = inert > 0 ? G.lerp(40, 5, inert) : 60;
      P.lookSmooth.yaw = G.damp(P.lookSmooth.yaw, P.yaw, k, dt);
      P.lookSmooth.pitch = G.damp(P.lookSmooth.pitch, P.pitch, k, dt);

      if (P.frozen) { P.vel.set(0, 0, 0); P.moved = 0; return; }

      // ---- желаемое движение
      let fx = 0, fz = 0;
      if (input.f) fz -= 1;
      if (input.b) fz += 1;
      if (input.l) fx -= 1;
      if (input.r) fx += 1;
      const len = Math.hypot(fx, fz);
      if (len > 0) { fx /= len; fz /= len; }
      const sy = Math.sin(P.yaw), cy = Math.cos(P.yaw);
      const wx = fx * cy + fz * sy;
      const wz = -fx * sy + fz * cy;
      let sprint = input.sprint && P.sprintAllowed && P.stamina > 0.05 && fz < 0;
      if (sprint && len > 0) P.stamina = Math.max(0, P.stamina - dt * 0.16);
      else P.stamina = Math.min(1, P.stamina + dt * 0.12);
      const speed = (sprint ? 4.6 : 2.55) * P.speedMul * (G.DEBUG && input.turbo ? 6 : 1);
      const acc = P.onGround ? 10 : 2;
      P.vel.x = G.damp(P.vel.x, wx * speed, acc, dt);
      P.vel.z = G.damp(P.vel.z, wz * speed, acc, dt);

      if (P.noclip) {
        const up = (input.up ? 1 : 0) - (input.down ? 1 : 0);
        P.pos.x += P.vel.x * dt * 3; P.pos.z += P.vel.z * dt * 3; P.pos.y += up * 8 * dt;
        P.eyeY = P.pos.y + EYE;
        return;
      }

      const ox = P.pos.x, oz = P.pos.z;
      P.pos.x += P.vel.x * dt;
      P.pos.z += P.vel.z * dt;
      collide(P);
      if (P.bounds) P.bounds(P);

      // ---- вертикаль
      const gY = groundAt(P.pos.x, P.pos.z, P.pos.y + STEP, RADIUS * 0.7);
      if (gY.y > -1e8 && P.pos.y <= gY.y + 0.001) {
        P.pos.y = gY.y; P.vel.y = 0; P.onGround = true; P.surf = gY.surf || P.surf;
      } else if (P.onGround && gY.y > -1e8 && P.pos.y - gY.y < 0.5 && P.vel.y <= 0) {
        P.pos.y = gY.y; P.vel.y = 0; P.surf = gY.surf || P.surf;
      } else {
        P.vel.y -= 22 * dt;
        P.pos.y += P.vel.y * dt;
        if (gY.y > -1e8 && P.pos.y < gY.y) { P.pos.y = gY.y; P.vel.y = 0; P.onGround = true; }
        else P.onGround = false;
        if (P.pos.y < -50 && !G.inFinale) { P.teleport(ox, 0.05, oz); }
      }
      P.eyeY = G.damp(P.eyeY, P.pos.y + EYE, 16, dt);
      if (Math.abs(P.eyeY - (P.pos.y + EYE)) > 1.2) P.eyeY = P.pos.y + EYE;

      // ---- шаги и покачивание
      const hs = Math.hypot(P.pos.x - ox, P.pos.z - oz) / Math.max(dt, 1e-4);
      P.moved = hs;
      if (P.onGround && hs > 0.3) {
        P.bob += dt * hs * 2.35;
        P.bobAmt = G.damp(P.bobAmt, Math.min(1, hs / 3), 6, dt);
        P.stepDist += hs * dt;
        const stride = sprint ? 0.95 : 0.72;
        if (P.stepDist > stride) {
          P.stepDist = 0;
          if (G.onFootstep) G.onFootstep(P.surf, sprint);
        }
      } else {
        P.bobAmt = G.damp(P.bobAmt, 0, 5, dt);
      }
    };
    return P;
  };

  function collide(P) {
    for (let it = 0; it < 3; it++) {
      G.col.query(P.pos.x - RADIUS - 0.1, P.pos.z - RADIUS - 0.1, P.pos.x + RADIUS + 0.1, P.pos.z + RADIUS + 0.1, tmp);
      let pushed = false;
      for (const b of tmp) {
        if (b.y1 <= P.pos.y + STEP || b.y0 >= P.pos.y + HEIGHT) continue;
        const cx = G.clamp(P.pos.x, b.x0, b.x1), cz = G.clamp(P.pos.z, b.z0, b.z1);
        let dx = P.pos.x - cx, dz = P.pos.z - cz;
        const d2 = dx * dx + dz * dz;
        if (d2 >= RADIUS * RADIUS) continue;
        if (d2 > 1e-8) {
          const d = Math.sqrt(d2);
          const push = RADIUS - d;
          P.pos.x += (dx / d) * push;
          P.pos.z += (dz / d) * push;
        } else {
          // центр внутри — выталкиваем по минимальной оси
          const l = P.pos.x - b.x0, r = b.x1 - P.pos.x, f = P.pos.z - b.z0, k = b.z1 - P.pos.z;
          const m = Math.min(l, r, f, k);
          if (m === l) P.pos.x = b.x0 - RADIUS;
          else if (m === r) P.pos.x = b.x1 + RADIUS;
          else if (m === f) P.pos.z = b.z0 - RADIUS;
          else P.pos.z = b.z1 + RADIUS;
        }
        pushed = true;
      }
      if (!pushed) break;
    }
  }

  const gres = { y: -1e9, surf: null };
  function groundAt(x, z, maxY, r) {
    G.col.query(x - r, z - r, x + r, z + r, tmp);
    gres.y = -1e9; gres.surf = null;
    for (const b of tmp) {
      if (b.y1 > maxY) continue;
      if (x + r < b.x0 || x - r > b.x1 || z + r < b.z0 || z - r > b.z1) continue;
      if (b.y1 > gres.y) { gres.y = b.y1; gres.surf = b.surf; }
    }
    return gres;
  }
  G.groundAt = groundAt;
})();
