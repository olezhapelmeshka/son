'use strict';
// Процедурные текстуры на canvas. Всё рисуется при загрузке — никаких внешних картинок.
(function () {
  const G = window.G;
  const GEN = {};
  const cache = {};

  function cv(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }
  function finish(c, o) {
    o = o || {};
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = o.clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
    t.magFilter = o.smooth ? THREE.LinearFilter : THREE.NearestFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 4;
    t.needsUpdate = true;
    return t;
  }
  // анизотропный периодический шум
  function pn(x, y, px, py, s) {
    const x0 = Math.floor(x), y0 = Math.floor(y);
    const fx = x - x0, fy = y - y0;
    const xi0 = ((x0 % px) + px) % px, yi0 = ((y0 % py) + py) % py;
    const xi1 = (xi0 + 1) % px, yi1 = (yi0 + 1) % py;
    const h = G.hashi;
    const a = h(xi0, yi0, s), b = h(xi1, yi0, s), c = h(xi0, yi1, s), d = h(xi1, yi1, s);
    const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
  }
  const fbm = G.pfbm;
  const out = [0, 0, 0, 255];
  function pixels(c, fn) {
    const ctx = c.getContext('2d');
    const W = c.width, H = c.height;
    const img = ctx.createImageData(W, H);
    const d = img.data;
    let i = 0;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        out[3] = 255;
        fn(x, y, out);
        d[i++] = out[0];
        d[i++] = out[1];
        d[i++] = out[2];
        d[i++] = out[3];
      }
    }
    ctx.putImageData(img, 0, 0);
    return ctx;
  }
  function mix3(o, a, b, t) {
    o[0] = a[0] + (b[0] - a[0]) * t;
    o[1] = a[1] + (b[1] - a[1]) * t;
    o[2] = a[2] + (b[2] - a[2]) * t;
  }
  function rgba(c, a) {
    return 'rgba(' + (c[0] | 0) + ',' + (c[1] | 0) + ',' + (c[2] | 0) + ',' + (a === undefined ? 1 : a) + ')';
  }
  // рисует с учётом бесшовности (9 копий)
  function wrap(ctx, W, H, fn) {
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      ctx.save();
      ctx.translate(dx * W, dy * H);
      fn();
      ctx.restore();
    }
  }
  function crack(ctx, W, H, R, x, y, len, col, width) {
    const pts = [[x, y]];
    let a = R() * Math.PI * 2;
    for (let i = 0; i < len; i++) {
      a += (R() - 0.5) * 1.1;
      x += Math.cos(a) * (3 + R() * 5);
      y += Math.sin(a) * (3 + R() * 5);
      pts.push([x, y]);
    }
    wrap(ctx, W, H, () => {
      ctx.strokeStyle = col;
      ctx.lineWidth = width || 1;
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (const p of pts) ctx.lineTo(p[0], p[1]);
      ctx.stroke();
    });
    return pts;
  }
  function blob(ctx, W, H, R, x, y, r, col, irregular) {
    const n = 9 + ((R() * 6) | 0);
    const pts = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const rr = r * (1 - (irregular || 0.45) * R());
      pts.push([x + Math.cos(a) * rr, y + Math.sin(a) * rr * (0.6 + R() * 0.6)]);
    }
    wrap(ctx, W, H, () => {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (const p of pts) ctx.lineTo(p[0], p[1]);
      ctx.closePath();
      ctx.fill();
    });
  }
  function stain(ctx, W, H, x, y, r, col, a) {
    wrap(ctx, W, H, () => {
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, rgba(col, a));
      g.addColorStop(1, rgba(col, 0));
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    });
  }

  // ---------------------------------------------------------------- стены
  GEN.wallGreen = () => {
    const S = 256, c = cv(S, S), R = G.rng(11);
    const base = [88, 112, 86];
    const ctx = pixels(c, (x, y, o) => {
      const u = x / S, v = y / S;
      const n1 = fbm(u, v, 4, 4, 1) - 0.5;
      const n2 = fbm(u, v, 32, 2, 2) - 0.5;
      const st = pn(u * 64, v * 3, 64, 3, 5) - 0.5;
      const k = 1 + n1 * 0.22 + n2 * 0.08 + st * 0.05;
      o[0] = base[0] * k; o[1] = base[1] * k; o[2] = base[2] * k;
    });
    for (let i = 0; i < 14; i++) stain(ctx, S, S, R() * S, R() * S, 10 + R() * 40, [60, 62, 40], 0.12 + R() * 0.12);
    for (let i = 0; i < 9; i++) {
      const x = R() * S, y = R() * S, r = 3 + R() * 11;
      blob(ctx, S, S, R, x + 1, y + 1, r + 1.5, rgba([52, 64, 48], 0.9));
      blob(ctx, S, S, R, x, y, r, rgba([186, 180, 160]));
    }
    for (let i = 0; i < 26; i++) {
      const x = R() * S, y = R() * S;
      wrap(ctx, S, S, () => { ctx.fillStyle = rgba(R() < 0.5 ? [40, 48, 38] : [140, 150, 128], 0.18); ctx.fillRect(x, y, 6 + R() * 22, 1); });
    }
    for (let i = 0; i < 3; i++) crack(ctx, S, S, R, R() * S, R() * S, 14, rgba([34, 42, 32], 0.7));
    return finish(c);
  };
  GEN.wallBlue = () => { // коридорная краска — серо-зелёная
    const S = 256, c = cv(S, S), R = G.rng(12);
    const base = [96, 116, 104];
    const ctx = pixels(c, (x, y, o) => {
      const u = x / S, v = y / S;
      const k = 1 + (fbm(u, v, 4, 4, 7) - 0.5) * 0.22 + (fbm(u, v, 32, 2, 8) - 0.5) * 0.08 + (pn(u * 64, v * 3, 64, 3, 9) - 0.5) * 0.05;
      o[0] = base[0] * k; o[1] = base[1] * k; o[2] = base[2] * k;
    });
    for (let i = 0; i < 12; i++) stain(ctx, S, S, R() * S, R() * S, 10 + R() * 40, [54, 58, 40], 0.12 + R() * 0.1);
    for (let i = 0; i < 7; i++) {
      const x = R() * S, y = R() * S, r = 3 + R() * 9;
      blob(ctx, S, S, R, x, y, r, rgba([180, 176, 158]));
    }
    for (let i = 0; i < 2; i++) crack(ctx, S, S, R, R() * S, R() * S, 16, rgba([34, 42, 36], 0.6));
    return finish(c);
  };
  GEN.whitewash = () => {
    const S = 256, c = cv(S, S), R = G.rng(13);
    const ctx = pixels(c, (x, y, o) => {
      const u = x / S, v = y / S;
      const k = 1 + (fbm(u, v, 4, 5, 3) - 0.5) * 0.14 + (fbm(u, v, 64, 1, 4) - 0.5) * 0.05;
      o[0] = 204 * k; o[1] = 199 * k; o[2] = 180 * k;
    });
    for (let i = 0; i < 9; i++) stain(ctx, S, S, R() * S, R() * S, 14 + R() * 46, [150, 120, 70], 0.1 + R() * 0.12);
    for (let i = 0; i < 4; i++) crack(ctx, S, S, R, R() * S, R() * S, 18, rgba([90, 84, 70], 0.55));
    return finish(c);
  };
  GEN.ceiling = () => {
    const S = 256, c = cv(S, S), R = G.rng(14);
    const ctx = pixels(c, (x, y, o) => {
      const u = x / S, v = y / S;
      const k = 1 + (fbm(u, v, 4, 5, 5) - 0.5) * 0.16;
      o[0] = 196 * k; o[1] = 193 * k; o[2] = 178 * k;
    });
    for (let i = 0; i < 3; i++) {
      const x = R() * S, y = R() * S, r = 20 + R() * 40;
      wrap(ctx, S, S, () => {
        for (let j = 0; j < 3; j++) {
          ctx.strokeStyle = rgba([130, 100, 60], 0.25 - j * 0.06);
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.ellipse(x, y, r - j * 6, (r - j * 6) * 0.7, R(), 0, Math.PI * 2);
          ctx.stroke();
        }
      });
      stain(ctx, S, S, x, y, r, [140, 110, 70], 0.18);
    }
    for (let i = 0; i < 6; i++) crack(ctx, S, S, R, R() * S, R() * S, 22, rgba([80, 76, 66], 0.55));
    for (let i = 0; i < 5; i++) blob(ctx, S, S, R, R() * S, R() * S, 3 + R() * 6, rgba([150, 146, 130]));
    return finish(c);
  };
  GEN.tilesWhite = () => { // кафель у раковины
    const S = 128, c = cv(S, S), R = G.rng(15);
    pixels(c, (x, y, o) => {
      const gx = x % 32, gy = y % 32;
      const grout = gx < 2 || gy < 2;
      const k = 1 + (G.hashi((x / 32) | 0, (y / 32) | 0, 3) - 0.5) * 0.06 + (fbm(x / S, y / S, 16, 2, 4) - 0.5) * 0.05;
      if (grout) { o[0] = 120; o[1] = 118; o[2] = 108; } else { o[0] = 206 * k; o[1] = 208 * k; o[2] = 198 * k; }
    });
    return finish(c);
  };

  // ---------------------------------------------------------------- полы
  GEN.floorBoards = () => {
    const S = 256, c = cv(S, S), R = G.rng(21);
    const bw = 16;
    const boardK = [], joint = [];
    for (let i = 0; i < S / bw; i++) { boardK.push(0.85 + R() * 0.3); joint.push(R() * S); }
    const ctx = pixels(c, (x, y, o) => {
      const b = (y / bw) | 0, by = y % bw;
      const u = x / S, v = y / S;
      const grain = pn(u * 6, v * 128, 6, 128, b + 1) - 0.5;
      const wear = fbm(u, v, 4, 4, 33);
      let k = boardK[b] * (1 + grain * 0.12);
      let col = [66, 38, 24];
      if (wear > 0.6) { const t = G.clamp((wear - 0.6) * 4, 0, 1); col = [66 + 44 * t, 38 + 32 * t, 24 + 22 * t]; }
      if (by === 0 || by === bw - 1) k *= 0.55;
      const jx = Math.abs(x - joint[b]);
      if (jx < 1 || jx > S - 1) k *= 0.5;
      o[0] = col[0] * k; o[1] = col[1] * k; o[2] = col[2] * k;
    });
    for (let i = 0; i < 40; i++) {
      const x = R() * S, y = R() * S;
      wrap(ctx, S, S, () => { ctx.fillStyle = rgba([120, 86, 58], 0.25); ctx.fillRect(x, y, 4 + R() * 30, 1); });
    }
    return finish(c);
  };
  GEN.lino = () => {
    const S = 256, c = cv(S, S), R = G.rng(22);
    const ctx = pixels(c, (x, y, o) => {
      const u = x / S, v = y / S;
      const m = fbm(u, v, 8, 4, 41);
      const marb = Math.abs(Math.sin((u * 6 + m * 5) * Math.PI));
      const k = 0.9 + m * 0.2 + marb * 0.05;
      o[0] = 104 * k; o[1] = 60 * k; o[2] = 44 * k;
      if (y < 2) { o[0] *= 0.5; o[1] *= 0.5; o[2] *= 0.5; }
    });
    for (let i = 0; i < 30; i++) {
      const x = R() * S, y = R() * S;
      wrap(ctx, S, S, () => { ctx.fillStyle = rgba([40, 26, 20], 0.25); ctx.fillRect(x, y, 3 + R() * 18, 1 + R()); });
    }
    for (let i = 0; i < 8; i++) stain(ctx, S, S, R() * S, R() * S, 10 + R() * 30, [150, 110, 80], 0.08);
    return finish(c);
  };
  GEN.terrazzo = () => {
    const S = 256, c = cv(S, S), R = G.rng(23);
    const ctx = pixels(c, (x, y, o) => {
      const k = 1 + (fbm(x / S, y / S, 8, 3, 51) - 0.5) * 0.12;
      o[0] = 132 * k; o[1] = 128 * k; o[2] = 120 * k;
    });
    const cols = [[214, 210, 200], [62, 60, 58], [146, 86, 64], [104, 112, 98], [180, 170, 150]];
    for (let i = 0; i < 1400; i++) {
      const x = R() * S, y = R() * S, s = 1 + R() * 2.5;
      ctx.fillStyle = rgba(cols[(R() * cols.length) | 0], 0.85);
      ctx.fillRect(x, y, s, s * (0.6 + R() * 0.8));
    }
    for (let i = 0; i < 6; i++) stain(ctx, S, S, R() * S, R() * S, 20 + R() * 30, [70, 64, 54], 0.12);
    return finish(c);
  };
  GEN.concrete = () => {
    const S = 256, c = cv(S, S), R = G.rng(24);
    const ctx = pixels(c, (x, y, o) => {
      const u = x / S, v = y / S;
      const k = 1 + (fbm(u, v, 4, 5, 61) - 0.5) * 0.3 + (fbm(u, v, 64, 1, 62) - 0.5) * 0.08;
      o[0] = 124 * k; o[1] = 122 * k; o[2] = 116 * k;
      if (y % 64 === 0) { o[0] *= 0.85; o[1] *= 0.85; o[2] *= 0.85; }
    });
    for (let i = 0; i < 260; i++) {
      ctx.fillStyle = rgba([60, 58, 54], 0.5);
      ctx.fillRect(R() * S, R() * S, 1 + R() * 1.5, 1 + R() * 1.5);
    }
    for (let i = 0; i < 10; i++) stain(ctx, S, S, R() * S, R() * S, 12 + R() * 40, [70, 66, 56], 0.15);
    for (let i = 0; i < 3; i++) crack(ctx, S, S, R, R() * S, R() * S, 16, rgba([50, 48, 44], 0.6));
    return finish(c);
  };
  GEN.concreteDark = () => {
    const S = 256, c = cv(S, S), R = G.rng(25);
    const ctx = pixels(c, (x, y, o) => {
      const u = x / S, v = y / S;
      const k = 1 + (fbm(u, v, 4, 5, 71) - 0.5) * 0.35;
      const streak = pn(u * 40, v * 2, 40, 2, 72);
      o[0] = 88 * k * (0.9 + streak * 0.15); o[1] = 88 * k * (0.9 + streak * 0.15); o[2] = 84 * k * (0.9 + streak * 0.15);
    });
    for (let i = 0; i < 12; i++) stain(ctx, S, S, R() * S, R() * S, 16 + R() * 40, [40, 38, 34], 0.2);
    return finish(c);
  };

  // ---------------------------------------------------------------- фасады
  GEN.facade = () => { // 256px = 3 м панель
    const S = 256, c = cv(S, S), R = G.rng(31);
    const ctx = pixels(c, (x, y, o) => {
      const u = x / S, v = y / S;
      const k = 1 + (fbm(u, v, 4, 5, 81) - 0.5) * 0.16 + (fbm(u, v, 64, 1, 82) - 0.5) * 0.06;
      o[0] = 182 * k; o[1] = 178 * k; o[2] = 164 * k;
    });
    // дождевые потёки
    for (let i = 0; i < 26; i++) {
      const x = R() * S, len = 30 + R() * 160, w = 2 + R() * 7;
      wrap(ctx, S, S, () => {
        const g = ctx.createLinearGradient(0, 0, 0, len);
        g.addColorStop(0, rgba([86, 82, 70], 0.32));
        g.addColorStop(1, rgba([86, 82, 70], 0));
        ctx.fillStyle = g;
        ctx.fillRect(x, 0, w, len);
      });
    }
    for (let i = 0; i < 8; i++) stain(ctx, S, S, R() * S, R() * S, 20 + R() * 40, [100, 96, 80], 0.14);
    // швы панелей
    ctx.fillStyle = rgba([84, 80, 72]);
    ctx.fillRect(0, 0, S, 3);
    ctx.fillRect(0, 0, 3, S);
    ctx.fillStyle = rgba([140, 136, 124], 0.6);
    ctx.fillRect(0, 3, S, 1);
    for (let i = 0; i < 5; i++) crack(ctx, S, S, R, R() * S, R() * S, 10, rgba([90, 86, 76], 0.5));
    return finish(c);
  };
  GEN.plinth = () => {
    const S = 128, c = cv(S, S), R = G.rng(32);
    const ctx = pixels(c, (x, y, o) => {
      const u = x / S, v = y / S;
      const k = 1 + (fbm(u, v, 4, 4, 91) - 0.5) * 0.3;
      const moss = fbm(u, v, 8, 3, 92);
      o[0] = 96 * k; o[1] = 94 * k; o[2] = 86 * k;
      if (moss > 0.62) { o[0] *= 0.75; o[1] *= 0.9; o[2] *= 0.65; }
    });
    for (let i = 0; i < 80; i++) { ctx.fillStyle = rgba([50, 48, 44], 0.6); ctx.fillRect(R() * S, R() * S, 1, 1); }
    return finish(c);
  };
  GEN.brickSilicate = () => {
    const S = 256, c = cv(S, S);
    pixels(c, (x, y, o) => {
      const row = (y / 16) | 0;
      const off = row % 2 ? 16 : 0;
      const bx = ((x + off) % 64), by = y % 16;
      const id = G.hashi(((x + off) / 64) | 0, row, 5);
      const k = 0.9 + id * 0.15 + (fbm(x / S, y / S, 32, 2, 6) - 0.5) * 0.1;
      if (bx < 2 || by < 2) { o[0] = 110; o[1] = 108; o[2] = 100; } else { o[0] = 196 * k; o[1] = 192 * k; o[2] = 178 * k; }
    });
    return finish(c);
  };
  GEN.roof = () => {
    const S = 128, c = cv(S, S), R = G.rng(33);
    const ctx = pixels(c, (x, y, o) => {
      const k = 1 + (fbm(x / S, y / S, 4, 4, 101) - 0.5) * 0.3;
      o[0] = 52 * k; o[1] = 50 * k; o[2] = 48 * k;
    });
    for (let i = 0; i < 6; i++) { ctx.fillStyle = rgba([36, 35, 34], 0.6); ctx.fillRect(R() * S, R() * S, 10 + R() * 30, 8 + R() * 20); }
    return finish(c);
  };

  // ---------------------------------------------------------------- забор ПО-2
  GEN.fence = () => {
    const S = 256, c = cv(S, S), R = G.rng(41);
    const paint = [46, 74, 52], bare = [128, 126, 116];
    const ctx = pixels(c, (x, y, o) => {
      const u = x / S, v = y / S;
      const cell = 32;
      const a = (x + y) / cell, b = (x - y + S * 4) / cell;
      const fa = a - Math.floor(a), fb = b - Math.floor(b);
      const edge = Math.min(fa, 1 - fa, fb, 1 - fb);
      let shade;
      if (edge < 0.05) shade = 0.55;
      else {
        const qa = fa < 0.5, qb = fb < 0.5;
        shade = qa && qb ? 1.18 : !qa && !qb ? 0.78 : qa ? 1.0 : 0.9;
      }
      const peel = fbm(u, v, 4, 5, 111);
      const dirt = fbm(u, v, 8, 3, 112);
      const k = (1 + (dirt - 0.5) * 0.3) * shade;
      if (peel > 0.66) mix3(o, paint, bare, G.clamp((peel - 0.66) * 12, 0, 1));
      else { o[0] = paint[0]; o[1] = paint[1]; o[2] = paint[2]; }
      o[0] *= k; o[1] *= k; o[2] *= k;
    });
    for (let i = 0; i < 10; i++) {
      const x = R() * S, len = 30 + R() * 120;
      wrap(ctx, S, S, () => {
        const g = ctx.createLinearGradient(0, 0, 0, len);
        g.addColorStop(0, rgba([110, 64, 34], 0.35));
        g.addColorStop(1, rgba([110, 64, 34], 0));
        ctx.fillStyle = g;
        ctx.fillRect(x, 0, 2 + R() * 3, len);
      });
    }
    return finish(c);
  };

  // ---------------------------------------------------------------- земля
  GEN.asphalt = () => {
    const S = 256, c = cv(S, S), R = G.rng(51);
    const ctx = pixels(c, (x, y, o) => {
      const u = x / S, v = y / S;
      const k = 1 + (fbm(u, v, 4, 5, 121) - 0.5) * 0.28;
      const h = G.hashi(x, y, 122);
      let g = 64 * k;
      if (h > 0.93) g += 34;
      else if (h < 0.05) g -= 18;
      o[0] = g; o[1] = g; o[2] = g * 0.96;
    });
    for (let i = 0; i < 5; i++) { ctx.fillStyle = rgba([46, 46, 45], 0.55); ctx.fillRect(R() * S, R() * S, 20 + R() * 60, 14 + R() * 40); }
    for (let i = 0; i < 9; i++) {
      const pts = crack(ctx, S, S, R, R() * S, R() * S, 22, rgba([28, 28, 27], 0.85), 1.5);
      if (R() < 0.5) {
        const p = pts[(pts.length / 2) | 0];
        crack(ctx, S, S, R, p[0], p[1], 10, rgba([28, 28, 27], 0.8), 1);
      }
    }
    return finish(c);
  };
  GEN.grass = () => {
    const S = 256, c = cv(S, S), R = G.rng(52);
    const ctx = pixels(c, (x, y, o) => {
      const u = x / S, v = y / S;
      const g = fbm(u, v, 4, 4, 131);
      const k = 1 + (fbm(u, v, 32, 2, 132) - 0.5) * 0.25;
      mix3(o, [118, 104, 66], [78, 100, 48], G.smoothstep(0.45, 0.7, g));
      o[0] *= k; o[1] *= k; o[2] *= k;
    });
    const pal = [[150, 134, 84], [104, 86, 56], [92, 120, 52], [62, 70, 40], [170, 156, 104]];
    for (let i = 0; i < 2200; i++) {
      const x = R() * S, y = R() * S, l = 2 + R() * 5, a = -Math.PI / 2 + (R() - 0.5) * 1.2;
      ctx.strokeStyle = rgba(pal[(R() * pal.length) | 0], 0.75);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
      ctx.stroke();
    }
    return finish(c);
  };
  GEN.dirt = () => {
    const S = 256, c = cv(S, S), R = G.rng(53);
    const ctx = pixels(c, (x, y, o) => {
      const u = x / S, v = y / S;
      const k = 1 + (fbm(u, v, 8, 4, 141) - 0.5) * 0.35;
      o[0] = 90 * k; o[1] = 74 * k; o[2] = 54 * k;
    });
    for (let i = 0; i < 500; i++) {
      const g = 90 + R() * 70;
      ctx.fillStyle = rgba([g, g * 0.96, g * 0.9], 0.8);
      const s = 1 + R() * 2.5;
      ctx.fillRect(R() * S, R() * S, s, s);
    }
    const pal = [[110, 76, 40], [130, 92, 46], [84, 60, 36]];
    for (let i = 0; i < 160; i++) {
      ctx.fillStyle = rgba(pal[(R() * 3) | 0], 0.7);
      ctx.beginPath();
      ctx.ellipse(R() * S, R() * S, 2 + R() * 3, 1 + R() * 1.5, R() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
    return finish(c);
  };
  GEN.grassTuft = () => {
    const S = 128, c = cv(S, S), R = G.rng(54);
    const ctx = c.getContext('2d');
    for (let i = 0; i < 46; i++) {
      const x0 = 16 + R() * 96, h = 50 + R() * 74, bend = (R() - 0.5) * 40;
      const dry = R();
      const top = dry < 0.55 ? [176, 160, 104] : [116, 146, 66];
      const bot = dry < 0.55 ? [96, 84, 52] : [52, 72, 34];
      const g = ctx.createLinearGradient(0, S, 0, S - h);
      g.addColorStop(0, rgba(bot));
      g.addColorStop(1, rgba(top));
      ctx.strokeStyle = g;
      ctx.lineWidth = 1.5 + R() * 1.6;
      ctx.beginPath();
      ctx.moveTo(x0, S);
      ctx.quadraticCurveTo(x0 + bend * 0.3, S - h * 0.6, x0 + bend, S - h);
      ctx.stroke();
    }
    return finish(c, { clamp: true });
  };
  GEN.soil = () => {
    const S = 128, c = cv(S, S), R = G.rng(55);
    const ctx = pixels(c, (x, y, o) => {
      const k = 1 + (fbm(x / S, y / S, 8, 3, 151) - 0.5) * 0.4;
      o[0] = 52 * k; o[1] = 38 * k; o[2] = 28 * k;
    });
    for (let i = 0; i < 300; i++) { const g = R() < 0.5 ? [86, 66, 46] : [26, 20, 16]; ctx.fillStyle = rgba(g, 0.9); ctx.fillRect(R() * S, R() * S, 1 + R() * 2, 1 + R() * 2); }
    return finish(c);
  };

  // ---------------------------------------------------------------- деревья
  GEN.birchBark = () => {
    const W = 64, H = 256, c = cv(W, H), R = G.rng(61);
    const ctx = pixels(c, (x, y, o) => {
      const k = 1 + (fbm(x / W, y / H, 4, 3, 161) - 0.5) * 0.12;
      o[0] = 224 * k; o[1] = 222 * k; o[2] = 210 * k;
    });
    for (let i = 0; i < 70; i++) {
      const x = R() * W, y = R() * H, w = 5 + R() * 18, h = 1.5 + R() * 3;
      wrap(ctx, W, H, () => { ctx.fillStyle = rgba([34, 32, 30], 0.92); ctx.fillRect(x, y, w, h); });
    }
    for (let i = 0; i < 6; i++) blob(ctx, W, H, R, R() * W, R() * H, 4 + R() * 8, rgba([40, 38, 34], 0.85));
    return finish(c);
  };
  GEN.pineBark = () => {
    const W = 64, H = 256, c = cv(W, H);
    pixels(c, (x, y, o) => {
      const u = x / W, v = y / H;
      const plates = pn(u * 8, v * 16, 8, 16, 171);
      const fis = pn(u * 16, v * 4, 16, 4, 172);
      let k = 0.8 + plates * 0.4;
      if (fis < 0.25) k *= 0.55;
      o[0] = 118 * k; o[1] = 84 * k; o[2] = 62 * k;
    });
    return finish(c);
  };
  GEN.leaves = () => {
    const S = 256, c = cv(S, S), R = G.rng(62);
    const ctx = c.getContext('2d');
    for (let i = 0; i < 20; i++) {
      const cx = 20 + R() * 216, cy = 20 + R() * 216;
      ctx.strokeStyle = rgba([60, 50, 40], 0.9);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + (R() - 0.5) * 40, cy + 10 + R() * 20);
      ctx.stroke();
      const n = 10 + R() * 18;
      for (let j = 0; j < n; j++) {
        const x = cx + (R() - 0.5) * 46, y = cy + (R() - 0.5) * 40;
        const g = 0.8 + R() * 0.4;
        ctx.fillStyle = rgba([118 * g, 150 * g, 66 * g], 0.95);
        ctx.beginPath();
        ctx.ellipse(x, y, 2.4 + R() * 1.6, 3.6 + R() * 2, R() * 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    return finish(c, { clamp: true });
  };
  GEN.needles = () => {
    const S = 256, c = cv(S, S), R = G.rng(63);
    const ctx = c.getContext('2d');
    for (let i = 0; i < 60; i++) {
      const cx = 24 + R() * 208, cy = 24 + R() * 208, r = 10 + R() * 18;
      const g = 0.75 + R() * 0.45;
      ctx.strokeStyle = rgba([44 * g, 66 * g, 40 * g], 0.95);
      ctx.lineWidth = 1.2;
      for (let j = 0; j < 30; j++) {
        const a = R() * Math.PI * 2, l = r * (0.5 + R() * 0.5);
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(a) * l, cy + Math.sin(a) * l * 0.8);
        ctx.stroke();
      }
    }
    return finish(c, { clamp: true });
  };

  // ---------------------------------------------------------------- материалы
  GEN.metal = () => {
    const S = 128, c = cv(S, S), R = G.rng(71);
    const ctx = pixels(c, (x, y, o) => {
      const k = 1 + (fbm(x / S, y / S, 4, 4, 181) - 0.5) * 0.16;
      o[0] = 206 * k; o[1] = 206 * k; o[2] = 202 * k;
    });
    for (let i = 0; i < 16; i++) blob(ctx, S, S, R, R() * S, R() * S, 2 + R() * 6, rgba([150, 92, 52], 0.85));
    for (let i = 0; i < 30; i++) {
      const x = R() * S, y = R() * S;
      wrap(ctx, S, S, () => { ctx.fillStyle = rgba([120, 116, 110], 0.4); ctx.fillRect(x, y, 4 + R() * 14, 1); });
    }
    for (let i = 0; i < 6; i++) {
      const x = R() * S, len = 20 + R() * 60;
      wrap(ctx, S, S, () => {
        const g = ctx.createLinearGradient(0, 0, 0, len);
        g.addColorStop(0, rgba([130, 80, 44], 0.4));
        g.addColorStop(1, rgba([130, 80, 44], 0));
        ctx.fillStyle = g;
        ctx.fillRect(x, R() * S, 2 + R() * 3, len);
      });
    }
    return finish(c);
  };
  GEN.rust = () => {
    const S = 128, c = cv(S, S), R = G.rng(72);
    const ctx = pixels(c, (x, y, o) => {
      const u = x / S, v = y / S;
      const n = fbm(u, v, 8, 4, 191);
      const k = 0.75 + n * 0.5;
      o[0] = 122 * k; o[1] = 66 * k; o[2] = 36 * k;
    });
    for (let i = 0; i < 200; i++) { ctx.fillStyle = rgba(R() < 0.5 ? [160, 96, 50] : [60, 34, 22], 0.8); ctx.fillRect(R() * S, R() * S, 1 + R() * 2, 1 + R() * 2); }
    return finish(c);
  };
  GEN.veneer = () => {
    const S = 256, c = cv(S, S);
    pixels(c, (x, y, o) => {
      const u = x / S, v = y / S;
      const w = fbm(u, v, 4, 3, 201);
      const g = Math.sin((v * 40 + w * 6 + pn(u * 2, v * 8, 2, 8, 202) * 2) * Math.PI);
      const k = 0.88 + g * 0.1 + (pn(u * 128, v * 64, 128, 64, 203) - 0.5) * 0.08;
      o[0] = 112 * k; o[1] = 60 * k; o[2] = 34 * k;
    });
    return finish(c);
  };
  GEN.planks = () => {
    const S = 128, c = cv(S, S);
    pixels(c, (x, y, o) => {
      const b = (y / 16) | 0, by = y % 16;
      const k = (0.85 + G.hashi(b, 1, 211) * 0.3) * (1 + (pn((x / S) * 4, (y / S) * 64, 4, 64, 212) - 0.5) * 0.25) * (by < 1 ? 0.5 : 1);
      o[0] = 122 * k; o[1] = 110 * k; o[2] = 94 * k;
    });
    return finish(c);
  };
  GEN.sheet = () => {
    const S = 128, c = cv(S, S);
    pixels(c, (x, y, o) => {
      const u = x / S, v = y / S;
      const f = Math.sin((u * 3 + fbm(u, v, 4, 3, 221) * 2.5) * Math.PI * 2) * 0.5 + 0.5;
      const k = 0.86 + f * 0.12 + (fbm(u, v, 32, 2, 222) - 0.5) * 0.04;
      o[0] = 214 * k; o[1] = 212 * k; o[2] = 202 * k;
    });
    return finish(c);
  };
  GEN.blanket = () => {
    const S = 128, c = cv(S, S);
    pixels(c, (x, y, o) => {
      const u = x / S, v = y / S;
      const k = 1 + (fbm(u, v, 16, 3, 231) - 0.5) * 0.2 + (G.hashi(x, y, 232) - 0.5) * 0.06;
      const stripe = (x % 128) > 14 && (x % 128) < 22 || (x % 128) > 26 && (x % 128) < 29;
      const col = stripe ? [70, 58, 50] : [118, 104, 88];
      o[0] = col[0] * k; o[1] = col[1] * k; o[2] = col[2] * k;
    });
    return finish(c);
  };
  GEN.mattress = () => {
    const S = 128, c = cv(S, S);
    pixels(c, (x, y, o) => {
      const s = y % 12;
      const col = s < 3 ? [92, 106, 130] : [196, 194, 184];
      const k = 1 + (fbm(x / S, y / S, 8, 2, 241) - 0.5) * 0.15;
      o[0] = col[0] * k; o[1] = col[1] * k; o[2] = col[2] * k;
    });
    return finish(c);
  };
  GEN.cloth = () => {
    const S = 128, c = cv(S, S), R = G.rng(73);
    const ctx = pixels(c, (x, y, o) => {
      const weave = ((x + y) % 2) * 0.06 + ((x % 4 < 2) !== (y % 4 < 2) ? 0.04 : 0);
      const k = 0.92 + weave + (fbm(x / S, y / S, 8, 3, 251) - 0.5) * 0.3;
      o[0] = 108 * k; o[1] = 96 * k; o[2] = 70 * k;
    });
    for (let i = 0; i < 6; i++) stain(ctx, S, S, R() * S, R() * S, 8 + R() * 20, [40, 34, 24], 0.35);
    return finish(c);
  };
  GEN.rubber = () => {
    const S = 64, c = cv(S, S);
    pixels(c, (x, y, o) => {
      const k = 1 + (fbm(x / S, y / S, 8, 3, 261) - 0.5) * 0.25;
      o[0] = 56 * k; o[1] = 58 * k; o[2] = 56 * k;
    });
    return finish(c);
  };
  GEN.bone = () => {
    const S = 64, c = cv(S, S), R = G.rng(74);
    const ctx = pixels(c, (x, y, o) => {
      const k = 1 + (fbm(x / S, y / S, 8, 3, 271) - 0.5) * 0.25;
      o[0] = 206 * k; o[1] = 196 * k; o[2] = 168 * k;
    });
    for (let i = 0; i < 4; i++) crack(ctx, S, S, R, R() * S, R() * S, 6, rgba([90, 80, 60], 0.6));
    for (let i = 0; i < 5; i++) stain(ctx, S, S, R() * S, R() * S, 6 + R() * 10, [90, 70, 40], 0.3);
    return finish(c);
  };
  GEN.corium = () => {
    const S = 128, c = cv(S, S);
    pixels(c, (x, y, o) => {
      const u = x / S, v = y / S;
      const n = fbm(u, v, 4, 5, 281);
      const r = Math.abs(Math.sin(n * 22));
      const k = 0.6 + r * 0.6;
      o[0] = 44 * k; o[1] = 32 * k; o[2] = 24 * k;
      if (r > 0.96) { o[0] = 110; o[1] = 86; o[2] = 50; }
    });
    return finish(c);
  };
  GEN.graphite = () => {
    const S = 64, c = cv(S, S);
    pixels(c, (x, y, o) => {
      const k = 1 + (fbm(x / S, y / S, 8, 3, 291) - 0.5) * 0.3;
      o[0] = 38 * k; o[1] = 39 * k; o[2] = 40 * k;
    });
    return finish(c);
  };
  GEN.uranium = () => {
    const S = 64, c = cv(S, S), R = G.rng(75);
    const ctx = pixels(c, (x, y, o) => {
      const n = fbm(x / S, y / S, 8, 3, 301);
      const k = 0.65 + n * 0.6;
      o[0] = 110 * k; o[1] = 255 * Math.min(1, k); o[2] = 80 * k;
    });
    for (let i = 0; i < 5; i++) crack(ctx, S, S, R, R() * S, R() * S, 8, rgba([30, 90, 20], 0.8), 1.5);
    return finish(c);
  };
  GEN.bronze = () => {
    const S = 128, c = cv(S, S), R = G.rng(76);
    const ctx = pixels(c, (x, y, o) => {
      const u = x / S, v = y / S;
      const p = pn(u * 24, v * 3, 24, 3, 311);
      const k = 1 + (fbm(u, v, 8, 4, 312) - 0.5) * 0.3;
      mix3(o, [78, 70, 54], [70, 106, 92], G.smoothstep(0.55, 0.8, p));
      o[0] *= k; o[1] *= k; o[2] *= k;
    });
    for (let i = 0; i < 6; i++) stain(ctx, S, S, R() * S, R() * S, 10 + R() * 20, [30, 30, 26], 0.4);
    return finish(c);
  };
  GEN.sarcophagus = () => { // 256px = 8 м
    const S = 256, c = cv(S, S), R = G.rng(81);
    const ctx = pixels(c, (x, y, o) => {
      const u = x / S, v = y / S;
      const k = 1 + (fbm(u, v, 4, 5, 321) - 0.5) * 0.3;
      o[0] = 82 * k; o[1] = 82 * k; o[2] = 80 * k;
    });
    let y = 0;
    while (y < S) {
      const h = 24 + ((R() * 3) | 0) * 16;
      let x = 0;
      while (x < S) {
        const w = 32 + ((R() * 4) | 0) * 16;
        const steel = R() < 0.3;
        ctx.fillStyle = steel ? rgba([62, 64, 66], 0.85) : rgba([96, 94, 90], R() * 0.25);
        ctx.fillRect(x, y, Math.min(w, S - x), Math.min(h, S - y));
        ctx.strokeStyle = rgba([36, 36, 34], 0.9);
        ctx.lineWidth = 2;
        ctx.strokeRect(x, y, Math.min(w, S - x), Math.min(h, S - y));
        if (steel) {
          ctx.fillStyle = rgba([40, 40, 40], 0.9);
          for (let rx = x + 4; rx < x + w - 2; rx += 8) { ctx.fillRect(rx, y + 3, 2, 2); ctx.fillRect(rx, y + h - 5, 2, 2); }
        }
        x += w;
      }
      y += h;
    }
    for (let i = 0; i < 22; i++) {
      const x = R() * S, len = 40 + R() * 140;
      wrap(ctx, S, S, () => {
        const g = ctx.createLinearGradient(0, 0, 0, len);
        g.addColorStop(0, rgba([116, 70, 38], 0.5));
        g.addColorStop(1, rgba([116, 70, 38], 0));
        ctx.fillStyle = g;
        ctx.fillRect(x, R() * S, 2 + R() * 5, len);
      });
    }
    return finish(c);
  };
  GEN.plantWall = () => { // 256 = 6 м
    const S = 256, c = cv(S, S), R = G.rng(82);
    const ctx = pixels(c, (x, y, o) => {
      const u = x / S, v = y / S;
      const rib = (x % 16) / 16;
      const sh = rib < 0.15 ? 0.82 : rib > 0.85 ? 1.08 : 1;
      const k = sh * (1 + (fbm(u, v, 4, 4, 331) - 0.5) * 0.18);
      o[0] = 176 * k; o[1] = 178 * k; o[2] = 172 * k;
      if (y % 128 < 2) { o[0] *= 0.6; o[1] *= 0.6; o[2] *= 0.6; }
    });
    for (let i = 0; i < 18; i++) {
      const x = R() * S, len = 40 + R() * 120;
      wrap(ctx, S, S, () => {
        const g = ctx.createLinearGradient(0, 0, 0, len);
        g.addColorStop(0, rgba([80, 76, 66], 0.3));
        g.addColorStop(1, rgba([80, 76, 66], 0));
        ctx.fillStyle = g;
        ctx.fillRect(x, R() * S, 3 + R() * 6, len);
      });
    }
    return finish(c);
  };
  GEN.glassDirty = () => {
    const S = 128, c = cv(S, S), R = G.rng(83);
    const ctx = c.getContext('2d');
    ctx.fillStyle = 'rgba(150,158,150,0.10)';
    ctx.fillRect(0, 0, S, S);
    for (let i = 0; i < 30; i++) {
      const x = R() * S, len = 20 + R() * 90;
      const g = ctx.createLinearGradient(0, 0, 0, len);
      g.addColorStop(0, 'rgba(120,118,100,0.26)');
      g.addColorStop(1, 'rgba(120,118,100,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x, R() * S * 0.7, 1 + R() * 3, len);
    }
    for (let i = 0; i < 40; i++) { ctx.fillStyle = 'rgba(110,104,90,' + (0.15 + R() * 0.25) + ')'; ctx.beginPath(); ctx.arc(R() * S, R() * S, 0.5 + R() * 2, 0, 7); ctx.fill(); }
    return finish(c, { smooth: true });
  };
  GEN.glow = () => {
    const S = 64, c = cv(S, S), ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.25, 'rgba(255,255,255,0.55)');
    g.addColorStop(0.6, 'rgba(255,255,255,0.12)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
    return finish(c, { clamp: true, smooth: true });
  };
  GEN.beam = () => { // вертикальный луч света
    const W = 64, H = 128, c = cv(W, H), ctx = c.getContext('2d');
    for (let x = 0; x < W; x++) {
      const t = Math.abs(x / (W - 1) - 0.5) * 2;
      const a = Math.pow(1 - t, 2.2);
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, 'rgba(255,255,255,' + a + ')');
      g.addColorStop(1, 'rgba(255,255,255,' + a * 0.15 + ')');
      ctx.fillStyle = g;
      ctx.fillRect(x, 0, 1, H);
    }
    return finish(c, { clamp: true, smooth: true });
  };
  GEN.radGrille = () => {
    const S = 64, c = cv(S, S);
    pixels(c, (x, y, o) => {
      const slot = y > 10 && y < 54 && x > 8 && x < 56 && (y % 6) < 3;
      const k = 1 + (fbm(x / S, y / S, 8, 2, 341) - 0.5) * 0.1;
      const col = slot ? [52, 44, 34] : [176, 156, 120];
      o[0] = col[0] * k; o[1] = col[1] * k; o[2] = col[2] * k;
    });
    return finish(c);
  };

  // решётчатый настил: металлические полосы, ячейки прозрачные
  GEN.grating = () => {
    const S = 64, c = cv(S, S);
    pixels(c, (x, y, o) => {
      const bar = (x % 16) < 3 || (y % 8) < 2;
      const k = 1 + (fbm(x / S, y / S, 8, 2, 77) - 0.5) * 0.35;
      if (bar) { o[0] = 96 * k; o[1] = 93 * k; o[2] = 86 * k; o[3] = 255; } else { o[0] = o[1] = o[2] = 0; o[3] = 0; }
    });
    return finish(c);
  };
  // жёлто-чёрная полоса ограждений
  GEN.hazard = () => {
    const S = 64, c = cv(S, S);
    pixels(c, (x, y, o) => {
      const yel = ((x + y) % 32) < 16;
      const k = 1 + (fbm(x / S, y / S, 8, 2, 91) - 0.5) * 0.4;
      const col = yel ? [176, 142, 40] : [28, 26, 22];
      o[0] = col[0] * k; o[1] = col[1] * k; o[2] = col[2] * k;
    });
    return finish(c);
  };

  // ---------------------------------------------------------------- таблички / надписи
  function textCanvas(w, h, draw) {
    const c = cv(w, h);
    const ctx = c.getContext('2d');
    draw(ctx, w, h);
    return c;
  }
  function plate(text, bg, fg, w, h, font) {
    return finish(textCanvas(w || 128, h || 48, (ctx, W, H) => {
      if (bg !== '#00000000') {
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, W, H);
        ctx.strokeStyle = 'rgba(0,0,0,0.35)';
        ctx.lineWidth = 3;
        ctx.strokeRect(1.5, 1.5, W - 3, H - 3);
      }
      ctx.fillStyle = fg;
      ctx.font = font || 'bold ' + Math.floor(H * 0.5) + 'px "PT Sans", Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, W / 2, H / 2 + 1);
    }), { clamp: true, smooth: true });
  }
  GEN.sign_exit = () => plate('ВЫХОД', '#1e8a44', '#f0fff2', 128, 48);
  // трафаретные надписи на стенах блока (прозрачный фон)
  GEN.stencil_2172 = () => plate('217/2', '#00000000', '#c9c2a2', 128, 64, 'bold 46px "PT Mono", "Courier New", monospace');
  GEN.stencil_bshu = () => plate('БЩУ-4 →', '#00000000', '#c9c2a2', 192, 48, 'bold 30px "PT Mono", "Courier New", monospace');
  GEN.stencil_pvk = () => plate('ПВК', '#00000000', '#bdb596', 128, 64, 'bold 44px "PT Mono", "Courier New", monospace');
  GEN.plate_312 = () => plate('312', '#3c4a63', '#e8e4d8', 96, 48);
  GEN.plate_313 = () => plate('313', '#3c4a63', '#e8e4d8', 96, 48);
  GEN.plate_311 = () => plate('311', '#3c4a63', '#e8e4d8', 96, 48);
  GEN.plate_proc = () => plate('ПРОЦЕДУРНАЯ', '#3c4a63', '#e8e4d8', 192, 40, 'bold 19px "PT Sans", Arial, sans-serif');
  GEN.plate_ord = () => plate('ОРДИНАТОРСКАЯ', '#3c4a63', '#e8e4d8', 192, 40, 'bold 17px "PT Sans", Arial, sans-serif');
  GEN.plate_wc = () => plate('САНУЗЕЛ', '#3c4a63', '#e8e4d8', 160, 40, 'bold 19px "PT Sans", Arial, sans-serif');
  GEN.plate_linen = () => plate('БЕЛЬЕВАЯ', '#3c4a63', '#e8e4d8', 160, 40, 'bold 19px "PT Sans", Arial, sans-serif');
  GEN.sign_post = () => plate('ПОСТ МЕДСЕСТРЫ', '#e4dfcf', '#2d3a52', 256, 44, 'bold 22px "PT Sans", Arial, sans-serif');
  GEN.sign_quiet = () => plate('СОБЛЮДАЙТЕ ТИШИНУ', '#e4dfcf', '#8a2a20', 256, 40, 'bold 20px "PT Sans", Arial, sans-serif');
  GEN.sign_floor3 = () => plate('3', '#00000000', '#5a6a58', 64, 64, 'bold 52px "PT Sans", Arial, sans-serif');
  GEN.sign_floor2 = () => plate('2', '#00000000', '#5a6a58', 64, 64, 'bold 52px "PT Sans", Arial, sans-serif');
  GEN.sign_floor1 = () => plate('1', '#00000000', '#5a6a58', 64, 64, 'bold 52px "PT Sans", Arial, sans-serif');
  GEN.sign_stop = () => finish(textCanvas(256, 160, (ctx, W, H) => {
    ctx.fillStyle = '#e6e1d2'; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = '#b3261c'; ctx.lineWidth = 10; ctx.strokeRect(5, 5, W - 10, H - 10);
    ctx.fillStyle = '#b3261c'; ctx.textAlign = 'center';
    ctx.font = 'bold 54px "PT Sans", Arial, sans-serif'; ctx.fillText('СТОЙ!', W / 2, 66);
    ctx.font = 'bold 26px "PT Sans", Arial, sans-serif'; ctx.fillStyle = '#222';
    ctx.fillText('ЗАПРЕТНАЯ ЗОНА', W / 2, 108);
    ctx.font = '17px "PT Sans", Arial, sans-serif'; ctx.fillText('проход без пропуска запрещён', W / 2, 136);
  }), { clamp: true, smooth: true });
  function trefoil(ctx, cx, cy, r) {
    ctx.fillStyle = '#151310';
    ctx.beginPath(); ctx.arc(cx, cy, r * 0.18, 0, Math.PI * 2); ctx.fill();
    for (let i = 0; i < 3; i++) {
      const a0 = -Math.PI / 2 + i * (Math.PI * 2 / 3) - Math.PI / 6;
      ctx.beginPath();
      ctx.arc(cx, cy, r, a0, a0 + Math.PI / 3);
      ctx.arc(cx, cy, r * 0.3, a0 + Math.PI / 3, a0, true);
      ctx.closePath();
      ctx.fill();
    }
  }
  GEN.sign_rad = () => finish(textCanvas(256, 200, (ctx, W, H) => {
    ctx.fillStyle = '#d9b326'; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = '#151310'; ctx.lineWidth = 8; ctx.strokeRect(4, 4, W - 8, H - 8);
    trefoil(ctx, W / 2, 78, 58);
    ctx.fillStyle = '#151310'; ctx.textAlign = 'center';
    ctx.font = 'bold 22px "PT Sans", Arial, sans-serif';
    ctx.fillText('РАДИАЦИОННАЯ', W / 2, 162);
    ctx.fillText('ОПАСНОСТЬ', W / 2, 186);
  }), { clamp: true, smooth: true });
  GEN.sign_puso = () => plate('ПУСО-2', '#d6d0b8', '#1c1b18', 160, 56);
  GEN.sign_dirty = () => plate('ГРЯЗНАЯ ЗОНА', '#c9a62a', '#151310', 224, 48);
  GEN.sign_burial = () => finish(textCanvas(256, 200, (ctx, W, H) => {
    ctx.fillStyle = '#d9b326'; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = '#151310'; ctx.lineWidth = 8; ctx.strokeRect(4, 4, W - 8, H - 8);
    trefoil(ctx, W / 2, 70, 50);
    ctx.fillStyle = '#151310'; ctx.textAlign = 'center';
    ctx.font = 'bold 24px "PT Sans", Arial, sans-serif';
    ctx.fillText('ЗАХОРОНЕНИЕ', W / 2, 150);
    ctx.font = '17px "PT Sans", Arial, sans-serif';
    ctx.fillText('не входить · не трогать', W / 2, 178);
  }), { clamp: true, smooth: true });
  GEN.poster_atom = () => finish(textCanvas(160, 224, (ctx, W, H) => {
    ctx.fillStyle = '#a8352a'; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = '#f0e2b8'; ctx.lineWidth = 2.5;
    for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.ellipse(80, 84, 56, 18, i * Math.PI / 3, 0, Math.PI * 2); ctx.stroke(); }
    ctx.fillStyle = '#f2c94c'; ctx.beginPath(); ctx.arc(80, 84, 9, 0, 7); ctx.fill();
    ctx.fillStyle = '#f0e2b8'; ctx.textAlign = 'center';
    ctx.font = 'bold 21px "PT Sans", Arial, sans-serif';
    ctx.fillText('МИРНЫЙ АТОМ —', W / 2, 160);
    ctx.fillStyle = '#f2c94c';
    ctx.fillText('В КАЖДЫЙ ДОМ!', W / 2, 188);
    ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(0, 210, W, 14);
  }), { clamp: true, smooth: true });
  GEN.calendar = () => finish(textCanvas(160, 210, (ctx, W, H) => {
    ctx.fillStyle = '#e8e2d0'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#b3261c'; ctx.fillRect(0, 0, W, 40);
    ctx.fillStyle = '#f4ecd8'; ctx.textAlign = 'center';
    ctx.font = 'bold 26px "PT Sans", Arial, sans-serif'; ctx.fillText('1986', W / 2, 29);
    ctx.fillStyle = '#b3261c'; ctx.font = 'bold 20px "PT Sans", Arial, sans-serif'; ctx.fillText('АПРЕЛЬ', W / 2, 66);
    const days = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
    ctx.font = '11px "PT Sans", Arial, sans-serif';
    for (let i = 0; i < 7; i++) { ctx.fillStyle = i >= 5 ? '#b3261c' : '#333'; ctx.fillText(days[i], 16 + i * 21.5, 86); }
    ctx.font = '13px "PT Sans", Arial, sans-serif';
    for (let d = 1; d <= 30; d++) {
      const idx = d + 0; // 1 апреля 1986 — вторник
      const col = idx % 7, row = Math.floor(idx / 7);
      const x = 16 + col * 21.5, y = 106 + row * 21;
      ctx.fillStyle = col >= 5 ? '#b3261c' : '#2a2a2a';
      ctx.fillText(String(d), x, y);
      if (d === 26) { ctx.strokeStyle = '#c22'; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(x, y - 4, 11, 9, 0, 0, 7); ctx.stroke(); }
    }
  }), { clamp: true, smooth: true });
  GEN.newspaper = () => finish(textCanvas(256, 320, (ctx, W, H) => {
    ctx.fillStyle = '#d8d1bb'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#222'; ctx.textAlign = 'center';
    ctx.font = 'bold 21px "PT Serif", Georgia, serif'; ctx.fillText('ТРИБУНА ЭНЕРГЕТИКА', W / 2, 30);
    ctx.fillRect(10, 40, W - 20, 2);
    ctx.font = 'bold 16px "PT Sans", Arial, sans-serif'; ctx.fillText('ВСЁ ПОД КОНТРОЛЕМ', W / 2, 66);
    ctx.fillStyle = '#777'; ctx.fillRect(14, 80, 100, 70);
    for (let c = 0; c < 2; c++) for (let i = 0; i < 26; i++) {
      const x = c ? 128 : 14, y = (c ? 80 : 160) + i * 8;
      if (y > H - 14) break;
      ctx.fillStyle = 'rgba(40,40,40,' + (0.35 + G.hashi(i, c, 9) * 0.3) + ')';
      ctx.fillRect(x, y, 112 - G.hashi(i, c, 10) * 20, 3);
    }
  }), { clamp: true, smooth: true });
  GEN.chart = () => finish(textCanvas(96, 128, (ctx, W, H) => {
    ctx.fillStyle = '#5a4630'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#ddd6c2'; ctx.fillRect(6, 14, W - 12, H - 20);
    ctx.fillStyle = '#888'; ctx.fillRect(34, 4, 28, 12);
    ctx.fillStyle = '#333'; ctx.font = 'bold 9px "PT Sans", Arial, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('КАРТА БОЛЬНОГО', W / 2, 30);
    for (let i = 0; i < 9; i++) { ctx.fillStyle = 'rgba(30,30,90,0.5)'; ctx.fillRect(12, 40 + i * 9, 50 + G.hashi(i, 2, 3) * 20, 2); }
  }), { clamp: true, smooth: true });
  GEN.journal = () => finish(textCanvas(128, 96, (ctx, W, H) => {
    ctx.fillStyle = '#2f4a3a'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#d6cfba'; ctx.fillRect(8, 8, W - 16, H - 16);
    ctx.fillStyle = '#333'; ctx.font = 'bold 11px "PT Sans", Arial, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('ЖУРНАЛ', W / 2, 26);
    for (let i = 0; i < 6; i++) { ctx.fillStyle = 'rgba(30,30,90,0.5)'; ctx.fillRect(16, 38 + i * 8, 60 + G.hashi(i, 4, 3) * 30, 2); }
  }), { clamp: true, smooth: true });
  GEN.letters_plant = () => finish(textCanvas(1024, 96, (ctx, W, H) => {
    ctx.clearRect(0, 0, W, H);
    ctx.font = 'bold 64px "PT Sans", Arial, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(40,40,40,0.9)';
    ctx.strokeText('ЧЕРНОБЫЛЬСКАЯ АЭС им. В.И.ЛЕНИНА', W / 2, H / 2);
    ctx.fillStyle = '#e8e4d8';
    ctx.fillText('ЧЕРНОБЫЛЬСКАЯ АЭС им. В.И.ЛЕНИНА', W / 2, H / 2);
  }), { clamp: true, smooth: true });
  GEN.slogan = () => finish(textCanvas(1024, 80, (ctx, W, H) => {
    ctx.clearRect(0, 0, W, H);
    ctx.font = 'bold 46px "PT Sans", Arial, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(30,20,20,0.9)';
    ctx.strokeText('ХАЙ БУДЕ АТОМ РОБІТНИКОМ, А НЕ СОЛДАТОМ!', W / 2, H / 2);
    ctx.fillStyle = '#b8352a';
    ctx.fillText('ХАЙ БУДЕ АТОМ РОБІТНИКОМ, А НЕ СОЛДАТОМ!', W / 2, H / 2);
  }), { clamp: true, smooth: true });
  function pedestal(text) {
    return finish(textCanvas(256, 64, (ctx, W, H) => {
      ctx.fillStyle = '#3a3a36'; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#b89a54'; ctx.font = 'bold 30px "PT Serif", Georgia, serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(text, W / 2, H / 2 + 2);
    }), { clamp: true, smooth: true });
  }
  GEN.ped_lenin = () => pedestal('В. И. ЛЕНИН');
  GEN.ped_stalin = () => pedestal('И. В. СТАЛИН');
  GEN.kiosk = () => plate('СОЮЗПЕЧАТЬ', '#d9d2bd', '#24408a', 256, 48, 'bold 30px "PT Sans", Arial, sans-serif');
  GEN.sign_busstop = () => plate('ОСТАНОВКА', '#e4dfcf', '#24408a', 192, 44, 'bold 24px "PT Sans", Arial, sans-serif');
  GEN.mosaic = () => {
    const W = 256, H = 128, c = cv(W, H), R = G.rng(91);
    pixels(c, (x, y, o) => {
      const tx = (x / 6) | 0, ty = (y / 6) | 0;
      const cx = tx * 6 + 3 - 128, cy = ty * 6 + 3 - 70;
      const r = Math.sqrt(cx * cx + cy * cy);
      const a = Math.atan2(cy, cx);
      const h = G.hashi(tx, ty, 92);
      let col;
      if (r < 26) col = [222, 168, 52];
      else if (Math.sin(a * 9) > 0.55 && r < 90) col = [206, 120, 50];
      else if (ty > 15) col = [56, 92, 130];
      else col = [214, 206, 182];
      const k = 0.85 + h * 0.25;
      const grout = x % 6 === 0 || y % 6 === 0;
      o[0] = grout ? 90 : col[0] * k; o[1] = grout ? 88 : col[1] * k; o[2] = grout ? 80 : col[2] * k;
    });
    return finish(c);
  };
  GEN.sign_cell = () => plate('ЗОНА ОТЧУЖДЕНИЯ', '#d9b326', '#151310', 256, 48, 'bold 26px "PT Sans", Arial, sans-serif');

  // ---------------------------------------------------------------- API
  G.tex = {
    get(name) {
      if (!cache[name]) {
        if (!GEN[name]) throw new Error('Нет текстуры ' + name);
        cache[name] = GEN[name]();
      }
      return cache[name];
    },
    names: () => Object.keys(GEN),
    canvas: cv,
    finish,
  };
})();
