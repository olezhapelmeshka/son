'use strict';
// Единый шейдер мира: полусферический свет + «запечённая» видимость неба на вершинах,
// до 8 динамических точечных источников, туман, ветер, хоррор-деформация.
(function () {
  const G = window.G;
  const MAX_L = 8;

  G.initMaterials = function () {
    const U = (G.U = {
      uTime: { value: 0 },
      uSkyCol: { value: new THREE.Color(0.6, 0.62, 0.6) },
      uGroundCol: { value: new THREE.Color(0.24, 0.23, 0.2) },
      uSunDir: { value: new THREE.Vector3(-0.75, 0.32, 0.25).normalize() },
      uSunCol: { value: new THREE.Color(0.32, 0.27, 0.2) },
      uFogCol: { value: new THREE.Color(0.6, 0.6, 0.56) },
      uFogDen: { value: 0.0065 },
      uWind: { value: 1 },
      uWarp: { value: 0 },
      uLPos: { value: Array.from({ length: MAX_L }, () => new THREE.Vector4()) },
      uLCol: { value: Array.from({ length: MAX_L }, () => new THREE.Vector4()) },
      uLDir: { value: Array.from({ length: MAX_L }, () => new THREE.Vector4()) },
    });

    const VS = /* glsl */ `
      attribute float aSky;
      #ifdef WIND
      attribute float aWind;
      #endif
      uniform float uTime;
      uniform float uWind;
      uniform float uWarp;
      varying vec3 vN;
      varying vec3 vWP;
      varying vec2 vUv;
      varying vec3 vCol;
      varying float vSky;
      void main() {
        vec4 lp = vec4(position, 1.0);
        vec3 ln = normal;
        #ifdef USE_INSTANCING
          lp = instanceMatrix * lp;
          ln = mat3(instanceMatrix) * ln;
        #endif
        vec4 wp = modelMatrix * lp;
        vec3 wn = mat3(modelMatrix) * ln;
        #ifdef WIND
          float w = aWind * uWind;
          float ph = wp.x * 0.45 + wp.z * 0.37;
          wp.x += (sin(uTime * 1.6 + ph) * 0.6 + sin(uTime * 3.7 + ph * 2.1) * 0.25) * 0.12 * w;
          wp.z += cos(uTime * 1.3 + ph * 1.3) * 0.6 * 0.09 * w;
          wp.y += sin(uTime * 2.3 + ph) * 0.02 * w;
        #endif
        if (uWarp > 0.0) {
          vec3 rel = wp.xyz - cameraPosition;
          float d = length(rel.xz);
          float k = uWarp * smoothstep(2.0, 18.0, d);
          wp.y += sin(d * 0.32 - uTime * 1.7) * 0.35 * k;
          wp.x += sin(wp.y * 0.25 + uTime * 1.1 + wp.z * 0.05) * 0.4 * k;
          wp.z += cos(wp.y * 0.21 + uTime * 0.9 + wp.x * 0.05) * 0.4 * k;
        }
        vWP = wp.xyz;
        vN = wn;
        vUv = uv;
        vSky = aSky;
        #ifdef USE_COLOR
          vCol = color;
        #else
          vCol = vec3(1.0);
        #endif
        #ifdef USE_INSTANCING_COLOR
          vCol *= instanceColor;
        #endif
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`;

    const FS = /* glsl */ `
      uniform sampler2D map;
      uniform sampler2D map2;
      uniform vec3 color;
      uniform vec3 emissive;
      uniform float opacity;
      uniform float alphaTest;
      uniform float fogMul;
      uniform float spec;
      uniform float shin;
      uniform float worldUV;
      uniform vec3 uSkyCol;
      uniform vec3 uGroundCol;
      uniform vec3 uSunDir;
      uniform vec3 uSunCol;
      uniform vec3 uFogCol;
      uniform float uFogDen;
      uniform float uTime;
      uniform vec4 uLPos[${MAX_L}];
      uniform vec4 uLCol[${MAX_L}];
      uniform vec4 uLDir[${MAX_L}];
      varying vec3 vN;
      varying vec3 vWP;
      varying vec2 vUv;
      varying vec3 vCol;
      varying float vSky;

      float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
      float vnoise(vec2 p) {
        vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x), mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x), u.y);
      }
      vec3 skyRefl(vec3 d) { return mix(uFogCol * 0.85, uSkyCol * 1.1, smoothstep(-0.15, 0.6, d.y)); }

      void main() {
        vec2 uv = vUv;
        #ifdef WORLD_UV
          uv = vWP.xz * worldUV;
        #endif
        vec4 tex = vec4(1.0);
        #ifdef USE_MAP
          tex = texture2D(map, uv);
        #endif
        #ifdef GROUND
          float gn = vnoise(vWP.xz * 0.045) * 0.65 + vnoise(vWP.xz * 0.23 + 13.0) * 0.35;
          vec4 t2 = texture2D(map2, uv * 1.37);
          tex = mix(tex, t2, smoothstep(0.5, 0.66, gn));
        #endif
        float alpha = tex.a * opacity;
        #ifdef ALPHA_TEST
          if (alpha < alphaTest) discard;
        #endif
        vec3 base = tex.rgb * color * vCol;
        vec3 col;
        #ifdef UNLIT
          col = base;
        #else
          vec3 N = normalize(vN);
          #ifdef DOUBLE
            N = gl_FrontFacing ? N : -N;
          #endif
          vec3 V = normalize(cameraPosition - vWP);
          float sky = vSky;
          vec3 light = mix(uGroundCol, uSkyCol, N.y * 0.5 + 0.5) * sky;
          light += uSunCol * max(dot(N, uSunDir), 0.0) * sky;
          vec3 specAcc = vec3(0.0);
          if (spec > 0.0) {
            vec3 H = normalize(uSunDir + V);
            specAcc += uSunCol * pow(max(dot(N, H), 0.0), shin) * sky;
          }
          for (int i = 0; i < ${MAX_L}; i++) {
            vec4 lp = uLPos[i];
            if (lp.w <= 0.0) continue;
            vec3 Lv = lp.xyz - vWP;
            float d = length(Lv);
            if (d >= lp.w) continue;
            vec3 L = Lv / max(d, 1e-4);
            float att = 1.0 - d / lp.w;
            att *= att;
            float lam = max(dot(N, L), 0.0) * 0.85 + 0.15;
            vec4 ld = uLDir[i];
            float cone = 1.0;
            if (ld.w > 0.0) cone = pow(max(dot(-L, ld.xyz), 0.0), ld.w);
            vec3 lc = uLCol[i].rgb * att * cone;
            light += lc * lam;
            if (spec > 0.0) {
              vec3 H = normalize(L + V);
              specAcc += lc * pow(max(dot(N, H), 0.0), shin);
            }
          }
          col = base * light;
          #ifdef GLASS
            float fr = 0.25 + 0.75 * pow(1.0 - max(dot(N, V), 0.0), 3.0);
            vec3 R2 = reflect(-V, N);
            col = mix(col, skyRefl(R2) * (0.35 + 0.65 * sky), fr * spec);
            alpha = mix(alpha, 1.0, fr * 0.5 * spec);
          #else
            if (spec > 0.0) {
              float fres = pow(1.0 - max(dot(N, V), 0.0), 4.0);
              col += specAcc * spec + skyRefl(reflect(-V, N)) * fres * spec * 0.3 * sky;
            }
          #endif
        #endif
        col += emissive;
        float dist = length(vWP - cameraPosition);
        float fd = uFogDen * fogMul * dist;
        float fogF = 1.0 - exp(-fd * fd);
        #ifdef ADDITIVE
          col *= 1.0 - fogF;
        #else
          col = mix(col, uFogCol, fogF);
        #endif
        gl_FragColor = vec4(col, alpha);
      }`;

    const cache = {};
    // o: map, map2, color, emissive, opacity, alphaTest, fogMul, spec, shin, worldUV,
    //    transparent, side ('double'), unlit, glass, wind, ground, additive, depthWrite
    G.mat = function (name, o) {
      if (cache[name]) return cache[name];
      if (!o) throw new Error('Материал не описан: ' + name);
      const defines = {};
      const uni = {
        map: { value: null },
        map2: { value: null },
        color: { value: new THREE.Color(o.color !== undefined ? o.color : 0xffffff) },
        emissive: { value: new THREE.Color(o.emissive !== undefined ? o.emissive : 0x000000) },
        opacity: { value: o.opacity !== undefined ? o.opacity : 1 },
        alphaTest: { value: o.alphaTest || 0 },
        fogMul: { value: o.fogMul !== undefined ? o.fogMul : 1 },
        spec: { value: o.spec || 0 },
        shin: { value: o.shin || 24 },
        worldUV: { value: o.worldUV || 0 },
      };
      for (const k in U) uni[k] = U[k];
      if (o.map) { uni.map.value = typeof o.map === 'string' ? G.tex.get(o.map) : o.map; defines.USE_MAP = ''; }
      if (o.ground) { uni.map2.value = G.tex.get(o.ground); defines.GROUND = ''; }
      if (o.worldUV) defines.WORLD_UV = '';
      if (o.alphaTest) defines.ALPHA_TEST = '';
      if (o.unlit) defines.UNLIT = '';
      if (o.glass) defines.GLASS = '';
      if (o.wind) defines.WIND = '';
      if (o.side === 'double') defines.DOUBLE = '';
      if (o.additive) defines.ADDITIVE = '';
      const m = new THREE.ShaderMaterial({
        name,
        uniforms: uni,
        vertexShader: VS,
        fragmentShader: FS,
        defines,
        vertexColors: true,
        transparent: !!(o.transparent || o.additive),
        depthWrite: o.depthWrite !== undefined ? o.depthWrite : !(o.transparent || o.additive),
        side: o.side === 'double' ? THREE.DoubleSide : o.side === 'back' ? THREE.BackSide : THREE.FrontSide,
        blending: o.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
        polygonOffset: !!o.polyOffset,
        polygonOffsetFactor: o.polyOffset ? -1 : 0,
        polygonOffsetUnits: o.polyOffset ? -2 : 0,
      });
      m.userData.wind = !!o.wind;
      cache[name] = m;
      return m;
    };
    G.matExists = (name) => !!cache[name];

    defineMaterials();
    initSky();
    initGlowShader();
  };

  // Каталог материалов мира
  function defineMaterials() {
    const M = G.mat;
    // интерьер
    M('wallGreen', { map: 'wallGreen' });
    M('wallCorr', { map: 'wallBlue' });
    M('whitewash', { map: 'whitewash' });
    M('ceiling', { map: 'ceiling' });
    M('floorBoards', { map: 'floorBoards', spec: 0.15, shin: 30 });
    M('lino', { map: 'lino', spec: 0.25, shin: 40 });
    M('terrazzo', { map: 'terrazzo', spec: 0.2, shin: 40 });
    M('tilesWhite', { map: 'tilesWhite', spec: 0.4, shin: 50 });
    M('concrete', { map: 'concrete' });
    M('concreteDark', { map: 'concreteDark' });
    M('veneer', { map: 'veneer', spec: 0.7, shin: 46 });
    M('paintWhite', { map: 'metal', color: 0xd8d6cc, spec: 0.3, shin: 30 });
    M('paintCream', { map: 'metal', color: 0xd9ceb0, spec: 0.25, shin: 30 });
    M('bedFrame', { map: 'metal', color: 0xc9cbc4, spec: 0.5, shin: 40 });
    M('chrome', { map: 'metal', color: 0x9a9c98, spec: 0.9, shin: 60 });
    M('darkMetal', { map: 'metal', color: 0x4a4c48, spec: 0.3, shin: 30 });
    M('sheet', { map: 'sheet' });
    M('blanket', { map: 'blanket' });
    M('mattress', { map: 'mattress' });
    M('pillow', { map: 'sheet', color: 0xe6e3d8 });
    M('soil', { map: 'soil' });
    M('sprout', { color: 0x6f9a3c, side: 'double' });
    M('planterWood', { map: 'planks', color: 0x9a8a70 });
    M('doorPaint', { map: 'metal', color: 0xd4d0c2, spec: 0.2 });
    M('frameWhite', { map: 'metal', color: 0xcfcbbd });
    M('glassIn', { map: 'glassDirty', transparent: true, glass: true, spec: 0.25, side: 'double', depthWrite: false });
    M('glassFrost', { color: 0xb8c0b6, opacity: 0.82, transparent: true, glass: true, spec: 0.2 });
    M('glassOut', { color: 0x0d100f, glass: true, spec: 0.85 });
    M('glassOutBroken', { color: 0x050606, glass: true, spec: 0.25 });
    M('plastic', { map: 'radGrille' });
    M('plasticDark', { color: 0x2c2a26, spec: 0.3 });
    M('lampGlass', { color: 0xe8e6dc, spec: 0.5 });
    M('rubber', { map: 'rubber' });
    M('cloth', { map: 'cloth', side: 'double' });
    M('robe', { map: 'cloth', color: 0x8fa0b8, side: 'double' });
    M('paper', { color: 0xddd6c0 });
    M('woodDark', { map: 'veneer', color: 0x8a6f5a });
    M('planks', { map: 'planks' });
    M('radiator', { map: 'metal', color: 0xcfc8b0, spec: 0.2 });
    M('dosiBody', { map: 'metal', color: 0x5d6b4a, spec: 0.35, shin: 30 });
    M('black', { color: 0x111111 });
    // фасады и улица
    M('facade', { map: 'facade' });
    M('plinth', { map: 'plinth' });
    M('brick', { map: 'brickSilicate' });
    M('roof', { map: 'roof' });
    M('fence', { map: 'fence' });
    M('asphalt', { map: 'asphalt', spec: 0.08, shin: 20 });
    M('ground', { map: 'grass', ground: 'dirt', worldUV: 0.25 });
    M('dirt', { map: 'dirt' });
    M('curb', { map: 'concrete', color: 0xb0aea4 });
    M('birchBark', { map: 'birchBark' });
    M('pineBark', { map: 'pineBark' });
    M('leaves', { map: 'leaves', alphaTest: 0.5, side: 'double', wind: true });
    M('needles', { map: 'needles', alphaTest: 0.45, side: 'double', wind: true });
    M('needlesRed', { map: 'needles', color: 0xd68a52, alphaTest: 0.45, side: 'double', wind: true });
    M('grassTuft', { map: 'grassTuft', alphaTest: 0.45, side: 'double', wind: true });
    M('metal', { map: 'metal' });
    M('rust', { map: 'rust' });
    M('paintGreen', { map: 'metal', color: 0x4f6a4a });
    M('paintRed', { map: 'metal', color: 0xa8392c, spec: 0.2 });
    M('paintYellow', { map: 'metal', color: 0xc9a542, spec: 0.15 });
    M('paintBlue', { map: 'metal', color: 0x4a6a8a, spec: 0.15 });
    M('paintBus', { map: 'metal', color: 0xc8a050, spec: 0.15 });
    M('paintKhaki', { map: 'metal', color: 0x6d7352 });
    M('paintGray', { map: 'metal', color: 0x8a8c86 });
    M('wire', { color: 0x2a2826 });
    M('laundry', { map: 'sheet', side: 'double', wind: true });
    // станция
    M('plantWall', { map: 'plantWall', fogMul: 0.42 });
    M('plantDark', { map: 'concreteDark', fogMul: 0.42 });
    M('sarco', { map: 'sarcophagus', fogMul: 0.4 });
    M('sarcoNear', { map: 'sarcophagus' });
    M('stackWhite', { map: 'metal', color: 0xd8d6cc, fogMul: 0.32 });
    M('stackRed', { map: 'metal', color: 0xa0352a, fogMul: 0.32 });
    M('lattice', { color: 0x5e605c, fogMul: 0.32 });
    M('plantGlass', { color: 0x1a1e1c, glass: true, spec: 0.5, fogMul: 0.42 });
    M('farConcrete', { map: 'concrete', fogMul: 0.3 });
    M('farDark', { color: 0x4d4f4a, fogMul: 0.3 });
    M('farYellow', { map: 'metal', color: 0xa88c3a, fogMul: 0.35 });
    M('redLamp', { color: 0xff3020, unlit: true, fogMul: 0.15 });
    M('letters', { map: 'letters_plant', transparent: true, alphaTest: 0.3, fogMul: 0.5, side: 'double' });
    M('slogan', { map: 'slogan', transparent: true, alphaTest: 0.3, side: 'double' });
    // зелёное
    M('uranium', { map: 'uranium', color: 0xb0ff80, unlit: true });
    M('uraniumDim', { map: 'uranium', color: 0x80c060, unlit: true });
    M('corium', { map: 'corium', spec: 0.4, shin: 20 });
    M('graphite', { map: 'graphite', spec: 0.3, shin: 30 });
    M('bone', { map: 'bone' });
    M('bronze', { map: 'bronze', spec: 0.45, shin: 26 });
    M('helmet', { map: 'metal', color: 0x3e3a34, spec: 0.4, shin: 30 });
    M('boot', { map: 'rubber', color: 0x8a8a8a, spec: 0.3 });
    M('gasmask', { map: 'rubber', color: 0xa0a49c, spec: 0.2 });
    M('lens', { color: 0x223028, spec: 0.9, shin: 60 });
    M('phantom', { color: 0x050605, unlit: true, transparent: true, opacity: 0.88 });
    // таблички
    const signs = ['plate_312', 'plate_311', 'plate_313', 'plate_proc', 'plate_ord', 'plate_wc', 'plate_linen', 'sign_post', 'sign_quiet',
      'sign_stop', 'sign_rad', 'sign_burial', 'poster_atom', 'calendar', 'newspaper', 'chart', 'journal', 'ped_lenin', 'ped_stalin', 'kiosk',
      'sign_busstop', 'mosaic', 'sign_cell', 'sign_puso', 'sign_dirty'];
    for (const s of signs) M(s, { map: s, polyOffset: true });
    // световое табло «ВЫХОД» — светится само, слегка зелёным
    M('sign_exit', { map: 'sign_exit', color: 0xd8ffe0, unlit: true, polyOffset: true, fogMul: 0.5 });
    for (const s of ['sign_floor3', 'sign_floor2', 'sign_floor1']) M(s, { map: s, transparent: true, alphaTest: 0.3, polyOffset: true });
  }

  // ---------------------------------------------------------------- небо
  function initSky() {
    const S = (G.skyU = {
      uFogCol: G.U.uFogCol,
      uSunDir: G.U.uSunDir,
      uTime: G.U.uTime,
      uSkyTop: { value: new THREE.Color(0.52, 0.55, 0.55) },
      uSunGlow: { value: new THREE.Color(0.55, 0.42, 0.26) },
      uCloudCol: { value: new THREE.Color(0.5, 0.5, 0.48) },
      uCloudAmt: { value: 0.85 },
    });
    const mat = new THREE.ShaderMaterial({
      uniforms: S,
      vertexShader: `varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position = p.xyww; }`,
      fragmentShader: `
        uniform vec3 uFogCol; uniform vec3 uSkyTop; uniform vec3 uSunDir; uniform vec3 uSunGlow; uniform vec3 uCloudCol;
        uniform float uTime; uniform float uCloudAmt;
        varying vec3 vDir;
        float h12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
        float vn(vec2 p){ vec2 i=floor(p); vec2 f=fract(p); vec2 u=f*f*(3.0-2.0*f);
          return mix(mix(h12(i),h12(i+vec2(1,0)),u.x),mix(h12(i+vec2(0,1)),h12(i+vec2(1,1)),u.x),u.y); }
        float fbm(vec2 p){ float s=0.0, a=0.5; for(int i=0;i<5;i++){ s+=a*vn(p); p=p*2.03+vec2(1.7,9.2); a*=0.5; } return s; }
        void main(){
          vec3 d = normalize(vDir);
          float h = d.y;
          vec3 col = mix(uFogCol, uSkyTop, smoothstep(0.0, 0.55, h));
          float s = max(dot(d, uSunDir), 0.0);
          col += uSunGlow * (pow(s, 5.0) * 0.45 + pow(s, 48.0) * 0.6) * smoothstep(-0.15, 0.12, h);
          if (h > -0.05) {
            vec2 p = d.xz / (max(h, 0.0) + 0.14) * 1.4 + vec2(uTime * 0.006, uTime * 0.002);
            float c = fbm(p);
            float c2 = fbm(p * 2.4 + 7.0);
            float cl = smoothstep(0.38, 0.75, c * 0.75 + c2 * 0.35);
            vec3 cc = mix(uCloudCol * 0.78, uCloudCol * 1.18 + uSunGlow * 0.35 * pow(s, 3.0), c2);
            col = mix(col, cc, cl * smoothstep(0.0, 0.22, h) * uCloudAmt);
          }
          col = mix(uFogCol, col, smoothstep(-0.02, 0.14, h));
          gl_FragColor = vec4(col, 1.0);
        }`,
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
    });
    const sky = new THREE.Mesh(new THREE.SphereGeometry(1800, 32, 16), mat);
    sky.frustumCulled = false;
    sky.renderOrder = -1000;
    G.sky = sky;
  }

  // ---------------------------------------------------------------- свечения (точки-ореолы)
  function initGlowShader() {
    G.glowMat = new THREE.ShaderMaterial({
      uniforms: { uFogCol: G.U.uFogCol, uFogDen: G.U.uFogDen, uTime: G.U.uTime, uScale: { value: 600 }, map: { value: G.tex.get('glow') } },
      vertexShader: `
        attribute float aSize; attribute vec3 aCol; attribute float aFlick; attribute float aFogM;
        uniform float uScale; uniform float uTime; uniform float uFogDen;
        varying vec3 vC; varying float vFog;
        void main(){
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          float fl = 1.0 - aFlick * (0.5 + 0.5 * sin(uTime * (3.0 + aFlick * 9.0) + position.x * 3.1));
          vC = aCol * fl;
          float d = -mv.z;
          float fd = uFogDen * d * aFogM;
          vFog = exp(-fd * fd);
          gl_PointSize = clamp(aSize * uScale / max(d, 0.1), 0.0, 900.0);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        uniform sampler2D map; varying vec3 vC; varying float vFog;
        void main(){ vec4 t = texture2D(map, gl_PointCoord); gl_FragColor = vec4(vC * t.a * vFog, 1.0); }`,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
  }

  // Пул ореолов: G.addGlow(pos, color, size, flicker) -> handle {setColor, setVisible}
  G.Glows = class {
    constructor(max) {
      this.max = max;
      this.n = 0;
      const g = new THREE.BufferGeometry();
      this.pos = new Float32Array(max * 3);
      this.col = new Float32Array(max * 3);
      this.size = new Float32Array(max);
      this.flick = new Float32Array(max);
      this.fogm = new Float32Array(max).fill(0.8);
      g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
      g.setAttribute('aFogM', new THREE.BufferAttribute(this.fogm, 1));
      g.setAttribute('aCol', new THREE.BufferAttribute(this.col, 3));
      g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1));
      g.setAttribute('aFlick', new THREE.BufferAttribute(this.flick, 1));
      g.setDrawRange(0, 0);
      this.geo = g;
      this.points = new THREE.Points(g, G.glowMat);
      this.points.frustumCulled = false;
      this.points.renderOrder = 10;
    }
    add(p, color, size, flick, fogM) {
      if (this.n >= this.max) return null;
      const i = this.n++;
      this.fogm[i] = fogM !== undefined ? fogM : 0.8;
      this.pos[i * 3] = p.x; this.pos[i * 3 + 1] = p.y; this.pos[i * 3 + 2] = p.z;
      const c = new THREE.Color(color);
      this.col[i * 3] = c.r; this.col[i * 3 + 1] = c.g; this.col[i * 3 + 2] = c.b;
      this.size[i] = size;
      this.flick[i] = flick || 0;
      this.geo.setDrawRange(0, this.n);
      this.dirty();
      const self = this;
      return {
        i,
        base: c.clone(),
        setIntensity(k) { self.col[i * 3] = this.base.r * k; self.col[i * 3 + 1] = this.base.g * k; self.col[i * 3 + 2] = this.base.b * k; self.geo.attributes.aCol.needsUpdate = true; },
        setPos(v) { self.pos[i * 3] = v.x; self.pos[i * 3 + 1] = v.y; self.pos[i * 3 + 2] = v.z; self.geo.attributes.position.needsUpdate = true; },
        setSize(s) { self.size[i] = s; self.geo.attributes.aSize.needsUpdate = true; },
      };
    }
    dirty() {
      for (const k in this.geo.attributes) this.geo.attributes[k].needsUpdate = true;
    }
  };

  // ---------------------------------------------------------------- динамический свет
  G.lights = [];
  G.addLight = function (o) {
    const L = {
      pos: o.pos.clone ? o.pos.clone() : new THREE.Vector3(o.pos[0], o.pos[1], o.pos[2]),
      color: new THREE.Color(o.color !== undefined ? o.color : 0xffffff),
      intensity: o.intensity !== undefined ? o.intensity : 1,
      range: o.range || 6,
      dir: o.dir ? o.dir.clone().normalize() : null,
      cone: o.cone || 0,
      flicker: o.flicker || 0,
      on: o.on !== false,
      tag: o.tag || '',
      prio: o.prio || 0,
      _k: 1,
    };
    G.lights.push(L);
    return L;
  };
  const tmpList = [];
  G.updateLights = function (cam) {
    tmpList.length = 0;
    for (const L of G.lights) {
      if (!L.on || L.intensity <= 0.001) continue;
      const d = L.pos.distanceTo(cam) - L.range - L.prio;
      if (d > 45) continue;
      L._d = d;
      tmpList.push(L);
    }
    tmpList.sort((a, b) => a._d - b._d);
    const P = G.U.uLPos.value, C = G.U.uLCol.value, D = G.U.uLDir.value;
    const t = G.time;
    for (let i = 0; i < MAX_L; i++) {
      const L = tmpList[i];
      if (!L) { P[i].w = 0; continue; }
      let k = L.intensity;
      if (L.flicker > 0) {
        const n = Math.sin(t * 13.1 + i * 7) * 0.5 + Math.sin(t * 31.7 + i) * 0.3 + Math.sin(t * 5.3 + i * 3) * 0.2;
        k *= 1 - L.flicker * (0.5 + 0.5 * n);
      }
      P[i].set(L.pos.x, L.pos.y, L.pos.z, L.range);
      C[i].set(L.color.r * k, L.color.g * k, L.color.b * k, 0);
      if (L.dir) D[i].set(L.dir.x, L.dir.y, L.dir.z, L.cone); else D[i].set(0, 0, 0, 0);
    }
  };
})();
