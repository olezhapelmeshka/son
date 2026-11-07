'use strict';
// Интерфейс: настройки, заставка, загрузка, субтитры, цели, подсказки, записки, пауза, финальная надпись.
(function () {
  const G = window.G;
  const $ = (id) => document.getElementById(id);

  const DEF = { sens: 1.0, invertY: false, volume: 0.8, retroGrain: 1.0, tts: true, scale: 0.5, bright: 1.0 };
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem('son_settings') || '{}') || {}; } catch (e) { saved = {}; }
  G.settings = Object.assign({}, DEF, saved);
  function save() { try { localStorage.setItem('son_settings', JSON.stringify(G.settings)); } catch (e) { /* без сохранения */ } }

  const UI = (G.ui = {});
  const FIELDS = [
    { k: 'sens', label: 'Мышь', type: 'range', min: 0.2, max: 3, step: 0.05 },
    { k: 'volume', label: 'Громкость', type: 'range', min: 0, max: 1, step: 0.01 },
    { k: 'bright', label: 'Яркость', type: 'range', min: 0.6, max: 1.8, step: 0.02 },
    { k: 'retroGrain', label: 'Зерно плёнки', type: 'range', min: 0, max: 2, step: 0.05 },
    { k: 'scale', label: 'Разрешение', type: 'select', options: [[0.35, 'грубое (быстро)'], [0.5, 'ретро'], [0.75, 'чётче'], [1, 'полное']] },
    { k: 'invertY', label: 'Инверсия мыши', type: 'check' },
    { k: 'tts', label: 'Голос статуй (речь)', type: 'check' },
  ];
  function set(k, v) {
    G.settings[k] = v;
    save();
    if (k === 'volume' && G.audio.ready) G.audio.setVolume(v);
    if (k === 'scale' && G.onResize) G.onResize();
    for (const el of document.querySelectorAll('[data-k="' + k + '"]')) {
      if (el.type === 'checkbox') el.checked = !!v; else el.value = v;
    }
  }
  function buildSettings(el) {
    el.innerHTML = '';
    for (const f of FIELDS) {
      const lab = document.createElement('label');
      lab.textContent = f.label;
      let inp;
      if (f.type === 'range') {
        inp = document.createElement('input');
        inp.type = 'range'; inp.min = f.min; inp.max = f.max; inp.step = f.step; inp.value = G.settings[f.k];
        inp.addEventListener('input', () => set(f.k, parseFloat(inp.value)));
      } else if (f.type === 'select') {
        inp = document.createElement('select');
        for (const [v, t] of f.options) {
          const o = document.createElement('option');
          o.value = v; o.textContent = t;
          if (+v === +G.settings[f.k]) o.selected = true;
          inp.appendChild(o);
        }
        inp.addEventListener('change', () => set(f.k, parseFloat(inp.value)));
      } else {
        inp = document.createElement('input');
        inp.type = 'checkbox'; inp.checked = !!G.settings[f.k];
        inp.addEventListener('change', () => set(f.k, inp.checked));
      }
      inp.dataset.k = f.k;
      inp.addEventListener('keydown', (e) => e.stopPropagation());
      el.appendChild(lab);
      el.appendChild(inp);
    }
  }
  UI.buildSettings = () => { buildSettings($('settings-title')); buildSettings($('settings-pause')); };

  // ---------------------------------------------------------------- загрузка и заставка
  UI.loading = function (pct, msg) {
    $('loadbar').style.width = Math.round(G.clamp(pct, 0, 1) * 100) + '%';
    if (msg) $('loadmsg').textContent = msg;
  };
  UI.hideLoading = () => $('loading').classList.add('hidden');
  UI.showTitle = function (onStart) {
    UI.buildSettings();
    $('title').classList.remove('hidden');
    const L = $('title-letter');
    clearInterval(UI._glitch);
    UI._glitch = setInterval(() => {
      if (Math.random() < 0.2) {
        L.textContent = 'Ф'; L.classList.add('on');
        setTimeout(() => { L.textContent = 'С'; L.classList.remove('on'); }, 80 + Math.random() * 260);
      }
    }, 650);
    $('btn-start').onclick = () => {
      clearInterval(UI._glitch);
      $('title').classList.add('hidden');
      onStart();
    };
  };
  UI.hud = (on) => $('hud').classList.toggle('hidden', !on);

  // ---------------------------------------------------------------- субтитры, цели, подсказки
  let subTimer = null;
  UI.say = function (text, dur, style) {
    const el = $('subtitle');
    el.classList.remove('show');
    el.className = style || '';
    el.textContent = text;
    void el.offsetWidth;
    el.classList.add('show');
    clearTimeout(subTimer);
    const d = dur || Math.max(2.8, text.length * 0.075);
    subTimer = setTimeout(() => el.classList.remove('show'), d * 1000);
  };
  UI.hideSay = () => { clearTimeout(subTimer); $('subtitle').classList.remove('show'); };
  let objT = null;
  UI.objective = function (text) {
    const el = $('objective');
    if (UI._obj === text) return;
    UI._obj = text;
    clearTimeout(objT);
    el.classList.add('empty');
    if (!text) return;
    objT = setTimeout(() => { el.textContent = text; el.classList.remove('empty'); }, el.textContent ? 900 : 60);
  };
  let lastPrompt = '';
  UI.prompt = function (text, key) {
    const s = text ? (key || 'E') + '|' + text : '';
    if (s === lastPrompt) return;
    lastPrompt = s;
    const el = $('prompt');
    if (!text) { el.classList.add('hidden'); $('crosshair').classList.remove('active'); return; }
    el.innerHTML = '';
    const b = document.createElement('b');
    b.textContent = key || 'E';
    el.appendChild(b);
    el.appendChild(document.createTextNode(text));
    el.classList.remove('hidden');
    $('crosshair').classList.add('active');
  };
  UI.crosshair = (on) => $('crosshair').classList.toggle('hidden', !on);
  UI.dbg = function (text) {
    const el = $('dbg');
    el.classList.toggle('hidden', !text);
    if (text) el.textContent = text;
  };
  UI.clickHint = (on) => $('clickhint').classList.toggle('hidden', !on);

  // ---------------------------------------------------------------- записки
  UI.noteOpen = false;
  UI.note = function (title, body, onClose) {
    $('note-title').textContent = title;
    const nb = $('note-body');
    nb.innerHTML = '';
    for (const para of body.split('\n\n')) {
      const p = document.createElement('p');
      p.textContent = para;
      nb.appendChild(p);
    }
    $('note').classList.remove('hidden');
    UI.noteOpen = true;
    UI._noteAt = performance.now();
    UI._onNoteClose = onClose || null;
    G.paused = true;
  };
  UI.closeNote = function () {
    if (!UI.noteOpen || performance.now() - UI._noteAt < 250) return;
    $('note').classList.add('hidden');
    UI.noteOpen = false;
    G.paused = false;
    const f = UI._onNoteClose;
    UI._onNoteClose = null;
    if (f) f();
  };
  $('note').addEventListener('mousedown', () => UI.closeNote());

  // ---------------------------------------------------------------- пауза
  UI.pauseOpen = false;
  UI.showPause = function (on) {
    UI.pauseOpen = on;
    $('pause').classList.toggle('hidden', !on);
  };
  UI.onResume = null;
  $('btn-resume').addEventListener('click', () => { if (UI.onResume) UI.onResume(); });
  $('btn-restart').addEventListener('click', () => location.reload());

  // ---------------------------------------------------------------- финал
  UI.ending = function (lines) {
    UI.hud(false);
    const el = $('ending');
    el.classList.remove('hidden');
    const box = $('ending-lines');
    box.innerHTML = '';
    const nodes = lines.map((l) => {
      const d = document.createElement('div');
      d.className = 'line' + (l.cls ? ' ' + l.cls : '');
      d.textContent = l.text;
      box.appendChild(d);
      return d;
    });
    setTimeout(() => $('candle').classList.add('on'), 1200);
    let t = 3200;
    nodes.forEach((n, i) => { setTimeout(() => n.classList.add('on'), t); t += lines[i].delay || 2300; });
    const btn = $('btn-again');
    setTimeout(() => btn.classList.add('on'), t + 2200);
    btn.onclick = () => location.reload();
  };
})();
