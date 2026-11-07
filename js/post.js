'use strict';
// Ретро-постобработка: рендер в низкое разрешение, цветокоррекция, зерно, виньетка,
// «радиационные» белые точки (как на плёнке у ЧАЭС), сонное размытие, веки, хоррор-искажения.
(function () {
  const G = window.G;

  G.fx = {
    blur: 0, // сонливость 0..1
    double: 0, // двоение
    rad: 0, // точки от радиации 0..1
    warp: 0, // волны по экрану
    eyelid: 0, // 0 открыты .. 1 закрыты
    flash: 0, // белая вспышка
    fade: 1, // чёрный 1 = полностью
    green: 0, // зелёный оттенок
    invert: 0,
    sat: 0.72,
    contrast: 1.08,
    bright: 1.0,
    grain: 0.055,
    chroma: 0.6,
    vignette: 1.0,
    glitch: 0, // цифровые разрывы
    red: 0,
    gamma: 0.85, // <1 поднимает тени
    tint: { r: 1.0, g: 0.98, b: 0.9 },
  };

  G.initPost = function (renderer) {
    const P = {};
    P.renderer = renderer;
    P.scale = 0.5;
    P.rt = new THREE.WebGLRenderTarget(4, 4, {
      minFilter: THREE.LinearMipmapLinearFilter,
      magFilter: THREE.NearestFilter,
      generateMipmaps: true,
      depthBuffer: true,
      type: THREE.UnsignedByteType,
    });
    const U = {
      tScene: { value: P.rt.texture },
      uRes: { value: new THREE.Vector2(4, 4) },
      uTime: { value: 0 },
      uBlur: { value: 0 }, uDouble: { value: 0 }, uRad: { value: 0 }, uWarp: { value: 0 },
      uEyelid: { value: 0 }, uFlash: { value: 0 }, uFade: { value: 0 }, uGreen: { value: 0 },
      uInvert: { value: 0 }, uSat: { value: 1 }, uContrast: { value: 1 }, uBright: { value: 1 },
      uGrain: { value: 0.05 }, uChroma: { value: 0.5 }, uVignette: { value: 1 }, uGlitch: { value: 0 },
      uRed: { value: 0 }, uGamma: { value: 1 }, uTint: { value: new THREE.Color(1, 1, 1) },
    };
    P.U = U;
    const mat = new THREE.ShaderMaterial({
      uniforms: U,
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: `
        uniform sampler2D tScene; uniform vec2 uRes; uniform float uTime;
        uniform float uBlur, uDouble, uRad, uWarp, uEyelid, uFlash, uFade, uGreen, uInvert, uSat, uContrast, uBright, uGrain, uChroma, uVignette, uGlitch, uRed, uGamma;
        uniform vec3 uTint;
        varying vec2 vUv;
        float h12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
        vec3 samp(vec2 uv, float ca, vec2 c){
          vec3 col;
          col.r = texture(tScene, uv + c * ca).r;
          col.g = texture(tScene, uv).g;
          col.b = texture(tScene, uv - c * ca).b;
          return col;
        }
        void main(){
          vec2 uv = vUv;
          vec2 c = uv - 0.5;
          // лёгкая бочка
          uv = 0.5 + c * (1.0 + 0.035 * dot(c, c));
          // волны
          if (uWarp > 0.0) {
            uv.x += sin(uv.y * 18.0 + uTime * 2.6) * 0.006 * uWarp;
            uv.y += sin(uv.x * 14.0 - uTime * 2.1) * 0.004 * uWarp;
          }
          // цифровые разрывы
          if (uGlitch > 0.0) {
            float band = floor(uv.y * 24.0 + floor(uTime * 15.0) * 3.0);
            float r = h12(vec2(band, floor(uTime * 15.0)));
            if (r < uGlitch * 0.35) uv.x += (h12(vec2(band, 7.0)) - 0.5) * 0.12 * uGlitch;
          }
          float ca = uChroma * (0.0012 + 0.006 * dot(c, c)) + uGlitch * 0.004;
          vec3 col = samp(uv, ca, c);
          // сонное размытие (мип-уровни)
          if (uBlur > 0.0) {
            vec3 b1 = textureLod(tScene, uv, 2.5).rgb;
            vec3 b2 = textureLod(tScene, uv, 4.0).rgb;
            float edge = smoothstep(0.1, 0.55, length(c));
            col = mix(col, mix(b1, b2, 0.5), clamp(uBlur * (0.55 + edge), 0.0, 1.0));
          }
          if (uDouble > 0.0) {
            vec2 o = vec2(0.014 + 0.006 * sin(uTime * 1.3), 0.004 * cos(uTime * 0.9)) * uDouble;
            vec3 d = texture(tScene, uv + o).rgb;
            col = mix(col, (col + d) * 0.5, uDouble);
          }
          // мягкое свечение ярких мест
          vec3 glow = textureLod(tScene, uv, 3.5).rgb;
          col += max(glow - 0.55, 0.0) * 0.7;
          // цвет
          float l = dot(col, vec3(0.299, 0.587, 0.114));
          col = mix(vec3(l), col, uSat);
          col = (col - 0.5) * uContrast + 0.5;
          col *= uTint * uBright;
          col = pow(max(col, vec3(0.0)), vec3(uGamma));
          col += vec3(0.018, 0.024, 0.014) * (1.0 - l); // зеленоватые тени
          col = mix(col, vec3(l * 0.55, l * 1.25 + 0.03, l * 0.45), uGreen);
          col = mix(col, vec3(l * 1.3, l * 0.3, l * 0.25), uRed);
          col = mix(col, vec3(1.0) - col, uInvert);
          // виньетка
          float v = smoothstep(0.95, 0.28, length(c * vec2(1.0, 1.15)));
          col *= mix(1.0, v, 0.75 * uVignette);
          // зерно
          vec2 px = floor(vUv * uRes);
          float n = h12(px + fract(uTime * 7.13) * 431.0) - 0.5;
          col += n * uGrain * (0.6 + (1.0 - l));
          // радиационные «искры» как на плёнке
          if (uRad > 0.0) {
            float fr = floor(uTime * 30.0);
            float h = h12(px * 0.731 + fr * vec2(17.13, 31.71));
            float th = 1.0 - uRad * 0.0045;
            if (h > th) col = mix(col, vec3(1.0), 0.85);
            float h2 = h12(floor(vUv * uRes * 0.5) + fr * vec2(3.1, 7.7));
            if (h2 > 1.0 - uRad * 0.0012) col = vec3(0.95, 1.0, 0.92);
            // редкие полосы
            float s = h12(vec2(floor(vUv.y * uRes.y), fr));
            if (s > 1.0 - uRad * 0.0009) col += 0.25;
          }
          // лёгкая постеризация с дизерингом
          float dith = (h12(px + 0.5) - 0.5) / 48.0;
          col = floor((col + dith) * 48.0 + 0.5) / 48.0;
          // веки
          if (uEyelid > 0.0) {
            float y = abs(vUv.y - 0.5) * 2.0;
            float curve = 1.0 - pow(abs(vUv.x - 0.5) * 2.0, 2.0) * 0.35;
            float open = (1.0 - uEyelid) * curve;
            float lid = smoothstep(open - 0.12, open + 0.02, y);
            col *= 1.0 - lid;
          }
          col = mix(col, vec3(1.0), uFlash);
          col *= 1.0 - uFade;
          gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
        }`,
      depthTest: false,
      depthWrite: false,
    });
    P.quadScene = new THREE.Scene();
    P.quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const tri = new THREE.BufferGeometry();
    tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    tri.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
    const q = new THREE.Mesh(tri, mat);
    q.frustumCulled = false;
    P.quadScene.add(q);

    P.resize = function (w, h) {
      const s = P.scale;
      const rw = Math.max(64, Math.floor(w * s)), rh = Math.max(48, Math.floor(h * s));
      P.rt.setSize(rw, rh);
      U.uRes.value.set(rw, rh);
      P.rw = rw; P.rh = rh;
    };

    P.render = function (scene, camera, vmScene, vmCamera) {
      const r = P.renderer;
      r.setRenderTarget(P.rt);
      r.autoClear = true;
      r.render(scene, camera);
      if (vmScene) {
        r.autoClear = false;
        r.clearDepth();
        r.render(vmScene, vmCamera);
        r.autoClear = true;
      }
      r.setRenderTarget(null);
      const f = G.fx;
      U.uTime.value = G.realTime || 0;
      U.uBlur.value = f.blur; U.uDouble.value = f.double; U.uRad.value = f.rad; U.uWarp.value = f.warp;
      U.uEyelid.value = f.eyelid; U.uFlash.value = f.flash; U.uFade.value = f.fade; U.uGreen.value = f.green;
      U.uInvert.value = f.invert; U.uSat.value = f.sat; U.uContrast.value = f.contrast; U.uBright.value = f.bright;
      U.uGrain.value = f.grain * G.settings.retroGrain; U.uChroma.value = f.chroma; U.uVignette.value = f.vignette;
      U.uGlitch.value = f.glitch; U.uRed.value = f.red; U.uGamma.value = f.gamma; U.uTint.value.copy(f.tint);
      r.render(P.quadScene, P.quadCam);
    };
    return P;
  };
})();
