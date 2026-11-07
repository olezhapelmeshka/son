'use strict';
// Весь звук синтезируется Web Audio: вальс из радиоточки, щелчки дозиметра, ветер,
// шаги, двери, вороны, сирена, шёпот, сердце, хор и «голоса».
(function () {
  const G = window.G;
  const A = (G.audio = { ready: false, lastClick: 0 });
  let ctx, master, comp, out, sfxBus, ambBus, revIn, revOut, reverb;
  let noiseBuf, pinkBuf, brownBuf, clickBuf;
  const st = {
    geigerRate: 0, geigerPos: null, geigerNext: 0,
    heart: 0, heartNext: 0, drone: 0, tinnitus: 0, wind: 0.6, muffle: 0,
    reverb: 0.15, choir: 0, crackle: 0, static: 0, geigerVol: 1,
  };
  A.state = st;

  function mtof(m) { return 440 * Math.pow(2, (m - 69) / 12); }
  function now() { return ctx.currentTime; }

  A.init = function () {
    if (A.ready) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try { ctx = new AC({ latencyHint: 'interactive' }); } catch (e) { return; }
    A.ctx = ctx;
    out = ctx.createGain();
    comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.knee.value = 8; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.25;
    master = ctx.createGain();
    master.gain.value = G.MUTE ? 0 : G.settings.volume;
    A.muffleF = ctx.createBiquadFilter();
    A.muffleF.type = 'lowpass';
    A.muffleF.frequency.value = 20000;
    out.connect(A.muffleF);
    A.muffleF.connect(comp);
    comp.connect(master);
    master.connect(ctx.destination);

    sfxBus = ctx.createGain(); sfxBus.connect(out);
    ambBus = ctx.createGain(); ambBus.connect(out);
    A.sfxBus = sfxBus;

    // реверберация
    reverb = ctx.createConvolver();
    reverb.buffer = makeIR(3.0, 2.6);
    revIn = ctx.createGain(); revIn.gain.value = 1;
    revOut = ctx.createGain(); revOut.gain.value = 0.25;
    revIn.connect(reverb); reverb.connect(revOut); revOut.connect(out);
    A.revIn = revIn;

    // буферы шума
    noiseBuf = makeNoise('white', 3);
    pinkBuf = makeNoise('pink', 4);
    brownBuf = makeNoise('brown', 4);
    clickBuf = makeClick();

    initWind();
    initGeiger();
    initMusic();
    initDrone();
    A.ready = true;
    A.loadClips();
  };
  A.resume = function () { if (ctx && ctx.state !== 'running') ctx.resume(); };
  A.suspend = function () { if (ctx && ctx.state === 'running') ctx.suspend(); };
  A.setVolume = function (v) { if (master) master.gain.setTargetAtTime(G.MUTE ? 0 : v, now(), 0.05); };

  // ---------------------------------------------------------------- записи (audio/*.js, base64)
  // window.G_CLIPS.data[имя] = { mime, data (base64), subs: [[t, текст], ...] } — кладёт скрипт подготовки.
  const clipBufs = {};
  let bigRev = null;
  A.clipInfo = (name) => (window.G_CLIPS && G_CLIPS.data && G_CLIPS.data[name]) || null;
  A.clipReady = (name) => !!clipBufs[name];
  A.clipDur = (name) => (clipBufs[name] ? clipBufs[name].duration : 0);
  A.loadClips = function () {
    if (!ctx || !window.G_CLIPS || !G_CLIPS.data) return;
    for (const name in G_CLIPS.data) {
      if (name in clipBufs) continue;
      clipBufs[name] = null;
      try {
        const bin = atob(G_CLIPS.data[name].data);
        const u8 = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
        ctx.decodeAudioData(u8.buffer).then((buf) => { clipBufs[name] = buf; if (name === 'menu') MENU.useClip(); }, () => { delete clipBufs[name]; });
      } catch (e) { delete clipBufs[name]; }
    }
  };
  // проиграть запись «в голове» с большим эхом: o = { gain, echo, echoT, echoFb, rev, hp, lp, bus,
  //   boost: [[с, по, ×громкость, ×эхо], ...] — выделить фразы громкостью и эхом, cues: [[с, fn], ...] }
  A.playClip = function (name, o) {
    const buf = clipBufs[name];
    if (!A.ready || !buf) return 0;
    o = o || {};
    const t = now() + 0.05;
    if (!bigRev) {
      bigRev = ctx.createConvolver();
      bigRev.buffer = makeIR(5.5, 2.0);
      const bo = ctx.createGain(); bo.gain.value = 0.9;
      bigRev.connect(bo); bo.connect(out);
      A.bigRevIn = bigRev;
    }
    const s = ctx.createBufferSource(); s.buffer = buf;
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = o.hp || 240;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = o.lp || 3800;
    const g = ctx.createGain(); g.gain.value = o.gain !== undefined ? o.gain : 1.5;
    s.connect(hp); hp.connect(lp); lp.connect(g);
    g.connect(o.bus || sfxBus);
    const rg = ctx.createGain(); rg.gain.value = o.rev !== undefined ? o.rev : 0.9;
    g.connect(rg); rg.connect(bigRev);
    // эхо: две линии задержки с обратной связью, разведены влево/вправо
    const es = ctx.createGain(); es.gain.value = 1; g.connect(es); // посыл в эхо (для выделения фраз)
    const nodes = [s, hp, lp, g, rg, es];
    for (const [a, b, gm, em] of o.boost || []) {
      const ta = t + Math.max(0, a), tb = t + b;
      for (const [prm, k] of [[g.gain, gm], [es.gain, em], [rg.gain, Math.sqrt(em)]]) {
        const v = prm.value;
        prm.setValueAtTime(v, ta); prm.linearRampToValueAtTime(v * k, ta + 0.08);
        prm.setValueAtTime(v * k, tb); prm.linearRampToValueAtTime(v, tb + 0.3);
      }
    }
    for (const [dt, pan] of [[o.echoT || 0.43, -0.55], [(o.echoT || 0.43) * 1.37, 0.55]]) {
      const d = ctx.createDelay(3); d.delayTime.value = dt;
      const fb = ctx.createGain(); fb.gain.value = o.echoFb !== undefined ? o.echoFb : 0.5;
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 2100;
      const eg = ctx.createGain(); eg.gain.value = o.echo !== undefined ? o.echo : 0.62;
      const pn = ctx.createStereoPanner(); pn.pan.value = pan;
      es.connect(d); d.connect(f); f.connect(fb); fb.connect(d); f.connect(eg); eg.connect(pn); pn.connect(o.bus || sfxBus);
      const er = ctx.createGain(); er.gain.value = 0.35; eg.connect(er); er.connect(bigRev);
      nodes.push(d, fb, f, eg, pn, er);
    }
    s.start(t);
    // cues: [[с, fn], ...] — события по часам звука: вровень с записью при любом FPS, на паузе (suspend) замирают вместе с ней
    if (o.cues && o.cues.length) {
      const q = o.cues.slice().sort((x, y) => x[0] - y[0]);
      const id = setInterval(() => {
        const el = ctx.currentTime - t;
        while (q.length && q[0][0] <= el) { const fn = q.shift()[1]; try { fn(); } catch (e) { G.reportError(e); } }
        if (!q.length) clearInterval(id);
      }, 40);
    }
    // хвосты эха гаснут сами; узлы отключаем позже
    setTimeout(() => { for (const n of nodes) { try { n.disconnect(); } catch (e) { /* ok */ } } }, (buf.duration + 9) * 1000);
    return buf.duration;
  };

  // ================================================================ музыка меню
  // Своя процедурная тема: гитарные переборы (Карплус — Стронг) в ре миноре, низкий гул,
  // далёкий металлический звон и шорох эфира. Если положить свой трек как клип 'menu'
  // (python3 tools/add_clip.py мой_трек.mp3 menu), заставка играет его по кругу.
  const MENU = { on: false, timer: 0, bus: null, wet: null, gtr: null, pad: null, src: null, oscs: [], parts: [], t: 0, step: 0, chord: 0, cycle: 0 };
  A.menu = MENU;
  const NOTE = (n) => 440 * Math.pow(2, (n - 69) / 12);
  const ksCache = {};
  function ksBuf(f) {
    const key = f.toFixed(2);
    if (ksCache[key]) return ksCache[key];
    const sr = 24000, N = Math.max(2, Math.round(sr / f)), n = Math.floor(sr * (f < 130 ? 5 : 3.6));
    const buf = ctx.createBuffer(1, n, sr), d = buf.getChannelData(0), ring = new Float32Array(N);
    let lp = 0;
    for (let i = 0; i < N; i++) { lp += (Math.random() * 2 - 1 - lp) * 0.55; ring[i] = lp; }
    const damp = f < 130 ? 0.9985 : 0.997;
    for (let i = 0, k = 0; i < n; i++) {
      const a = ring[k], k1 = k + 1 === N ? 0 : k + 1;
      d[i] = a;
      ring[k] = (a + ring[k1]) * 0.5 * damp;
      k = k1;
    }
    for (let i = 0; i < 48; i++) d[i] *= i / 48;
    return (ksCache[key] = { buf, rate: f / (sr / (N + 0.5)) });
  }
  function pluck(t, f, vel, pan) {
    const k = ksBuf(f);
    const s = ctx.createBufferSource(); s.buffer = k.buf; s.playbackRate.value = k.rate;
    const g = ctx.createGain(); g.gain.value = vel;
    const p = ctx.createStereoPanner(); p.pan.value = pan;
    s.connect(g); g.connect(p); p.connect(MENU.gtr);
    s.onended = () => { s.disconnect(); g.disconnect(); p.disconnect(); };
    s.start(t);
  }
  function bell(t, f, vel) {
    const c = ctx.createOscillator(), m = ctx.createOscillator(), mg = ctx.createGain(), g = ctx.createGain();
    c.frequency.value = f; m.frequency.value = f * 1.41;
    mg.gain.setValueAtTime(f * 1.6, t); mg.gain.exponentialRampToValueAtTime(f * 0.05, t + 3);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vel, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0005, t + 4.5);
    m.connect(mg); mg.connect(c.frequency); c.connect(g); g.connect(MENU.wet);
    c.onended = () => { c.disconnect(); m.disconnect(); mg.disconnect(); g.disconnect(); };
    c.start(t); m.start(t); c.stop(t + 4.6); m.stop(t + 4.6);
  }
  function hiss(t, dur, vol) {
    const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1500 + Math.random() * 1500; bp.Q.value = 0.8;
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.3); g.gain.linearRampToValueAtTime(0, t + dur);
    s.connect(bp); bp.connect(g); g.connect(MENU.bus);
    s.onended = () => { s.disconnect(); bp.disconnect(); g.disconnect(); };
    s.start(t, Math.random() * 2); s.stop(t + dur + 0.1);
  }
  // Dm — B♭maj7 — Gm — A (sus4 → терция): бас, перебор, изредка верхняя нота
  const PROG = [
    { bass: 38, tones: [50, 53, 57, 62], top: [65, 64, 62] },
    { bass: 34, tones: [50, 53, 57, 58], top: [65, 62] },
    { bass: 43, tones: [50, 55, 58, 62], top: [67, 65] },
    { bass: 45, tones: [52, 57, 62, 61], top: [64, 61] },
  ];
  const PAT = [0, 1, 2, 3, 2, 1, 3];
  function menuStep(t) {
    const s0 = MENU.step % 8, ch = PROG[MENU.chord % PROG.length];
    const breath = MENU.cycle % 3 === 2 && MENU.chord % 4 === 3; // раз в три круга гитара молчит
    if (s0 === 0) {
      for (const [o, mul] of MENU.oscs) o.frequency.setTargetAtTime(NOTE(ch.bass) * mul, t, 0.6);
      if (!breath) pluck(t, NOTE(ch.bass), 0.85, -0.15);
      if (Math.random() < 0.3) bell(t + 1.2 + Math.random() * 2, NOTE(81 + [0, 3, 7][(Math.random() * 3) | 0]), 0.03);
      if (Math.random() < 0.18) hiss(t + Math.random() * 3, 1.2 + Math.random() * 1.5, 0.02);
    } else if (!breath && Math.random() > 0.14) {
      pluck(t + (Math.random() - 0.5) * 0.04, NOTE(ch.tones[PAT[s0 - 1]]), 0.32 + Math.random() * 0.22, (Math.random() - 0.5) * 0.6);
    }
    if (!breath && (s0 === 4 || s0 === 6) && Math.random() < 0.22) pluck(t + 0.02, NOTE(ch.top[(Math.random() * ch.top.length) | 0]), 0.42, 0.25);
    MENU.step++;
    if (MENU.step % 8 === 0) { MENU.chord++; if (MENU.chord % PROG.length === 0) MENU.cycle++; }
    return 0.7 + (Math.random() - 0.5) * 0.08 + (s0 === 7 ? 0.35 : 0);
  }
  MENU.start = function () {
    if (!A.ready || MENU.on) return;
    MENU.on = true;
    const t = now();
    MENU.bus = ctx.createGain();
    MENU.bus.gain.setValueAtTime(0, t); MENU.bus.gain.linearRampToValueAtTime(0.85, t + 4);
    MENU.bus.connect(out);
    MENU.wet = ctx.createGain();
    const rv = ctx.createConvolver(); rv.buffer = makeIR(4.5, 2.2);
    const rvo = ctx.createGain(); rvo.gain.value = 0.55;
    MENU.wet.connect(rv); rv.connect(rvo); rvo.connect(MENU.bus);
    MENU.parts = [rv, rvo];
    MENU.oscs = [];
    st.wind = 0.35; st.geigerRate = 0.5; st.geigerVol = 0.3;
    if (clipBufs.menu) { MENU.useClip(); return; }
    const body = ctx.createBiquadFilter(); body.type = 'peaking'; body.frequency.value = 210; body.Q.value = 1.1; body.gain.value = 4;
    const hi = ctx.createBiquadFilter(); hi.type = 'lowpass'; hi.frequency.value = 3400; hi.Q.value = 0.5;
    MENU.gtr = ctx.createGain(); MENU.gtr.gain.value = 0.5;
    MENU.gtr.connect(body); body.connect(hi); hi.connect(MENU.bus);
    const send = ctx.createGain(); send.gain.value = 0.55; hi.connect(send); send.connect(MENU.wet);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 280; lp.Q.value = 0.7;
    const lfo = ctx.createOscillator(), lfoG = ctx.createGain(); lfo.frequency.value = 0.045; lfoG.gain.value = 110;
    lfo.connect(lfoG); lfoG.connect(lp.frequency); lfo.start(t);
    MENU.pad = ctx.createGain(); MENU.pad.gain.value = 0.045;
    lp.connect(MENU.pad); MENU.pad.connect(MENU.bus);
    const ps = ctx.createGain(); ps.gain.value = 0.4; MENU.pad.connect(ps); ps.connect(MENU.wet);
    for (const [mul, det] of [[1, -5], [1.5, 4], [2, 7], [0.5, 0]]) {
      const o = ctx.createOscillator(); o.type = mul === 0.5 ? 'sine' : 'sawtooth';
      o.frequency.value = NOTE(38) * mul; o.detune.value = det; o.connect(lp); o.start(t);
      MENU.oscs.push([o, mul]);
    }
    MENU.parts.push(body, hi, MENU.gtr, send, lp, lfo, lfoG, MENU.pad, ps);
    MENU.step = 0; MENU.chord = 0; MENU.cycle = 0; MENU.t = t + 1.2;
    const tick = () => { if (!MENU.on || MENU.src) return; while (MENU.t < now() + 0.6) MENU.t += menuStep(MENU.t); };
    tick();
    MENU.timer = setInterval(tick, 150);
  };
  // свой трек: если он декодировался уже после старта темы — плавно подменяем её
  MENU.useClip = function () {
    if (!MENU.on || MENU.src || !clipBufs.menu) return;
    const t = now();
    clearInterval(MENU.timer);
    if (MENU.gtr) MENU.gtr.gain.setTargetAtTime(0, t, 0.6);
    if (MENU.pad) MENU.pad.gain.setTargetAtTime(0, t, 0.6);
    const s = ctx.createBufferSource(); s.buffer = clipBufs.menu; s.loop = true;
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + 2.5);
    s.connect(g); g.connect(MENU.bus); s.start(t + 0.05);
    MENU.src = s; MENU.parts.push(g);
  };
  MENU.stop = function (fade) {
    if (!MENU.on) return;
    MENU.on = false;
    clearInterval(MENU.timer);
    const t = now(), f = fade || 2.5;
    const bus = MENU.bus, wet = MENU.wet, src = MENU.src, oscs = MENU.oscs, parts = MENU.parts;
    bus.gain.cancelScheduledValues(t); bus.gain.setValueAtTime(bus.gain.value, t); bus.gain.linearRampToValueAtTime(0, t + f);
    setTimeout(() => {
      for (const [o] of oscs) { try { o.stop(); o.disconnect(); } catch (e) { /* ok */ } }
      if (src) { try { src.stop(); src.disconnect(); } catch (e) { /* ok */ } }
      for (const p of parts) { try { if (p.stop) p.stop(); p.disconnect(); } catch (e) { /* ok */ } }
      try { bus.disconnect(); wet.disconnect(); } catch (e) { /* ok */ }
    }, (f + 0.6) * 1000);
    MENU.src = null; MENU.oscs = []; MENU.parts = []; MENU.gtr = null; MENU.pad = null;
  };

  function makeIR(sec, decay) {
    const len = Math.floor(ctx.sampleRate * sec);
    const b = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
    return b;
  }
  function makeNoise(kind, sec) {
    const len = Math.floor(ctx.sampleRate * sec);
    const b = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = b.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      if (kind === 'white') d[i] = w;
      else if (kind === 'pink') {
        b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852;
        b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898;
        d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11; b6 = w * 0.115926;
      } else { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; }
    }
    return b;
  }
  function makeClick() {
    const sr = ctx.sampleRate, n = Math.floor(sr * 0.006);
    const b = ctx.createBuffer(1, n, sr);
    const d = b.getChannelData(0);
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      d[i] = (Math.random() * 2 - 1) * Math.exp(-t / 0.0005) * 0.9 + Math.sin(2 * Math.PI * 3300 * t) * Math.exp(-t / 0.0012) * 0.5;
    }
    return b;
  }
  function noiseSrc(buf, loop) {
    const s = ctx.createBufferSource();
    s.buffer = buf || noiseBuf;
    s.loop = loop !== false;
    return s;
  }
  function panner(x, y, z, ref, roll) {
    const p = ctx.createPanner();
    p.panningModel = 'HRTF';
    p.distanceModel = 'inverse';
    p.refDistance = ref || 2;
    p.rolloffFactor = roll !== undefined ? roll : 1;
    p.maxDistance = 10000;
    setPos(p, x, y, z);
    return p;
  }
  function setPos(p, x, y, z) {
    if (p.positionX) { p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z; }
    else p.setPosition(x, y, z);
  }
  A.panner = panner;
  A.setPos = setPos;
  // подключение источника: позиционно (pos) или прямо; плюс в ревербератор
  function route(node, pos, opt) {
    opt = opt || {};
    let dest = node;
    if (pos) {
      const p = panner(pos.x, pos.y, pos.z, opt.ref || 2, opt.roll);
      node.connect(p);
      dest = p;
    }
    dest.connect(opt.bus || sfxBus);
    if (opt.rev !== 0) {
      const rg = ctx.createGain();
      rg.gain.value = opt.rev !== undefined ? opt.rev : 0.35;
      dest.connect(rg);
      rg.connect(revIn);
    }
    return dest;
  }
  function cleanup(src, nodes, t) {
    src.onended = () => { for (const n of nodes) { try { n.disconnect(); } catch (e) { /* ok */ } } };
  }

  // ---------------------------------------------------------------- слушатель
  A.setListener = function (pos, fwd, up) {
    if (!A.ready) return;
    const L = ctx.listener;
    if (L.positionX) {
      const t = now();
      L.positionX.setTargetAtTime(pos.x, t, 0.02); L.positionY.setTargetAtTime(pos.y, t, 0.02); L.positionZ.setTargetAtTime(pos.z, t, 0.02);
      L.forwardX.setTargetAtTime(fwd.x, t, 0.02); L.forwardY.setTargetAtTime(fwd.y, t, 0.02); L.forwardZ.setTargetAtTime(fwd.z, t, 0.02);
      L.upX.setTargetAtTime(up.x, t, 0.02); L.upY.setTargetAtTime(up.y, t, 0.02); L.upZ.setTargetAtTime(up.z, t, 0.02);
    } else {
      L.setPosition(pos.x, pos.y, pos.z);
      L.setOrientation(fwd.x, fwd.y, fwd.z, up.x, up.y, up.z);
    }
  };

  // ---------------------------------------------------------------- ветер
  let windGain, windBP, windLow, windLowGain;
  function initWind() {
    const s = noiseSrc(pinkBuf);
    windBP = ctx.createBiquadFilter(); windBP.type = 'bandpass'; windBP.frequency.value = 420; windBP.Q.value = 0.7;
    windGain = ctx.createGain(); windGain.gain.value = 0;
    s.connect(windBP); windBP.connect(windGain); windGain.connect(ambBus);
    s.start();
    const s2 = noiseSrc(brownBuf);
    windLow = ctx.createBiquadFilter(); windLow.type = 'lowpass'; windLow.frequency.value = 160;
    windLowGain = ctx.createGain(); windLowGain.gain.value = 0;
    s2.connect(windLow); windLow.connect(windLowGain); windLowGain.connect(ambBus);
    s2.start();
  }

  // ---------------------------------------------------------------- дозиметр
  let geigerOut, geigerPan, geigerPanner, crackleGain, crackleF;
  function initGeiger() {
    geigerOut = ctx.createGain(); geigerOut.gain.value = 0.55;
    geigerPan = ctx.createStereoPanner(); geigerPan.pan.value = -0.3;
    geigerPanner = panner(0, 0, 0, 0.8, 1.4);
    geigerOut.connect(geigerPan); geigerPan.connect(sfxBus);
    const rg = ctx.createGain(); rg.gain.value = 0.18; geigerOut.connect(rg); rg.connect(revIn);
    // трескотня на высоких уровнях
    const n = noiseSrc(noiseBuf);
    crackleF = ctx.createBiquadFilter(); crackleF.type = 'highpass'; crackleF.frequency.value = 1800;
    crackleGain = ctx.createGain(); crackleGain.gain.value = 0;
    n.connect(crackleF); crackleF.connect(crackleGain); crackleGain.connect(geigerOut);
    n.start();
    A.geigerPositional = false;
  }
  A.setGeigerPositional = function (pos) {
    if (!A.ready) return;
    geigerOut.disconnect();
    const rg = ctx.createGain(); rg.gain.value = 0.18; geigerOut.connect(rg); rg.connect(revIn);
    if (pos) {
      setPos(geigerPanner, pos.x, pos.y, pos.z);
      try { geigerPanner.disconnect(); } catch (e) { /* ok */ }
      geigerOut.connect(geigerPanner); geigerPanner.connect(sfxBus);
      A.geigerPositional = true;
    } else {
      geigerOut.connect(geigerPan);
      A.geigerPositional = false;
    }
  };
  function geigerClick(t, vol) {
    const s = ctx.createBufferSource();
    s.buffer = clickBuf;
    s.playbackRate.value = 0.85 + Math.random() * 0.35;
    const g = ctx.createGain(); g.gain.value = vol;
    s.connect(g); g.connect(geigerOut);
    s.start(t);
    cleanup(s, [s, g]);
    A.lastClick = t;
  }

  // ---------------------------------------------------------------- музыка (вальс)
  // такты: [аккорд, бас-корень, бас-квинта, мелодия [[midi, доли]...]]
  const CH = {
    Am: [[57, 60, 64], 45, 40], Dm: [[57, 62, 65], 50, 45], G: [[55, 59, 62], 43, 50], C: [[55, 60, 64], 48, 43],
    E7: [[56, 62, 64], 40, 47], F: [[57, 60, 65], 41, 48], A7: [[55, 61, 64], 45, 40],
  };
  const SONG = [
    ['Am', [[76, 2], [74, 1]]], ['Am', [[72, 1], [71, 1], [69, 1]]], ['Dm', [[77, 2], [76, 1]]], ['Dm', [[74, 3]]],
    ['G', [[74, 2], [72, 1]]], ['G', [[71, 1], [69, 1], [67, 1]]], ['C', [[76, 2], [74, 1]]], ['E7', [[71, 3]]],
    ['Am', [[76, 2], [74, 1]]], ['Am', [[72, 1], [71, 1], [69, 1]]], ['Dm', [[81, 2], [77, 1]]], ['Dm', [[74, 3]]],
    ['E7', [[68, 1], [71, 1], [74, 1]]], ['E7', [[77, 2], [76, 1]]], ['Am', [[69, 3]]], ['Am', [[0, 2], [64, 1]]],
    ['F', [[69, 1], [72, 1], [77, 1]]], ['F', [[81, 2], [79, 1]]], ['C', [[79, 2], [76, 1]]], ['C', [[72, 3]]],
    ['Dm', [[74, 1], [77, 1], [81, 1]]], ['E7', [[80, 2], [77, 1]]], ['Am', [[76, 3]]], ['Am', [[76, 1], [77, 1], [76, 1]]],
    ['F', [[74, 2], [72, 1]]], ['F', [[69, 3]]], ['C', [[76, 2], [74, 1]]], ['A7', [[73, 1], [76, 1], [79, 1]]],
    ['Dm', [[77, 2], [76, 1]]], ['E7', [[74, 1], [71, 1], [68, 1]]], ['Am', [[69, 3]]], ['Am', [[0, 3]]],
  ];
  const M = (A.music = {
    on: false, bpm: 100, tempoMul: 1, bar: 0, nextBar: 0, wrong: 0, clean: false, vol: 0,
  });
  let musIn, radioHP, radioLP, shaper, musVol, musPanner, musDirect, echoDelay, echoFb, echoOut, detuneSrc, wow, wowG, flut, flutG, crackG, cleanIn;
  function initMusic() {
    musIn = ctx.createGain(); musIn.gain.value = 0.9;
    radioHP = ctx.createBiquadFilter(); radioHP.type = 'highpass'; radioHP.frequency.value = 220;
    radioLP = ctx.createBiquadFilter(); radioLP.type = 'lowpass'; radioLP.frequency.value = 3400;
    shaper = ctx.createWaveShaper();
    const curve = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) { const x = (i / 1023) * 2 - 1; curve[i] = Math.tanh(x * 2.2) / Math.tanh(2.2); }
    shaper.curve = curve;
    musVol = ctx.createGain(); musVol.gain.value = 0;
    musIn.connect(radioHP); radioHP.connect(radioLP); radioLP.connect(shaper); shaper.connect(musVol);
    musPanner = panner(0, 0, 0, 1.6, 1.15);
    musVol.connect(musPanner); musPanner.connect(sfxBus);
    const rg = ctx.createGain(); rg.gain.value = 0.3; musPanner.connect(rg); rg.connect(revIn);
    // эхо громкоговорителей
    echoDelay = ctx.createDelay(1.5); echoDelay.delayTime.value = 0.42;
    echoFb = ctx.createGain(); echoFb.gain.value = 0.38;
    echoOut = ctx.createGain(); echoOut.gain.value = 0;
    const eLP = ctx.createBiquadFilter(); eLP.type = 'lowpass'; eLP.frequency.value = 1800;
    musPanner.connect(echoDelay); echoDelay.connect(eLP); eLP.connect(echoFb); echoFb.connect(echoDelay); eLP.connect(echoOut); echoOut.connect(sfxBus);
    // треск пластинки/эфира
    const cn = noiseSrc(noiseBuf);
    const cf = ctx.createBiquadFilter(); cf.type = 'bandpass'; cf.frequency.value = 2400; cf.Q.value = 0.8;
    crackG = ctx.createGain(); crackG.gain.value = 0.012;
    cn.connect(cf); cf.connect(crackG); crackG.connect(radioLP);
    cn.start();
    // общий сдвиг высоты (плёнка «тянется») и детонация
    detuneSrc = ctx.createConstantSource(); detuneSrc.offset.value = 0; detuneSrc.start();
    wow = ctx.createOscillator(); wow.frequency.value = 0.55; wowG = ctx.createGain(); wowG.gain.value = 7; wow.connect(wowG); wow.start();
    flut = ctx.createOscillator(); flut.frequency.value = 6.5; flutG = ctx.createGain(); flutG.gain.value = 2.5; flut.connect(flutG); flut.start();
    // чистый канал (финал)
    cleanIn = ctx.createGain(); cleanIn.gain.value = 0;
    cleanIn.connect(sfxBus);
    const cr = ctx.createGain(); cr.gain.value = 0.55; cleanIn.connect(cr); cr.connect(revIn);
  }
  function bindDetune(osc) {
    detuneSrc.connect(osc.detune);
    wowG.connect(osc.detune);
    flutG.connect(osc.detune);
  }
  function unbind(osc) {
    try { detuneSrc.disconnect(osc.detune); wowG.disconnect(osc.detune); flutG.disconnect(osc.detune); } catch (e) { /* ok */ }
  }
  function note(dest, midi, t, dur, kind, vel) {
    if (!midi) return;
    const f = mtof(midi);
    const g = ctx.createGain();
    g.gain.value = 0;
    g.connect(dest);
    const nodes = [g];
    let srcs = [];
    if (kind === 'lead') { // вибрафон/электропиано: FM
      const car = ctx.createOscillator(); car.type = 'sine'; car.frequency.value = f;
      const mod = ctx.createOscillator(); mod.type = 'sine'; mod.frequency.value = f * 1.0;
      const mg = ctx.createGain(); mg.gain.setValueAtTime(f * 1.6, t); mg.gain.exponentialRampToValueAtTime(f * 0.12, t + 0.6);
      mod.connect(mg); mg.connect(car.frequency);
      const bell = ctx.createOscillator(); bell.type = 'sine'; bell.frequency.value = f * 4.0;
      const bg = ctx.createGain(); bg.gain.setValueAtTime(0.12 * vel, t); bg.gain.exponentialRampToValueAtTime(0.0005, t + 0.35);
      bell.connect(bg); bg.connect(dest);
      car.connect(g);
      const len = Math.max(dur * 1.3, 0.9);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.22 * vel, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0005, t + len);
      srcs = [car, mod, bell];
      nodes.push(mg, bg);
      for (const s of srcs) { bindDetune(s); s.start(t); s.stop(t + len + 0.05); }
    } else if (kind === 'chord') {
      const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = f;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(2200, t); lp.frequency.exponentialRampToValueAtTime(500, t + 0.4);
      o.connect(lp); lp.connect(g);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.07 * vel, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.55);
      srcs = [o]; nodes.push(lp);
      bindDetune(o); o.start(t); o.stop(t + 0.6);
    } else if (kind === 'bass') {
      const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = f;
      const o2 = ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = f * 2;
      const g2 = ctx.createGain(); g2.gain.value = 0.3;
      o.connect(g); o2.connect(g2); g2.connect(g);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.2 * vel, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0005, t + 1.0);
      srcs = [o, o2]; nodes.push(g2);
      for (const s of srcs) { bindDetune(s); s.start(t); s.stop(t + 1.05); }
    } else if (kind === 'pad') {
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = -6;
      const o2 = ctx.createOscillator(); o2.type = 'sawtooth'; o2.frequency.value = f; o2.detune.value = 7;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900;
      o.connect(lp); o2.connect(lp); lp.connect(g);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.022 * vel, t + 0.35); g.gain.setValueAtTime(0.022 * vel, t + dur); g.gain.linearRampToValueAtTime(0, t + dur + 0.6);
      srcs = [o, o2]; nodes.push(lp);
      for (const s of srcs) { bindDetune(s); s.start(t); s.stop(t + dur + 0.65); }
    } else if (kind === 'box') { // музыкальная шкатулка, без плёнки
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f * 2;
      const o2 = ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = f * 2 * 3.01;
      const g2 = ctx.createGain(); g2.gain.value = 0.18;
      o.connect(g); o2.connect(g2); g2.connect(g);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.16 * vel, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0005, t + 2.2);
      srcs = [o, o2]; nodes.push(g2);
      for (const s of srcs) { s.start(t); s.stop(t + 2.3); }
    }
    const last = srcs[0];
    if (last) last.onended = () => { for (const s of srcs) unbind(s); for (const n of nodes) { try { n.disconnect(); } catch (e) { /* ok */ } } };
  }
  function scheduleMusic() {
    if (!M.on) return;
    const beat = 60 / (M.bpm * M.tempoMul);
    const ahead = now() + 0.25;
    while (M.nextBar < ahead) {
      const t0 = M.nextBar;
      const [chName, mel] = SONG[M.bar % SONG.length];
      const ch = CH[chName];
      const dest = M.clean ? cleanIn : musIn;
      const wrong = M.wrong;
      const shift = () => (wrong > 0 && Math.random() < wrong ? (Math.random() < 0.5 ? -1 : 1) * (1 + ((Math.random() * 2) | 0)) : 0);
      if (M.clean) {
        // шкатулка: только мелодия и редкие басы
        let b = 0;
        for (const [m, d] of mel) { note(dest, m ? m - 12 : 0, t0 + b * beat, d * beat, 'box', 0.9); b += d; }
        if (M.bar % 2 === 0) note(dest, ch[1] + 12, t0, 3 * beat, 'box', 0.5);
      } else {
        note(dest, (M.bar % 2 ? ch[2] : ch[1]) + shift(), t0, beat, 'bass', 1);
        for (const k of [1, 2]) for (const m of ch[0]) note(dest, m + shift(), t0 + k * beat, beat, 'chord', k === 1 ? 1 : 0.8);
        for (const m of ch[0]) note(dest, m + 12, t0, 3 * beat, 'pad', 1);
        let b = 0;
        for (const [m, d] of mel) { note(dest, m ? m + shift() : 0, t0 + b * beat, d * beat, 'lead', 0.95); b += d; }
      }
      M.bar++;
      M.nextBar += 3 * beat;
    }
  }
  M.start = function (opts) {
    if (!A.ready) return;
    opts = opts || {};
    M.on = true;
    M.clean = !!opts.clean;
    M.bar = opts.bar || 0;
    M.nextBar = now() + 0.1;
    // уровень нот (шипение эфира идёт мимо и не меняется); fadeIn — вальс проступает сквозь шум
    musIn.gain.cancelScheduledValues(now());
    if (opts.fadeIn) { musIn.gain.setValueAtTime(0, now()); musIn.gain.setTargetAtTime(0.9, now(), opts.fadeIn / 3); }
    else musIn.gain.setTargetAtTime(0.9, now(), 0.03);
    if (M.clean) { cleanIn.gain.cancelScheduledValues(now()); cleanIn.gain.setTargetAtTime(opts.vol || 0.8, now(), 1.5); }
  };
  M.stop = function (fade) {
    if (!A.ready) return;
    M.on = false;
    if (fade) {
      musVol.gain.cancelScheduledValues(now());
      musVol.gain.setTargetAtTime(0, now(), fade / 3);
    }
  };
  M.setVolume = function (v, time) { if (A.ready) { M.vol = v; musVol.gain.cancelScheduledValues(now()); musVol.gain.setTargetAtTime(v, now(), Math.max(0.01, (time || 0.5) / 3)); } };
  M.setPitch = function (cents, time) { if (A.ready) { detuneSrc.offset.cancelScheduledValues(now()); detuneSrc.offset.setTargetAtTime(cents, now(), Math.max(0.01, (time || 1) / 3)); } };
  M.setWow = function (depth) { if (A.ready) { wowG.gain.setTargetAtTime(depth, now(), 0.3); flutG.gain.setTargetAtTime(depth * 0.35, now(), 0.3); } };
  M.setPos = function (p) { if (A.ready) setPos(musPanner, p.x, p.y, p.z); };
  M.setRadio = function (lp, crackle) { if (A.ready) { radioLP.frequency.setTargetAtTime(lp, now(), 0.2); crackG.gain.setTargetAtTime(crackle, now(), 0.2); } };
  M.setEcho = function (v) { if (A.ready) echoOut.gain.setTargetAtTime(v, now(), 0.4); };
  M.setRoll = function (ref, roll) { if (A.ready) { musPanner.refDistance = ref; musPanner.rolloffFactor = roll; } };

  // ---------------------------------------------------------------- гул / хор / звон
  let droneG, droneLP, tinnG, choirG, choirOsc = [], hiG, staticG;
  function initDrone() {
    droneG = ctx.createGain(); droneG.gain.value = 0;
    droneLP = ctx.createBiquadFilter(); droneLP.type = 'lowpass'; droneLP.frequency.value = 200; droneLP.Q.value = 3;
    for (const f of [41.2, 41.6, 61.7, 82.0]) {
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f;
      o.connect(droneLP); o.start();
    }
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07;
    const lg = ctx.createGain(); lg.gain.value = 120; lfo.connect(lg); lg.connect(droneLP.frequency); lfo.start();
    droneLP.connect(droneG); droneG.connect(ambBus);
    const dr = ctx.createGain(); dr.gain.value = 0.4; droneG.connect(dr); dr.connect(revIn);
    // высокий биением звон напряжения
    hiG = ctx.createGain(); hiG.gain.value = 0;
    for (const f of [1108, 1111.5]) { const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f; o.connect(hiG); o.start(); }
    hiG.connect(ambBus);
    // звон в ушах
    tinnG = ctx.createGain(); tinnG.gain.value = 0;
    const tn = ctx.createOscillator(); tn.type = 'sine'; tn.frequency.value = 7600; tn.connect(tinnG); tn.start();
    tinnG.connect(master); // мимо приглушения
    // хор (финал)
    choirG = ctx.createGain(); choirG.gain.value = 0;
    const formants = [[730, 1090], [570, 840]];
    [45, 52, 57, 60, 64].forEach((m, i) => {
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mtof(m);
      const vib = ctx.createOscillator(); vib.frequency.value = 4.5 + i * 0.37;
      const vg = ctx.createGain(); vg.gain.value = 6; vib.connect(vg); vg.connect(o.detune); vib.start();
      const fm = formants[i % 2];
      for (const ff of fm) {
        const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = ff; bp.Q.value = 9;
        o.connect(bp); bp.connect(choirG);
      }
      o.start();
      choirOsc.push(o);
    });
    choirG.connect(ambBus);
    const cr = ctx.createGain(); cr.gain.value = 0.8; choirG.connect(cr); cr.connect(revIn);
    // эфирный шум (радио/телефон)
    staticG = ctx.createGain(); staticG.gain.value = 0;
    const sn = noiseSrc(noiseBuf);
    const sbp = ctx.createBiquadFilter(); sbp.type = 'bandpass'; sbp.frequency.value = 1600; sbp.Q.value = 0.6;
    sn.connect(sbp); sbp.connect(staticG); staticG.connect(sfxBus); sn.start();
  }

  // ---------------------------------------------------------------- разовые звуки
  A.sfx = {};
  const S = A.sfx;

  S.step = function (surf, loud) {
    if (!A.ready) return;
    const t = now();
    const v = (loud ? 1.25 : 1) * (0.8 + Math.random() * 0.35);
    const n = noiseSrc(noiseBuf, false);
    n.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = ctx.createBiquadFilter();
    const g = ctx.createGain();
    let dur = 0.09, peak = 0.16, rev = 0.25;
    switch (surf) {
      case 'wood': f.type = 'lowpass'; f.frequency.value = 900; peak = 0.22; dur = 0.12; rev = 0.2; thump(t, 95, 0.18 * v); if (Math.random() < 0.18) creak(t + 0.04, 0.05); break;
      case 'lino': f.type = 'bandpass'; f.frequency.value = 1300; f.Q.value = 0.8; peak = 0.12; dur = 0.07; thump(t, 120, 0.08 * v); break;
      case 'tile': case 'stone': f.type = 'highpass'; f.frequency.value = 1500; peak = 0.11; dur = 0.05; thump(t, 140, 0.09 * v); rev = 0.45; break;
      case 'metal': f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 6; peak = 0.3; dur = 0.2; break;
      case 'asphalt': f.type = 'bandpass'; f.frequency.value = 1700; f.Q.value = 0.9; peak = 0.14; dur = 0.08; rev = 0.15; break;
      case 'grass': f.type = 'bandpass'; f.frequency.value = 3200; f.Q.value = 0.6; peak = 0.07; dur = 0.16; rev = 0.05; break;
      case 'rubble': f.type = 'bandpass'; f.frequency.value = 2200; f.Q.value = 1.2; peak = 0.16; dur = 0.12; rev = 0.4;
        for (let i = 0; i < 3; i++) tick(t + 0.02 + Math.random() * 0.08, 0.05 * v); break;
      default: f.type = 'bandpass'; f.frequency.value = 1500; peak = 0.12;
    }
    n.connect(f); f.connect(g);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak * v, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    route(g, null, { rev });
    n.start(t); n.stop(t + dur + 0.02);
    cleanup(n, [n, f, g]);
  };
  function thump(t, f0, vol) {
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f0 * 0.5, t + 0.08);
    const g = ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.1);
    o.connect(g); g.connect(sfxBus);
    o.start(t); o.stop(t + 0.12);
    cleanup(o, [o, g]);
  }
  function tick(t, vol) {
    const s = ctx.createBufferSource(); s.buffer = clickBuf; s.playbackRate.value = 0.4 + Math.random() * 0.4;
    const g = ctx.createGain(); g.gain.value = vol;
    s.connect(g); g.connect(sfxBus); s.start(t);
    cleanup(s, [s, g]);
  }
  function creak(t, vol, pos, len, pitch) {
    const o = ctx.createOscillator(); o.type = 'sawtooth';
    const base = pitch || (110 + Math.random() * 60);
    o.frequency.setValueAtTime(base, t);
    const L = len || 0.35;
    for (let i = 1; i <= 8; i++) o.frequency.linearRampToValueAtTime(base * (0.8 + Math.random() * 0.5), t + (L * i) / 8);
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 900 + Math.random() * 500; bp.Q.value = 7;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.05); g.gain.setValueAtTime(vol * 0.8, t + L * 0.8); g.gain.linearRampToValueAtTime(0, t + L);
    o.connect(bp); bp.connect(g);
    route(g, pos, { rev: 0.4 });
    o.start(t); o.stop(t + L + 0.05);
    cleanup(o, [o, bp, g]);
  }
  S.creak = (vol, pos, len, pitch) => A.ready && creak(now(), vol || 0.2, pos, len, pitch);
  S.door = function (pos, open) {
    if (!A.ready) return;
    const t = now();
    tickAt(t, pos, 0.25);
    creak(t + 0.05, 0.22, pos, open ? 1.1 : 0.6, 95);
    if (!open) thumpAt(t + 0.6, pos, 0.5);
  };
  function tickAt(t, pos, vol) {
    const s = ctx.createBufferSource(); s.buffer = clickBuf; s.playbackRate.value = 0.25;
    const g = ctx.createGain(); g.gain.value = vol;
    s.connect(g); route(g, pos, { rev: 0.3 }); s.start(t);
    cleanup(s, [s, g]);
  }
  function thumpAt(t, pos, vol) {
    const n = noiseSrc(brownBuf, false);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 300;
    const g = ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.35);
    n.connect(lp); lp.connect(g); route(g, pos, { rev: 0.6 });
    n.start(t); n.stop(t + 0.4);
    cleanup(n, [n, lp, g]);
  }
  S.thump = (pos, vol) => A.ready && thumpAt(now(), pos, vol || 0.6);
  S.locked = function (pos) {
    if (!A.ready) return;
    const t = now();
    for (let i = 0; i < 2; i++) { tickAt(t + i * 0.12, pos, 0.4); thumpAt(t + i * 0.12, pos, 0.15); }
  };
  S.gate = function (pos) {
    if (!A.ready) return;
    const t = now();
    creak(t, 0.3, pos, 1.6, 240);
    creak(t + 0.3, 0.18, pos, 1.2, 330);
    metal(t + 1.5, pos, 0.4, 2600);
  };
  function metal(t, pos, vol, f0) {
    const n = noiseSrc(noiseBuf, false);
    const g = ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0005, t + 1.2);
    const dest = ctx.createGain();
    for (const k of [1, 1.47, 2.09, 2.76]) {
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = (f0 || 1800) * k; bp.Q.value = 30;
      n.connect(bp); bp.connect(dest);
    }
    dest.connect(g); route(g, pos, { rev: 0.6 });
    n.start(t); n.stop(t + 1.3);
    cleanup(n, [n, g, dest]);
  }
  S.metal = (pos, vol, f) => A.ready && metal(now(), pos, vol || 0.3, f);
  S.pickup = function () {
    if (!A.ready) return;
    const t = now();
    tickAt(t, null, 0.5);
    thump(t + 0.03, 220, 0.12);
  };
  S.drip = function (pos) {
    if (!A.ready) return;
    const t = now();
    const o = ctx.createOscillator(); o.type = 'sine';
    const f0 = 1100 + Math.random() * 900;
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f0 * 1.6, t + 0.04);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0, t); g.gain.linearRampToValueAtTime(0.09, t + 0.003); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.07);
    o.connect(g); route(g, pos, { rev: 0.9, ref: 1.5 });
    o.start(t); o.stop(t + 0.1);
    cleanup(o, [o, g]);
  };
  S.crow = function (pos) {
    if (!A.ready) return;
    const t0 = now();
    const n = 2 + ((Math.random() * 2) | 0);
    for (let i = 0; i < n; i++) {
      const t = t0 + i * (0.42 + Math.random() * 0.1);
      const o = ctx.createOscillator(); o.type = 'sawtooth';
      const f = 520 + Math.random() * 80;
      o.frequency.setValueAtTime(f, t); o.frequency.linearRampToValueAtTime(f * 0.72, t + 0.26);
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1250; bp.Q.value = 2.5;
      const bp2 = ctx.createBiquadFilter(); bp2.type = 'bandpass'; bp2.frequency.value = 2300; bp2.Q.value = 3;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.4, t + 0.03); g.gain.setValueAtTime(0.32, t + 0.18); g.gain.linearRampToValueAtTime(0, t + 0.28);
      o.connect(bp); o.connect(bp2); bp.connect(g); bp2.connect(g);
      route(g, pos, { rev: 0.7, ref: 6 });
      o.start(t); o.stop(t + 0.3);
      cleanup(o, [o, bp, bp2, g]);
    }
  };
  S.thunder = function () {
    if (!A.ready) return;
    const t = now();
    const n = noiseSrc(brownBuf, false);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 180;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.5, t + 0.8); g.gain.linearRampToValueAtTime(0.25, t + 1.8); g.gain.linearRampToValueAtTime(0, t + 4.5);
    n.connect(lp); lp.connect(g); route(g, null, { rev: 0.8 });
    n.start(t); n.stop(t + 4.6);
    cleanup(n, [n, lp, g]);
  };
  S.whisper = function (pos, dur, vol) {
    if (!A.ready) return;
    const t = now();
    const D = dur || 1.6 + Math.random() * 1.6;
    const n = noiseSrc(noiseBuf, false);
    n.playbackRate.value = 0.9 + Math.random() * 0.3;
    const sum = ctx.createGain();
    const V = [[300, 2300], [500, 1800], [700, 1100], [550, 850], [350, 900]];
    const f1 = ctx.createBiquadFilter(); f1.type = 'bandpass'; f1.Q.value = 6;
    const f2 = ctx.createBiquadFilter(); f2.type = 'bandpass'; f2.Q.value = 8;
    const f3 = ctx.createBiquadFilter(); f3.type = 'bandpass'; f3.frequency.value = 5200; f3.Q.value = 2;
    n.connect(f1); n.connect(f2); n.connect(f3);
    const g3 = ctx.createGain(); g3.gain.value = 0.25;
    f1.connect(sum); f2.connect(sum); f3.connect(g3); g3.connect(sum);
    const g = ctx.createGain(); g.gain.value = 0;
    sum.connect(g);
    let tt = t;
    while (tt < t + D) {
      const v = V[(Math.random() * V.length) | 0];
      f1.frequency.setValueAtTime(v[0], tt); f2.frequency.setValueAtTime(v[1], tt);
      const syl = 0.09 + Math.random() * 0.14;
      g.gain.setValueAtTime(0.0, tt); g.gain.linearRampToValueAtTime((vol || 0.5) * (0.5 + Math.random() * 0.5), tt + syl * 0.3); g.gain.linearRampToValueAtTime(0.0, tt + syl);
      tt += syl + Math.random() * 0.05;
    }
    route(g, pos, { rev: 0.6, ref: 1 });
    n.start(t); n.stop(t + D + 0.1);
    cleanup(n, [n, f1, f2, f3, g3, sum, g]);
  };
  S.stinger = function (vol) {
    if (!A.ready) return;
    const t = now();
    const V = vol || 0.8;
    const n = noiseSrc(noiseBuf, false);
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 600;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.5 * V, t); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.9);
    n.connect(hp); hp.connect(g); route(g, null, { rev: 0.7 });
    n.start(t); n.stop(t + 1);
    cleanup(n, [n, hp, g]);
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(70, t); o.frequency.exponentialRampToValueAtTime(28, t + 1.2);
    const og = ctx.createGain(); og.gain.setValueAtTime(0.9 * V, t); og.gain.exponentialRampToValueAtTime(0.0005, t + 1.4);
    o.connect(og); og.connect(sfxBus); o.start(t); o.stop(t + 1.5);
    cleanup(o, [o, og]);
    const s = ctx.createOscillator(); s.type = 'sawtooth'; s.frequency.setValueAtTime(1900, t); s.frequency.linearRampToValueAtTime(1500, t + 0.6);
    const sb = ctx.createBiquadFilter(); sb.type = 'bandpass'; sb.frequency.value = 2400; sb.Q.value = 4;
    const sg = ctx.createGain(); sg.gain.setValueAtTime(0.18 * V, t); sg.gain.exponentialRampToValueAtTime(0.0005, t + 0.7);
    s.connect(sb); sb.connect(sg); route(sg, null, { rev: 0.8 }); s.start(t); s.stop(t + 0.75);
    cleanup(s, [s, sb, sg]);
  };
  S.boom = function (vol) {
    if (!A.ready) return;
    const t = now();
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(55, t); o.frequency.exponentialRampToValueAtTime(22, t + 2.5);
    const g = ctx.createGain(); g.gain.setValueAtTime(vol || 0.9, t); g.gain.exponentialRampToValueAtTime(0.0005, t + 3);
    o.connect(g); route(g, null, { rev: 0.9 }); o.start(t); o.stop(t + 3.1);
    cleanup(o, [o, g]);
    thumpAt(t, null, 0.6);
  };
  S.glitch = function () {
    if (!A.ready) return;
    const t = now();
    for (let i = 0; i < 6; i++) {
      const o = ctx.createOscillator(); o.type = 'square';
      o.frequency.value = 200 + Math.random() * 1600;
      const g = ctx.createGain();
      const tt = t + i * 0.045;
      g.gain.setValueAtTime(0.06, tt); g.gain.setValueAtTime(0, tt + 0.035);
      o.connect(g); g.connect(sfxBus); o.start(tt); o.stop(tt + 0.04);
      cleanup(o, [o, g]);
    }
  };
  S.groan = function (pos) { // металлический стон конструкции
    if (!A.ready) return;
    const t = now();
    const o = ctx.createOscillator(); o.type = 'sawtooth';
    const f = 60 + Math.random() * 40;
    o.frequency.setValueAtTime(f, t); o.frequency.linearRampToValueAtTime(f * 0.7, t + 3);
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.setValueAtTime(500, t); bp.frequency.linearRampToValueAtTime(220, t + 3); bp.Q.value = 12;
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.45, t + 0.6); g.gain.linearRampToValueAtTime(0, t + 3.2);
    o.connect(bp); bp.connect(g); route(g, pos, { rev: 0.9, ref: 8 });
    o.start(t); o.stop(t + 3.3);
    cleanup(o, [o, bp, g]);
  };
  S.phone = function (pos) { // звонок таксофона
    if (!A.ready) return;
    const t0 = now();
    for (let r = 0; r < 2; r++) {
      const t = t0 + r * 0.45;
      const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = 425;
      const am = ctx.createOscillator(); am.frequency.value = 22; const amg = ctx.createGain(); amg.gain.value = 0.5;
      am.connect(amg);
      const g = ctx.createGain(); g.gain.value = 0;
      amg.connect(g.gain);
      g.gain.setValueAtTime(0.12, t); g.gain.setValueAtTime(0, t + 0.38);
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2500;
      o.connect(lp); lp.connect(g); route(g, pos, { rev: 0.4, ref: 3 });
      o.start(t); am.start(t); o.stop(t + 0.4); am.stop(t + 0.4);
      cleanup(o, [o, am, amg, g, lp]);
    }
  };

  // Сирена ПВО: A.siren(true/false, pos)
  let siren = null;
  A.siren = function (on, pos, vol) {
    if (!A.ready) return;
    const t = now();
    if (on && !siren) {
      const o = ctx.createOscillator(); o.type = 'sawtooth';
      const o2 = ctx.createOscillator(); o2.type = 'square'; o2.detune.value = 8;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1400;
      const g = ctx.createGain(); g.gain.value = 0;
      o.connect(lp); o2.connect(lp); lp.connect(g);
      const p = panner(pos.x, pos.y, pos.z, 60, 1);
      g.connect(p); p.connect(sfxBus);
      const rg = ctx.createGain(); rg.gain.value = 0.9; p.connect(rg); rg.connect(revIn);
      const fq = ctx.createConstantSource(); fq.offset.value = 150; fq.start();
      fq.connect(o.frequency); fq.connect(o2.frequency);
      o.frequency.value = 0; o2.frequency.value = 0;
      o.start(); o2.start();
      siren = { o, o2, g, fq, p, lp, next: t };
      g.gain.setTargetAtTime(vol || 0.5, t, 1.5);
    } else if (!on && siren) {
      const s = siren; siren = null;
      s.g.gain.setTargetAtTime(0, t, 1.2);
      s.fq.offset.setTargetAtTime(90, t, 2);
      setTimeout(() => { try { s.o.stop(); s.o2.stop(); s.fq.stop(); s.p.disconnect(); } catch (e) { /* ok */ } }, 6000);
    }
  };
  function updateSiren() {
    if (!siren) return;
    const t = now();
    if (t >= siren.next - 0.05) {
      const f = siren.fq.offset;
      f.setValueAtTime(150, siren.next);
      f.linearRampToValueAtTime(610, siren.next + 5.5);
      f.setValueAtTime(610, siren.next + 7.5);
      f.linearRampToValueAtTime(140, siren.next + 14);
      siren.next += 14;
    }
  }

  // Голос «статуй»: формантный синтез + синтез речи браузера, если есть русский голос
  const VOW = { a: [730, 1090, 2440], e: [530, 1840, 2480], i: [270, 2290, 3010], o: [570, 840, 2410], u: [300, 870, 2240], y: [400, 1500, 2400], m: [250, 900, 2200] };
  A.voice = function (phon, pos, f0, vol) {
    if (!A.ready) return 0;
    const t0 = now();
    const src = ctx.createOscillator(); src.type = 'sawtooth'; src.frequency.value = f0;
    const vib = ctx.createOscillator(); vib.frequency.value = 5.2; const vg = ctx.createGain(); vg.gain.value = 9; vib.connect(vg); vg.connect(src.detune);
    const nz = noiseSrc(noiseBuf, false);
    const fr = [0, 1, 2].map(() => { const b = ctx.createBiquadFilter(); b.type = 'bandpass'; b.Q.value = 10; return b; });
    const vgain = ctx.createGain(); vgain.gain.value = 0;
    const ngain = ctx.createGain(); ngain.gain.value = 0;
    const nf = ctx.createBiquadFilter(); nf.type = 'highpass'; nf.frequency.value = 3000;
    const sum = ctx.createGain(); sum.gain.value = vol || 0.6;
    for (const b of fr) { src.connect(b); b.connect(vgain); }
    nz.connect(nf); nf.connect(ngain);
    vgain.connect(sum); ngain.connect(sum);
    route(sum, pos, { rev: 0.9, ref: 3 });
    let t = t0 + 0.05;
    for (const ph of phon) {
      const [k, dur] = ph;
      if (VOW[k]) {
        fr.forEach((b, i) => b.frequency.setTargetAtTime(VOW[k][i], t, 0.02));
        vgain.gain.setTargetAtTime(k === 'm' ? 0.4 : 1, t, 0.02);
        ngain.gain.setTargetAtTime(0, t, 0.01);
        src.frequency.setTargetAtTime(f0 * (0.95 + Math.random() * 0.1), t, 0.05);
      } else if (k === 's') { vgain.gain.setTargetAtTime(0.05, t, 0.01); ngain.gain.setTargetAtTime(0.5, t, 0.01); }
      else if (k === 'p' || k === 't' || k === 'd') { vgain.gain.setTargetAtTime(0, t, 0.005); ngain.gain.setValueAtTime(0.8, t + 0.02); ngain.gain.setTargetAtTime(0, t + 0.03, 0.01); }
      else { vgain.gain.setTargetAtTime(0, t, 0.02); ngain.gain.setTargetAtTime(0, t, 0.02); }
      t += dur;
    }
    vgain.gain.setTargetAtTime(0, t, 0.05);
    src.frequency.linearRampToValueAtTime(f0 * 0.8, t);
    src.start(t0); vib.start(t0); nz.start(t0);
    src.stop(t + 0.4); vib.stop(t + 0.4); nz.stop(t + 0.4);
    cleanup(src, [src, vib, vg, nz, vgain, ngain, nf, sum, ...fr]);
    return t - t0;
  };
  A.PHON = {
    privet: [['p', 0.06], ['i', 0.1], ['y', 0.05], ['i', 0.16], ['s', 0.04], ['e', 0.34], ['t', 0.08], ['_', 0.1]],
    idem: [['i', 0.16], ['d', 0.05], ['o', 0.32], ['m', 0.12], ['_', 0.12], ['s', 0.14], ['m', 0.07], ['a', 0.3], ['m', 0.09], ['i', 0.36]],
    snami: [['s', 0.16], ['m', 0.08], ['a', 0.34], ['m', 0.1], ['i', 0.5]],
    radio: (n) => { const r = []; for (let i = 0; i < n; i++) r.push([G.pick(['a', 'o', 'e', 'i', 'u', 'y']), 0.08 + Math.random() * 0.12], [G.pick(['s', 't', 'm', '_', 'p']), 0.04 + Math.random() * 0.05]); return r; },
  };
  let ruVoice = null;
  function findVoice() {
    if (!('speechSynthesis' in window)) return null;
    const vs = speechSynthesis.getVoices();
    return vs.find((v) => /ru/i.test(v.lang) && /yuri|male|муж/i.test(v.name)) || vs.find((v) => /ru/i.test(v.lang)) || null;
  }
  if ('speechSynthesis' in window) {
    speechSynthesis.onvoiceschanged = () => { ruVoice = findVoice(); };
    ruVoice = findVoice();
  }
  A.speak = function (text, pitch, rate, vol) {
    if (G.MUTE || !G.settings.tts || !('speechSynthesis' in window)) return;
    if (!ruVoice) ruVoice = findVoice();
    if (!ruVoice) return;
    try {
      const u = new SpeechSynthesisUtterance(text);
      u.voice = ruVoice; u.lang = ruVoice.lang;
      u.pitch = pitch !== undefined ? pitch : 0.1;
      u.rate = rate || 0.6;
      u.volume = (vol !== undefined ? vol : 0.8) * G.settings.volume;
      speechSynthesis.speak(u);
    } catch (e) { /* без голоса */ }
  };
  A.stopSpeech = function () { if ('speechSynthesis' in window) speechSynthesis.cancel(); };

  // ---------------------------------------------------------------- обновление каждый кадр
  A.update = function (dt) {
    if (!A.ready || ctx.state !== 'running') return;
    const t = now();
    // ветер с порывами
    const gust = 0.65 + 0.35 * Math.sin(G.realTime * 0.31) * Math.sin(G.realTime * 0.17 + 1.3);
    const wl = st.wind * gust * (1 - st.muffle * 0.75);
    windGain.gain.setTargetAtTime(wl * 0.16, t, 0.3);
    windBP.frequency.setTargetAtTime(280 + gust * 420 - st.muffle * 150, t, 0.4);
    windLowGain.gain.setTargetAtTime(wl * 0.22, t, 0.4);
    // гейгер
    const rate = st.geigerRate;
    if (rate > 0.01) {
      if (st.geigerNext < t) st.geigerNext = t + 0.01;
      const lim = Math.min(rate, 260);
      let guard = 0;
      while (st.geigerNext < t + 0.12 && guard++ < 80) {
        geigerClick(st.geigerNext, (0.55 + Math.random() * 0.45) * st.geigerVol);
        st.geigerNext += -Math.log(1 - Math.random() * 0.999) / lim;
      }
    } else st.geigerNext = t;
    crackleGain.gain.setTargetAtTime(G.clamp((rate - 140) / 500, 0, 0.5), t, 0.1);
    // сердце
    if (st.heart > 0) {
      if (st.heartNext < t) st.heartNext = t + 0.05;
      if (st.heartNext < t + 0.15) {
        const v = G.clamp(st.heart / 140, 0.35, 1);
        heartBeat(st.heartNext, v);
        st.heartNext += 60 / st.heart;
      }
    }
    droneG.gain.setTargetAtTime(st.drone * 0.32, t, 0.6);
    hiG.gain.setTargetAtTime(st.drone * st.drone * 0.012, t, 0.8);
    tinnG.gain.setTargetAtTime(st.tinnitus * 0.035 * (G.MUTE ? 0 : 1), t, 0.6);
    choirG.gain.setTargetAtTime(st.choir * 0.05, t, 1.2);
    staticG.gain.setTargetAtTime(st.static * 0.12, t, 0.15);
    A.muffleF.frequency.setTargetAtTime(20000 - st.muffle * 18500, t, 0.3);
    revOut.gain.setTargetAtTime(st.reverb, t, 0.5);
    scheduleMusic();
    updateSiren();
  };
  function heartBeat(t, v) {
    for (const [dt, k] of [[0, 1], [0.26, 0.7]]) {
      const o = ctx.createOscillator(); o.type = 'sine';
      o.frequency.setValueAtTime(62, t + dt); o.frequency.exponentialRampToValueAtTime(34, t + dt + 0.12);
      const g = ctx.createGain(); g.gain.setValueAtTime(0, t + dt); g.gain.linearRampToValueAtTime(0.55 * v * k, t + dt + 0.01); g.gain.exponentialRampToValueAtTime(0.0005, t + dt + 0.2);
      o.connect(g); g.connect(master);
      o.start(t + dt); o.stop(t + dt + 0.22);
      cleanup(o, [o, g]);
    }
  }
})();
