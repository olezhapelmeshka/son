'use strict';
// Общие утилиты: математика, шум, таймеры, твины.
(function () {
  const G = (window.G = window.G || {});

  G.params = new URLSearchParams(location.search);
  G.DEBUG = G.params.has('debug');
  G.MUTE = G.params.has('mute');
  // Станция стоит сразу за парком: её сдвиг относительно «родных» координат world_plant, м.
  // PX ставит пролом саркофага (x 183 + PX = 46) точно на дорогу от площади, PZ — забор станции на z 378 + PZ = 100.
  G.PX = -137;
  G.PZ = -278;
  G.time = 0; // игровое время, секунды (стоит на паузе)

  G.clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
  G.lerp = (a, b, t) => a + (b - a) * t;
  G.smoothstep = (a, b, x) => {
    const t = G.clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };
  G.damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
  G.angDiff = (a, b) => {
    let d = b - a;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return d;
  };

  // --- детерминированный ГПСЧ ---
  function mulberry32(seed) {
    let s = seed >>> 0;
    return function () {
      s = (s + 0x6d2b79f5) | 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  G.rng = mulberry32;
  G.rand = mulberry32(1986);
  G.rr = (a, b) => a + (b - a) * G.rand();
  G.pick = (arr) => arr[Math.floor(G.rand() * arr.length) % arr.length];

  // --- шум ---
  function hashi(x, y, s) {
    let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 982451653)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967295;
  }
  G.hashi = hashi;
  // периодический value-noise: x,y в единицах решётки, период P
  function pnoise(x, y, P, s) {
    const x0 = Math.floor(x), y0 = Math.floor(y);
    const fx = x - x0, fy = y - y0;
    const xi0 = ((x0 % P) + P) % P, yi0 = ((y0 % P) + P) % P;
    const xi1 = (xi0 + 1) % P, yi1 = (yi0 + 1) % P;
    const a = hashi(xi0, yi0, s), b = hashi(xi1, yi0, s), c = hashi(xi0, yi1, s), d = hashi(xi1, yi1, s);
    const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
  }
  G.pnoise = pnoise;
  // периодический fbm, u,v в [0,1)
  G.pfbm = function (u, v, P, oct, s) {
    let sum = 0, amp = 0.5, norm = 0, f = P;
    for (let i = 0; i < oct; i++) {
      sum += amp * pnoise(u * f, v * f, f, (s || 0) + i * 17);
      norm += amp;
      amp *= 0.5;
      f *= 2;
    }
    return sum / norm;
  };
  // непериодический шум для мира
  G.noise2 = function (x, y, s) {
    const x0 = Math.floor(x), y0 = Math.floor(y);
    const fx = x - x0, fy = y - y0;
    const ss = s || 0;
    const a = hashi(x0, y0, ss), b = hashi(x0 + 1, y0, ss), c = hashi(x0, y0 + 1, ss), d = hashi(x0 + 1, y0 + 1, ss);
    const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
  };
  G.fbm2 = function (x, y, oct, s) {
    let sum = 0, amp = 0.5, norm = 0, f = 1;
    for (let i = 0; i < (oct || 4); i++) {
      sum += amp * G.noise2(x * f, y * f, (s || 0) + i * 31);
      norm += amp;
      amp *= 0.5;
      f *= 2;
    }
    return sum / norm;
  };

  // --- таймеры (в игровом времени) ---
  G._timers = [];
  G.after = function (sec, fn) {
    const t = { t: G.time + sec, fn, dead: false };
    G._timers.push(t);
    return t;
  };
  G.tickTimers = function () {
    const now = G.time;
    for (let i = 0; i < G._timers.length; i++) {
      const t = G._timers[i];
      if (!t.dead && t.t <= now) {
        t.dead = true;
        try { t.fn(); } catch (e) { G.reportError(e); }
      }
    }
    if (G._timers.length > 64) G._timers = G._timers.filter((t) => !t.dead);
  };

  // --- твины числовых свойств ---
  G.ease = {
    linear: (t) => t,
    inOut: (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
    out: (t) => 1 - (1 - t) * (1 - t),
    in: (t) => t * t,
  };
  G._tweens = [];
  G.tween = function (obj, key, to, dur, ease, onDone) {
    for (const tw of G._tweens) if (tw.obj === obj && tw.key === key) tw.dead = true;
    if (dur <= 0) {
      obj[key] = to;
      if (onDone) onDone();
      return;
    }
    G._tweens.push({ obj, key, from: obj[key], to, t0: G.time, dur, ease: ease || G.ease.inOut, onDone, dead: false });
  };
  G.tickTweens = function () {
    const now = G.time;
    for (const tw of G._tweens) {
      if (tw.dead) continue;
      const k = G.clamp((now - tw.t0) / tw.dur, 0, 1);
      tw.obj[tw.key] = tw.from + (tw.to - tw.from) * tw.ease(k);
      if (k >= 1) {
        tw.dead = true;
        if (tw.onDone) { try { tw.onDone(); } catch (e) { G.reportError(e); } }
      }
    }
    if (G._tweens.length > 64) G._tweens = G._tweens.filter((t) => !t.dead);
  };

  G.errors = [];
  G.reportError = function (e) {
    console.error(e);
    G.errors.push(String((e && e.stack) || e));
    if (G.DEBUG) {
      let el = document.getElementById('err');
      if (!el) {
        el = document.createElement('div');
        el.id = 'err';
        document.body.appendChild(el);
      }
      el.textContent = G.errors.slice(-3).join('\n\n');
    }
  };
  window.addEventListener('error', (ev) => G.reportError(ev.error || ev.message));
})();
