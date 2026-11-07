'use strict';
// Главный цикл: рендерер, сборка мира, ввод, пауза, камера, звук.
(function () {
  const G = window.G;
  G.realTime = 0;
  G.paused = false;
  const nextFrame = () => new Promise((r) => setTimeout(r, 16));

  G.boot = async function () {
    const UI = G.ui, A = G.audio, Q = G.params;
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
    } catch (e) {
      console.error(e);
      UI.loading(0, 'WebGL не запустился: ' + ((e && e.message) || e));
      return;
    }
    const canvas = renderer.domElement;
    document.getElementById('game').appendChild(canvas);
    try {
      if (THREE.ColorManagement) THREE.ColorManagement.enabled = false;
      renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
      renderer.setPixelRatio(1);
      G.renderer = renderer;
      const scene = (G.scene = new THREE.Scene());
      const camera = (G.camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.05, 2500));
      camera.rotation.order = 'YXZ';
      const vmScene = new THREE.Scene();
      G.col = new G.ColWorld(4);

      const step = async (pct, msg, fn) => { UI.loading(pct, msg); await nextFrame(); fn(); };
      await step(0.05, 'Тяжёлые веки…', () => G.initMaterials());
      if (G.sky && !G.sky.parent) scene.add(G.sky);
      const post = G.initPost(renderer);
      await step(0.2, 'Палата 312…', () => G.buildHospital(scene));
      await step(0.4, 'Площадь, дорога…', () => G.buildOutside(scene));
      await step(0.6, 'Станция…', () => G.buildPlant(scene));
      await step(0.75, 'Глубже…', () => G.buildFinale(scene));
      await step(0.85, 'Туман…', () => {
        G.flushVegetation(G.out.group);
        if (G.lineSegs && G.lineSegs.length) G.flushLines(G.hosp.group, G.lineSegs, 0x161614);
      });
      const P = (G.player = G.makePlayer());
      const S = G.story;
      await step(0.92, 'Сон…', () => S.init(P, camera, vmScene, scene));

      // ---------------------------------------------------------------- размеры
      G.onResize = function () {
        const w = innerWidth, h = innerHeight;
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        post.scale = G.settings.scale;
        post.resize(w, h);
      };
      addEventListener('resize', G.onResize);
      G.onResize();

      // ---------------------------------------------------------------- шаги
      G.onFootstep = (surf, sprint) => A.sfx.step(G.surfaceAt(P.pos.x, P.pos.z, surf), sprint);

      // ---------------------------------------------------------------- ввод
      const keys = {};
      let mx = 0, my = 0, locked = false, started = false;
      const isLocked = () => document.pointerLockElement === canvas;
      const lock = () => { if (canvas.requestPointerLock) { try { const r = canvas.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch (e) { /* без захвата */ } } };
      function setPause(on) {
        if (on === UI.pauseOpen) return;
        UI.showPause(on);
        G.paused = on || UI.noteOpen;
        if (on) { A.suspend(); A.stopSpeech(); } else A.resume();
      }
      UI.onResume = () => { lock(); setPause(false); };
      addEventListener('keydown', (e) => {
        keys[e.code] = true;
        if (!started) return;
        if (UI.noteOpen && (e.code === 'KeyE' || e.code === 'Escape' || e.code === 'Space')) { UI.closeNote(); e.preventDefault(); return; }
        if (G.paused) return;
        if (e.code === 'KeyE') S.use();
        if (e.code === 'Space') { if (S.cam && S.cam.mode === 'lie') S.use(); e.preventDefault(); }
        if (G.DEBUG && e.code === 'KeyN') P.noclip = !P.noclip;
      });
      addEventListener('keyup', (e) => { keys[e.code] = false; });
      addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
      document.addEventListener('mousemove', (e) => {
        if (!locked) return;
        mx += G.clamp(e.movementX, -250, 250);
        my += G.clamp(e.movementY, -250, 250);
      });
      canvas.addEventListener('mousedown', () => {
        if (!started || S.ended) return;
        if (UI.noteOpen) { UI.closeNote(); return; }
        if (!locked) lock();
      });
      document.addEventListener('pointerlockchange', () => {
        locked = isLocked();
        if (!started || S.ended) return;
        if (locked) setPause(false);
        else if (!UI.noteOpen) setPause(true);
        UI.clickHint(false);
      });

      // ---------------------------------------------------------------- старт
      function start() {
        if (started) return;
        started = true;
        A.init();
        A.resume();
        A.setVolume(G.settings.volume);
        if (A.menu) A.menu.stop(3);
        UI.crosshair(true);
        S.start();
        lock();
        if (!isLocked()) UI.clickHint(true);
        const st = Q.get('stage');
        if (G.DEBUG && st) G.after(0.2, () => S.jump(st));
      }
      UI.hideLoading();
      // музыка меню: браузер даёт звук только после первого клика или клавиши на заставке
      const menuAudio = () => {
        if (started) return;
        A.init(); A.resume(); A.setVolume(G.settings.volume);
        if (A.menu) A.menu.start();
      };
      if (!Q.has('autostart')) for (const ev of ['pointerdown', 'keydown']) window.addEventListener(ev, menuAudio, { once: true });
      if (Q.has('autostart')) start(); else UI.showTitle(start);

      // ---------------------------------------------------------------- отладка
      const up = new THREE.Vector3(), fwd = new THREE.Vector3(), lis = new THREE.Vector3();
      window.__dbg = {
        G, P, S, camera, scene, keys,
        look: (yaw, pitch) => { P.yaw = yaw; P.pitch = pitch; P.lookSmooth.yaw = yaw; P.lookSmooth.pitch = pitch; },
        tp: (x, y, z, yaw, pitch) => P.teleport(x, y, z, yaw, pitch),
        jump: (st) => S.jump(st),
        start,
      };

      // ---------------------------------------------------------------- кадр
      let last = performance.now(), fpsT = 0, fpsN = 0, fps = 0;
      function frame(now) {
        requestAnimationFrame(frame);
        const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
        last = now;
        G.realTime += dt;
        const running = started && !G.paused && !UI.pauseOpen;
        try {
          if (running) {
            G.time += dt;
            G.tickTimers();
            G.tickTweens();
            const input = {
              mx, my,
              f: keys.KeyW || keys.ArrowUp, b: keys.KeyS || keys.ArrowDown,
              l: keys.KeyA || keys.ArrowLeft, r: keys.KeyD || keys.ArrowRight,
              sprint: keys.ShiftLeft || keys.ShiftRight,
              turbo: G.DEBUG && (keys.ControlLeft || keys.ControlRight),
              up: P.noclip && keys.Space, down: P.noclip && keys.KeyC,
            };
            mx = my = 0;
            P.update(dt, input);
            S.update(dt);
            const ov = S.cameraOverride(dt);
            if (ov) {
              camera.position.copy(ov.pos);
              camera.rotation.set(ov.pitch, ov.yaw, ov.roll || 0, 'YXZ');
            } else {
              const ba = P.bobAmt || 0;
              const by = -Math.abs(Math.sin(P.bob * 0.5)) * 0.05 * ba;
              camera.position.set(P.pos.x, P.eyeY + by, P.pos.z);
              camera.rotation.set(P.lookSmooth.pitch, P.lookSmooth.yaw, (P.roll || 0) + Math.cos(P.bob * 0.5) * 0.006 * ba, 'YXZ');
            }
            camera.updateMatrixWorld();
            S.updateVM(dt);
          } else { mx = my = 0; }
          if (G.sky) G.sky.position.copy(camera.position);
          G.U.uTime.value = G.time;
          G.updateLights(camera.position);
          G.glowMat.uniforms.uScale.value = post.rh / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
          fwd.set(0, 0, -1).applyQuaternion(camera.quaternion);
          up.set(0, 1, 0).applyQuaternion(camera.quaternion);
          lis.copy(camera.position);
          A.setListener(lis, fwd, up);
          A.update(dt);
          post.render(scene, camera, vmScene, camera);
          if (G.DEBUG) {
            fpsT += dt; fpsN++;
            if (fpsT > 0.5) { fps = Math.round(fpsN / fpsT); fpsT = 0; fpsN = 0; }
            UI.dbg(fps + ' fps · ' + S.stage + ' · ' + P.pos.x.toFixed(1) + ' ' + P.pos.y.toFixed(2) + ' ' + P.pos.z.toFixed(1) + ' · ' + (S.rate || 0).toFixed(3) + ' мР/ч' + (P.noclip ? ' · noclip' : ''));
          }
        } catch (e) {
          G.reportError(e);
        }
        if (!window.__ready) window.__ready = true;
      }
      requestAnimationFrame(frame);
    } catch (e) {
      G.reportError(e);
      UI.loading(0, 'Ошибка: ' + (e && e.message));
      console.error(e);
    }
  };
})();
