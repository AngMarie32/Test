/* The city: ground, buildings, tower, couriers, weather, camera. */
THREE.ColorManagement.legacyMode = false; // hex colours are sRGB
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const canvasTex = (w, h, draw) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = 8; return t;
};
const rnd = rng(2024);

const World = (() => {
  const el = document.getElementById('city');
  const renderer = new THREE.WebGLRenderer({ canvas: el, antialias: true, powerPreference: 'high-performance' });
  renderer.outputEncoding = THREE.sRGBEncoding; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.35;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene(); scene.fog = new THREE.Fog(0x46516c, 95, 290);
  const camera = new THREE.PerspectiveCamera(42, 1, .3, 900);
  const controls = new THREE.OrbitControls(camera, el);
  Object.assign(controls, { enableDamping: true, dampingFactor: .07, maxPolarAngle: 1.45, minDistance: 34, maxDistance: 230, enablePan: false, autoRotateSpeed: .28, rotateSpeed: .6 });
  const cars = [], couriers = [], buildings = {}, picks = [], ticks = [];
  const add = (m, p = scene) => (p.add(m), m);

  /* sky and light */
  add(new THREE.Mesh(new THREE.SphereGeometry(420, 32, 20), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: { t: { value: 0 } },
    vertexShader: 'varying vec3 p;void main(){p=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec3 p;uniform float t;
      float h(vec2 v){return fract(sin(dot(v,vec2(127.1,311.7)))*43758.5453);}
      float n(vec2 v){vec2 i=floor(v),f=fract(v);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
      void main(){float y=max(p.y,0.);vec2 q=p.xz/(y+.22)*1.7+t*.01;
        float c=n(q)*.5+n(q*2.1)*.28+n(q*4.3)*.14+n(q*9.)*.08;
        vec3 a=mix(vec3(.275,.318,.424),vec3(.075,.095,.17),smoothstep(0.,.55,y));
        a+=vec3(.13,.15,.2)*smoothstep(.45,.8,c)*smoothstep(.02,.2,y);
        gl_FragColor=vec4(a,1.);}`
  })));
  const sky = scene.children[0];
  add(new THREE.HemisphereLight(0xb9caf2, 0x7d7488, .95));
  const moon = add(new THREE.DirectionalLight(0xd6e1ff, 1.25)); moon.position.set(-60, 110, 55); moon.castShadow = true;
  moon.shadow.mapSize.set(2048, 2048); Object.assign(moon.shadow.camera, { left: -95, right: 95, top: 95, bottom: -95, near: 10, far: 260 }); moon.shadow.bias = -.0008; moon.shadow.normalBias = .3;
  const heart = add(new THREE.PointLight(0xffc870, 1.4, 60, 1.6)); heart.position.set(0, 9, 14);

  /* ground: snowy lots, spoke roads between districts, ring roads */
  const R = 150, polar = (a, r) => [Math.cos(a) * r, Math.sin(a) * r], RINGS = [18, 62, 88], SP = k => (k + .5) * Math.PI / 4;
  const ground = add(new THREE.Mesh(new THREE.CircleGeometry(R, 80), new THREE.MeshStandardMaterial({
    roughness: .95, map: canvasTex(2048, 2048, (g, w) => {
      const s = w / (2 * R); g.fillStyle = '#a9b3c6'; g.fillRect(0, 0, w, w);
      for (let i = 0; i < 2600; i++) { g.fillStyle = `rgba(${rnd() < .5 ? '222,230,245' : '120,130,155'},${rnd() * .22})`; g.beginPath(); g.ellipse(rnd() * w, rnd() * w, 3 + rnd() * 26, 2 + rnd() * 14, rnd() * 3, 0, 7); g.fill(); }
      g.translate(w / 2, w / 2); g.scale(s, s);
      const roads = (width, col, dash) => {
        g.lineWidth = width; g.strokeStyle = col; g.setLineDash(dash || []);
        for (const r of RINGS) { g.beginPath(); g.arc(0, 0, r, 0, 7); g.stroke(); }
        for (let k = 0; k < 8; k++) { g.beginPath(); g.moveTo(...polar(SP(k), 18)); g.lineTo(...polar(SP(k), R)); g.stroke(); }
        g.beginPath(); g.arc(0, 0, 40, 0, 7); g.lineWidth = width * .55; g.stroke();
      };
      roads(8.4, '#d3dbea'); roads(6.6, '#3a4256'); roads(.22, '#c9b27a', [1.6, 1.8]); g.setLineDash([]);
      g.fillStyle = '#4b546b'; g.beginPath(); g.arc(0, 0, 14.6, 0, 7); g.fill(); g.lineWidth = .5; g.strokeStyle = '#f0c36a'; g.beginPath(); g.arc(0, 0, 13.8, 0, 7); g.stroke();
    })
  })));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true;
  const apron = add(new THREE.Mesh(new THREE.RingGeometry(R - 1, 420, 64), new THREE.MeshStandardMaterial({ color: 0x7d879c, roughness: 1 }))); apron.rotation.x = -Math.PI / 2; apron.position.y = -.05;

  /* facades: one tile is 8 bays by 8 floors */
  const facade = kind => {
    const lit = Array.from({ length: 64 }, () => rnd() < .46 ? .45 + rnd() * .55 : 0);
    const paint = glow => canvasTex(512, 512, g => {
      g.fillStyle = glow ? '#1d1d1f' : '#6d7489'; g.fillRect(0, 0, 512, 512);
      for (let i = 0; i < 64; i++) {
        const x = i % 8 * 64, y = (i >> 3) * 64, L = lit[i];
        const [a, b, w, h] = kind === 'grid' ? [12, 12, 40, 38] : kind === 'fin' ? [14, 0, 36, 57] : [0, 14, 64, 36];
        if (glow) { g.fillStyle = L ? `rgb(${255 * L | 0},${205 * L | 0},${120 * L | 0})` : '#262a33'; }
        else g.fillStyle = L ? '#c8a562' : ['#28324a', '#303c57', '#222b41'][i % 3];
        g.fillRect(x + a, y + b, w, h);
        g.fillStyle = glow ? '#141416' : '#4a5269';
        if (kind === 'grid') g.fillRect(x + 31, y + 12, 3, 38); if (kind === 'band') g.fillRect(x + 62, y + 14, 3, 36);
        if (L && rnd() < .5) { g.fillStyle = glow ? 'rgba(0,0,0,.45)' : 'rgba(40,40,60,.5)'; g.fillRect(x + a, y + b, w, h * rnd() * .6); }
      }
    });
    const m = paint(false), e = paint(true); for (const t of [m, e]) t.wrapS = t.wrapT = THREE.RepeatWrapping; return { m, e };
  };
  const F = { grid: facade('grid'), fin: facade('fin'), band: facade('band') };
  const roof = new THREE.MeshStandardMaterial({ color: 0xdbe4f5, roughness: .95 }), dark = new THREE.MeshStandardMaterial({ color: 0x394055, roughness: .7 });
  const wall = (kind, color = 0xffffff) => new THREE.MeshStandardMaterial({ map: F[kind].m, emissiveMap: F[kind].e, emissive: 0xffffff, emissiveIntensity: .85, color, roughness: .55, metalness: .15 });
  const glow = c => new THREE.MeshBasicMaterial({ color: c, toneMapped: false });

  function boxGeo(w, h, d) { // windows keep one size whatever the building
    const g = new THREE.BoxGeometry(w, h, d), uv = g.attributes.uv, U = 9, W = 11;
    for (let i = 0; i < 24; i++) { const f = i >> 2; if (f === 2 || f === 3) continue; uv.setXY(i, uv.getX(i) * Math.max(1, Math.round((f < 2 ? d : w) / U * 8)) / 8, uv.getY(i) * Math.max(1, Math.round(h / W * 8)) / 8); }
    return g;
  }
  function cylGeo(r1, r2, h, n) {
    const g = new THREE.CylinderGeometry(r1, r2, h, n), uv = g.attributes.uv, side = (n + 1) * 2;
    for (let i = 0; i < side; i++) uv.setXY(i, uv.getX(i) * Math.round(6.28 * r2 / 9 * 8) / 8, uv.getY(i) * Math.round(h / 11 * 8) / 8); return g;
  }
  function merge(list) { // positions only, for flat-colour trim
    const p = list.flatMap(g => [...g.toNonIndexed().attributes.position.array]), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); return g;
  }
  const bar = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
  function frame(w, h, d, t = .22) { // lit edges of a block whose base is at y=0
    const l = []; for (const sx of [-1, 1]) for (const sz of [-1, 1]) l.push(bar(t, h, t, sx * w / 2, h / 2, sz * d / 2));
    for (const s of [-1, 1]) l.push(bar(w, t, t, 0, h, s * d / 2), bar(t, t, d, s * w / 2, h, 0)); return merge(l);
  }

  /* a building keeps its own wall and trim materials so its signal can recolour it */
  function make(id, x, z, h, kind, tint) {
    const g = add(new THREE.Group()); g.position.set(x, 0, z); g.lookAt(0, 0, 0);
    const b = { id, g, h, wall: wall(kind, tint), trim: glow(0xffffff), pos: V(x, 0, z) }; buildings[id] = b;
    const solid = m => { m.castShadow = m.receiveShadow = true; m.userData.id = id; picks.push(m); return add(m, g); };
    b.box = (w, hh, d, y = 0, px = 0, pz = 0, tr = true) => {
      const m = solid(new THREE.Mesh(boxGeo(w, hh, d), [b.wall, b.wall, roof, roof, b.wall, b.wall])); m.position.set(px, y + hh / 2, pz);
      if (tr) { const f = add(new THREE.Mesh(frame(w + .1, hh, d + .1), b.trim), g); f.position.set(px, y, pz); } return m;
    };
    b.cyl = (r1, r2, hh, n, y = 0) => { const m = solid(new THREE.Mesh(cylGeo(r1, r2, hh, n), [b.wall, roof, roof])); m.position.y = y + hh / 2; return m; };
    b.ring = (r, y, t = .16) => { const m = add(new THREE.Mesh(new THREE.TorusGeometry(r, t, 6, 48), b.trim), g); m.rotation.x = Math.PI / 2; m.position.y = y; return m; };
    b.prop = (geo, mat, px, y, pz) => { const m = add(new THREE.Mesh(geo, mat), g); m.position.set(px, y, pz); m.castShadow = true; return m; };
    b.base = (w, d) => { const m = b.prop(new THREE.BoxGeometry(w, .5, d), roof, 0, .25, 0); m.receiveShadow = true; };
    return b;
  }
  const at = deg => polar(deg * Math.PI / 180, 45), bx = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  let b;
  b = make('equities', ...at(135), 27, 'fin', 0xb9d8d0); b.base(17, 16); b.box(13, 24, 12, .5); b.prop(bx(7, 1.8, 6), dark, 0, 25.4, 0); b.box(6, 11, 6, .5, -10.5, 1);
  { const l = [], X = (y, s) => { const g = new THREE.BoxGeometry(.3, 14.4, .3); g.rotateZ(s * .98); return g.translate(0, y, 6.2); }; for (const y of [4.8, 12.4, 20]) l.push(X(y, 1), X(y, -1)); const m = merge(l); for (const r of [0, Math.PI]) { const k = add(new THREE.Mesh(m, b.trim), b.g); k.rotation.y = r; } }
  b = make('fixed', ...at(180), 29, 'band', 0xe0cfae); b.base(17, 17); b.box(14, 13, 14, .5); b.box(11, 9, 11, 13.5); b.box(8, 6, 8, 22.5); b.prop(bx(3, 1.4, 3), dark, 0, 29.2, 0);
  b = make('macro', ...at(-135), 24, 'fin', 0xc4d6cd); b.base(18, 17); b.box(15, 13, 13, .5); b.cyl(5.2, 5.2, 4, 24, 13.5); b.ring(5.4, 17.6);
  b.prop(new THREE.SphereGeometry(5, 28, 14, 0, 6.3, 0, 1.57), new THREE.MeshStandardMaterial({ color: 0x86b5a4, roughness: .45, metalness: .4 }), 0, 17.6, 0); b.prop(new THREE.CylinderGeometry(.12, .3, 4, 8), dark, 0, 24, 0);
  { const c = new THREE.CylinderGeometry(.5, .55, 11, 10), m = new THREE.MeshStandardMaterial({ color: 0xc3cbd9, roughness: .7 }); for (let i = -3; i < 4; i++) b.prop(c, m, i * 2.1, 6, 7.3); }
  b = make('currencies', ...at(-90), 32, 'grid', 0xd9d2c4); b.base(17, 15); b.box(6, 30, 9, .5, -3.9); b.box(6, 25, 9, .5, 3.9); b.prop(bx(2.4, 1.5, 5), dark, 0, 17, 0); b.prop(bx(2.4, 1.5, 5), dark, 0, 9, 0);
  b = make('energy', ...at(-45), 22, 'band', 0xcdc5bb); b.base(17, 16); b.box(13, 17, 11, .5);
  for (const x of [-3.4, 3.4]) { const t = b.prop(new THREE.LatheGeometry([[2.6, 0], [2, 2.4], [1.75, 4], [2, 5.6]].map(p => new THREE.Vector2(...p)), 20), new THREE.MeshStandardMaterial({ color: 0xcfd6e4, side: 2 }), x, 17.5, 0); add(new THREE.Mesh(new THREE.TorusGeometry(2, .14, 6, 24), b.trim), t).rotation.x = 1.571; t.children[0].position.y = 5.6; }
  b = make('global', ...at(0), 21, 'band', 0xe2d6bd); b.base(18, 18); b.cyl(7.4, 7.4, 15, 40, .5); for (const y of [.8, 5.5, 10.5, 15.5]) b.ring(7.5, y);
  { const s = add(new THREE.Group(), b.g); s.position.y = 20; for (let i = 0; i < 3; i++) add(new THREE.Mesh(new THREE.TorusGeometry(3.4, .11, 6, 40), b.trim), s).rotation.y = i * 1.05; const e = add(new THREE.Mesh(new THREE.TorusGeometry(3.4, .11, 6, 40), b.trim), s); e.rotation.x = 1.571; add(new THREE.Mesh(new THREE.SphereGeometry(3, 24, 16), new THREE.MeshStandardMaterial({ color: 0x38517d, roughness: .4 })), s); ticks.push(t => s.rotation.y = t * .3); }
  b = make('spreads', ...at(45), 21, 'fin', 0xd6bfc4); b.base(18, 16); b.box(11, 19, 11, .5, 2.4); b.box(6, 10, 8, .5, -6.4, 0); b.prop(bx(5, 1.6, 5), dark, 2.4, 20.3, 0);
  b = make('options', ...at(90), 15, 'grid', 0xe0cba6); b.base(17, 17);[[7.6, 5, .5], [6, 4.6, 5.5], [4.4, 4, 10.1]].forEach(([r, h, y]) => { b.cyl(r, r, h, 8, y); b.ring(r, y + h, .13); });
  b = make('research', ...polar(-112 * Math.PI / 180, 76), 46, 'grid', 0x9fb6d6); b.base(17, 17); b.cyl(6, 6.6, 34, 6, .5); b.cyl(4.6, 4.8, 9, 6, 34.5); b.ring(6.1, 34.6); b.ring(4.7, 43.6); b.prop(new THREE.CylinderGeometry(.1, .3, 9, 8), dark, 0, 48, 0);

  /* regime tower: one lit storey block per district */
  const tower = add(new THREE.Group()), tiers = {}, ORDER = ['fixed', 'options', 'global', 'energy', 'spreads', 'macro', 'currencies', 'equities']; let ty = 1;
  { const p = add(new THREE.Mesh(new THREE.CylinderGeometry(12, 12.6, 1, 48), roof), tower); p.position.y = .5; p.receiveShadow = true; }
  ORDER.forEach((id, i) => {
    const w = [15, 14, 13, 13, 12, 12, 10.6, 9.4][i], h = 5.4, m = wall('fin', 0xd8dbe6), t = glow(0xffffff);
    const k = add(new THREE.Mesh(boxGeo(w, h, w), [m, m, roof, roof, m, m]), tower); k.position.y = ty + h / 2; k.castShadow = true; k.userData.id = 'regime'; picks.push(k);
    const f = add(new THREE.Mesh(frame(w + .1, h - .2, w + .1, .26), t), tower); f.position.y = ty;
    tiers[id] = { m, t, y: ty + h / 2 }; ty += h;
  });
  const crown = glow(0xffb638), TOP = ty;
  { const c = add(new THREE.Mesh(bx(6.4, 1.8, 6.4), dark), tower); c.position.y = ty + .9; add(new THREE.Mesh(frame(6.5, 1.8, 6.5), crown), tower).position.y = ty; add(new THREE.Mesh(new THREE.CylinderGeometry(.12, .4, 8, 8), crown), tower).position.y = ty + 5.6; add(new THREE.Mesh(new THREE.SphereGeometry(.9, 16, 12), crown), tower).position.y = ty + 9.8; }
  buildings.regime = { id: 'regime', g: tower, h: TOP + 1, pos: V(0, 0, 0) };

  /* light beams */
  const fade = canvasTex(4, 256, g => { const l = g.createLinearGradient(0, 0, 0, 256); l.addColorStop(0, '#000'); l.addColorStop(1, '#fff'); g.fillStyle = l; g.fillRect(0, 0, 4, 256); });
  function beam(x, y, z, r1, r2, h, a) {
    const m = add(new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, h, 20, 1, true), new THREE.MeshBasicMaterial({ alphaMap: fade, transparent: true, opacity: a, side: 2, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false })));
    m.position.set(x, y + h / 2, z); return m;
  }
  for (const d of DISTRICTS) { const k = buildings[d.id]; k.beam = beam(k.pos.x, k.h, k.pos.z, .25, 1.4, 52, .5); }
  const rs = buildings.research; rs.beam = beam(rs.pos.x, rs.h, rs.pos.z, .2, 1.2, 50, .5);
  const mainBeam = beam(0, TOP + 9, 0, 4.6, 4.2, 120, .26);

  /* filler blocks and far skyline */
  const spot = (r) => { let a; do a = rnd() * 6.283; while (Math.abs(((a / (Math.PI / 4) + .5) % 1 + 1) % 1 - 0) < 5.6 / r / (Math.PI / 4) || Math.abs(((a / (Math.PI / 4) + .5) % 1 + 1) % 1 - 1) < 5.6 / r / (Math.PI / 4)); return a; };
  function blocks(n, place, kind, tint) {
    const w = wall(kind, tint), g = new THREE.BoxGeometry(1, 1, 1).translate(0, .5, 0), m = new THREE.InstancedMesh(g, [w, w, roof, roof, w, w], n), o = new THREE.Object3D(); w.emissiveIntensity = .6;
    for (let i = 0; i < n; i++) { const [x, z, a, b, h] = place(i); o.position.set(x, 0, z); o.lookAt(0, 0, 0); o.scale.set(a, h, b); o.updateMatrix(); m.setMatrixAt(i, o.matrix); m.setColorAt(i, new THREE.Color().setHSL(.6, .1, .55 + rnd() * .35)); }
    m.castShadow = m.receiveShadow = true; m.frustumCulled = false; return add(m);
  }
  const clear = (x, z) => Math.hypot(x - rs.pos.x, z - rs.pos.z) > 15;
  blocks(74, () => { let r, a, x, z; do { r = 69 + rnd() * 12; a = spot(r); [x, z] = polar(a, r); } while (!clear(x, z)); return [x, z, 5 + rnd() * 3, 5 + rnd() * 3, 3 + rnd() * 6]; }, 'grid', 0xc9c4c0);
  blocks(110, () => { const r = 95 + rnd() * 34, [x, z] = polar(spot(r), r); return [x, z, 6 + rnd() * 5, 6 + rnd() * 5, 7 + rnd() * 16]; }, 'band', 0x9ea6b8);
  blocks(320, () => { const r = 145 + rnd() * 120, [x, z] = polar(rnd() * 6.283, r); return [x, z, 7 + rnd() * 8, 7 + rnd() * 8, 14 + rnd() * rnd() * 62]; }, 'grid', 0x7f8aa3).castShadow = false;

  /* trees, lamps, cars */
  { const n = 230, m = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1.25, 1), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true }), n), k = new THREE.InstancedMesh(new THREE.CylinderGeometry(.16, .2, 1.4, 5), dark, n), o = new THREE.Object3D();
    for (let i = 0; i < n; i++) { const r = [22.8, 35.5, 57.5, 67][i % 4] + rnd() * 1.6, [x, z] = polar(spot(r), r), s = .7 + rnd() * .7; o.position.set(x, 1.9 * s, z); o.scale.set(s, s * 1.15, s); o.rotation.y = rnd() * 6; o.updateMatrix(); m.setMatrixAt(i, o.matrix); m.setColorAt(i, new THREE.Color().setHSL(.42, .22, .3 + rnd() * .38)); o.position.y = .6 * s; o.updateMatrix(); k.setMatrixAt(i, o.matrix); }
    m.castShadow = true; add(m); add(k); }
  const dot = canvasTex(64, 64, g => { const l = g.createRadialGradient(32, 32, 0, 32, 32, 32); l.addColorStop(0, '#fff'); l.addColorStop(.3, 'rgba(255,255,255,.65)'); l.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = l; g.fillRect(0, 0, 64, 64); });
  { const p = []; for (const r of RINGS) for (let i = 0, n = r * 1.1 | 0; i < n; i++) { const [x, z] = polar(i / n * 6.283, r + (i % 2 ? 4 : -4)); p.push(x, 2.4, z); }
    for (let k = 0; k < 8; k++) for (let r = 24; r < 140; r += 7) { const [x, z] = polar(SP(k), r), s = (r / 7 | 0) % 2 ? 4 : -4; p.push(x - Math.sin(SP(k)) * s, 2.4, z + Math.cos(SP(k)) * s); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    add(new THREE.Points(g, new THREE.PointsMaterial({ map: dot, color: 0xffcf86, size: 2.3, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }))); }
  { const n = 96, m = add(new THREE.InstancedMesh(bx(.9, .6, 1.9), new THREE.MeshBasicMaterial({ toneMapped: false }), n)), o = new THREE.Object3D(); m.frustumCulled = false;
    for (let i = 0; i < n; i++) { const dir = i % 2 ? 1 : -1; cars.push({ ring: i % 3, dir, k: i % 8, p: rnd(), v: 5 + rnd() * 5 }); m.setColorAt(i, new THREE.Color(dir > 0 ? '#ffe9bf' : '#ff6a5c')); }
    ticks.push(t => { cars.forEach((c, i) => { let x, z;
      if (c.ring < 2) { const r = RINGS[c.ring] + c.dir * 1.5, a = c.p * 6.283 + c.dir * t * c.v / r;[x, z] = polar(a, r); o.rotation.set(0, -a, 0); }
      else { const L = 116, r = 22 + (((c.p * L + c.dir * t * c.v) % L) + L) % L, a = SP(c.k);[x, z] = polar(a, r); x -= Math.sin(a) * c.dir * 1.5; z += Math.cos(a) * c.dir * 1.5; o.rotation.set(0, -a + 1.571, 0); }
      o.position.set(x, .45, z); o.updateMatrix(); m.setMatrixAt(i, o.matrix); }); m.instanceMatrix.needsUpdate = true; }); }

  /* couriers: paper-dart shapes flying each vote to its storey */
  { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 1.7, -1, 0, -1.1, 0, .25, -.6, 0, 0, 1.7, 0, .25, -.6, 1, 0, -1.1, 0, 0, 1.7, 0, -.7, -.8, 0, .25, -.6], 3));
    const path = (from, to, y0, y1, id) => { const d = V(to.x - from.x, 0, to.z - from.z).normalize(), s = V(-d.z, 0, d.x).multiplyScalar(5); return new THREE.QuadraticBezierCurve3(V(from.x, y0, from.z).addScaledVector(d, 6), from.clone().lerp(to, .5).setY(Math.max(y0, y1) + 5).add(s), V(to.x, y1, to.z).addScaledVector(d, -6.5)); };
    const spawn = (id, curve, n) => { const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: 2, toneMapped: false }); for (let i = 0; i < n; i++) { const m = add(new THREE.Mesh(g, mat)); m.scale.setScalar(1.05); couriers.push({ m, curve, o: i / n }); } return mat; };
    for (const d of DISTRICTS) buildings[d.id].courier = spawn(d.id, path(buildings[d.id].pos, V(0, 0, 0), buildings[d.id].h * .7, tiers[d.id].y), 4);
    rs.courier = spawn('research', path(rs.pos, V(0, 0, 0), 40, TOP - 2), 4);
    const p = V(), q = V(); ticks.push(t => { for (const c of couriers) { const u = (t * .085 + c.o) % 1; c.curve.getPoint(u, p); c.curve.getTangent(u, q); c.m.position.copy(p); c.m.lookAt(q.add(p)); c.m.scale.setScalar(1.15 * Math.min(1, u * 9, (1 - u) * 9)); } }); }

  /* snow */
  const N = 2600, sp = new Float32Array(N * 3), snowG = new THREE.BufferGeometry(); for (let i = 0; i < N; i++) sp.set([(rnd() - .5) * 200, rnd() * 100, (rnd() - .5) * 200], i * 3);
  snowG.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  const snow = add(new THREE.Points(snowG, new THREE.PointsMaterial({ map: dot, color: 0xffffff, size: .8, transparent: true, opacity: .85, depthWrite: false, fog: false }))); snow.frustumCulled = false; let fall = 4;

  /* alert ribbons between a district and the tower */
  let ribbons = [];
  function setAlerts(list) {
    ribbons.forEach(r => { scene.remove(r); r.material.map.dispose(); r.material.dispose(); r.geometry.dispose(); });
    ribbons = list.slice(0, 3).map(a => {
      const col = SIG[a.kind].hex, tex = canvasTex(1024, 88, (g, w, h) => { g.fillStyle = a.kind < 0 ? '#4d1526' : a.kind > 0 ? '#0f3b2a' : '#3c2d12'; g.beginPath(); g.roundRect ? g.roundRect(3, 3, w - 6, h - 6, 41) : g.rect(3, 3, w - 6, h - 6); g.fill(); g.lineWidth = 4; g.strokeStyle = col; g.stroke(); g.fillStyle = col; g.font = '600 48px "Barlow Semi Condensed",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(a.text, w / 2, h / 2 + 2, w - 50); });
      const m = add(new THREE.Mesh(new THREE.PlaneGeometry(30, 2.6), new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: 2, toneMapped: false, depthWrite: false, depthTest: false })));
      const p = buildings[a.from].pos; m.position.copy(p).multiplyScalar(.54).setY(11); m.renderOrder = 2; return m;
    });
  }
  /* each ribbon keeps to its road but rolls to face the camera */
  const ax = V(), nz = V(), up = V(), basis = new THREE.Matrix4();
  function turnRibbons() {
    const inside = Object.values(buildings).some(b => !b.g.visible); // an office is open
    for (const r of ribbons) {
      r.visible = !inside;
      ax.copy(r.position).setY(0).normalize(); nz.copy(camera.position).sub(r.position); nz.addScaledVector(ax, -nz.dot(ax)).normalize(); up.crossVectors(nz, ax);
      if (up.y < 0) { ax.negate(); up.negate(); } r.quaternion.setFromRotationMatrix(basis.makeBasis(ax, up, nz));
    }
  }

  function paint(state) {
    const c = new THREE.Color(), W = new THREE.Color(0xffffff);
    for (const d of DISTRICTS) { const s = state.d[d.id].sig, k = buildings[d.id], T = tiers[d.id]; c.set(SIG[s].hex);
      for (const m of [k.wall, T.m]) m.emissive.copy(W).lerp(c, .62); k.wall.emissiveIntensity = s ? 1.15 : .95; T.m.emissiveIntensity = 1.5;
      for (const m of [k.trim, T.t, k.courier, k.beam.material]) m.color.copy(c); k.beam.visible = !!s; }
    c.set('#55c1ff'); for (const m of [rs.trim, rs.courier, rs.beam.material]) m.color.copy(c); rs.wall.emissive.copy(W).lerp(c, .4);
    c.set(SIG[state.state].hex); crown.color.copy(c); mainBeam.material.color.copy(c); heart.color.copy(c);
    fall = state.state < 0 ? 9 : state.state > 0 ? 2.5 : 4; snowG.setDrawRange(0, state.state < 0 ? N : state.state > 0 ? 900 : 1800);
    setAlerts(state.alerts);
  }

  /* camera moves */
  let fly = null; const ease = x => x < .5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2;
  function go(pos, target, opt, ms = 1500) {
    controls.minDistance = 0; controls.maxDistance = 999; controls.maxPolarAngle = Math.PI; controls.autoRotate = false;
    const done = () => { camera.position.copy(pos); controls.target.copy(target); Object.assign(controls, opt); fly = null; };
    if (REDUCED || !ms) return done(); fly = { a: camera.position.clone(), b: pos.clone(), c: controls.target.clone(), d: target.clone(), t: 0, ms: ms / 1000, done };
  }
  const HOME = { minDistance: 34, maxDistance: 260, maxPolarAngle: 1.45, autoRotate: !REDUCED };
  const home = ms => { const k = Math.max(1, 1.02 / Math.max(.52, camera.aspect)); go(V(19 * k, 56 * k, 108 * k), V(0, camera.aspect < .8 ? 21 : 21, 0), HOME, ms); };
  controls.addEventListener('start', () => controls.autoRotate = false);
  function size() { const w = el.clientWidth, h = el.clientHeight; renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); const k = Math.max(1, 1.02 / Math.max(.52, camera.aspect)); scene.fog.near = 100 * k; scene.fog.far = 300 * k; }

  /* picking */
  const ray = new THREE.Raycaster(), mouse = new THREE.Vector2(); let down = null; const on = { pick() { }, hover() { }, frame() { }, resize() { } };
  const hit = e => { mouse.set(e.clientX / el.clientWidth * 2 - 1, 1 - e.clientY / el.clientHeight * 2); ray.setFromCamera(mouse, camera); const h = ray.intersectObjects(picks.filter(p => p.parent.visible))[0]; return h ? h.object.userData.id : null; };
  el.addEventListener('pointerdown', e => down = [e.clientX, e.clientY]);
  el.addEventListener('pointerup', e => { if (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 6) { const id = hit(e); if (id) on.pick(id); } down = null; });
  el.addEventListener('pointermove', e => { if (e.pointerType === 'mouse' && !e.buttons) on.hover(hit(e)); });

  const clock = new THREE.Clock(); let T = 3, shadow = 0;
  function loop() {
    requestAnimationFrame(loop); if (document.hidden) { clock.getDelta(); return; }
    const dt = Math.min(clock.getDelta(), .05);
    if (!REDUCED) { T += dt; for (let i = 0; i < N; i++) { const y = sp[i * 3 + 1] - dt * fall * (1 + i % 5 * .16); sp[i * 3 + 1] = y < 0 ? 100 : y; sp[i * 3] += dt * Math.sin(T * .5 + i) * .7; } snowG.attributes.position.needsUpdate = true; sky.material.uniforms.t.value = T; }
    ticks.forEach(f => f(T));
    if (fly) { fly.t = Math.min(1, fly.t + dt / fly.ms); const e = ease(fly.t); camera.position.lerpVectors(fly.a, fly.b, e); controls.target.lerpVectors(fly.c, fly.d, e); camera.lookAt(controls.target); if (fly.t === 1) { const f = fly.done; f(); } } else controls.update();
    turnRibbons(); on.frame(T);
    if (shadow++ > 3) renderer.shadowMap.autoUpdate = false; // the city casts fixed shadows
    renderer.render(scene, camera);
  }
  new ResizeObserver(() => { size(); on.resize(); }).observe(el); size();
  return { scene, camera, controls, buildings, on, paint, setAlerts, go, home, start: loop, el };
})();
