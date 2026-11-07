'use strict';
// Сюжет и режиссура: пробуждение, зелёное свечение в ящике с рассадой, дозиметр, больница,
// чёрный ход, калитка, площадь, дорога к станции, саркофаг, активная зона, статуи, гора черепов.
(function () {
  const G = window.G;
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const S = (G.story = { stage: 'title', flags: {}, sleep: 1, rate: 0.01, dose: 0, geiger: false, dosi: false, H: 0 });
  const A = () => G.audio;
  const UI = () => G.ui;
  const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3();
  const PX = G.PX || 0, PZ = G.PZ || 0; // станция сдвинута к больнице (сразу за парком)
  const C = V(183 + PX, 0, 482 + PZ); // центр 4-го блока
  const once = (k) => (S.flags[k] ? false : (S.flags[k] = true));

  // ================================================================ взаимодействия
  const items = [];
  function item(o) { o.r = o.r || 2.1; o.size = o.size || 0.25; items.push(o); return o; }
  S.items = items;
  S.pick = function (camPos, fwd) {
    let best = null, bestScore = 1e9;
    for (const it of items) {
      if (it.when && !it.when()) continue;
      const pos = typeof it.pos === 'function' ? it.pos() : it.pos;
      tmp.subVectors(pos, camPos);
      const d = tmp.length();
      if (d > it.r || d < 0.05) continue;
      tmp.divideScalar(d);
      const c = tmp.dot(fwd);
      if (c < Math.cos(Math.atan(it.size / d) + 0.08)) continue;
      const hit = G.col.raycast(camPos, tmp, d);
      if (hit < d - (it.pad || 0.4)) continue;
      const score = (1 - c) * 10 + d * 0.15;
      if (score < bestScore) { bestScore = score; best = it; }
    }
    return best;
  };
  function lookingAt(p, ang) {
    tmp.subVectors(p, S.camera.position);
    const d = tmp.length();
    if (d < 1e-3) return true;
    return tmp.divideScalar(d).dot(S.fwd) > Math.cos(ang);
  }
  S.lookingAt = lookingAt;

  // ================================================================ двери
  function openDoor(D, snd) {
    if (D.open) return;
    D.open = true;
    if (D.col) D.col.on = false;
    G.tween(D.mesh.rotation, 'y', D.openAngle, snd === 'gate' ? 2.2 : 1.3, G.ease.out);
    if (D.mesh2) G.after(0.12, () => G.tween(D.mesh2.rotation, 'y', D.openAngle2, 1.5, G.ease.out));
    if (snd === 'gate') A().sfx.gate(D.pos); else A().sfx.door(D.pos, true);
  }

  // ================================================================ инициализация
  S.init = function (player, camera, vmScene, scene) {
    S.player = player;
    S.camera = camera;
    S.scene = scene;
    S.fwd = V(0, 0, -1);
    const H = G.hosp;
    // дозиметр на тумбочке
    const d = G.props.makeDosimeter();
    d.position.copy(H.dosiSpot);
    d.rotation.y = -Math.PI / 2 + 0.35;
    H.group.add(d);
    S.dosiObj = d;
    // рука с дозиметром
    G.mat('skin', { color: 0xb48a70 });
    S.vm = new THREE.Group();
    const hb = new G.Builder();
    hb.box('skin', -0.075, -0.035, -0.03, 0.065, 0.004, 0.08, { sky: 0.55 });
    hb.box('skin', 0.062, -0.01, -0.01, 0.088, 0.045, 0.05, { sky: 0.55 });
    hb.box('robe', -0.07, -0.075, 0.07, 0.07, 0.02, 0.42, { sky: 0.55 });
    hb.build(S.vm);
    S.vm.visible = false;
    vmScene.add(S.vm);
    S.vmTilt = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.95, -0.28, 0.06, 'YXZ'));
    S.vmLift = 0;
    // свет в коридоре
    S.corrLamp = G.addLight({ pos: H.flickerLamp, color: 0xb8c6b2, intensity: 0, range: 8, flicker: 0.75 });
    buildPhantoms(scene);
    defineItems();
    player.bounds = bounds;
  };

  // ================================================================ призраки
  function buildPhantoms(scene) {
    const geo = G.props.phantomGeo().phantom;
    S.phantoms = [];
    const add = (x, y, z, when, o) => {
      const m = new THREE.Mesh(geo, G.mat('phantom'));
      m.position.set(x, y, z);
      m.visible = false;
      m.scale.setScalar((o && o.s) || 1);
      scene.add(m);
      S.phantoms.push(Object.assign({ m, when, gone: false, look: 0, near: 9, lookT: 1.4 }, o || {}));
    };
    const st = (...names) => () => names.indexOf(S.stage) >= 0;
    add(22.7, 6.9, 0.35, () => S.stage === 'hall' && S.flags.wardOpen, { near: 7, lookT: 1.1, onGone: () => { S.corrLamp.on = false; G.after(1.4, () => (S.corrLamp.on = true)); } });
    const O = G.out, ped = O.pedestal, md = O.mounds[0], zf = O.fenceZ;
    add(ped.x, 3.45, ped.z, st('plaza', 'road'), { near: 15, lookT: 3.5 }); // на пустом постаменте
    add(-7, 0, 64, st('plaza', 'road'), { near: 20, lookT: 2 }); // в парке, среди берёз
    add(md[0], 1.3, md[1], st('plaza', 'road'), { near: 24, lookT: 2 }); // на могильнике
    add(18, 0, zf - 7, st('road'), { near: 22, lookT: 1.8 }); // у теплотрассы
    add(78, 0, zf - 4, st('road', 'plant'), { near: 22, lookT: 1.6 }); // у забора станции
    add(-28, 0, zf + 18, st('plant'), { near: 24, lookT: 1.6 }); // на площадке у АБК
    // на уступах каскадной стены саркофага
    add(160 + PX, 12, 430.5 + PZ, st('plant'), { near: 30, lookT: 2.4, s: 1.05 });
    add(171 + PX, 24, 437.5 + PZ, st('plant'), { near: 26, lookT: 2.4, s: 1.05 });
    add(196 + PX, 24, 437.5 + PZ, st('plant'), { near: 26, lookT: 2.4, s: 1.05 });
    add(205 + PX, 36, 444.5 + PZ, st('plant'), { near: 20, lookT: 3, s: 1.05 });
  }
  function updatePhantoms(dt) {
    const cam = S.camera.position;
    for (const ph of S.phantoms) {
      if (ph.gone) continue;
      if (!ph.when()) { ph.m.visible = false; continue; }
      ph.m.visible = true;
      const dx = cam.x - ph.m.position.x, dz = cam.z - ph.m.position.z;
      ph.m.rotation.y = Math.atan2(dx, dz);
      const d = Math.hypot(dx, dz);
      tmp2.copy(ph.m.position); tmp2.y += 1.3;
      if (d < 70 && lookingAt(tmp2, 0.09)) ph.look += dt;
      if (d < ph.near || ph.look > ph.lookT) {
        ph.gone = true;
        ph.m.visible = false;
        A().sfx.whisper(tmp2, 1.3, 0.45);
        glitch(0.35, 0.35);
        if (d < 16) A().sfx.stinger(0.22);
        if (ph.onGone) ph.onGone();
      }
    }
  }
  function glitch(amount, dur) {
    G.fx.glitch = Math.max(G.fx.glitch, amount);
    S.glitchUntil = G.time + dur;
    A().sfx.glitch();
  }

  // ================================================================ предметы
  function defineItems() {
    const H = G.hosp;
    const say = (t, d, st) => UI().say(t, d, st);
    item({ id: 'dosi', pos: () => tmp2.copy(H.dosiSpot).setY(H.dosiSpot.y + 0.03), r: 2.6, size: 0.2, pad: 0.3,
      when: () => !S.dosi, text: () => (S.flags.green ? 'Взять дозиметр' : 'Дозиметр'),
      use: () => {
        if (!S.flags.green) { say('Чей-то дозиметр. Молчит. Выключен?'); return; }
        pickDosimeter();
      } });
    item({ id: 'planter', pos: H.planter, r: 2.7, size: 0.32, pad: 0.3, text: () => 'Ящик с рассадой',
      use: () => say(S.flags.green ? 'Светится изнутри. Как будто там, в земле, что-то дышит.' : 'Рассада. Земля тёплая. Как живая.') });
    item({ id: 'chart', pos: H.chart, r: 1.8, size: 0.16, text: () => 'Карта больного',
      use: () => UI().note('Карта больного', 'Палата 312, койка 1.\n\nПоступил: 26.IV.1986, 04:10.\n\nДиагноз: ОЛБ — зачёркнуто. Сверху другими чернилами: «ВСД».\n\nНазначено: покой. Сон.\n\nВнизу карандашом, другим почерком: «не будите его».') });
    item({ id: 'radio', pos: H.radio, r: 2.0, size: 0.16, text: () => 'Радиоточка',
      use: () => say(S.flags.waltz ? 'Ручка громкости не крутится. Вальс не выключить.' : 'Шипит. Ручка громкости не крутится.') });
    item({ id: 'window', pos: H.window312, r: 2.4, size: 0.7, pad: 0.6, text: () => 'Окно',
      use: () => say('Забор с колючкой. Сразу за ним — такой же корпус, окна в окна. А над его крышей — станция. Совсем рядом.', 5) });
    item({ id: 'sleeper', pos: () => tmp2.set(7.1, 7.6, 2.55), r: 2.4, size: 0.5, pad: 0.6, text: () => (S.flags.sleeperGone ? 'Пустая кровать' : 'Сосед'),
      use: () => say(S.flags.sleeperGone ? 'Одеяло ещё тёплое.' : 'Спит, отвернувшись к стене. Не слышно, как он дышит.') });
    item({ id: 'wardDoor', pos: H.wardDoor.pos, r: 2.2, size: 0.75, pad: 0.6, when: () => !H.wardDoor.open, text: () => 'Дверь',
      use: () => {
        if (!S.dosi) { A().sfx.locked(H.wardDoor.pos); say(S.flags.green ? 'Заперто. Снаружи.' : 'Заперто. Снаружи. Зачем?..'); return; }
        openDoor(H.wardDoor);
        S.flags.wardOpen = true;
        setStage('hall');
      } });
    item({ id: 'stairDoor', pos: H.stairDoor.pos, r: 2.4, size: 0.9, pad: 0.6, when: () => !H.stairDoor.open, text: () => 'Выход на лестницу',
      use: () => openDoor(H.stairDoor) });
    item({ id: 'door313', pos: V(15, 7.9, 1.3), r: 2.2, size: 0.65, pad: 0.8, text: () => 'Палата 313',
      use: () => say('Пусто. Матрасы скатаны. На тумбочке — стакан с водой. Свежей.') });
    for (const [x, z, t] of [[-3, 1.28, '311'], [3, 1.28, 'Процедурная'], [21, 1.28, 'Санузел'], [2.5, -1.28, 'Ординаторская'], [12, -1.28, 'Бельевая'], [19, -1.28, 'Дверь']]) {
      const p = V(x, 7.9, z);
      item({ id: 'locked' + t, pos: p, r: 2.1, size: 0.65, pad: 0.5, text: () => t, use: () => { A().sfx.locked(p); say('Заперто.', 1.6); } });
    }
    item({ id: 'journal', pos: H.journal, r: 1.9, size: 0.2, text: () => 'Журнал дежурств',
      use: () => UI().note('Журнал дежурной смены', '26.IV. 02:40 — со станции поступили шесть пожарных. Рвота, жжение кожи, «металлический вкус во рту». Одежду сняли, сложили в подвал.\n\n03:15 — привезли ещё. Дозиметр в приёмном зашкаливает. Сказано: «облучение» в журнал не писать. Писать «вегетососудистая дистония».\n\n06:00 — всем йодистый калий. Окна закрыть. Больным ничего не объяснять.\n\n27.IV — палата 312: больной не просыпается. Будить не велели.') });
    item({ id: 'calendar', pos: H.calendar, r: 1.9, size: 0.25, text: () => 'Календарь', use: () => say('Апрель восемьдесят шестого. Двадцать шестое обведено.') });
    item({ id: 'nursePhone', pos: V(5.9, 7.75, -3.35), r: 1.9, size: 0.15, when: () => S.flags.phoneRing && !S.flags.phoneAns, text: () => 'Снять трубку', use: () => answerNursePhone() });
    item({ id: 'door1', pos: H.door1, r: 2.2, size: 0.7, text: () => 'Дверь в коридор', use: () => { A().sfx.locked(H.door1); say('Заперто. С той стороны что-то тяжёлое.'); } });
    item({ id: 'barricade', pos: H.barricade, r: 2.2, size: 0.6, text: () => 'Завал', use: () => say('Кровати, стулья, тумбочки. Кто-то не хотел, чтобы сюда входили. Или выходили.') });
    item({ id: 'exitDoor', pos: H.exitDoor.pos, r: 2.3, size: 0.8, pad: 0.6, when: () => !H.exitDoor.open, text: () => 'Выход',
      use: () => { openDoor(H.exitDoor); setStage('yard'); } });
    item({ id: 'bigGate', pos: H.bigGate, r: 3.0, size: 1.0, text: () => 'Ворота', use: () => { A().sfx.metal(H.bigGate, 0.25, 1400); say('Ворота на цепи. Калитка — правее.'); } });
    item({ id: 'wicket', pos: H.wicket.pos, r: 2.4, size: 0.75, pad: 0.6, when: () => !H.wicket.open, text: () => 'Калитка',
      use: () => { openDoor(H.wicket, 'gate'); setStage('plaza'); } });
    const O = G.out;
    item({ id: 'newspaper', pos: O.newspaper, r: 2.0, size: 0.3, text: () => 'Газета за стеклом',
      use: () => UI().note('«Трибуна энергетика»', 'Номер от 25 апреля. Через всю полосу: «ВСЁ ПОД КОНТРОЛЕМ». Ниже — фото смены у пульта четвёртого энергоблока, все улыбаются.\n\nНа полях кто-то вывел шариковой ручкой: «нам ничего не сказали».') });
    item({ id: 'payphone', pos: O.phone, r: 2.0, size: 0.18, when: () => S.flags.payRing && !S.flags.payAns, text: () => 'Снять трубку', use: () => answerPayphone() });
    item({ id: 'pedestal', pos: O.pedestal, r: 4.2, size: 1.2, pad: 1.4, text: () => 'Постамент',
      use: () => say('Табличку сбили. Наверху — два штыря. Для ног. Тех, кто здесь стоял, нет.') });
    item({ id: 'bus', pos: O.bus, r: 3.6, size: 1.2, pad: 1.4, text: () => 'Автобус', use: () => say('Автобусы ждали у подъездов. Говорили — на три дня.') });
    for (const p of G.plant.fireTrucks) item({ id: 'fire', pos: p, r: 3.6, size: 1.4, pad: 1.6, text: () => 'Пожарная машина', use: () => say('Машины первого караула. Их так и не забрали отсюда.') });
    for (const it of G.plant.yardItems || []) item({ id: 'yard_' + it.id, pos: it.pos, r: it.r, size: 1.3, pad: 1.6, text: () => it.name, use: () => say(it.line) });
    for (const p of G.plant.graphite.slice(0, 10)) item({ id: 'graphite', pos: p, r: 1.8, size: 0.3, pad: 0.4, text: () => 'Чёрный брусок', use: () => { say('Графит. С крыши. Его потом сбрасывали лопатами — люди. Руками.', 4); S.spike = 2; } });
  }

  // ================================================================ сцены
  function setStage(st) {
    if (S.stage === st) return;
    S.stage = st;
    S.stageT = G.time;
    const U = UI();
    const H = G.hosp;
    const M = A().music;
    switch (st) {
      case 'hall':
        U.objective('Спустись по лестнице на первый этаж.');
        S.corrLamp.intensity = 0.55;
        S.flags.phoneRing = true;
        G.after(1.5, () => ringNurse());
        break;
      case 'yard':
        U.objective('Направо вдоль корпуса. Потом ещё раз направо.');
        M.stop(5);
        G.after(2.2, () => A().sfx.crow(V(-20, 9, -20)));
        G.after(6, () => A().sfx.crow(V(26, 8, -16)));
        G.after(3.5, () => U.say('Холодно. И тихо. Совсем никого.'));
        break;
      case 'plaza':
        U.objective('Площадь.');
        G.after(1.4, () => vpchCall(() => G.after(1.2, () => announce())));
        break;
      case 'road':
        U.objective('Иди к станции. По дороге, на юг.');
        break;
      case 'plant':
        U.objective('Саркофаг четвёртого блока.');
        break;
      case 'finale':
        U.objective('');
        break;
    }
  }
  S.setStage = setStage;

  // ---------------------------------------------------------------- пробуждение
  // таймеры пробуждения; отладочный прыжок их отменяет
  const wake = (t, fn) => G.after(t, () => { if (!S.skipWake) fn(); });
  S.start = function () {
    const H = G.hosp;
    S.stage = 'wake';
    S.stageT = G.time;
    S.cam = { mode: 'lie' };
    S.lie = { pos: V(11.5, 7.66, 5.62), yaw: Math.PI / 2, pitch: 1.25 };
    const p = S.player;
    p.teleport(10.6, H.FY[2], 4.75, S.lie.yaw, S.lie.pitch);
    p.frozen = true;
    p.lookInertia = 0.9;
    G.fx.fade = 1;
    G.fx.eyelid = 1;
    G.tween(G.fx, 'fade', 0, 4, G.ease.inOut);
    // веки: два тяжёлых моргания
    wake(1.2, () => G.tween(G.fx, 'eyelid', 0.55, 2.2));
    wake(3.6, () => G.tween(G.fx, 'eyelid', 0.95, 0.5));
    wake(4.4, () => G.tween(G.fx, 'eyelid', 0.3, 2.6));
    wake(7.5, () => G.tween(G.fx, 'eyelid', 0.85, 0.4));
    wake(8.1, () => G.tween(G.fx, 'eyelid', 0.0, 2.5));
    // в начале — без музыки: тихое шипение радиоточки и редкие щелчки дозиметра на тумбочке
    const M = A().music;
    M.setPos(H.radio);
    M.setRoll(1.6, 1.15);
    M.setRadio(3000, 0.04);
    M.setPitch(0, 0.1);
    M.setWow(7);
    M.setEcho(0);
    M.wrong = 0;
    M.setVolume(0.55, 6);
    A().state.wind = 0.25;
    A().state.muffle = 0.6;
    A().state.reverb = 0.25;
    S.geigerFaint = true;
    A().state.geigerVol = 0.4;
    A().setGeigerPositional(H.dosiSpot);
    UI().hud(true);
    wake(5.5, () => UI().say('…где я?'));
    wake(10, () => { UI().objective('Встань.'); S.flags.canRise = true; });
  };
  function rise() {
    if (S.cam.mode !== 'lie' || !S.flags.canRise) return;
    S.cam = { mode: 'rise', t: 0, dur: 2.6, fromYaw: S.player.lookSmooth.yaw, fromPitch: S.player.lookSmooth.pitch };
    A().sfx.creak(0.25, V(11, 7.4, 5.6), 0.9, 120);
    UI().objective('');
  }
  S.rise = rise;
  S.cameraOverride = function (dt) {
    const c = S.cam;
    if (!c || c.mode === 'free') return null;
    const p = S.player;
    if (c.mode === 'lie') {
      p.yaw = G.clamp(p.yaw, S.lie.yaw - 1.35, S.lie.yaw + 1.35);
      p.pitch = G.clamp(p.pitch, -0.25, 1.45);
      return { pos: S.lie.pos, yaw: p.lookSmooth.yaw, pitch: p.lookSmooth.pitch, roll: 0.12 };
    }
    if (c.mode === 'rise') {
      c.t += dt;
      const k = G.ease.inOut(G.clamp(c.t / c.dur, 0, 1));
      const yawT = 2.45, pitchT = -0.12;
      const pos = tmp.set(G.lerp(S.lie.pos.x, 10.6, k), G.lerp(S.lie.pos.y, G.hosp.FY[2] + 1.6, k) + Math.sin(k * Math.PI) * 0.15, G.lerp(S.lie.pos.z, 4.75, k));
      const out = { pos, yaw: G.lerp(c.fromYaw, yawT, k), pitch: G.lerp(c.fromPitch, pitchT, k), roll: G.lerp(0.12, 0, k) + Math.sin(k * Math.PI) * 0.08 };
      if (c.t >= c.dur) {
        p.teleport(10.6, G.hosp.FY[2], 4.75, yawT, pitchT);
        p.frozen = false;
        S.cam = { mode: 'free' };
        S.flags.stood = true;
        setStage('ward');
        S.wardT = G.time;
        UI().objective('Осмотрись.');
        // вальс проступает сквозь шипение уже после того, как встал
        G.after(5, () => {
          if (S.stage !== 'ward' && S.stage !== 'hall') return;
          S.flags.waltz = true;
          A().music.start({ bar: 0, fadeIn: 16 });
          A().music.setRadio(3200, 0.016);
        });
        G.after(3, () => UI().say('Палата. Больница?.. Как я сюда попал?'));
        G.after(14, () => hallucinate(0.35, 0.18));
        G.after(31, () => hallucinate(0.6, 0.45));
        G.after(70, () => greenEvent());
      }
      return out;
    }
    if (c.mode === 'end') {
      c.t += dt;
      const k = G.ease.inOut(G.clamp(c.t / 7, 0, 1));
      return { pos: c.pos, yaw: G.lerp(c.yaw, c.yawT, k), pitch: G.lerp(c.pitch, 0.95, k), roll: 0 };
    }
    return null;
  };

  // ---------------------------------------------------------------- зелёное свечение
  function hallucinate(k, dur) {
    if (S.flags.green) return;
    const H = G.hosp;
    S.flags.halluc = true;
    H.greenLight.intensity = k;
    H.uraniumBits.visible = true;
    if (lookingAt(H.planter, 0.7)) UI().say('…показалось?', 2.2);
    A().music.setPitch(-35, 0.3);
    G.after(dur, () => {
      if (S.flags.green) return;
      H.greenLight.intensity = 0;
      H.uraniumBits.visible = false;
      A().music.setPitch(0, 1.5);
    });
  }
  function greenEvent() {
    if (!once('green')) return;
    const H = G.hosp;
    const M = A().music;
    H.uraniumBits.visible = true;
    for (const c of H.uraniumBits.children) { c.scale.setScalar(0.01); G.tween(c.scale, 'x', 1, 3); G.tween(c.scale, 'y', 1, 3); G.tween(c.scale, 'z', 1, 3); }
    H.greenLight.intensity = 0;
    H.greenLight.flicker = 0.12;
    G.tween(H.greenLight, 'intensity', 1.0, 4);
    G.tween(G.fx, 'green', 0.1, 5);
    M.setPitch(-90, 5);
    M.setWow(20);
    M.wrong = 0.1;
    A().sfx.stinger(0.22);
    A().state.tinnitus = 0.35;
    G.after(3, () => (A().state.tinnitus = 0.08));
    G.after(1.6, () => {
      S.geiger = true;
      A().state.geigerVol = 1;
      A().setGeigerPositional(H.dosiSpot);
    });
    G.after(1.0, () => UI().say('Земля в ящике… светится.'));
    G.after(5.0, () => { if (!S.dosi) UI().say('На тумбочке ожил дозиметр.'); });
    G.after(5.5, () => { if (!S.dosi) UI().objective('Возьми дозиметр с тумбочки.'); });
    S.sleep = Math.min(S.sleep, 0.55);
  }
  function pickDosimeter() {
    const H = G.hosp;
    S.dosi = true;
    A().sfx.pickup();
    A().setGeigerPositional(null);
    const d = S.dosiObj;
    d.parent.remove(d);
    d.position.set(-0.005, 0.004, 0.02);
    d.rotation.set(0, 0, 0);
    S.vm.add(d);
    S.vm.visible = true;
    S.vmLift = -0.25;
    G.tween(S, 'vmLift', 0, 0.6, G.ease.out);
    UI().objective('Выйди из палаты.');
    G.after(1.2, () => UI().say('Цифры ползут вверх. От ящика с рассадой.'));
    G.after(4.5, () => { A().sfx.metal(H.wardDoor.pos, 0.2, 3200); UI().say('За дверью щёлкнул замок.'); });
    S.dosiT = G.time;
  }

  // ---------------------------------------------------------------- телефоны и радио
  function ringNurse() {
    if (!S.flags.phoneRing || S.flags.phoneAns) return;
    const p = S.camera.position;
    if (S.stage === 'hall' && p.y > 6) A().sfx.phone(V(5.9, 7.7, -3.35));
    G.after(3.4, ringNurse);
  }
  function answerNursePhone() {
    S.flags.phoneAns = true;
    A().sfx.pickup();
    const st = A().state;
    st.static = 0.5;
    const pos = V(5.9, 7.8, -3.35);
    A().voice(A().PHON.radio(12), pos, 128, 0.22);
    UI().say('«…окна закрыть. Больных не выпускать.»', 3.4, 'radio');
    G.after(3.6, () => { A().voice(A().PHON.radio(12), pos, 120, 0.22); UI().say('«…и никому ничего не говорить. Это не учения.»', 3.6, 'radio'); });
    G.after(7.6, () => { st.static = 0.1; UI().say('Короткие гудки.', 2); });
    G.after(9.5, () => (st.static = 0));
  }
  // запись переговоров диспетчеров 26.IV.1986: от «Алло, это ВПЧ-2?» до «А там люди есть?» — на ней обрывается;
  // эта фраза громче и с большим эхом, которое звенит после обрыва
  function vpchCall(done) {
    if (!once('vpch')) { if (done) done(); return; }
    const st = A().state;
    const info = A().clipInfo('vpch2');
    const subs = (info && info.subs) || [[0, '«Алло, это ВПЧ-2?»'], [1.6, '«Да.»'], [2.1, '«Что у вас там горит?»'], [4.6, '«…взрыв… на главном корпусе…»'], [7.2, '«А там люди есть?»']];
    const live = A().clipReady('vpch2');
    const dur = live ? A().clipDur('vpch2') : 8.6;
    // последняя реплика висит, пока звенит эхо
    const show = (i) => UI().say(subs[i][1], Math.max(1.6, (subs[i + 1] ? subs[i + 1][0] : dur + 1.2) - subs[i][0] + 0.5), 'radio');
    const end = () => { st.static = 0; glitch(0.25, 0.3); G.after(2.8, () => { if (done) done(); }); };
    st.static = 0.2;
    if (live) {
      const k = subs.findIndex(([, text]) => /люди есть/.test(text));
      const boost = k >= 0 ? [[subs[k][0] - 0.12, dur + 0.2, 1.3, 2.2]] : [];
      // субтитры и конец звонка — по часам звука, а не по игровому времени
      const cues = subs.map(([t], i) => [t, () => show(i)]).concat([[dur, end]]);
      A().playClip('vpch2', { gain: 1.15, echo: 0.55, echoFb: 0.52, rev: 0.85, boost, cues });
    } else {
      // пока файла нет — бормотание в трубке с эхом и субтитры
      subs.forEach(([t], i) => G.after(t, () => { A().voice(A().PHON.radio(3 + (i % 3) * 2), null, i % 2 ? 150 : 118, 0.3); show(i); }));
      G.after(dur, end);
    }
  }
  function announce() {
    if (!once('announce')) return;
    const O = G.out;
    const sp = O.speakers;
    const st = A().state;
    const lines = [
      '«Внимание, внимание! Уважаемые товарищи!»',
      '«В связи с аварией на Чернобыльской атомной электростанции…»',
      '«…объявляется временная эвакуация. Возьмите документы и самое необходимое…»',
      '«…на три дня. Сохраняйте спокойствие.»',
    ];
    st.static = 0.18;
    lines.forEach((l, i) => G.after(i * 4.2, () => {
      UI().say(l, 4, 'radio');
      for (const s of sp.slice(0, 2)) A().voice(A().PHON.radio(14), s, 132 - i * 4, 0.5);
    }));
    G.after(17.5, () => {
      st.static = 0;
      UI().objective('К станции — по дороге на юг.');
      const M = A().music;
      M.start({ bar: 8 });
      M.setPos(sp[1]);
      M.setRoll(10, 1);
      M.setEcho(0.5);
      M.setRadio(2100, 0.06);
      M.setPitch(-140, 3);
      M.setWow(16);
      M.wrong = 0.16;
      M.setVolume(0.7, 3);
      A().siren(true, V(C.x + 30, 30, C.z), 0.32);
      G.after(48, () => A().siren(false));
      S.flags.payRing = true;
      ringPay();
    });
  }
  function ringPay() {
    if (!S.flags.payRing || S.flags.payAns) return;
    const d = S.camera.position.distanceTo(G.out.phone);
    if (d < 45) A().sfx.phone(G.out.phone);
    if (d < 120) G.after(3.6, ringPay);
  }
  function answerPayphone() {
    S.flags.payAns = true;
    A().sfx.pickup();
    const st = A().state;
    st.static = 0.6;
    const pos = G.out.phone;
    UI().say('«Алло… Это больница? На станции пожар…»', 3.4, 'radio');
    A().voice(A().PHON.radio(10), pos, 150, 0.2);
    G.after(3.8, () => { UI().say('«…нет. Не пожар. Не говорите никому.»', 3.4, 'radio'); A().voice(A().PHON.radio(10), pos, 140, 0.2); });
    G.after(7.6, () => { st.static = 0.9; glitch(0.4, 0.4); });
    G.after(8.4, () => { st.static = 0; UI().say('Тишина. Даже гудков нет.', 2.6); });
  }

  // ---------------------------------------------------------------- финал
  function enterFinale() {
    if (!once('finale')) return;
    const p = S.player;
    p.frozen = true;
    G.tween(G.fx, 'fade', 1, 0.9);
    A().sfx.boom(0.7);
    A().music.stop(1);
    A().siren(false);
    G.after(1.2, () => {
      G.inFinale = true;
      setStage('finale');
      for (const g of [G.hosp.group, G.out.group, G.plant.group]) g.visible = false;
      G.fin.group.visible = true;
      if (G.sky) G.sky.visible = false;
      const sp = G.fin.spawn;
      p.teleport(sp.pos.x, sp.pos.y, sp.pos.z, sp.yaw, 0);
      S.envNow = null;
      A().state.wind = 0;
      A().state.reverb = 0.7;
      A().state.choir = 0.2;
      A().music.start({ clean: true, vol: 0.28 });
      G.tween(G.fx, 'fade', 0, 3);
      G.after(1.5, () => (p.frozen = false));
      G.after(3, () => UI().say('Тепло. И очень светло внутри головы.', 3.4));
    });
  }
  S.enterFinale = enterFinale;
  const sState = { track: 0, reach: 0, eyes: 0 };
  function updateFinale(dt) {
    const FIN = G.fin;
    const p = S.player;
    const lz = p.pos.z - FIN.F.z, lx = p.pos.x - FIN.F.x;
    const st = A().state;
    tmp.set(p.pos.x, p.eyeY, p.pos.z);
    sState.track = G.damp(sState.track, lz > -21 ? 1 : 0, 1.2, dt);
    sState.reach = G.damp(sState.reach, lz > -10 ? 1 : 0, 0.7, dt);
    sState.eyes = G.damp(sState.eyes, S.flags.speaking ? 1 : lz > -10 ? 0.35 : 0, 2, dt);
    FIN.update(dt, G.time, tmp, S.fwd, sState);
    const dm = Math.hypot(lx, lz - 19);
    st.choir = G.damp(st.choir, G.clamp(0.25 + (40 - dm) / 40, 0.2, 1), 0.5, dt);
    st.heart = 80 + G.clamp((40 - dm) * 1.6, 0, 60);
    st.drone = 0.55;
    st.tinnitus = G.clamp((30 - dm) / 50, 0.05, 0.4);
    if (lz > -9 && once('privet')) {
      const [L, Sx] = FIN.statues;
      S.flags.speaking = true;
      const hp = (s) => tmp2.setFromMatrixPosition(s.head.matrixWorld).clone();
      UI().say('ПРИВЕТ…', 3, 'voice');
      A().voice(A().PHON.privet, hp(L), 84, 0.9);
      A().speak('Привет', 0.1, 0.55, 0.9);
      G.after(2.3, () => {
        UI().say('ИДЁМ С НАМИ.', 3.6, 'voice');
        A().voice(A().PHON.idem, hp(Sx), 68, 0.9);
        A().speak('Идём с нами', 0.05, 0.5, 0.9);
      });
      G.after(6, () => (S.flags.speaking = false));
    }
    if (lz > 0.5 && once('snami')) {
      S.flags.speaking = true;
      UI().say('…с нами…', 2.6, 'voice');
      for (const s of FIN.statues) A().voice(A().PHON.snami, tmp2.setFromMatrixPosition(s.head.matrixWorld).clone(), 60 + Math.random() * 10, 0.55);
      A().sfx.whisper(null, 2.2, 0.5);
      G.after(3, () => (S.flags.speaking = false));
    }
    // статуи поворачиваются следом, когда на них не смотрят
    if (lz > 2.5) {
      for (const s of FIN.statues) {
        tmp2.setFromMatrixPosition(s.root.matrixWorld);
        const want = Math.atan2(p.pos.x - tmp2.x, p.pos.z - tmp2.z);
        tmp2.y += 4;
        if (!lookingAt(tmp2, 0.9)) {
          const before = s.root.rotation.y;
          s.root.rotation.y += G.clamp(G.angDiff(s.root.rotation.y, want), -dt * 1.2, dt * 1.2);
          if (Math.abs(before - s.root.rotation.y) > 1e-3 && Math.random() < dt * 2) A().sfx.groan(tmp2);
        }
      }
    }
    if (dm < 6.6 && S.stage !== 'end') ending();
  }
  function ending() {
    S.stage = 'end';
    const p = S.player;
    p.frozen = true;
    const FIN = G.fin;
    const yawT = Math.atan2(-(FIN.mound.x - p.pos.x), -(FIN.mound.z - p.pos.z));
    S.cam = { mode: 'end', t: 0, pos: V(p.pos.x, p.eyeY, p.pos.z), yaw: p.lookSmooth.yaw, pitch: p.lookSmooth.pitch, yawT: p.lookSmooth.yaw + G.angDiff(p.lookSmooth.yaw, yawT) };
    UI().objective('');
    UI().prompt(null);
    const st = A().state;
    G.tween(G.fx, 'flash', 1, 7, G.ease.in);
    G.tween(st, 'choir', 1, 5);
    st.heart = 0;
    G.after(4, () => { A().music.stop(3); st.drone = 0; st.tinnitus = 0.5; });
    G.after(7.2, () => {
      G.fx.fade = 1;
      G.fx.flash = 0;
      st.choir = 0; st.tinnitus = 0; st.geigerRate = 0; S.geiger = false; st.static = 0;
      A().stopSpeech();
      if (document.pointerLockElement) document.exitPointerLock();
      S.ended = true;
    });
    G.after(8.6, () => {
      A().music.start({ clean: true, vol: 0.22 });
      UI().ending([
        { text: 'В память жертвам,' },
        { text: 'ликвидаторам,' },
        { text: 'пострадавшим от радиации,' },
        { text: 'халатности персонала ЧАЭС' },
        { text: 'и сокрытия информации властями.', delay: 3600 },
        { text: '26 · IV · 1986', cls: 'small gap' },
      ]);
    });
  }

  // ================================================================ радиация
  function rateAt(p) {
    const H = G.hosp;
    if (G.inFinale) {
      const FIN = G.fin;
      const d2 = (p.x - FIN.mound.x) ** 2 + (p.z - FIN.mound.z) ** 2;
      return 4e4 + 6e6 / (d2 + 40);
    }
    let r;
    const inside = p.x > -24 && p.x < 24 && p.z > -7 && p.z < 7;
    if (inside) r = 0.009;
    else {
      const d = Math.max(20, Math.hypot(p.x - C.x, p.z - C.z));
      r = 0.016 + 1.6e7 / Math.pow(d, 3.5); // станция рядом: фон быстро растёт к забору
    }
    if (S.flags.green) {
      const d2 = p.distanceToSquared(H.planter);
      r += 2.5 / (d2 + 0.05);
    }
    if (!inside) {
      for (const g of G.plant.graphite) r += 40 / (p.distanceToSquared(g) + 0.3);
      for (const f of G.plant.fireTrucks) r += 600 / (p.distanceToSquared(f) + 4);
      for (const h of G.plant.hot || []) r += 900 / (p.distanceToSquared(h) + 16); // могильники
      for (const [x, z, rr] of G.out.mounds) r += 60 / ((p.x - x) ** 2 + (p.z - z) ** 2 + rr * rr);
      for (const [x0, z0, x1, z1, add] of G.out.redZones) if (p.x > x0 && p.x < x1 && p.z > z0 && p.z < z1) r += add; // рыжий лес
      const B = G.plant.breach;
      if (B) r += 4000 / (p.distanceToSquared(B.deep) + 30);
      r += 3 / (p.distanceToSquared(G.out.bus) + 3);
    }
    return r;
  }
  S.rateAt = rateAt;

  // ================================================================ окружение (туман, небо) по зонам
  const ENV = {
    day: { fog: [0.6, 0.6, 0.56], den: 0.0065, sky: [0.6, 0.62, 0.6], gnd: [0.24, 0.23, 0.2], sun: [0.32, 0.27, 0.2], top: [0.52, 0.55, 0.55], glow: [0.55, 0.42, 0.26], cloud: [0.5, 0.5, 0.48] },
    plant: { fog: [0.43, 0.46, 0.41], den: 0.0085, sky: [0.44, 0.48, 0.44], gnd: [0.2, 0.2, 0.17], sun: [0.16, 0.12, 0.09], top: [0.34, 0.38, 0.36], glow: [0.4, 0.22, 0.12], cloud: [0.38, 0.4, 0.37] },
    fin: { fog: [0.012, 0.022, 0.014], den: 0.019, sky: [0.36, 0.42, 0.33], gnd: [0.11, 0.13, 0.1], sun: [0, 0, 0], top: [0.05, 0.06, 0.05], glow: [0, 0, 0], cloud: [0, 0, 0] },
  };
  const env = JSON.parse(JSON.stringify(ENV.day));
  function mixEnv(a, b, k, out) {
    for (const key in a) {
      if (typeof a[key] === 'number') out[key] = G.lerp(a[key], b[key], k);
      else for (let i = 0; i < 3; i++) out[key][i] = G.lerp(a[key][i], b[key][i], k);
    }
  }
  const target = JSON.parse(JSON.stringify(ENV.day));
  function updateEnv(dt) {
    if (G.inFinale) mixEnv(ENV.fin, ENV.fin, 0, target);
    else mixEnv(ENV.day, ENV.plant, S.H, target);
    const k = S.envNow === null ? 1 : 1 - Math.exp(-dt * 0.8);
    S.envNow = 1;
    mixEnv(env, target, k, env);
    const U = G.U, SK = G.skyU;
    U.uFogCol.value.setRGB(env.fog[0], env.fog[1], env.fog[2]);
    U.uFogDen.value = env.den;
    U.uSkyCol.value.setRGB(env.sky[0], env.sky[1], env.sky[2]);
    U.uGroundCol.value.setRGB(env.gnd[0], env.gnd[1], env.gnd[2]);
    U.uSunCol.value.setRGB(env.sun[0], env.sun[1], env.sun[2]);
    SK.uSkyTop.value.setRGB(env.top[0], env.top[1], env.top[2]);
    SK.uSunGlow.value.setRGB(env.glow[0], env.glow[1], env.glow[2]);
    SK.uCloudCol.value.setRGB(env.cloud[0], env.cloud[1], env.cloud[2]);
  }

  // ================================================================ границы мира
  function bounds(p) {
    if (G.inFinale) return;
    let hit = false;
    if (p.pos.x < -205) { p.pos.x = -205; hit = true; }
    if (p.pos.x > 305) { p.pos.x = 305; hit = true; }
    if (p.pos.z < -70) { p.pos.z = -70; hit = true; }
    if (p.pos.z > 545 + PZ) { p.pos.z = 545 + PZ; hit = true; }
    if (hit && G.time - (S.boundMsg || -99) > 9) { S.boundMsg = G.time; UI().say('Туман густеет. Дальше — ничего. Станция там.', 3); }
  }

  // ================================================================ кадр
  S.blinkNext = 9;
  S.update = function (dt) {
    if (S.stage === 'title') return;
    const p = S.player, cam = S.camera, H = G.hosp;
    const st = A().state;
    const fx = G.fx;
    S.fwd.set(0, 0, -1).applyQuaternion(cam.quaternion);
    const pos = p.pos;

    // ---- сонливость
    const decay = S.stage === 'wake' ? 0.0 : S.flags.green ? (S.stage === 'ward' ? 0.006 : 0.016) : 0.004;
    S.sleep = Math.max(0, S.sleep - decay * dt);
    const sl = S.sleep;
    fx.blur = G.damp(fx.blur, sl * 0.8 + (S.stage === 'end' ? 0.3 : 0), 2, dt);
    p.speedMul = 0.5 + 0.5 * (1 - sl);
    p.sprintAllowed = sl < 0.45;
    p.lookInertia = sl * 0.85;
    if (S.stage !== 'wake' && S.stage !== 'end' && sl > 0.25 && G.time > S.blinkNext) {
      S.blinkNext = G.time + 8 + Math.random() * 9;
      G.tween(fx, 'eyelid', 0.92 * sl + 0.1, 0.35, G.ease.in, () => G.after(0.25 + sl * 0.5, () => G.tween(fx, 'eyelid', 0, 0.9)));
    }

    // ---- зоны
    const dPlant = G.inFinale ? 0 : Math.hypot(pos.x - C.x, pos.z - C.z);
    const Hn = G.inFinale ? 1 : G.smoothstep(190, 40, dPlant);
    S.H = G.damp(S.H, Hn, 0.6, dt);
    const Hk = S.H;
    if (!G.inFinale) {
      if ((S.stage === 'plaza') && pos.z > 76) setStage('road');
      if ((S.stage === 'road') && pos.z > G.out.fenceZ - 6) setStage('plant');
      if (S.stage === 'plant' && pos.z > G.out.fenceZ + 8 && once('boom')) {
        A().sfx.boom(0.9);
        fx.flash = 0.6; G.tween(fx, 'flash', 0, 2.5);
        glitch(0.6, 0.8);
        G.after(2.5, () => A().sfx.whisper(G.plant.breach.center, 3, 0.7));
        G.after(3.5, () => UI().objective('Иди на свет.'));
        G.after(4.5, () => UI().say('Свет в проломе. Зелёный. Зовёт.', 3.2));
      }
      const B = G.plant.breach;
      if (B && pos.z > B.z0 + 13 && pos.x > B.x0 + 0.3 && pos.x < B.x1 - 0.3 && pos.y < 3) enterFinale();
      // объективы по дороге во двор
      if (S.stage === 'hall' && pos.x < -0.2 && pos.z < -1.4 && once('stairsTop')) {
        UI().objective('Вниз. На первый этаж.');
        for (let i = 0; i < 9; i++) G.after(0.6 + i * 0.42, () => A().sfx.thump(V(-2.2 + (i % 2) * 1.4, 4.5 - i * 0.35, -4), 0.12));
      }
      if (S.stage === 'hall' && pos.y < 4.4 && pos.y > 3.4 && pos.z > -3 && once('barricadeThump')) {
        A().sfx.thump(H.barricade, 0.9);
        glitch(0.25, 0.25);
        G.after(0.5, () => A().sfx.whisper(H.barricade, 1.6, 0.5));
      }
      if (S.stage === 'hall' && pos.y < 1.0 && once('bottom')) UI().objective('Чёрный ход — дверь с табличкой «ВЫХОД».');
      if (S.stage === 'yard' && pos.x > 25.5 && once('eastEnd')) UI().objective('Ещё раз направо — к калитке в заборе.');
      if (S.stage === 'hall' && pos.x > 13.8 && pos.x < 16 && pos.y > 6 && once('door313')) {
        G.tween(H.door313.rotation, 'y', -0.02, 2.4, G.ease.in, () => A().sfx.thump(V(15, 7.9, 1.3), 0.5));
        A().sfx.creak(0.22, V(15, 7.9, 1.3), 2.2, 80);
      }
      if (S.stage === 'road' && Math.abs(pos.z - G.out.pipeArch.z) < 3 && once('arch')) A().sfx.groan(G.out.pipeArch);
      if (S.stage === 'road' && pos.z > G.out.pipeArch.z - 2 && once('musicOff')) A().music.setVolume(0, 6);
    }

    // ---- палата: сосед, дыхание
    if (H.sleeper.visible) {
      H.sleeper.scale.y = 1 + Math.sin(G.time * 1.3) * 0.035;
      if (S.dosi && G.time - S.dosiT > 4 && pos.y > 6) {
        tmp2.set(7.1, 7.5, 2.55);
        if (!lookingAt(tmp2, 1.15)) S.notLook = (S.notLook || 0) + dt; else S.notLook = 0;
        if (S.notLook > 2.5) { H.sleeper.visible = false; H.sleeperEmpty.visible = true; S.flags.sleeperGone = true; }
      }
    } else if (S.flags.sleeperGone && !S.flags.sleeperSeen && pos.y > 6 && pos.z > 1.3) {
      tmp2.set(7.1, 7.4, 2.55);
      if (lookingAt(tmp2, 0.35) && once('sleeperSeen')) { A().sfx.stinger(0.3); G.after(0.6, () => UI().say('…где он?', 2.4)); }
    }
    // взгляд на рассаду запускает свечение
    if (S.stage === 'ward' && !S.flags.green && S.flags.halluc) {
      if (lookingAt(H.planter, 0.17) && pos.distanceTo(H.planter) < 5) S.planterLook = (S.planterLook || 0) + dt; else S.planterLook = 0;
      if (S.planterLook > 1.2) greenEvent();
    }

    // ---- радиация и дозиметр
    tmp.set(pos.x, pos.y + 1.0, pos.z);
    let rate = rateAt(tmp);
    if (S.spike > 0) { rate *= 1 + S.spike * 6; S.spike -= dt; }
    S.rate = rate;
    S.dose += rate * dt / 3600;
    let clicks = 0;
    if (S.geiger) {
      if (S.dosi) clicks = 0.35 + rate * 9;
      else clicks = 0.35 + rateAt(H.dosiSpot) * 9;
    } else if (S.geigerFaint) clicks = 0.45 + rateAt(H.dosiSpot) * 3; // чуть потрескивает с самого начала
    st.geigerRate = S.ended ? 0 : clicks;
    if (S.dosi) {
      const dd = S.dosiObj.userData;
      dd.draw(rate, true);
      const flash = A().ready && Math.abs(A().ctx.currentTime - A().lastClick) < 0.05;
      dd.led.material.color.setHex(flash ? 0xff3020 : 0x401010);
      dd.lcdMat.uniforms.uLight.value = 0.55 + fx.green * 2 + Hk * 0.3;
    }
    const radFx = G.clamp(Math.log10(Math.max(rate, 1e-3) / 0.4) / 3.4, 0, 1) * (G.inFinale ? 0.45 : 0.8);
    fx.rad = G.damp(fx.rad, radFx, 1.5, dt);

    // ---- хоррор-интенсивность возле станции
    if (!G.inFinale) {
      st.heart = Hk > 0.3 ? 64 + Hk * 70 : 0;
      st.drone = Hk * 0.85;
      st.tinnitus = Math.max(st.tinnitus * (1 - dt * 0.2), Hk * Hk * 0.4);
    }
    const warp = G.inFinale ? 0.35 : Math.max(0, Hk - 0.45) * 0.9;
    fx.warp = G.damp(fx.warp, warp, 1, dt);
    G.U.uWarp.value = fx.warp * 0.6;
    fx.double = G.damp(fx.double, Math.max(sl * 0.5, Hk * 0.2), 1.5, dt);
    fx.chroma = 0.6 + Hk * 1.3;
    fx.sat = 0.72 - Hk * 0.18;
    fx.grain = 0.055 + Hk * 0.05;
    fx.bright = G.settings.bright * (G.inFinale ? 1.12 : 1);
    fx.contrast = G.inFinale ? 0.96 : 1.08; // под реактором не давить тени в ноль — объём зала должен читаться
    const greenT = G.inFinale ? 0.22 : S.flags.green && pos.y > 6 && pos.x > 6 && pos.z > 1.3 ? 0.1 : Hk * 0.12;
    if (S.stage !== 'wake') fx.green = G.damp(fx.green, greenT, 0.8, dt);
    if (S.glitchUntil && G.time > S.glitchUntil) { fx.glitch = 0; S.glitchUntil = 0; }
    if (!S.glitchUntil && Hk > 0.35 && Math.random() < dt * Hk * 0.12) glitch(0.25 + Hk * 0.3, 0.12 + Math.random() * 0.25);
    fx.red = G.damp(fx.red, Hk > 0.7 && Math.sin(G.time * 0.9) > 0.92 ? 0.25 : 0, 4, dt);

    // ---- звук по месту
    const inBuilding = !G.inFinale && pos.x > -24 && pos.x < 24 && pos.z > -7 && pos.z < 7;
    const inStair = inBuilding && pos.x < -0.15 && pos.z < -1.35;
    if (!G.inFinale) {
      st.wind = G.damp(st.wind, inBuilding ? 0.25 : 0.75 + Hk * 0.35, 1, dt);
      st.muffle = G.damp(st.muffle, inBuilding ? 0.6 : 0, 2, dt);
      st.reverb = G.damp(st.reverb, inStair ? 0.55 : inBuilding ? 0.28 : 0.12 + Hk * 0.15, 2, dt);
    }
    if (inStair && Math.random() < dt * 0.4) A().sfx.drip(H.dripPos);
    fx.gamma = G.damp(fx.gamma, G.inFinale ? 0.72 : inBuilding ? 0.7 : 0.9, 1.5, dt);
    if (!inBuilding && !G.inFinale && Math.random() < dt * 0.025) A().sfx.crow(V(pos.x + (Math.random() - 0.5) * 80, 12, pos.z + (Math.random() - 0.5) * 80));
    if (Hk > 0.4 && !G.inFinale && Math.random() < dt * 0.05) A().sfx.groan(V(C.x + (Math.random() - 0.5) * 60, 30, C.z - 30));
    if (Hk > 0.25 && !G.inFinale && Math.random() < dt * 0.04 * Hk) A().sfx.whisper(V(pos.x + (Math.random() - 0.5) * 6, pos.y + 1.6, pos.z + (Math.random() - 0.5) * 6), 1.4, 0.25 + Hk * 0.3);

    if (G.plant.update) G.plant.update(G.time);
    // переездные огни
    if (G.out.crossLights) { const on = Math.sin(G.time * 5) > 0; G.out.crossLights[0].setIntensity(on ? 1 : 0.05); G.out.crossLights[1].setIntensity(on ? 0.05 : 1); }
    updatePhantoms(dt);
    if (G.inFinale) updateFinale(dt);
    updateEnv(dt);

    // ---- интерактив
    const busy = S.cam && S.cam.mode !== 'free';
    S.cur = busy || UI().noteOpen ? null : S.pick(cam.position, S.fwd);
    if (S.cam && S.cam.mode === 'lie' && S.flags.canRise) UI().prompt('встать', 'Пробел');
    else UI().prompt(S.cur ? S.cur.text() : null);
  };
  S.use = function () {
    if (S.cam && S.cam.mode === 'lie') { rise(); return; }
    if (S.cur && S.cur.use) S.cur.use();
  };

  // вьюмодель
  S.updateVM = function (dt) {
    if (!S.vm || !S.vm.visible) return;
    const p = S.player, cam = S.camera;
    const bob = p.bob, ba = p.bobAmt;
    tmp.set(0.17 + Math.cos(bob * 0.5) * 0.008 * ba + Math.sin(G.time * 0.6) * 0.004 * S.sleep,
      -0.2 + S.vmLift - Math.abs(Math.sin(bob * 0.5)) * 0.01 * ba,
      -0.37);
    tmp.applyQuaternion(cam.quaternion).add(cam.position);
    S.vm.position.copy(tmp);
    S.vm.quaternion.copy(cam.quaternion).multiply(S.vmTilt);
    S.vm.updateMatrixWorld(true);
  };

  // ================================================================ отладка: прыжок к сцене
  S.jump = function (stage) {
    const p = S.player, H = G.hosp;
    const FY = H.FY;
    if (stage === 'wake') return;
    S.skipWake = true;
    S.cam = { mode: 'free' };
    p.frozen = false;
    p.lookInertia = 0;
    G.tween(G.fx, 'eyelid', 0, 0); G.tween(G.fx, 'fade', 0, 0);
    S.sleep = 0.3;
    S.blinkNext = G.time + 12;
    UI().objective('');
    S.flags.stood = true; S.flags.canRise = true;
    const grab = () => { S.flags.green = true; H.uraniumBits.visible = true; H.greenLight.intensity = 1; S.geiger = true; A().state.geigerVol = 1; if (!S.dosi) pickDosimeter(); };
    if (stage === 'ward') { setStage('ward'); p.teleport(10.6, FY[2], 4.75, 2.45, -0.1); G.after(1, () => hallucinate(0.6, 0.4)); S.flags.halluc = true; return; }
    grab();
    S.sleep = 0.3;
    if (stage === 'hall') { openDoor(H.wardDoor); S.flags.wardOpen = true; setStage('hall'); p.teleport(9, FY[2], 0.2, Math.PI / 2, 0); return; }
    openDoor(H.wardDoor); openDoor(H.stairDoor); openDoor(H.exitDoor);
    A().music.stop(0.5);
    const at = {
      yard: [-2.2, 0, -9, 0, 'yard'], plaza: [29.3, 0.04, 24, Math.PI, 'plaza'], road: [46, 0.03, 78, Math.PI, 'road'],
      plant: [46, 0.03, G.out.fenceZ + 4, Math.PI, 'plant'], breach: [183 + PX, 0.03, 417 + PZ, Math.PI, 'plant'],
    }[stage];
    if (at) {
      if (at[4] !== 'yard') openDoor(H.wicket, 'gate');
      setStage(at[4]);
      p.teleport(at[0], at[1], at[2], at[3], 0);
      return;
    }
    if (stage === 'finale' || stage === 'statues') {
      enterFinale();
      if (stage === 'statues') G.after(1.4, () => { const w = G.fin.w(0, 0, -12); p.teleport(w.x, w.y, w.z, Math.PI, 0.1); });
    }
  };
})();
