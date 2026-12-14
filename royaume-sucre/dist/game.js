/* La Guerre des Sucreries — moteur de jeu. Dépend de three.min.js, figurines.js et decor.js. */
(() => {
  'use strict';
  const T = window.THREE;
  const $ = (s) => document.querySelector(s);
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const GRAVITY = 25;
  const RADIUS = 0.42;

  // Chaque ligne : [x, hauteur, vide avant la plateforme, largeur, profondeur]. La route file vers -z.
  const LEVELS = [
    {
      rows: [[0, 0, 0, 9, 12], [0, 0.5, 2.6, 6, 6], [3, 1.1, 2.8, 5, 6], [-1.5, 1.1, 3, 5, 7], [-4, 1.9, 2.8, 5, 5], [0, 2.3, 3.2, 7, 9],
        [3.5, 3, 3, 4.6, 5], [0.5, 3.7, 2.8, 4.6, 5], [-2, 3.1, 3.2, 5, 6], [0, 3.1, 3.4, 17, 19]],
      checks: [5], minions: { 2: 1, 3: 1, 5: 2, 8: 1 }, hearts: [5], hp: 12
    },
    {
      rows: [[0, 0, 0, 9, 11], [-3, 0.6, 3.2, 5, 6], [2, 1.2, 3.4, 4.6, 5], [5, 1.9, 3, 4.6, 6], [1, 2.5, 3.6, 5, 5], [-3, 2.5, 3.4, 6, 8],
        [-5, 3.3, 3.2, 4.4, 5], [-1, 4, 3.4, 4.4, 5], [3, 4, 3.6, 4.4, 5], [1, 4.6, 3.2, 6, 7], [0, 4.2, 3.6, 18, 20]],
      checks: [5, 9], minions: { 1: 1, 3: 1, 5: 2, 7: 1, 9: 2 }, hearts: [5, 9], hp: 16
    },
    {
      rows: [[0, 0, 0, 9, 11], [0, 0.8, 3.4, 4.4, 5], [4, 1.6, 3.2, 4.2, 4.6], [4, 2.4, 3.6, 4.2, 5], [0, 3, 3.4, 4.6, 5], [-4, 3.6, 3.2, 4.2, 5],
        [-4, 3, 3.8, 6, 8], [0, 3.8, 3.4, 4.2, 4.6], [3.5, 4.6, 3.4, 4.2, 4.6], [0, 5.4, 3.4, 4.4, 5], [-2, 5.4, 3.6, 6, 8], [0, 5, 3.8, 19, 21]],
      checks: [6, 10], minions: { 1: 1, 3: 1, 4: 1, 6: 2, 8: 1, 10: 2 }, hearts: [6, 10], hp: 20
    }
  ];
  const LOOK = [
    { fog: '#f4bfc6', sky: '#ffe9ee', ground: '#c77a9c', sun: '#fff1d6', sunY: 0.62, shot: '#ff7fa8', glow: '#ffd36b' },
    { fog: '#b9e6c6', sky: '#eaffe6', ground: '#4d9b88', sun: '#fffbd2', sunY: 0.62, shot: '#ffe45e', glow: '#d8ff7a' },
    { fog: '#c08fae', sky: '#f3c3cc', ground: '#5b3c57', sun: '#ffd09a', sunY: 0.46, shot: '#ffb25e', glow: '#ffc46b' }
  ];
  const HUB = { rows: [[0, 0, 0, 24, 22]], checks: [], minions: {}, hearts: [], hp: 1 };
  const BOSS_LINES = {
    carrot: ['La Sergente Carotte entre en garde !', 'Décale-toi quand elle vise, puis riposte.'],
    broccoli: ['Le Baron Brocoli fait trembler la clairière !', 'Saute par-dessus ses ondes de choc.'],
    eggplant: ['La Reine Aubergine lève son sceptre !', 'Glisse-toi entre ses graines.']
  };

  function buildPlatforms(rows) {
    const list = [];
    let back = 0;
    rows.forEach(([x, y, gap, w, d], i) => {
      const z = i ? back - gap - d / 2 : 0;
      list.push({ x, y, z, w, d });
      back = z - d / 2;
    });
    return list;
  }

  function merge(parts) {
    const pos = [], nor = [], idx = [];
    for (const g of parts) {
      const off = pos.length / 3, p = g.getAttribute('position'), n = g.getAttribute('normal');
      for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(n.getX(i), n.getY(i), n.getZ(i)); }
      if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(off + g.index.getX(i));
      else for (let i = 0; i < p.count; i++) idx.push(off + i);
      g.dispose();
    }
    const out = new T.BufferGeometry();
    out.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    out.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
    out.setIndex(idx);
    return out;
  }

  class CandyGame {
    constructor(api) {
      Object.assign(this, api);
      this.Fig = window.CandyFigures;
      this.Decor = window.CandyDecor;
      this.abort = new AbortController();
      this.coarse = matchMedia('(pointer:coarse)').matches;
      this.keys = new Set();
      this.stick = { x: 0, y: 0, id: null };
      this.look = { id: null, x: 0, y: 0 };
      this.yaw = 0; this.pitch = 0.42; this.fpPitch = 0;
      this.gates = []; this.mode = 'card'; this.time = 0; this.shake = 0; this.scale = 1; this.slow = 0; this.frames = 0;
      this.owned = new Set();
      this.shell = $('#game-shell'); this.view = $('#viewport'); this.curtain = $('#game-curtain'); this.card = $('#game-card');

      const renderer = this.renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
      renderer.outputColorSpace = T.SRGBColorSpace;
      renderer.toneMapping = T.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.02;
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = T.PCFSoftShadowMap;
      this.view.replaceChildren(renderer.domElement);
      this.scene = new T.Scene();
      this.camera = new T.PerspectiveCamera(58, 1, 0.1, 420);
      this.scene.add(this.camera);
      this.hemi = new T.HemisphereLight(0xffffff, 0x886688, 0.9);
      this.sun = new T.DirectionalLight(0xffffff, 3);
      this.sun.castShadow = true;
      const sc = this.sun.shadow.camera;
      sc.left = sc.bottom = -24; sc.right = sc.top = 24; sc.near = 1; sc.far = 110; sc.updateProjectionMatrix();
      this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.04;
      this.rim = new T.DirectionalLight(0xffffff, 0.7);
      this.scene.add(this.hemi, this.sun, this.sun.target, this.rim);
      if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) window.__game = this;
      this.kit();
      this.bind();
      this.resize();
      this.last = performance.now();
      this.raf = requestAnimationFrame((t) => this.frame(t));
    }

    keep(resource) { this.owned.add(resource); return resource; }

    kit() {
      const k = this.k = {};
      const std = (p) => this.keep(new T.MeshStandardMaterial(p));
      const wrap = new T.ConeGeometry(0.2, 0.3, 10);
      const left = wrap.clone().rotateZ(-Math.PI / 2).translate(-0.37, 0, 0);
      const right = wrap.rotateZ(Math.PI / 2).translate(0.37, 0, 0);
      k.candy = this.keep(merge([new T.SphereGeometry(0.27, 16, 12).scale(1, 0.86, 0.86), left, right]));
      k.candyMat = std({ roughness: 0.2, metalness: 0.05, emissive: 0x552233, emissiveIntensity: 0.35 });
      k.ball = this.keep(new T.SphereGeometry(1, 14, 10));
      k.shotMat = this.keep(new T.MeshBasicMaterial({ color: 0xffffff }));
      k.seedMat = std({ color: 0x6a2f86, roughness: 0.25, emissive: 0xb04fd6, emissiveIntensity: 0.9 });
      const heart = new T.Shape();
      heart.moveTo(0, -0.36); heart.bezierCurveTo(-0.62, 0.05, -0.36, 0.52, 0, 0.2); heart.bezierCurveTo(0.36, 0.52, 0.62, 0.05, 0, -0.36);
      k.heart = this.keep(new T.ExtrudeGeometry(heart, { depth: 0.16, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 2 }).translate(0, 0, -0.08));
      k.heartMat = std({ color: 0xff4f7f, roughness: 0.18, emissive: 0xff2a60, emissiveIntensity: 0.5 });
      k.pole = this.keep(new T.CylinderGeometry(0.06, 0.07, 2.6, 10).translate(0, 1.3, 0));
      k.poleMat = std({ color: 0xffe9c4, roughness: 0.4 });
      k.flag = this.keep(new T.PlaneGeometry(1.1, 0.7, 8, 1).translate(0.55, 0, 0));
      k.torus = this.keep(new T.TorusGeometry(1.7, 0.24, 14, 48));
      k.portalMat = std({ color: 0xffd7e6, roughness: 0.18, metalness: 0.1, emissive: 0xff6fa5, emissiveIntensity: 0.7 });
      k.disc = this.keep(new T.CircleGeometry(1.6, 40));
      k.wave = this.keep(new T.TorusGeometry(1, 0.11, 8, 64).rotateX(Math.PI / 2));
      k.swirl = this.keep(new T.ShaderMaterial({
        transparent: true, depthWrite: false, side: T.DoubleSide,
        uniforms: { t: { value: 0 }, a: { value: new T.Color('#ff7fb0') }, b: { value: new T.Color('#fff2b8') } },
        vertexShader: 'varying vec2 p; void main(){ p = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader: `varying vec2 p; uniform float t; uniform vec3 a; uniform vec3 b;
          void main(){ float r = length(p); float ang = atan(p.y,p.x);
            float s = 0.5 + 0.5 * sin(ang * 3.0 + r * 9.0 - t * 3.2);
            float core = smoothstep(0.55, 0.0, r);
            vec3 c = mix(a, b, s) + core * 0.6;
            gl_FragColor = vec4(c, (0.55 + 0.4 * s) * smoothstep(1.0, 0.86, r));
            #include <colorspace_fragment>
          }`
      }));
      // Particules partagées par tous les effets.
      const N = this.pN = 420;
      const c = document.createElement('canvas'); c.width = c.height = 64;
      const g = c.getContext('2d'), grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      grad.addColorStop(0, '#fff'); grad.addColorStop(0.45, 'rgba(255,255,255,.85)'); grad.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
      const dot = this.keep(new T.CanvasTexture(c));
      const geo = this.keep(new T.BufferGeometry());
      this.pPos = new Float32Array(N * 3).fill(-999); this.pCol = new Float32Array(N * 3);
      this.pVel = new Float32Array(N * 3); this.pLife = new Float32Array(N); this.pNext = 0;
      geo.setAttribute('position', new T.BufferAttribute(this.pPos, 3));
      geo.setAttribute('color', new T.BufferAttribute(this.pCol, 3));
      this.particles = new T.Points(geo, this.keep(new T.PointsMaterial({ size: 0.34, map: dot, vertexColors: true, transparent: true, depthWrite: false, blending: T.AdditiveBlending })));
      this.particles.frustumCulled = false;
      this.scene.add(this.particles);
      this.tmpColor = new T.Color(); this.dummy = new T.Object3D();
    }

    burst(x, y, z, color, count = 12, speed = 4, up = 2.5) {
      this.tmpColor.set(color);
      for (let n = 0; n < count; n++) {
        const i = this.pNext = (this.pNext + 1) % this.pN, a = Math.random() * TAU, s = speed * (0.35 + Math.random() * 0.65);
        this.pPos.set([x, y, z], i * 3);
        this.pVel.set([Math.cos(a) * s, up * (0.3 + Math.random()), Math.sin(a) * s], i * 3);
        this.pCol.set([this.tmpColor.r, this.tmpColor.g, this.tmpColor.b], i * 3);
        this.pLife[i] = 0.45 + Math.random() * 0.4;
      }
    }

    // ---------- Entrées ----------
    bind() {
      const o = { signal: this.abort.signal }, canvas = this.renderer.domElement;
      const on = (el, type, fn, extra) => el.addEventListener(type, fn, { ...o, ...extra });
      on(window, 'keydown', (e) => {
        if (e.metaKey || e.ctrlKey || e.altKey) return;
        const c = e.code;
        if (this.mode === 'play') {
          if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(c)) e.preventDefault();
          if (c === 'Space' && !e.repeat) this.jumpBuffer = 0.14;
          if (c === 'KeyV' && !e.repeat) this.toggleView();
          if (c === 'KeyP' && !e.repeat) { this.pause(); return; }
        } else if (this.mode === 'pause' && c === 'KeyP' && !e.repeat) { this.resume(); return; }
        this.keys.add(c);
      });
      on(window, 'keyup', (e) => this.keys.delete(e.code));
      on(window, 'blur', () => { this.keys.clear(); if (this.mode === 'play') this.pause(); });
      on(document, 'visibilitychange', () => { if (document.hidden && this.mode === 'play') this.pause(); });
      on(canvas, 'contextmenu', (e) => e.preventDefault());
      on(canvas, 'pointerdown', (e) => {
        if (this.mode !== 'play') return;
        if (e.pointerType === 'mouse' && e.button === 0) this.fire();
        if (this.look.id !== null) return;
        this.look = { id: e.pointerId, x: e.clientX, y: e.clientY };
        try { canvas.setPointerCapture(e.pointerId); } catch {}
      });
      on(canvas, 'pointermove', (e) => {
        if (e.pointerId !== this.look.id) return;
        const dx = e.clientX - this.look.x, dy = e.clientY - this.look.y, k = e.pointerType === 'mouse' ? 0.0042 : 0.0062;
        this.look.x = e.clientX; this.look.y = e.clientY;
        this.yaw -= dx * k;
        this.pitch = clamp(this.pitch + dy * k, -0.12, 1.15);
        this.fpPitch = clamp(this.fpPitch - dy * k, -1.15, 1.15);
      });
      const endLook = (e) => { if (e.pointerId === this.look.id) this.look.id = null; };
      on(canvas, 'pointerup', endLook); on(canvas, 'pointercancel', endLook);

      const stick = $('#stick'), knob = stick.firstElementChild;
      const moveStick = (e) => {
        const r = stick.getBoundingClientRect(), max = r.width * 0.42;
        let x = e.clientX - (r.left + r.width / 2), y = e.clientY - (r.top + r.height / 2);
        const len = Math.hypot(x, y) || 1, f = Math.min(1, max / len);
        x *= f; y *= f;
        this.stick.x = x / max; this.stick.y = -y / max;
        knob.style.transform = `translate(${x}px,${y}px)`;
      };
      on(stick, 'pointerdown', (e) => { e.preventDefault(); this.stick.id = e.pointerId; try { stick.setPointerCapture(e.pointerId); } catch {} moveStick(e); });
      on(stick, 'pointermove', (e) => { if (e.pointerId === this.stick.id) moveStick(e); });
      const endStick = (e) => { if (e.pointerId !== this.stick.id) return; this.stick = { x: 0, y: 0, id: null }; knob.style.transform = ''; };
      on(stick, 'pointerup', endStick); on(stick, 'pointercancel', endStick);
      const hold = (el, down, up) => {
        on(el, 'pointerdown', (e) => { e.preventDefault(); down(); });
        if (up) { on(el, 'pointerup', up); on(el, 'pointercancel', up); on(el, 'pointerleave', up); }
        on(el, 'contextmenu', (e) => e.preventDefault());
      };
      hold($('#touch-jump'), () => { this.jumpBuffer = 0.14; });
      hold($('#touch-fire'), () => { this.touchFire = true; }, () => { this.touchFire = false; });
      on($('#camera-btn'), 'click', () => this.toggleView());
      on($('#pause-btn'), 'click', () => this.pause());
      on($('#quit-btn'), 'click', () => this.closeGame());
      const full = $('#fullscreen-btn');
      full.hidden = !this.shell.requestFullscreen;
      on(full, 'click', () => {
        if (document.fullscreenElement) document.exitFullscreen?.();
        else this.shell.requestFullscreen?.().catch(() => {});
      });
      this.observer = new ResizeObserver(() => this.resize());
      this.observer.observe(this.view);
    }

    resize() {
      const w = Math.max(1, this.view.clientWidth), h = Math.max(1, this.view.clientHeight);
      const dpr = window.devicePixelRatio || 1;
      let ratio;
      if (this.state.quality === '4k') ratio = Math.min(4, Math.max(dpr, 3840 / Math.max(w, h)));
      else ratio = Math.min(dpr, this.coarse ? 1.75 : 2) * this.scale;
      const cap = this.renderer.capabilities.maxTextureSize || 4096;
      ratio = Math.min(ratio, cap / Math.max(w, h));
      this.renderer.setPixelRatio(ratio);
      this.renderer.setSize(w, h, false);
      this.camera.aspect = w / h;
      this.camera.fov = w < h ? 74 : 58;
      this.camera.updateProjectionMatrix();
      const size = this.state.quality === '4k' ? 4096 : this.coarse ? 1024 : 2048;
      if (this.sun.shadow.mapSize.x !== size) {
        this.sun.shadow.mapSize.set(size, size);
        this.sun.shadow.map?.dispose(); this.sun.shadow.map = null;
      }
    }

    // ---------- Construction d'un monde ----------
    start(index) { this.load(Number.isInteger(index) ? clamp(index, 0, 2) : -1); this.intro(); }

    clearLevel() {
      this.decor?.dispose(); this.decor = null;
      this.level?.removeFromParent(); this.level = null;
      this.envTarget?.dispose(); this.envTarget = null;
      this.gates = []; this.labels?.remove(); this.labels = null;
      for (let i = 0; i < this.pN; i++) { this.pLife[i] = 0; this.pPos[i * 3 + 1] = -999; }
    }

    environment(look) {
      const scene = new T.Scene();
      const geo = new T.SphereGeometry(50, 24, 16), col = [], p = geo.getAttribute('position');
      const top = new T.Color(look.sky), mid = new T.Color(look.fog), low = new T.Color(look.ground), c = new T.Color();
      for (let i = 0; i < p.count; i++) {
        const v = p.getY(i) / 50;
        if (v > 0) c.copy(mid).lerp(top, Math.min(1, v * 1.6)); else c.copy(mid).lerp(low, Math.min(1, -v * 2.2));
        col.push(c.r * 0.26, c.g * 0.26, c.b * 0.26);
      }
      geo.setAttribute('color', new T.Float32BufferAttribute(col, 3));
      const dome = new T.Mesh(geo, new T.MeshBasicMaterial({ vertexColors: true, side: T.BackSide }));
      const box = new T.PlaneGeometry(26, 16);
      const key = new T.Mesh(box, new T.MeshBasicMaterial({ color: new T.Color(look.sun).multiplyScalar(2.4), side: T.DoubleSide }));
      key.position.set(22, 26, -32); key.lookAt(0, 0, 0);
      const fill = new T.Mesh(box, new T.MeshBasicMaterial({ color: new T.Color(look.sky).multiplyScalar(0.7), side: T.DoubleSide }));
      fill.position.set(-34, 12, 20); fill.lookAt(0, 0, 0);
      scene.add(dome, key, fill);
      const pmrem = new T.PMREMGenerator(this.renderer);
      this.envTarget = pmrem.fromScene(scene, 0.03);
      pmrem.dispose();
      geo.dispose(); box.dispose(); dome.material.dispose(); key.material.dispose(); fill.material.dispose();
      return this.envTarget.texture;
    }

    load(index) {
      this.clearLevel();
      const hub = index < 0, spec = hub ? HUB : LEVELS[index], look = this.lookSet = LOOK[hub ? 0 : index], k = this.k;
      this.index = hub ? -1 : index;
      const plats = this.plats = buildPlatforms(spec.rows);
      this.arena = hub ? null : plats[plats.length - 1];
      this.floor = Math.min(...plats.map((p) => p.y)) - 5.2;
      this.scene.fog = new T.Fog(look.fog, 70, 250);
      this.scene.environment = this.environment(look);
      this.hemi.color.set(look.sky); this.hemi.groundColor.set(look.ground); this.hemi.intensity = 0.55;
      this.sun.color.set(look.sun); this.sun.intensity = index === 2 ? 3.6 : 4.1;
      this.scene.fog.near = hub ? 90 : 70;
      this.sunDir = new T.Vector3(0.55, look.sunY, 0.5).normalize();
      this.rim.color.set(look.glow); this.rim.intensity = 0.8; this.rim.position.set(-0.6, 0.4, -1);
      this.decor = this.Decor.build(this.scene, hub ? 0 : index, plats);
      const level = this.level = new T.Group();
      this.scene.add(level);

      // Bonbons : sur les plateformes et en arche au-dessus des vides.
      const spots = [];
      plats.forEach((p, i) => {
        if (i === plats.length - 1) return;
        const n = Math.max(2, Math.round(p.d / 2.4));
        for (let j = 0; j < n; j++) spots.push([p.x + Math.sin(i * 1.7 + j) * Math.min(1.4, p.w * 0.2), p.y + 0.85, p.z + (0.5 - (j + 0.5) / n) * (p.d - 1.6)]);
        const q = plats[i + 1], az = p.z - p.d / 2, bz = q.z + q.d / 2;
        for (const f of [0.3, 0.7]) spots.push([lerp(p.x, q.x, f), lerp(p.y, q.y, f) + 1.5 + Math.sin(f * Math.PI) * 0.7, lerp(az, bz, f)]);
      });
      const tints = ['#ff6f9f', '#ffd257', '#6fd6c2', '#b58be6', '#ff9a5c'];
      this.candies = spots.map(([x, y, z], i) => ({ x, y, z, on: true, phase: i * 0.7 }));
      this.candyMesh = new T.InstancedMesh(k.candy, k.candyMat, Math.max(1, spots.length));
      this.candyMesh.setColorAt(0, this.tmpColor.set(tints[0]));
      this.candyMesh.setMatrixAt(0, new T.Matrix4().makeScale(0, 0, 0));
      this.candies.forEach((c, i) => this.candyMesh.setColorAt(i, this.tmpColor.set(tints[i % tints.length])));
      this.candyMesh.instanceColor.needsUpdate = true;
      this.candyMesh.castShadow = true; this.candyMesh.frustumCulled = false;
      level.add(this.candyMesh);

      this.hearts = spec.hearts.map((i) => {
        const p = plats[i], mesh = new T.Mesh(k.heart, k.heartMat);
        mesh.position.set(p.x + p.w * 0.28, p.y + 1.1, p.z - p.d * 0.2); mesh.castShadow = true;
        level.add(mesh);
        return { mesh, on: true };
      });
      this.flags = spec.checks.map((i) => {
        const p = plats[i], g = new T.Group(), mat = this.keep(new T.MeshStandardMaterial({ color: 0xbfb2c4, roughness: 0.6, side: T.DoubleSide }));
        const cloth = new T.Mesh(k.flag, mat);
        cloth.position.y = 2.2; cloth.castShadow = true;
        const pole = new T.Mesh(k.pole, k.poleMat); pole.castShadow = true;
        g.add(pole, cloth); g.position.set(p.x - p.w * 0.3, p.y, p.z + p.d * 0.25);
        level.add(g);
        return { i, g, cloth, mat, on: false };
      });

      const bossKind = hub ? 'carrot' : this.worlds[index].boss;
      this.minions = [];
      for (const [pi, count] of Object.entries(spec.minions)) {
        const p = plats[pi];
        for (let n = 0; n < count; n++) {
          const model = this.Fig.create(bossKind, { scale: 0.56 });
          const m = { model, p, x: p.x + (n ? 1.2 : -1) * (count > 1 ? 1 : 0.2), z: p.z - (n ? 1.5 : -0.5), hp: 2, dir: n ? 1 : -1, hurt: 0, dead: 0, face: 0 };
          model.position.set(m.x, p.y, m.z);
          level.add(model); this.minions.push(m);
        }
      }
      if (hub) { this.boss = { dead: 1, active: false }; this.buildGates(); }
      else {
      const a = this.arena, model = this.Fig.create(bossKind, { scale: 1.75 });
      this.boss = { kind: bossKind, model, hp: spec.hp, max: spec.hp, x: a.x, y: a.y, z: a.z - a.d * 0.22, vy: 0, state: 'wait', timer: 0, active: false, hurt: 0, attack: 0, face: 0, dead: 0, combo: 0, dir: 1, dx: 0, dz: 0 };
      model.position.set(this.boss.x, a.y, this.boss.z);
      level.add(model);
      }
      this.portal = null; this.shots = []; this.seeds = []; this.waves = [];
      $('#boss-hud').hidden = true;

      // Héros
      this.player?.model.removeFromParent();
      const hero = this.cast[this.state.hero];
      const save = this.state.saves[index];
      const cp = save && spec.checks.includes(save.cp) ? save.cp : 0;
      this.checkpoint = cp; this.sugar = hub ? this.state.bank | 0 : save && cp ? Math.max(0, save.sugar | 0) : 0; this.resumed = cp > 0;
      this.flags.forEach((f) => { if (f.i <= cp && cp) this.raise(f, true); });
      this.player = { model: this.Fig.create(this.state.hero), pos: new T.Vector3(), vel: new T.Vector3(), hero, hp: hero.hp, grounded: false, jumps: 0, coyote: 0, inv: 0, cd: 0, hurt: 0, attack: 0, face: Math.PI, speed: 0 };
      this.scene.add(this.player.model);
      this.safe = new T.Vector3();
      this.respawn(true);
      this.elapsed = 0; this.jumpBuffer = 0; this.touchFire = false; this.keys.clear();
      this.yaw = 0; this.pitch = 0.42; this.fpPitch = 0;
      this.applyView();
      $('#hud-index').textContent = hub ? 'Le Royaume Sucré' : 'Monde ' + String(index + 1).padStart(2, '0');
      $('#hud-name').textContent = hub ? 'L’île aux portails' : this.worlds[index].name;
      this.hud();
      this.updateCamera(1);
    }

    buildGates() {
      const k = this.k, level = this.level, st = this.state;
      this.labels = document.createElement('div');
      this.labels.className = 'hub-labels';
      this.shell.insertBefore(this.labels, this.curtain);
      const grey = this.keep(new T.MeshStandardMaterial({ color: 0x6b5a70, roughness: 0.7 }));
      const dark = this.keep(new T.MeshBasicMaterial({ color: 0x241829, transparent: true, opacity: 0.82, side: T.DoubleSide }));
      const gold = this.keep(new T.MeshStandardMaterial({ color: 0xffc95e, roughness: 0.3, metalness: 0.5 }));
      const base = this.keep(new T.CylinderGeometry(2.3, 2.6, 0.5, 28));
      const box = this.keep(new T.BoxGeometry(1, 0.8, 0.36));
      const shackle = this.keep(new T.TorusGeometry(0.3, 0.085, 8, 18, Math.PI));
      this.gates = this.worlds.map((w, i) => {
        const look = LOOK[i], open = i <= st.unlocked, won = st.wins.includes(i);
        const x = (i - 1) * 7.6, z = -5.2 - (i === 1 ? 1.6 : 0), g = new T.Group();
        g.position.set(x, 0, z); g.rotation.y = (1 - i) * 0.32;
        const stone = new T.Mesh(base, this.keep(new T.MeshStandardMaterial({ color: look.fog, roughness: 0.5 })));
        stone.position.y = 0.2; stone.castShadow = stone.receiveShadow = true;
        const ringMat = open ? this.keep(new T.MeshStandardMaterial({ color: look.sky, roughness: 0.2, metalness: 0.1, emissive: look.shot, emissiveIntensity: 0.75 })) : grey;
        const ring = new T.Mesh(k.torus, ringMat); ring.position.y = 2.4; ring.castShadow = true;
        let swirl = null;
        if (open) {
          swirl = this.keep(k.swirl.clone());
          swirl.uniforms.a.value = new T.Color(look.shot); swirl.uniforms.b.value = new T.Color(look.sky);
        }
        const disc = new T.Mesh(k.disc, swirl || dark); disc.position.y = 2.4;
        g.add(stone, ring, disc);
        if (open) { const light = new T.PointLight(look.glow, 22, 12); light.position.set(0, 2.4, 1); g.add(light); }
        else {
          const body = new T.Mesh(box, gold); body.position.set(0, 2.2, 0.3); body.castShadow = true;
          const loop = new T.Mesh(shackle, gold); loop.position.set(0, 2.6, 0.3);
          g.add(body, loop);
        }
        level.add(g);
        // Le gardien du monde monte la garde à côté de son portail.
        const guard = this.Fig.create(w.boss, { scale: 0.95 });
        guard.position.set(x + (i === 2 ? -3 : 3) * (i === 1 ? 1 : 0.92), 0, z + 1.6);
        guard.rotation.y = Math.atan2(-guard.position.x, 7 - guard.position.z);
        level.add(guard);
        const label = document.createElement('div');
        label.className = 'hub-label ' + (won ? 'won' : open ? 'open' : 'locked');
        label.innerHTML = '<span class="micro">Monde ' + String(i + 1).padStart(2, '0') + '</span><b>' + w.name + '</b><em>' + this.icon(won ? 'check' : open ? 'play' : 'lock') + (won ? 'Libéré · rejouer' : open ? 'Entre dans le portail' : 'Verrouillé') + '</em>';
        this.labels.appendChild(label);
        return { i, x, z, open, g, ring, swirl, guard, label, told: 0 };
      });
    }

    updateGates(dt) {
      const pos = this.player.pos, v = this.tmpV ||= new T.Vector3(), w = this.view.clientWidth, h = this.view.clientHeight;
      for (const gate of this.gates) {
        if (gate.swirl) gate.swirl.uniforms.t.value = this.time + gate.i;
        if (gate.open) gate.ring.rotation.z = this.time * 0.5;
        this.Fig.pose(gate.guard, { time: this.time + gate.i });
        v.set(gate.x, 5.2, gate.z).project(this.camera);
        const shown = v.z < 1 && Math.abs(v.x) < 1.15;
        gate.label.style.opacity = shown ? 1 : 0;
        if (shown) gate.label.style.transform = 'translate(-50%,-100%) translate(' + ((v.x * 0.5 + 0.5) * w).toFixed(1) + 'px,' + Math.max(h < 520 ? 122 : 128, (-v.y * 0.5 + 0.5) * h).toFixed(1) + 'px)';
        gate.told -= dt;
        if (this.mode !== 'play') continue;
        const d = Math.hypot(pos.x - gate.x, pos.z - gate.z);
        if (d < 1.5 && pos.y < 3) {
          if (gate.open) { this.tone.effect('check'); this.load(gate.i); this.intro(); return; }
          if (gate.told <= 0) { gate.told = 3; this.tone.effect('hit'); this.notice('Verrouillé : libère d’abord ' + this.worlds[gate.i - 1].name + '.'); }
          this.player.vel.z = 6; this.player.vel.x += (pos.x - gate.x) * 3;
        }
      }
    }

    toHub() {
      this.load(-1); this.hide(); this.mode = 'play'; this.last = performance.now(); this.tone.music(true, 0);
      this.notice('Choisis un portail pour partir à l’aventure.');
    }

    raise(flag, quiet) {
      flag.on = true; flag.mat.color.set('#ff6f9f'); flag.mat.emissive.set('#7a1f45');
      if (!quiet) this.burst(flag.g.position.x, flag.g.position.y + 2.2, flag.g.position.z, '#ffd257', 26, 5, 4);
    }

    respawn(first) {
      const p = this.plats[this.checkpoint], pl = this.player;
      if (first || !this.safeSet) pl.pos.set(p.x, p.y, p.z + (this.checkpoint ? 0 : p.d * 0.22));
      else pl.pos.copy(this.safe);
      this.safeSet = true; this.safe.copy(pl.pos);
      pl.vel.set(0, 0, 0); pl.grounded = true; pl.jumps = 0;
    }

    hud() {
      const pl = this.player;
      $('#hud-hearts').innerHTML = Array.from({ length: pl.hero.hp }, (_, i) => this.icon('heart', i < pl.hp ? '' : 'empty')).join('');
      $('#hud-hearts').setAttribute('aria-label', 'Points de vie : ' + pl.hp + ' sur ' + pl.hero.hp);
      $('#hud-sugar').textContent = this.sugar;
    }

    notice(text, seconds = 2.6) {
      const el = $('#game-notice');
      el.textContent = text; el.classList.add('on');
      clearTimeout(this.noticeTimer);
      this.noticeTimer = setTimeout(() => el.classList.remove('on'), seconds * 1000);
    }

    // ---------- Cartes ----------
    show(html) {
      this.card.innerHTML = html; this.curtain.hidden = false; this.shell.classList.add('overlay-up');
      this.card.scrollTop = 0;
      this.card.querySelector('.button.primary')?.focus({ preventScroll: true });
    }
    hide() { this.curtain.hidden = true; this.shell.classList.remove('overlay-up'); this.shell.focus({ preventScroll: true }); }
    click(id, fn) { const el = this.card.querySelector(id); if (el) el.onclick = fn; }

    intro() {
      this.mode = 'card';
      const hub = this.index < 0, done = this.state.wins.length;
      const w = hub ? { name: 'L’île aux portails', story: 'Trois portails mènent aux mondes envahis. ' + (done === 3 ? 'Tu les as tous libérés : rejoue celui que tu veux !' : done ? done + ' sur 3 déjà libéré' + (done > 1 ? 's' : '') + ' : approche-toi d’un portail ouvert pour continuer.' : 'Choisis ton héros, puis traverse le premier portail.') } : this.worlds[this.index];
      const heroes = ['mallow', 'gummy', 'mint'];
      const picks = heroes.map((id) => {
        const c = this.cast[id];
        return '<button class="pick" data-hero="' + id + '" aria-pressed="' + (id === this.state.hero) + '" style="--tone:' + c.colors[0] + ';--shade:' + c.colors[1] + '"><img src="assets/' + id + '.webp" alt=""><b>' + c.name.split(' ').pop() + '</b><small>' + c.gift + '</small></button>';
      }).join('');
      this.show('<p class="kicker">' + this.icon('pin') + (hub ? ' Le Royaume Sucré' : ' Monde ' + String(this.index + 1).padStart(2, '0')) + '</p><h2>' + w.name + '<span>.</span></h2><p>' + w.story + '</p>' +
        (this.resumed ? '<p class="fact">' + this.icon('flag') + 'Reprise au dernier point de passage</p>' : '') +
        '<div class="picks" role="group" aria-label="Choisir ton héros">' + picks + '</div>' +
        '<div class="panel-actions"><button class="button primary" id="go">' + this.icon('play') + (hub ? 'Explorer l’île' : 'C’est parti') + '</button>' +
        (this.resumed ? '<button class="button secondary" id="fresh">Recommencer le monde</button>' : '') +
        '<button class="button secondary" id="leave">' + (hub ? 'Retour à l’accueil' : 'Retour à l’île') + '</button></div>');
      this.card.querySelectorAll('.pick').forEach((b) => b.onclick = () => {
        if (b.dataset.hero === this.state.hero) return;
        this.state.hero = b.dataset.hero; this.persist(); this.tone.effect('menu');
        this.load(this.index); this.intro();
      });
      this.click('#go', () => { this.hide(); this.mode = 'play'; this.last = performance.now(); this.tone.music(true, Math.max(0, this.index)); this.notice(hub ? 'Choisis un portail pour partir à l’aventure.' : this.coarse ? 'Joystick pour avancer, glisse pour regarder.' : 'Fonce vers le portail au bout du chemin !'); });
      this.click('#fresh', () => { delete this.state.saves[this.index]; this.persist(); this.load(this.index); this.intro(); });
      this.click('#leave', () => hub ? this.closeGame() : this.toHub());
    }

    pause() {
      if (this.mode !== 'play') return;
      this.mode = 'pause'; this.keys.clear(); this.touchFire = false; this.tone.music(false); this.tone.effect('menu');
      this.pauseCard();
    }
    pauseCard(help) {
      const s = this.state;
      const row = (label, id, value) => '<div class="settings-row"><span>' + label + '</span><button id="' + id + '">' + value + '</button></div>';
      this.show('<p class="kicker">' + this.icon('pause') + ' Pause</p><h2>Petite pause<span>.</span></h2>' +
        row('Vue', 'set-view', s.firstPerson ? '1re personne' : '3e personne') +
        row('Son', 'set-sound', s.sound ? 'Activé' : 'Coupé') +
        row('Rendu', 'set-quality', s.quality === '4k' ? '4K' : 'Auto') +
        (help ? this.controlRows() : '') +
        '<div class="panel-actions"><button class="button primary" id="resume">' + this.icon('play') + 'Reprendre</button>' + (this.index < 0 ? '' : '<button class="button secondary" id="restart">Recommencer</button><button class="button secondary" id="island">Retour à l’île</button>') +
        (help ? '' : '<button class="button secondary" id="help">Commandes</button>') + '<button class="button secondary" id="leave">Quitter</button></div>');
      this.click('#island', () => this.toHub());
      this.click('#resume', () => this.resume());
      this.click('#restart', () => { delete this.state.saves[this.index]; this.persist(); this.load(this.index); this.intro(); });
      this.click('#help', () => this.pauseCard(true));
      this.click('#leave', () => this.closeGame());
      this.click('#set-view', () => { this.toggleView(true); this.pauseCard(help); this.card.querySelector('#set-view').focus(); });
      this.click('#set-sound', () => { this.toggleSound(); this.tone.music(false); this.pauseCard(help); this.card.querySelector('#set-sound').focus(); });
      this.click('#set-quality', () => { s.quality = s.quality === '4k' ? 'auto' : '4k'; this.scale = 1; this.persist(); this.resize(); this.pauseCard(help); this.card.querySelector('#set-quality').focus(); });
    }
    resume() {
      if (this.mode !== 'pause') return;
      this.hide(); this.mode = 'play'; this.last = performance.now(); this.tone.music(true, Math.max(0, this.index));
    }
    escape() {
      if (this.mode === 'play') this.pause();
      else if (this.mode === 'pause') this.resume();
    }

    defeat() {
      this.mode = 'card'; this.tone.music(false);
      this.show('<p class="kicker">' + this.icon('leaf') + ' Les légumes jubilent</p><h2>Aïe, fondu<span>!</span></h2><p>Reprends ton souffle : tu repars du dernier point de passage avec tous tes cœurs.</p><div class="panel-actions"><button class="button primary" id="retry">' + this.icon('play') + 'Réessayer</button><button class="button secondary" id="island">Retour à l’île</button></div>');
      this.click('#island', () => this.toHub());
      this.click('#retry', () => {
        const pl = this.player, b = this.boss;
        pl.hp = pl.hero.hp; pl.inv = 1.5; this.safeSet = false; this.respawn(true);
        if (!b.dead) { b.hp = b.max; b.active = false; b.state = 'wait'; b.x = this.arena.x; b.z = this.arena.z - this.arena.d * 0.22; b.y = this.arena.y; $('#boss-hud').hidden = true; }
        this.seeds.forEach((s) => s.mesh.removeFromParent()); this.seeds = [];
        this.waves.forEach((s) => s.mesh.removeFromParent()); this.waves = [];
        this.hud(); this.hide(); this.mode = 'play'; this.last = performance.now(); this.tone.music(true, this.index);
      });
      this.click('#leave', () => this.closeGame());
    }

    win() {
      this.mode = 'card'; this.tone.music(false); this.tone.effect('win');
      this.completed(this.index);
      this.state.bank = (this.state.bank | 0) + this.sugar; this.persist();
      const last = this.index === 2, t = Math.round(this.elapsed), time = Math.floor(t / 60) + ' min ' + String(t % 60).padStart(2, '0') + ' s';
      const stats = '<div class="result"><span>' + this.icon('candy') + '<b>' + this.sugar + '</b> bonbons</span><span>' + this.icon('heart') + '<b>' + this.player.hp + '</b> cœurs</span><span>' + this.icon('flag') + '<b>' + time + '</b></span></div>';
      this.show(last
        ? '<p class="kicker">' + this.icon('star') + ' Victoire totale</p><h2>Le royaume est libre<span>!</span></h2><p>La Reine Aubergine rend son sceptre. Grâce à toi, le sucre coule de nouveau à flots dans les trois mondes.</p>' + stats + '<div class="panel-actions"><button class="button primary" id="again">' + this.icon('play') + 'Retour à l’île</button><button class="button secondary" id="leave">Retour à l’accueil</button></div>'
        : '<p class="kicker">' + this.icon('check') + ' Monde libéré</p><h2>' + this.worlds[this.index].name + ' sauvé<span>!</span></h2><p>Le portail s’ouvre sur ' + this.worlds[this.index + 1].name + '.</p>' + stats + '<div class="panel-actions"><button class="button primary" id="next">' + this.icon('play') + 'Monde suivant</button><button class="button secondary" id="island">Retour à l’île</button></div>');
      this.click('#island', () => this.toHub());
      this.click('#next', () => { this.load(this.index + 1); this.intro(); });
      this.click('#again', () => this.toHub());
      this.click('#leave', () => this.closeGame());
    }

    toggleView(quiet) {
      this.state.firstPerson = !this.state.firstPerson; this.persist(); this.applyView();
      if (!quiet) this.notice(this.state.firstPerson ? 'Vue à la première personne' : 'Vue à la troisième personne', 1.4);
    }
    applyView() {
      const fp = this.state.firstPerson;
      $('#crosshair').hidden = !fp;
      if (this.player) this.player.model.visible = !fp;
      this.fpPitch = 0;
    }

    // ---------- Simulation ----------
    groundAt(x, z, y, prevY) {
      let best = null;
      for (const p of this.plats) {
        if (Math.abs(x - p.x) > p.w / 2 + 0.22 || Math.abs(z - p.z) > p.d / 2 + 0.22) continue;
        if (prevY >= p.y - 0.34 && y <= p.y && (!best || p.y > best.y)) best = p;
      }
      return best;
    }

    walls(pos) {
      for (const p of this.plats) {
        if (pos.y >= p.y - 0.34 || pos.y + 1.6 < p.y - 2.5) continue;
        const hx = p.w / 2 + RADIUS, hz = p.d / 2 + RADIUS, dx = pos.x - p.x, dz = pos.z - p.z;
        if (Math.abs(dx) >= hx || Math.abs(dz) >= hz) continue;
        const ox = hx - Math.abs(dx), oz = hz - Math.abs(dz);
        if (ox < oz) pos.x = p.x + Math.sign(dx || 1) * hx; else pos.z = p.z + Math.sign(dz || 1) * hz;
      }
    }

    targets() {
      const list = this.minions.filter((m) => !m.dead).map((m) => ({ x: m.x, y: m.p.y + 0.55, z: m.z, r: 0.75, m }));
      const b = this.boss;
      if (b.active && !b.dead) list.push({ x: b.x, y: b.y + 1.6, z: b.z, r: 1.45, b });
      return list;
    }

    fire() {
      const pl = this.player;
      if (this.mode !== 'play' || pl.cd > 0) return;
      pl.cd = pl.hero.fire; pl.attack = 1;
      const fp = this.state.firstPerson;
      const origin = new T.Vector3(pl.pos.x, pl.pos.y + (fp ? 1.35 : 1.1), pl.pos.z);
      const dir = new T.Vector3();
      if (fp) dir.set(-Math.sin(this.yaw) * Math.cos(this.fpPitch), Math.sin(this.fpPitch), -Math.cos(this.yaw) * Math.cos(this.fpPitch));
      else dir.set(Math.sin(pl.face), 0, Math.cos(pl.face));
      // Visée assistée : la cible la plus proche dans le cône.
      let best = null, bestScore = fp ? 0.975 : 0.62;
      const to = new T.Vector3();
      for (const t of this.targets()) {
        to.set(t.x - origin.x, t.y - origin.y, t.z - origin.z);
        const dist = to.length();
        if (dist > 24 || dist < 0.01) continue;
        const dot = to.normalize().dot(dir);
        if (dot > bestScore) { bestScore = dot; best = to.clone(); }
      }
      if (best) { dir.copy(best); if (!fp) pl.face = Math.atan2(dir.x, dir.z); }
      origin.addScaledVector(dir, 0.6);
      const mesh = new T.Mesh(this.k.ball, this.k.shotMat);
      mesh.scale.setScalar(0.2); mesh.position.copy(origin);
      this.level.add(mesh);
      this.shots.push({ mesh, dir, life: 1.15 });
      this.tone.effect('fire');
    }

    damage(amount, fromX, fromZ) {
      const pl = this.player;
      if (pl.inv > 0 || this.mode !== 'play') return;
      pl.hp -= amount; pl.inv = 1.3; pl.hurt = 1; this.shake = 0.5;
      const dx = pl.pos.x - fromX, dz = pl.pos.z - fromZ, len = Math.hypot(dx, dz) || 1;
      pl.vel.x = dx / len * 7; pl.vel.z = dz / len * 7; pl.vel.y = 6; pl.grounded = false;
      this.tone.effect('damage'); this.burst(pl.pos.x, pl.pos.y + 1, pl.pos.z, '#ff5f8f', 14, 4);
      this.hud();
      if (pl.hp <= 0) this.defeat();
    }

    updatePlayer(dt) {
      const pl = this.player, pos = pl.pos, vel = pl.vel, keys = this.keys;
      let ix = this.stick.x, iy = this.stick.y;
      if (keys.has('KeyW') || keys.has('ArrowUp')) iy += 1;
      if (keys.has('KeyS') || keys.has('ArrowDown')) iy -= 1;
      if (keys.has('KeyD') || keys.has('ArrowRight')) ix += 1;
      if (keys.has('KeyA') || keys.has('ArrowLeft')) ix -= 1;
      if (keys.has('KeyJ')) this.yaw += 2 * dt;
      if (keys.has('KeyL')) this.yaw -= 2 * dt;
      const len = Math.hypot(ix, iy);
      if (len > 1) { ix /= len; iy /= len; }
      const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw), sp = pl.hero.speed;
      const wx = (-sin * iy + cos * ix) * sp, wz = (-cos * iy - sin * ix) * sp;
      const accel = pl.grounded ? 14 : 7, k = Math.min(1, accel * dt);
      vel.x = lerp(vel.x, wx, k); vel.z = lerp(vel.z, wz, k);
      if (len > 0.1 && !this.state.firstPerson) {
        let d = Math.atan2(wx, wz) - pl.face;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        pl.face += d * Math.min(1, 14 * dt);
      }
      if (this.state.firstPerson) pl.face = Math.atan2(-sin, -cos);
      // Saut, double saut, tolérance au bord.
      pl.coyote = pl.grounded ? 0.1 : pl.coyote - dt;
      this.jumpBuffer -= dt;
      if (this.jumpBuffer > 0) {
        if (pl.coyote > 0) { vel.y = pl.hero.jump; pl.jumps = 1; pl.coyote = 0; this.jumpBuffer = 0; pl.grounded = false; this.tone.effect('jump'); this.burst(pos.x, pos.y + 0.1, pos.z, '#fff3da', 8, 2.5, 1); }
        else if (pl.jumps < 2) { vel.y = pl.hero.jump * 0.92; pl.jumps = 2; this.jumpBuffer = 0; this.tone.effect('jump'); this.burst(pos.x, pos.y + 0.1, pos.z, this.lookSet.glow, 12, 3, 0.5); }
      }
      const prevY = pos.y;
      vel.y = Math.max(-30, vel.y - GRAVITY * dt);
      pos.x += vel.x * dt; pos.z += vel.z * dt; pos.y += vel.y * dt;
      this.walls(pos);
      const was = pl.grounded;
      pl.grounded = false;
      if (vel.y <= 0) {
        const p = this.groundAt(pos.x, pos.z, pos.y, prevY);
        if (p) {
          if (!was && vel.y < -9) this.burst(pos.x, p.y + 0.1, pos.z, '#fff3da', 10, 3, 1);
          pos.y = p.y; vel.y = 0; pl.grounded = true; pl.jumps = 0;
          this.safe.set(clamp(pos.x, p.x - p.w / 2 + 1, p.x + p.w / 2 - 1), p.y, clamp(pos.z, p.z - p.d / 2 + 1, p.z + p.d / 2 - 1));
          const pi = this.plats.indexOf(p);
          const flag = this.flags.find((f) => f.i === pi && !f.on);
          if (flag) {
            this.raise(flag); this.checkpoint = pi; this.state.saves[this.index] = { cp: pi, sugar: this.sugar }; this.persist();
            this.tone.effect('check'); this.notice('Point de passage atteint !');
          }
          if (p === this.arena && !this.boss.active && !this.boss.dead) this.wakeBoss();
        }
      }
      if (pos.y < this.floor) {
        this.respawn();
        if (this.index >= 0) { pl.inv = 0; this.damage(1, pos.x, pos.z + 1); }
        pl.vel.set(0, 0, 0); pl.grounded = true;
        if (this.mode === 'play') this.notice('Plouf ! Retour sur la terre ferme.', 1.6);
      }
      pl.cd -= dt; pl.inv -= dt; pl.hurt = Math.max(0, pl.hurt - dt * 2.5); pl.attack = Math.max(0, pl.attack - dt * 5);
      if (keys.has('KeyF') || this.touchFire) this.fire();
      pl.speed = Math.hypot(vel.x, vel.z) / sp;
      pl.model.position.copy(pos); pl.model.rotation.y = pl.face;
      pl.model.visible = !this.state.firstPerson && (pl.inv <= 0 || Math.floor(this.time * 14) % 2 === 0);
      this.Fig.pose(pl.model, { time: this.time, speed: pl.grounded ? pl.speed : 0, airborne: !pl.grounded, hurt: pl.hurt, attack: pl.attack });
    }

    touchEnemy(ex, ey, ez, radius, height) {
      const pl = this.player, pos = pl.pos;
      if (Math.hypot(pos.x - ex, pos.z - ez) > radius + RADIUS) return 0;
      if (pos.y > ey + height || pos.y + 1.7 < ey) return 0;
      if (pl.vel.y < -1.5 && pos.y > ey + height * 0.55) { pl.vel.y = 8.5; pl.jumps = 1; return 2; }
      return 1;
    }

    updateMinions(dt) {
      const pl = this.player;
      for (const m of this.minions) {
        if (m.dead) {
          if (m.dead < 1) { m.dead = Math.min(1, m.dead + dt * 3.2); m.model.scale.set(0.56 * (1 + m.dead * 0.3), 0.56 * (1 - m.dead), 0.56 * (1 + m.dead * 0.3)); if (m.dead === 1) m.model.visible = false; }
          continue;
        }
        const p = m.p, near = Math.abs(pl.pos.x - p.x) < p.w / 2 + 0.5 && Math.abs(pl.pos.z - p.z) < p.d / 2 + 0.5 && Math.abs(pl.pos.y - p.y) < 2.2;
        let vx = 0, vz = 0;
        if (near) { const dx = pl.pos.x - m.x, dz = pl.pos.z - m.z, l = Math.hypot(dx, dz) || 1; vx = dx / l * 2.7; vz = dz / l * 2.7; }
        else { vx = m.dir * 1.6; if (Math.abs(m.x + vx * dt - p.x) > p.w / 2 - 0.9) m.dir *= -1; }
        m.x = clamp(m.x + vx * dt, p.x - p.w / 2 + 0.6, p.x + p.w / 2 - 0.6);
        m.z = clamp(m.z + vz * dt, p.z - p.d / 2 + 0.6, p.z + p.d / 2 - 0.6);
        if (vx || vz) m.face = Math.atan2(vx, vz);
        m.hurt = Math.max(0, m.hurt - dt * 3);
        m.model.position.set(m.x, p.y, m.z); m.model.rotation.y = m.face;
        this.Fig.pose(m.model, { time: this.time, speed: near ? 1 : 0.6, hurt: m.hurt });
        const touch = this.touchEnemy(m.x, p.y, m.z, 0.5, 1.05);
        if (touch === 2) this.hitMinion(m, 2);
        else if (touch === 1) this.damage(1, m.x, m.z);
      }
    }

    hitMinion(m, amount) {
      m.hp -= amount; m.hurt = 1; this.tone.effect('hit');
      this.burst(m.x, m.p.y + 0.7, m.z, '#b6f08a', 10, 3.5);
      if (m.hp <= 0) { m.dead = 0.01; this.sugar += 2; this.hud(); this.burst(m.x, m.p.y + 0.6, m.z, '#fff3a8', 18, 5, 4); }
    }

    wakeBoss() {
      const b = this.boss;
      b.active = true; b.state = 'stalk'; b.timer = 1.4;
      $('#boss-hud').hidden = false; $('#boss-name').textContent = this.cast[b.kind].name; $('#boss-bar').style.width = '100%';
      this.notice(BOSS_LINES[b.kind][0], 3);
      setTimeout(() => { if (this.mode === 'play' && this.boss === b && !b.dead) this.notice(BOSS_LINES[b.kind][1], 3.4); }, 3200);
      this.shake = 0.4;
    }

    hitBoss(amount) {
      const b = this.boss;
      if (b.dead || !b.active) return;
      b.hp -= amount; b.hurt = 1; this.tone.effect('hit');
      $('#boss-bar').style.width = Math.max(0, b.hp / b.max * 100) + '%';
      this.burst(b.x, b.y + 1.8, b.z, '#fff3a8', 10, 5);
      if (b.hp <= 0) {
        b.dead = 0.01; this.sugar += 10; this.hud(); this.shake = 0.9; this.tone.effect('check');
        this.burst(b.x, b.y + 1.5, b.z, '#ffd257', 60, 9, 7);
        this.seeds.forEach((s) => s.mesh.removeFromParent()); this.seeds = [];
        $('#boss-hud').hidden = true;
        this.openPortal();
      }
    }

    openPortal() {
      const a = this.arena, g = new T.Group();
      const ring = new T.Mesh(this.k.torus, this.k.portalMat); ring.castShadow = true;
      const disc = new T.Mesh(this.k.disc, this.k.swirl);
      const light = new T.PointLight(this.lookSet.glow, 30, 16);
      g.add(ring, disc, light);
      g.position.set(a.x, a.y + 2.05, a.z - a.d / 2 + 2.6);
      g.scale.setScalar(0.01);
      this.level.add(g);
      this.portal = { g, grow: 0 };
      this.notice('Le portail s’ouvre : traverse-le !', 3.5);
    }

    updateBoss(dt) {
      const b = this.boss, a = this.arena, pl = this.player;
      if (b.dead) {
        if (b.dead < 1) { b.dead = Math.min(1, b.dead + dt * 1.1); b.model.scale.setScalar(1.75 * (1 - b.dead)); b.model.rotation.y += dt * 14; if (b.dead === 1) b.model.visible = false; }
        return;
      }
      b.hurt = Math.max(0, b.hurt - dt * 3);
      const dx = pl.pos.x - b.x, dz = pl.pos.z - b.z, dist = Math.hypot(dx, dz) || 1;
      const rage = b.hp < b.max / 2;
      let speed = 0;
      if (b.active) {
        b.timer -= dt;
        const toward = (v) => { b.x += dx / dist * v * dt; b.z += dz / dist * v * dt; speed = 1; b.face = Math.atan2(dx, dz); };
        if (b.kind === 'carrot') {
          if (b.state === 'stalk') { toward(2.5); b.attack = 0; if (b.timer <= 0) { b.state = 'aim'; b.timer = rage ? 0.5 : 0.75; } }
          else if (b.state === 'aim') { b.face = Math.atan2(dx, dz); b.attack = Math.min(1, b.attack + dt * 3); if (b.timer <= 0) { b.state = 'dash'; b.timer = 0.7; b.dx = dx / dist; b.dz = dz / dist; this.tone.effect('fire'); } }
          else if (b.state === 'dash') {
            b.x += b.dx * 16 * dt; b.z += b.dz * 16 * dt; speed = 1;
            if (Math.random() < 0.6) this.burst(b.x, b.y + 0.3, b.z, '#ffb070', 2, 2, 1);
            if (b.timer <= 0) { b.combo++; if (rage && b.combo % 3) { b.state = 'aim'; b.timer = 0.4; } else { b.state = 'rest'; b.timer = 0.9; } }
          } else { b.attack = Math.max(0, b.attack - dt * 3); if (b.timer <= 0) { b.state = 'stalk'; b.timer = rage ? 1 : 1.7; } }
        } else if (b.kind === 'broccoli') {
          if (b.state === 'stalk') { toward(2); if (b.timer <= 0) { b.state = 'leap'; b.vy = 13; b.dx = dx / dist * Math.min(4, dist); b.dz = dz / dist * Math.min(4, dist); b.attack = 1; } }
          else if (b.state === 'leap') {
            b.vy -= GRAVITY * dt; b.y += b.vy * dt; b.x += b.dx * dt; b.z += b.dz * dt;
            if (b.y <= a.y) {
              b.y = a.y; this.shake = 0.8; this.tone.effect('damage'); this.wave(b.x, b.z, 0);
              if (rage) this.wave(b.x, b.z, 0.55);
              this.burst(b.x, a.y + 0.2, b.z, '#d8ff9a', 30, 7, 2);
              b.state = 'rest'; b.timer = rage ? 0.9 : 1.3;
            }
          } else { b.attack = Math.max(0, b.attack - dt * 2); if (b.timer <= 0) { b.state = 'stalk'; b.timer = rage ? 1.1 : 1.9; } }
        } else {
          b.face = Math.atan2(dx, dz);
          if (b.state === 'stalk') {
            b.x += b.dir * (rage ? 4.4 : 3.2) * dt; speed = 0.8;
            if (Math.abs(b.x - a.x) > a.w / 2 - 3) b.dir = -Math.sign(b.x - a.x);
            b.z = lerp(b.z, a.z - a.d * 0.28 + Math.sin(this.time * 0.7) * 2, dt);
            b.attack = Math.max(0, b.attack - dt * 3);
            if (b.timer <= 0) { b.state = 'aim'; b.timer = 0.45; }
          } else if (b.state === 'aim') {
            b.attack = Math.min(1, b.attack + dt * 4);
            if (b.timer <= 0) {
              const n = rage ? 7 : 5, base = Math.atan2(dx, dz), spread = rage ? 0.95 : 0.7;
              for (let i = 0; i < n; i++) {
                const ang = base + (i / (n - 1) - 0.5) * spread * 2;
                const mesh = new T.Mesh(this.k.ball, this.k.seedMat);
                mesh.scale.set(0.28, 0.28, 0.4); mesh.position.set(b.x, a.y + 0.85, b.z); mesh.rotation.y = ang;
                this.level.add(mesh);
                this.seeds.push({ mesh, vx: Math.sin(ang) * 9.5, vz: Math.cos(ang) * 9.5, life: 3.2 });
              }
              this.tone.effect('fire'); b.state = 'stalk'; b.timer = rage ? 1.15 : 1.8; b.dir *= Math.random() < 0.4 ? -1 : 1;
            }
          }
        }
        b.x = clamp(b.x, a.x - a.w / 2 + 1.6, a.x + a.w / 2 - 1.6);
        b.z = clamp(b.z, a.z - a.d / 2 + 1.6, a.z + a.d / 2 - 1.6);
        const touch = this.touchEnemy(b.x, b.y, b.z, 1.05, 3.1);
        if (touch === 2) this.hitBoss(1);
        else if (touch === 1) this.damage(1, b.x, b.z);
      } else b.face = Math.atan2(dx, dz);
      b.model.position.set(b.x, b.y, b.z);
      b.model.rotation.y = b.face;
      this.Fig.pose(b.model, { time: this.time, speed, hurt: b.hurt, attack: b.attack, airborne: b.state === 'leap' });
    }

    wave(x, z, delay) {
      const mat = this.keep(new T.MeshBasicMaterial({ color: '#eaff8a', transparent: true }));
      const mesh = new T.Mesh(this.k.wave, mat);
      mesh.position.set(x, this.arena.y + 0.25, z); mesh.visible = false;
      this.level.add(mesh);
      this.waves.push({ mesh, mat, x, z, r: 0.6, delay });
    }

    updateThings(dt) {
      const pl = this.player, pos = pl.pos, d = this.dummy;
      // Bonbons
      this.candies.forEach((c, i) => {
        if (c.on && Math.abs(pos.x - c.x) < 0.9 && Math.abs(pos.z - c.z) < 0.9 && pos.y + 1.9 > c.y && pos.y < c.y + 0.7) {
          c.on = false; this.sugar++; this.tone.effect('candy'); this.burst(c.x, c.y, c.z, '#ffe27a', 9, 3);
          if (this.sugar % 20 === 0 && pl.hp < pl.hero.hp) { pl.hp++; this.notice('20 bonbons : un cœur regagné !', 1.8); }
          this.hud();
        }
        d.position.set(c.x, c.y + Math.sin(this.time * 2.4 + c.phase) * 0.12, c.z);
        d.rotation.set(0.3, this.time * 1.8 + c.phase, 0.35);
        d.scale.setScalar(c.on ? 1 : 0);
        d.updateMatrix(); this.candyMesh.setMatrixAt(i, d.matrix);
      });
      this.candyMesh.instanceMatrix.needsUpdate = true;
      for (const h of this.hearts) {
        if (!h.on) continue;
        h.mesh.rotation.y = this.time * 1.6; h.mesh.position.y += Math.sin(this.time * 2.2) * 0.004;
        if (pos.distanceTo(h.mesh.position) < 1.5 && pl.hp < pl.hero.hp) {
          h.on = false; h.mesh.visible = false; pl.hp++; this.hud(); this.tone.effect('check');
          this.burst(h.mesh.position.x, h.mesh.position.y, h.mesh.position.z, '#ff7fa8', 20, 4, 3);
        }
      }
      for (const f of this.flags) f.cloth.rotation.y = Math.sin(this.time * 2.6 + f.i) * 0.28;
      // Tirs du héros
      const targets = this.targets();
      this.shots = this.shots.filter((s) => {
        s.life -= dt; s.mesh.position.addScaledVector(s.dir, 26 * dt);
        const p = s.mesh.position;
        if (Math.random() < 0.7) this.burst(p.x, p.y, p.z, this.lookSet.shot, 1, 0.6, 0.2);
        for (const t of targets) {
          if (Math.hypot(p.x - t.x, p.z - t.z) < t.r && Math.abs(p.y - t.y) < t.r + 0.5) {
            if (t.m && !t.m.dead) this.hitMinion(t.m, 1); else if (t.b) this.hitBoss(1);
            s.life = 0; break;
          }
        }
        if (s.life <= 0) { s.mesh.removeFromParent(); return false; }
        return true;
      });
      this.seeds = this.seeds.filter((s) => {
        s.life -= dt; s.mesh.position.x += s.vx * dt; s.mesh.position.z += s.vz * dt;
        const p = s.mesh.position;
        if (Math.hypot(p.x - pos.x, p.z - pos.z) < 0.62 && pos.y < p.y + 0.3 && pos.y + 1.7 > p.y - 0.3) { this.damage(1, p.x - s.vx, p.z - s.vz); s.life = 0; }
        if (s.life <= 0) { s.mesh.removeFromParent(); return false; }
        return true;
      });
      this.waves = this.waves.filter((w) => {
        if (w.delay > 0) { w.delay -= dt; return true; }
        w.mesh.visible = true; w.r += 8.5 * dt; w.mesh.scale.set(w.r, 1 + Math.sin(this.time * 20) * 0.2, w.r);
        w.mat.opacity = clamp((17 - w.r) / 5, 0, 1);
        const dist = Math.hypot(pos.x - w.x, pos.z - w.z);
        if (Math.abs(dist - w.r) < 0.55 && pos.y < this.arena.y + 0.55 && pl.grounded) this.damage(1, w.x, w.z);
        if (w.r > 17) { w.mesh.removeFromParent(); w.mat.dispose(); this.owned.delete(w.mat); return false; }
        return true;
      });
      if (this.portal) {
        const g = this.portal.g;
        this.portal.grow = Math.min(1, this.portal.grow + dt * 1.2);
        g.scale.setScalar(this.portal.grow * (1 + Math.sin(this.time * 3) * 0.03));
        g.children[0].rotation.z = this.time * 0.6;
        if (Math.random() < 0.5) this.burst(g.position.x + (Math.random() - 0.5) * 3, g.position.y - 1.6, g.position.z, this.lookSet.glow, 1, 0.4, 3.5);
        if (this.portal.grow === 1 && Math.abs(pos.x - g.position.x) < 1.5 && Math.abs(pos.z - g.position.z) < 0.9 && pos.y < g.position.y + 1.6) this.win();
      }
      this.k.swirl.uniforms.t.value = this.time;
      // Particules
      const P = this.pPos, V = this.pVel, L = this.pLife;
      for (let i = 0; i < this.pN; i++) {
        if (L[i] <= 0) continue;
        L[i] -= dt; const j = i * 3;
        if (L[i] <= 0) { P[j + 1] = -999; continue; }
        V[j + 1] -= 7 * dt; P[j] += V[j] * dt; P[j + 1] += V[j + 1] * dt; P[j + 2] += V[j + 2] * dt;
        if (L[i] < 0.25) { const f = 1 - dt * 5; this.pCol[j] *= f; this.pCol[j + 1] *= f; this.pCol[j + 2] *= f; }
      }
      this.particles.geometry.attributes.position.needsUpdate = true;
      this.particles.geometry.attributes.color.needsUpdate = true;
    }

    updateCamera(k) {
      const pos = this.player.pos, cam = this.camera;
      const sh = this.shake * 0.25, jx = (Math.random() - 0.5) * sh, jy = (Math.random() - 0.5) * sh;
      if (this.state.firstPerson) {
        cam.position.set(pos.x + jx, pos.y + 1.5 + jy, pos.z);
        cam.rotation.set(this.fpPitch, this.yaw, 0, 'YXZ');
      } else {
        this.focus ||= new T.Vector3(pos.x, pos.y + 1.3, pos.z);
        this.focus.x = lerp(this.focus.x, pos.x, k); this.focus.z = lerp(this.focus.z, pos.z, k);
        this.focus.y = lerp(this.focus.y, pos.y + 1.3, Math.min(1, k * 0.6));
        const portrait = cam.aspect < 1, dist = (portrait ? 9.4 : 7.6) * (this.index < 0 ? (portrait ? 1.5 : 1.2) : 1), cp = Math.cos(this.pitch);
        cam.position.set(this.focus.x + Math.sin(this.yaw) * cp * dist + jx, this.focus.y + Math.sin(this.pitch) * dist + jy, this.focus.z + Math.cos(this.yaw) * cp * dist);
        cam.lookAt(this.focus.x, this.focus.y + 0.4, this.focus.z);
      }
      this.sun.target.position.set(pos.x, pos.y, pos.z - 4);
      this.sun.position.copy(this.sun.target.position).addScaledVector(this.sunDir, 55);
    }

    frame(now) {
      this.raf = requestAnimationFrame((t) => this.frame(t));
      const raw = (now - this.last) / 1000;
      this.last = now;
      const dt = Math.min(1 / 30, Math.max(0, raw));
      if (this.mode === 'play' && this.level) {
        this.time += dt; this.elapsed += dt;
        this.shake = Math.max(0, this.shake - dt * 2.4);
        this.updatePlayer(dt);
        if (this.mode === 'play') { this.updateMinions(dt); this.updateBoss(dt); }
        if (this.mode === 'play') this.updateThings(dt);
        if (this.gates.length) this.updateGates(dt);
        this.updateCamera(Math.min(1, dt * 9));
        // Qualité adaptative : on allège le rendu si l'appareil peine.
        if (this.state.quality !== '4k' && raw < 0.25) {
          this.slow += raw; this.frames++;
          if (this.frames >= 90) {
            const avg = this.slow / this.frames; this.slow = this.frames = 0;
            if (avg > 1 / 42 && this.scale > 0.55) { this.scale *= 0.85; this.resize(); }
          }
        }
      } else if (this.level && this.mode === 'card') {
        // Derrière les cartes, la caméra tourne doucement autour du héros.
        this.time += dt;
        if (!this.state.firstPerson) this.yaw += dt * 0.12;
        this.Fig.pose(this.player.model, { time: this.time });
        this.player.model.visible = true;
        this.updateCamera(1);
        if (this.gates.length) this.updateGates(dt);
        if (this.state.firstPerson) { const p = this.player.pos; this.camera.position.set(p.x + 3, p.y + 3, p.z + 6.5); this.camera.lookAt(p.x, p.y + 1.2, p.z); }
      }
      this.decor?.update(this.time);
      if (this.level) this.renderer.render(this.scene, this.camera);
    }

    dispose() {
      cancelAnimationFrame(this.raf);
      clearTimeout(this.noticeTimer);
      this.abort.abort(); this.observer?.disconnect();
      if (document.fullscreenElement) document.exitFullscreen?.().catch?.(() => {});
      this.clearLevel();
      this.scene.environment = null;
      for (const r of this.owned) r.dispose();
      this.owned.clear();
      this.sun.shadow.map?.dispose();
      this.renderer.dispose();
      this.renderer.forceContextLoss?.();
      this.renderer.domElement.remove();
      $('#game-notice').classList.remove('on');
      $('#boss-hud').hidden = true;
    }
  }

  window.CandyGame = CandyGame;
})();
