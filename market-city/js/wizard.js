/* Wizard world: castle, magical district buildings, owls, brooms, dragon, and the study.
   Built the first time the theme is chosen. World decides when it is shown. */
const Wizard = (() => {
  const group = new THREE.Group(), api = { group };
  const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: .85, ...o });
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d), cyl = (a, b, h, n = 16) => new THREE.CylinderGeometry(a, b, h, n), ball = (r, a = 16, b = 12) => new THREE.SphereGeometry(r, a, b), cone = (r, h, n = 16) => new THREE.ConeGeometry(r, h, n);
  const goldM = std('#e8b04a', { metalness: .65, roughness: .32, emissive: '#6b4208', emissiveIntensity: .7 }), snowM = std('#e4e6f6'), stoneM = std('#8f8794'), woodM = std('#6a4027', { roughness: .7 }), ironM = std('#2b2833', { roughness: .5, metalness: .5 });

  /* join coloured shapes into one geometry */
  function join(parts) {
    const p = [], n = [], c = [], k = new THREE.Color();
    for (const [g0, color] of parts) { const g = g0.index ? g0.toNonIndexed() : g0, a = g.attributes; k.set(color); p.push(...a.position.array); n.push(...a.normal.array); for (let i = 0; i < a.position.count; i++) c.push(k.r, k.g, k.b); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); return g;
  }
  const paintM = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .85, side: 2 });
  const gable = (w, h, d) => { const s = new THREE.Shape(); s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(0, h); s.closePath(); return new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false }).translate(0, 0, -d / 2); };
  function hat(r, h, bend = 0) { // a swept, slightly crooked cone
    const g = new THREE.LatheGeometry([[1.16, 0], [.86, .16], [.6, .38], [.34, .64], [.14, .86], [0, 1]].map(([x, y]) => new THREE.Vector2(x * r, y * h)), 20), p = g.attributes.position;
    if (bend) { for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) + (p.getY(i) / h) ** 2 * bend); g.computeVertexNormals(); } return g;
  }

  /* walls: one tile is 4 windows by 4 floors, about 2.6 by 3 units each */
  function walls(timber) {
    const lit = Array.from({ length: 16 }, () => rnd() < .74 ? .6 + rnd() * .4 : 0), Q = 256;
    const draw = glow => canvasTex(1024, 1024, g => {
      g.fillStyle = glow ? '#050407' : timber ? '#d9c6a0' : '#8b838f'; g.fillRect(0, 0, 1024, 1024);
      if (!glow && !timber) for (let y = 0; y < 32; y++) for (let x = -1; x < 16; x++) { g.fillStyle = ['#9c939c', '#887f8c', '#a69b9d', '#7e7685', '#948a92'][rnd() * 5 | 0]; g.fillRect(x * 64 + (y % 2) * 32 + 2, y * 32 + 2, 60, 28); }
      for (let i = 0; i < 16; i++) {
        const x = i % 4 * Q, y = (i >> 2) * Q, L = lit[i], w = timber ? 104 : 84, h = timber ? 110 : 156, X = x + (Q - w) / 2, Y = y + (timber ? 74 : 60);
        if (timber && !glow) { g.strokeStyle = '#4b2d1d'; g.lineWidth = 20; g.strokeRect(x, y, Q, Q); g.lineWidth = 13; g.beginPath(); g.moveTo(x, y + Q); g.lineTo(X - 8, Y + h); g.moveTo(x + Q, y + Q); g.lineTo(X + w + 8, Y + h); g.stroke(); }
        const arch = (m) => { g.beginPath(); if (timber) g.rect(X - m, Y - m, w + 2 * m, h + 2 * m); else { g.moveTo(X - m, Y + h + m); g.lineTo(X - m, Y + 48); g.quadraticCurveTo(X - m, Y + 10 - m, X + w / 2, Y - m - 8); g.quadraticCurveTo(X + w + m, Y + 10 - m, X + w + m, Y + 48); g.lineTo(X + w + m, Y + h + m); g.closePath(); } };
        if (!glow) { arch(13); g.fillStyle = timber ? '#4b2d1d' : '#c4b8b2'; g.fill(); }
        arch(0); const f = g.createLinearGradient(0, Y, 0, Y + h); if (L) { f.addColorStop(0, glow ? `rgb(${235 * L | 0},${150 * L | 0},${62 * L | 0})` : '#e0a656'); f.addColorStop(1, glow ? `rgb(${255 * L | 0},${218 * L | 0},${140 * L | 0})` : '#ffdf9c'); } else { f.addColorStop(0, glow ? '#0c0a16' : '#2b2540'); f.addColorStop(1, glow ? '#15111f' : '#3c3455'); }
        g.fillStyle = f; g.fill(); g.fillStyle = glow ? '#0a0608' : '#4b3a35'; g.fillRect(X + w / 2 - 4, Y - 6, 8, h + 6); for (const k of [.36, .68]) g.fillRect(X, Y + h * k, w, 6);
        if (!glow) { g.fillStyle = '#eef0fb'; g.fillRect(X - 16, Y + h + 8, w + 32, 10); }
      }
    });
    const m = draw(false), e = draw(true); m.wrapS = m.wrapT = e.wrapS = e.wrapT = THREE.RepeatWrapping; return { m, e };
  }
  const shingle = (color, rx, ry) => { const t = canvasTex(256, 256, g => { g.fillStyle = '#888'; g.fillRect(0, 0, 256, 256); for (let y = 0; y < 8; y++) for (let x = -1; x < 8; x++) { const v = 120 + rnd() * 90 | 0; g.fillStyle = rnd() < .09 ? '#fff' : `rgb(${v},${v},${v + 8})`; g.beginPath(); g.arc(x * 32 + 16 + y % 2 * 16, y * 32 + 14, 16, 0, 7); g.fill(); } }); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); return std(color, { map: t, side: 2, roughness: .7 }); };
  const scaleUV = (g, w, h, skip) => { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) { const s = skip(i); if (s) uv.setXY(i, uv.getX(i) * Math.max(1, Math.round((s === true ? w : s) / 2.6)) / 4, uv.getY(i) * Math.max(1, Math.round(h / 3)) / 4); } return g; };
  const boxW = (w, h, d) => scaleUV(box(w, h, d), w, h, i => (i >> 2) < 2 ? d : (i >> 2) > 3 ? w : 0);
  const cylW = (a, b, h, n) => scaleUV(cyl(a, b, h, n), 6.28 * b, h, i => i < (n + 1) * 2);

  /* animals and riders */
  function owlBody() { return join([[ball(.62, 12, 10).scale(.85, 1.02, 1.25).rotateX(.25), '#e9dcc6'], [ball(.44, 12, 10).translate(0, .42, .78), '#fff7e8'], [cone(.1, .26, 6).rotateX(1.9).translate(0, .34, 1.22), '#e8a02c'], [ball(.13, 8, 8).translate(.18, .5, 1.12), '#2a1a12'], [ball(.13, 8, 8).translate(-.18, .5, 1.12), '#2a1a12'], [cone(.13, .3, 5).translate(.24, .88, .72), '#cdb694'], [cone(.13, .3, 5).translate(-.24, .88, .72), '#cdb694'], [box(.6, .08, .8).translate(0, 0, -1), '#cdb694']]); }
  const wingShape = pts => { const s = new THREE.Shape(); pts.forEach(([x, y], i) => i ? s.lineTo(x, y) : s.moveTo(x, y)); return new THREE.ShapeGeometry(s).rotateX(Math.PI / 2); };
  function flapper(body, wing, bodyM, wingM, wx, wy, wz) { // a body with two mirrored wings
    const o = new THREE.Group(); o.add(new THREE.Mesh(body, bodyM)); const w = [1, -1].map(s => { const k = new THREE.Group(); k.position.set(s * wx, wy, wz); const m = new THREE.Mesh(wing, wingM); m.scale.x = s; k.add(m); o.add(k); return k; });
    return { o, flap: a => { w[0].rotation.z = a; w[1].rotation.z = -a; } };
  }
  function makeDragon() {
    const parts = [[ball(1.7, 16, 12).scale(1, .95, 1.7), '#2f6a5b'], [ball(1.4, 14, 10).scale(.85, .7, 1.5).translate(0, -.6, .1), '#c9a45b']];
    for (let i = 0; i < 7; i++) { const u = i / 6; parts.push([ball(1.05 - u * .42, 10, 8).translate(0, .5 + Math.sin(u * 1.5) * 2.4, 2.3 + u * 2.6), '#2f6a5b']); if (i % 2) parts.push([cone(.2, .8, 5).translate(0, 1.6 + Math.sin(u * 1.5) * 2.4 - u * .3, 2.1 + u * 2.5), '#d8b25c']); }
    for (let i = 0; i < 11; i++) { const u = i / 10; parts.push([ball(1.15 * (1 - u) + .12, 9, 7).translate(Math.sin(u * 3) * .9, -u * .5 + u * u * .9, -2.3 - u * 6.4), '#28594d']); if (i % 2 === 0) parts.push([cone(.2 * (1.2 - u), .9 * (1.2 - u), 5).translate(Math.sin(u * 3) * .9, 1.15 * (1 - u) + .2 - u * .5 + u * u * .9, -2.3 - u * 6.4), '#d8b25c']); }
    parts.push([ball(.82, 12, 10).scale(.9, .8, 1.25).translate(0, 3.1, 5.5), '#36796a'], [box(.85, .5, 1.3).translate(0, 2.9, 6.6), '#36796a'], [cone(.18, 1.3, 6).rotateX(-1).translate(.42, 3.95, 4.8), '#f0dcaa'], [cone(.18, 1.3, 6).rotateX(-1).translate(-.42, 3.95, 4.8), '#f0dcaa'], [ball(.16, 8, 8).translate(.56, 3.35, 6), '#ffcf3a'], [ball(.16, 8, 8).translate(-.56, 3.35, 6), '#ffcf3a'], [cone(.55, 1.1, 4).rotateX(-1.57).translate(0, .4, -9.2), '#d8b25c']);
    for (const s of [-1, 1]) for (const z of [-1.4, 1.4]) parts.push([cyl(.32, .22, 1.6, 7).translate(s * 1.1, -1.7, z), '#28594d']);
    const d = flapper(join(parts), wingShape([[0, 1], [3, 2.6], [7.8, 1.6], [6.6, -.6], [5.4, -2.3], [4.2, -1.2], [3, -2.9], [1.8, -1.4], [0, -1.8]]), paintM, std('#8a3d5c', { side: 2, emissive: '#3a1024', emissiveIntensity: .8 }), 1, 1, .4);
    const fire = new THREE.Mesh(cone(1, 6, 14).rotateX(-1.57).translate(0, 0, 3), new THREE.MeshBasicMaterial({ color: '#ff9a35', transparent: true, opacity: .75, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: 2 })); fire.position.set(0, 2.7, 7.2); d.o.add(fire); d.fire = fire; return d;
  }

  api.build = () => {
    const W = World, { polar, spot, clear, SP, tiers, ORDER, buildings, picks, dot } = W, tick = W.ticks.wizard; W.scene.add(group);
    const stone = walls(false), timber = walls(true), lights = {}, trims = {}, tops = {};
    const wallM = (id, color = '#ffffff', t = stone) => { const m = std(color, { map: t.m, emissiveMap: t.e, emissive: '#ffffff', emissiveIntensity: 1.25 }); (lights[id] = lights[id] || []).push(m); return m; };
    const roofs = { blue: shingle('#4660a8', 6, 4), plum: shingle('#7a4a94', 6, 4), teal: shingle('#2f8a86', 6, 4), rust: shingle('#b5543c', 6, 4), green: shingle('#3f7d58', 6, 4) }, flat = {}; for (const k in roofs) { flat[k] = roofs[k].clone(); flat[k].map = roofs[k].map.clone(); flat[k].map.repeat.set(.22, .22); flat[k].map.needsUpdate = true; }
    const flags = [];

    /* a kit of parts for one building */
    function kit(id, root, h, top) {
      const g = new THREE.Group(); root.add(g); const b = buildings[id]; b.skins.wizard = g; b.hs.wizard = h; b.tops.wizard = top; const trim = trims[id] = trims[id] || W.glow('#ffffff');
      const put = (geo, m, x = 0, y = 0, z = 0, p = g) => { const k = new THREE.Mesh(geo, m); k.position.set(x, y, z); k.castShadow = k.receiveShadow = true; p.add(k); return k; };
      const hit = m => { m.userData.id = id; picks.push(m); return m; };
      const K = { g, put, hit, trim, wall: wallM(id),
        box: (w, h, d, x = 0, y = 0, z = 0, m = K.wall) => hit(put(boxW(w, h, d), [m, m, snowM, snowM, m, m], x, y + h / 2, z)),
        cyl: (a, b, h, n, x = 0, y = 0, z = 0, m = K.wall) => hit(put(cylW(a, b, h, n), [m, snowM, stoneM], x, y + h / 2, z)),
        ring: (r, y, t = .14, x = 0, z = 0) => { const m = put(new THREE.TorusGeometry(r, t, 6, 40), trim, x, y, z); m.rotation.x = 1.571; m.castShadow = false; return m; },
        roof: (w, h, d, y, c, x = 0, z = 0, turn = 0) => { const m = hit(put(gable(w, h, d), flat[c], x, y, z)); m.rotation.y = turn; const r = put(cyl(.2, .2, d + .2, 6).rotateX(1.571), snowM, x, y + h, z); r.rotation.y = turn; return m; },
        flag: (x, y, z, s = 1) => { put(cyl(.06, .08, 2.6 * s, 6), goldM, x, y + 1.3 * s, z); const f = put(wingShape([[0, .55], [2.3, 0], [0, -.55]]).rotateX(-1.571).scale(s, s, s), flagM, x, y + 2.1 * s, z); f.castShadow = false; flags.push(f); },
        turret: (x, y, z, r, h, rh, c, m = K.wall, bend = 0) => { K.cyl(r * .95, r, h, 16, x, y, z, m); put(cyl(r * 1.2, r * .95, r * .5, 16), stoneM, x, y + h, z); K.ring(r * 1.22, y + h + r * .25, .1, x, z); hit(put(hat(r * 1.12, rh, bend), roofs[c], x, y + h + r * .22, z)); put(ball(.22, 10, 8), goldM, x + bend, y + h + rh + r * .22, z); return y + h + rh; },
        base: (r, n = 24) => { put(cyl(r, r + .8, .8, n), snowM, 0, .4, 0); } };
      const flagM = new THREE.MeshBasicMaterial({ color: '#fff', side: 2, toneMapped: false }); (trims[id + '+'] = trims[id + '+'] || []).push(flagM); return K;
    }
    const D = (id, h, top) => kit(id, buildings[id].root, h, top || h + 4);
    let k;

    k = D('equities', 28, 33); k.base(10.5); k.box(14, 9, 9.5, 0, .8, 0); k.roof(11, 6.5, 14.6, 9.8, 'green', 0, 0, 1.571); // market hall and clock tower
    k.box(5, 19, 5, -5.2, .8, 0); k.put(box(5.9, .7, 5.9), stoneM, -5.2, 20, 0); { const r = k.hit(k.put(cone(4.3, 8, 4), roofs.green, -5.2, 24.3, 0)); r.rotation.y = .785; }
    for (let i = 0; i < 4; i++) { const f = new THREE.Group(); f.position.set(-5.2, 17, 0); f.rotation.y = i * 1.571; k.g.add(f); const c = k.put(cyl(1.7, 1.7, .2, 28).rotateX(1.571), W.glow('#ffe6ae'), 0, 0, 2.62, f); c.castShadow = false; const rim = k.put(new THREE.TorusGeometry(1.75, .15, 6, 32), k.trim, 0, 0, 2.74, f); rim.castShadow = false; k.put(box(.14, 1.2, .08), ironM, 0, .5, 2.8, f); k.put(box(.85, .14, .08), ironM, .35, 0, 2.8, f); }
    k.turret(6.6, .8, 4.2, 1.5, 11, 5, 'green'); k.turret(6.6, .8, -4.2, 1.5, 11, 5, 'green'); k.flag(-5.2, 28, 0);

    k = D('fixed', 28, 32); k.wall.color.set('#fff3e2'); k.base(11); { const a = k.box(13, 8, 12, 0, .8, 0), b = k.box(10.5, 7, 9.5, .5, 8.8, 0), c = k.box(8, 6, 7.2, -.3, 15.8, .2); b.rotation.y = .1; c.rotation.y = -.13; } // the vault, a little crooked
    { const c = join([[cyl(.5, .6, 7.4, 10), '#f3e8d8'], [box(1.4, .4, 1.4).translate(0, 3.8, 0), '#e2b55a'], [box(1.4, .4, 1.4).translate(0, -3.6, 0), '#e2b55a']]); for (let i = 0; i < 7; i++) for (const s of [-1, 1]) k.put(c, paintM, i * 2.05 - 6.15, 4.8, s * 6.9); }
    k.put(box(15, .7, 15), snowM, 0, 9, 0); k.put(ball(3.5, 24, 14), goldM, -.3, 21.8, .2); k.ring(3.7, 22, .16, -.3, .2); k.ring(6.6, 9.6, .16); k.flag(-.3, 25.2, .2);

    k = D('macro', 32, 38); k.base(9); k.cyl(4.9, 5.8, 20, 20, 0, .8, 0); k.put(cyl(6.6, 5, 1.6, 24), stoneM, 0, 21.4, 0); k.ring(6.6, 22.3, .18); // astronomy tower
    k.hit(k.put(new THREE.SphereGeometry(5, 28, 14, 0, 6.29, 0, 1.571), std('#3a9a92', { metalness: .45, roughness: .4 }), 0, 22.2, 0)); { const s = k.put(new THREE.TorusGeometry(5.04, .3, 6, 24, 1.8), k.trim, 0, 22.2, 0); s.rotation.y = .5; s.castShadow = false; } k.turret(5.6, .8, 2, 1.9, 13, 6, 'teal'); k.turret(-5.2, .8, -3, 1.6, 8, 5, 'teal');
    { const s = new THREE.Group(); s.position.y = 30.6; k.g.add(s); k.put(ball(.9), W.glow('#ffe29a'), 0, 0, 0, s); const r = [2, 2.7, 3.4].map((q, i) => { const m = k.put(new THREE.TorusGeometry(q, .12, 6, 40), goldM, 0, 0, 0, s); m.rotation.set(i, i * .8, 0); const p = k.put(ball(.32, 10, 8), snowM, q, 0, 0, m); return m; }); tick.push(t => r.forEach((m, i) => { m.rotation.z = t * (.6 - i * .15); m.rotation.y = i + t * .12; })); }

    k = D('currencies', 27, 32); k.base(10.5); { const t = wallM('currencies', '#ffffff', timber); // the exchange: leaning timber houses and a turning coin
      for (const [x, h, c, r] of [[-4.4, 13, 'plum', -.025], [4.2, 10.5, 'rust', .03]]) { const o = k.g.children.length; k.box(7, 5, 8, x, .8, 0); k.box(8, h - 5, 9.4, x, 5.8, 0, t); k.roof(9.2, 6.4, 10.4, h + .8, c, x); for (const m of k.g.children.slice(o)) m.rotation.z = r; }
      k.put(box(1, 4, 1), stoneM, -6.4, 19, 2); k.put(cyl(.2, .25, 12, 8), ironM, 0, 17, 0); const c = k.put(join([[cyl(2.8, 2.8, .5, 32).rotateX(1.571), '#f0bb4d'], [cyl(2.2, 2.2, .6, 32).rotateX(1.571), '#c98a26'], [box(.5, 2.8, .72), '#ffe08a'], [box(1.6, .45, .72), '#ffe08a']]), new THREE.MeshStandardMaterial({ vertexColors: true, metalness: .5, roughness: .3, emissive: '#5c3a06' }), 0, 25, 0), rim = k.put(new THREE.TorusGeometry(2.95, .16, 6, 40), k.trim, 0, 0, 0, c); rim.castShadow = false; tick.push(t => c.rotation.y = t * .7); }

    k = D('energy', 24, 30); k.base(10.5); k.wall.color.set('#c9b3ac'); k.cyl(7.4, 8.4, 9, 10, 0, .8, 0); k.ring(7.7, 9.8, .2); k.hit(k.put(cyl(3.6, 8.6, 4, 10), roofs.rust, 0, 11.8, 0)); k.put(cyl(3.9, 3.7, .6, 10), stoneM, 0, 14, 0); // dragon forge
    for (const [x, z, h] of [[-6.6, -3, 17], [6.6, -3, 15]]) { k.hit(k.put(cyl(1.1, 1.7, h, 10), stoneM, x, h / 2 + .8, z)); k.put(cyl(1.5, 1.3, .8, 10), ironM, x, h + 1, z); const f = k.put(hat(1, 3.4), new THREE.MeshBasicMaterial({ color: '#ff9a3d', transparent: true, opacity: .85, toneMapped: false, side: 2 }), x, h + 1.3, z); f.castShadow = false; tick.push(t => f.scale.set(1 + Math.sin(t * 9 + x) * .12, 1 + Math.sin(t * 13 + x) * .2, 1)); }
    for (let i = 0; i < 5; i++) { const a = i * 1.257, m = k.put(new THREE.CircleGeometry(1.5, 16, 0, Math.PI), W.glow('#ff8a34'), Math.sin(a) * 8.25, 1, Math.cos(a) * 8.25); m.rotation.y = a; m.castShadow = false; }

    k = D('global', 21, 25); { [[9.5, 0], [8, .8], [6.5, 1.6]].forEach(([r, y]) => k.put(cyl(r, r + .3, .8, 28), snowM, 0, y + .4, 0)); // portal gate
      const ring = k.hit(k.put(new THREE.TorusGeometry(7.2, 1.15, 10, 40), stoneM, 0, 10.8, 0)); for (let i = 0; i < 16; i++) { const a = i * .3927, m = k.put(box(.5, 1.1, 2.5), k.trim, Math.cos(a) * 7.2, 10.8 + Math.sin(a) * 7.2, 0); m.rotation.z = a - 1.571; m.castShadow = false; }
      const m = new THREE.ShaderMaterial({ side: 2, transparent: true, uniforms: { t: { value: 0 }, c: { value: k.trim.color } }, vertexShader: 'varying vec2 v;void main(){v=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec2 v;uniform float t;uniform vec3 c;void main(){float r=length(v),a=atan(v.y,v.x);float s=.5+.5*sin(a*4.+r*13.-t*2.2),q=.5+.5*sin(a*7.-r*20.+t*1.5);vec3 k=mix(vec3(.07,.04,.2),c,s*.65+q*.25);k+=vec3(1.,.95,.8)*pow(max(0.,1.-r),2.5);gl_FragColor=vec4(k,.93);}' }); const p = k.hit(k.put(new THREE.CircleGeometry(6.4, 40), m, 0, 10.8, 0)); p.castShadow = false; tick.push(t => m.uniforms.t.value = t);
      for (const s of [-1, 1]) k.turret(s * 9.3, .8, 0, 1.4, 10, 5, 'blue'); }

    k = D('spreads', 27, 32); k.base(11); k.box(8, 10, 14, 0, .8, 0); k.roof(9.4, 7.5, 14.8, 10.8, 'plum'); for (const s of [-1, 1]) { k.turret(s * 4.6, .8, 6.6, 1.8, 14, 8, 'plum'); k.turret(s * 4.6, .8, -6.6, 1.8, 14, 8, 'plum'); for (const z of [-3, 0, 3]) k.put(box(1.4, 7, .8), stoneM, s * 4.6, 4.2, z); } // hall of oaths with golden scales
    { const s = new THREE.Group(); s.position.set(0, 18.3, 0); k.g.add(s); k.put(cyl(.16, .3, 7, 8), goldM, 0, 3.5, 0, s); k.put(ball(.45), goldM, 0, 7.1, 0, s); const b = new THREE.Group(); b.position.y = 6.4; s.add(b); k.put(box(8, .24, .24), goldM, 0, 0, 0, b); const pans = [-1, 1].map(q => { const h = new THREE.Group(); h.position.x = q * 3.9; b.add(h); k.put(cyl(.03, .9, 2.4, 3, 1), new THREE.MeshBasicMaterial({ color: '#e8b04a', wireframe: true }), 0, -1.2, 0, h).castShadow = false; k.put(cyl(1.2, .6, .4, 18), k.trim, 0, -2.5, 0, h); return h; }); tick.push(t => { b.rotation.z = Math.sin(t * .7) * .12 + (api.tilt || 0); pans.forEach(h => h.rotation.z = -b.rotation.z); }); }

    k = D('options', 17, 22); k.base(10); { const t = wallM('options', '#ffffff', timber); k.cyl(5, 4.6, 6, 14, -1.5, .8, 0, t); k.hit(k.put(hat(6, 11, 2.6), roofs.plum, -1.5, 6.6, 0)); k.ring(6.6, 6.9, .15, -1.5); k.put(box(1.2, 4.6, 1.2), stoneM, -4.6, 11, 1.8); // potion shop
      const cx = 6; k.hit(k.put(new THREE.SphereGeometry(2.7, 22, 14, 0, 6.29, .75, 2.4), std('#2b2833', { side: 2, metalness: .5, roughness: .4 }), cx, 3.6, -2)); const rim = k.put(new THREE.TorusGeometry(1.95, .28, 8, 28), ironM, cx, 5.5, -2); rim.rotation.x = 1.571; const br = k.put(cyl(1.85, 1.85, .1, 24), k.trim, cx, 5.35, -2); br.castShadow = false; const bub = Array.from({ length: 11 }, () => { const m = k.put(ball(.42, 10, 8), k.trim, cx, 5, -2); m.castShadow = false; return m; });
      tick.push(t => bub.forEach((m, i) => { const u = (t * .22 + i / 11) % 1; m.position.set(cx + Math.sin(i * 2.4 + t) * (.9 + u), 5.4 + u * 8, -2 + Math.cos(i * 1.7 + t * .8) * (.9 + u)); m.scale.setScalar((1 - u) * (.5 + i % 3 * .35)); })); }

    k = D('research', 43, 50); k.base(10); k.cyl(5.8, 6.8, 32, 8, 0, .8, 0); k.put(cyl(7.6, 6, 2, 8), stoneM, 0, 33.6, 0); k.ring(7.3, 34.8, .18); k.ring(6.6, 12, .14); k.ring(6.3, 23, .14); for (let i = 0; i < 4; i++) k.turret(Math.cos(i * 1.571 + .785) * 6.4, 22, Math.sin(i * 1.571 + .785) * 6.4, 1.5, 13, 6, 'blue'); // library with a floating book
    { const b = new THREE.Group(); k.g.add(b); for (const s of [-1, 1]) { const p = new THREE.Group(); p.rotation.z = s * .32; b.add(p); k.put(box(5, .3, 6.6), std('#5b2f86'), s * 2.5, 0, 0, p); k.put(box(4.6, .7, 6.1), std('#fff0cf', { emissive: '#8a6a34', emissiveIntensity: .8 }), s * 2.4, .45, 0, p); for (let i = 0; i < 5; i++) k.put(box(3.4, .05, .22), k.trim, s * 2.4, .84, i * 1.05 - 2.1, p).castShadow = false; } b.rotation.x = .35; tick.push(t => { b.position.y = 40 + Math.sin(t * .9) * .8; b.rotation.y = t * .25; }); }

    /* the castle: one storey of the keep for each district */
    k = kit('regime', buildings.regime.root, 46, 62); k.put(cyl(13.4, 15, 2.2, 28), std('#6d6675', { flatShading: true }), 0, 0, 0); let y = 1; const keep = {};
    ORDER.forEach((id, i) => { const r = [8.2, 7.8, 7.3, 6.9, 6.4, 6, 5.5, 5][i], m = wallM('floor-' + id), t = trims['floor-' + id] = W.glow('#fff'); k.cyl(r - .15, r, 5.4, 12, 0, y, 0, m); const c = k.put(cyl(r + .35, r, .6, 12), stoneM, 0, y + 5.2, 0), q = k.put(new THREE.TorusGeometry(r + .3, .2, 6, 48), t, 0, y + 5.3, 0); q.rotation.x = 1.571; q.castShadow = false; keep[id] = m; y += 5.4; });
    const spire = wallM('spire'); k.hit(k.put(hat(5.4, 13, 0), roofs.blue, 0, y + .3, 0)); k.put(ball(.8), goldM, 0, y + 13.4, 0); const star = k.put(new THREE.OctahedronGeometry(1.5), k.trim, 0, y + 15.8, 0); star.castShadow = false; tick.push(t => star.rotation.y = t); for (let i = 0; i < 6; i++) { const a = i * 1.047; k.turret(Math.cos(a) * 5.5, y - 4, Math.sin(a) * 5.5, .85, 5, 4.2, 'blue', spire); }
    [[.785, 19, 2.3], [2.356, 25, 2.4], [3.927, 31, 2.5], [5.498, 22, 2.3]].forEach(([a, h, r]) => { const x = Math.cos(a) * 10.6, z = Math.sin(a) * 10.6; const top = k.turret(x, 1, z, r, h, 9, 'blue', spire); k.flag(x, top + .4, z, .9); const b = k.put(box(5, 1.4, 1.5), stoneM, Math.cos(a) * 7.6, h * .62, Math.sin(a) * 7.6); b.rotation.y = -a; });
    { const wall = [], n = 40; for (let i = 0; i < n; i++) { const a = i / n * 6.283; if (Math.abs(Math.sin((a - 1.571) / 2)) < .1) continue; const g = box(2.2, 4.2, 1).translate(0, 2.4, 13).rotateY(a), m = box(1, 1, 1.1).translate(0, 5, 13).rotateY(a); wall.push([g, '#8f8794'], [m, '#d9d8e8']); } k.put(join(wall), paintM); for (const s of [-1, 1]) k.turret(s * 2.9, .5, 12.8, 1.2, 6.5, 4, 'blue', spire); }

    /* village, pines, mountains */
    { const list = []; for (let i = 0; i < 78; i++) { let r, x, z; do { r = 69 + rnd() * 12;[x, z] = polar(spot(r), r); } while (!clear(x, z)); list.push([x, z]); } for (let i = 0; i < 96; i++) { const r = 95 + rnd() * 32; list.push(polar(spot(r), r)); }
      const wm = std('#ffffff', { map: timber.m.clone(), emissiveMap: timber.e.clone(), emissive: '#ffffff', emissiveIntensity: 1.1 }); for (const t of [wm.map, wm.emissiveMap]) { t.repeat.set(.5, .5); t.needsUpdate = true; }
      const w = new THREE.InstancedMesh(box(1, 1, 1).translate(0, .5, 0), wm, list.length), r = new THREE.InstancedMesh(join([[gable(1.22, .62, 1.16), '#ffffff'], [box(.14, .5, .14).translate(.32, .34, .2), '#b9a6a0'], [gable(1.02, .3, 1.18).translate(0, .33, 0), '#ffffff']]), paintM, list.length), o = new THREE.Object3D(), c = new THREE.Color();
      list.forEach(([x, z], i) => { const a = 4.2 + rnd() * 2.6, h = 3.6 + rnd() * 4.4; o.position.set(x, 0, z); o.lookAt(0, 0, 0); o.rotateZ((rnd() - .5) * .07); o.scale.set(a, h, a * (1 + rnd() * .3)); o.updateMatrix(); w.setMatrixAt(i, o.matrix); o.translateY(h - .05); o.scale.y = a * 1.15; o.updateMatrix(); r.setMatrixAt(i, o.matrix); r.setColorAt(i, c.set(['#dfe2f4', '#7b86bd', '#a8648a', '#5f9a94', '#c4785f'][rnd() * 5 | 0]).lerp(new THREE.Color('#eef0ff'), .25)); w.setColorAt(i, c.set('#fff').multiplyScalar(.7 + rnd() * .3)); });
      for (const m of [w, r]) { m.castShadow = m.receiveShadow = true; m.frustumCulled = false; group.add(m); } }
    { const n = 620, m = new THREE.InstancedMesh(join([[cyl(.2, .26, 1, 6).translate(0, .5, 0), '#4b2f22'], ...[[1.7, 2.4, 1.9], [1.35, 2.1, 3.1], [.95, 1.9, 4.3]].flatMap(([r, h, y]) => [[cone(r, h, 8).translate(0, y, 0), '#2d5f55'], [cone(r * .62, h * .62, 8).translate(0, y + h * .22, 0), '#e8ecfb']])]), paintM.clone(), n), o = new THREE.Object3D();
      for (let i = 0; i < n; i++) { const near = i < 210, r = near ? [23, 35.4, 57.4, 67][i % 4] + rnd() * 1.5 : 130 + rnd() * 95, [x, z] = polar(near ? spot(r) : rnd() * 6.283, r), s = near ? .55 + rnd() * .5 : 1.3 + rnd() * 1.5; o.position.set(x, 0, z); o.rotation.y = rnd() * 6; o.scale.setScalar(s); o.updateMatrix(); m.setMatrixAt(i, o.matrix); } m.castShadow = true; m.frustumCulled = false; group.add(m); }
    const hills = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }); { const p = [], c = [], a1 = new THREE.Color('#54548a'), a2 = new THREE.Color('#a9aedb'), a3 = new THREE.Color('#33345c');
      for (let ring = 0; ring < 2; ring++) { const n = 90, R = 330 - ring * 45, H = []; for (let i = 0; i < n; i++) H.push((ring ? 24 : 44) + Math.sin(i * 1.7) * 9 + Math.sin(i * .53) * 13 + (i % 2 ? 15 : -5) * (.5 + rnd())); for (let i = 0; i < n; i++) { const j = (i + 1) % n, [x, z] = polar(i / n * 6.283, R), [u, v] = polar((i + 1) / n * 6.283, R), q = .55; const quad = [[x, -4, z, a1], [u, -4, v, a1], [u, H[j] * q, v, i % 2 ? a1 : a3], [x, -4, z, a1], [u, H[j] * q, v, a3], [x, H[i] * q, z, a1], [x, H[i] * q, z, a1], [u, H[j] * q, v, a3], [u, H[j], v, a2], [x, H[i] * q, z, a3], [u, H[j], v, a2], [x, H[i], z, a2]]; for (const [X, Y, Z, K] of quad) { p.push(X, Y, Z); const f = ring ? .72 : 1; c.push(K.r * f, K.g * f, K.b * f); } } }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); hills.side = 2; group.add(new THREE.Mesh(g, hills)); }

    /* floating candles */
    for (let q = 0; q < 2; q++) { const n = 44, g = new THREE.Group(), m = new THREE.InstancedMesh(cyl(.14, .14, .9, 8), std('#fff4dc', { emissive: '#3d2a14' }), n), o = new THREE.Object3D(), p = []; for (let i = 0; i < n; i++) { const [x, z] = polar(rnd() * 6.283, 15.5 + rnd() * 17), y = 9 + rnd() * 30; o.position.set(x, y, z); o.updateMatrix(); m.setMatrixAt(i, o.matrix); p.push(x, y + .75, z); } m.frustumCulled = false; g.add(m); const f = new THREE.BufferGeometry(); f.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.add(new THREE.Points(f, new THREE.PointsMaterial({ map: dot, color: '#ffb04a', size: 2, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }))); group.add(g); tick.push(t => g.position.y = Math.sin(t * .7 + q * 2) * .7); }

    /* owls carrying sealed letters, one colour per vote */
    { const body = owlBody(), wing = wingShape([[0, .5], [1.1, .7], [2.1, .1], [1.7, -.5], [.9, -.6], [0, -.5]]), wm = std('#d9c4a0', { side: 2, emissive: '#3a2c1a' }), bm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9, emissive: '#4a3a26', emissiveIntensity: .5 }), letter = box(.95, .62, .1), flock = [], p = V(), d = V();
      const route = (id, from, h, to) => { const mat = trims['letter-' + id] = W.glow('#fff'), u = V(-from.x, 0, -from.z).normalize(), s = V(-u.z, 0, u.x).multiplyScalar(6), c = new THREE.QuadraticBezierCurve3(V(from.x, h, from.z).addScaledVector(u, 7), from.clone().multiplyScalar(.5).setY(Math.max(h, to) + 7).add(s), V(0, to, 0).addScaledVector(u, -8.5)); for (let i = 0; i < 3; i++) { const b = flapper(body, wing, bm, wm, .4, .25, .1), l = new THREE.Mesh(letter, mat); l.position.set(0, -.85, .3); b.o.add(l); group.add(b.o); flock.push({ b, c, o: i / 3 + flock.length * .07 }); } };
      for (const x of DISTRICTS) route(x.id, buildings[x.id].pos, buildings[x.id].hs.wizard * .75, tiers[x.id].y); route('research', buildings.research.pos, 36, W.TOP - 2);
      tick.push(t => flock.forEach((f, i) => { const u = (t * .06 + f.o) % 1; f.c.getPoint(u, p); f.c.getTangent(u, d); f.b.o.position.copy(p); f.b.o.lookAt(d.add(p)); f.b.o.scale.setScalar(1.25 * Math.min(1, u * 8, (1 - u) * 8)); f.b.flap(Math.sin(t * 9 + i) * .65 + .1); })); }

    /* broom riders */
    { const n = 20, g = join([[cyl(.07, .07, 3, 6).rotateX(1.571), '#8a5a32'], [cone(.38, 1.2, 8).rotateX(1.571).translate(0, 0, -1.9), '#d9a24a'], [cone(.55, 1.5, 9).translate(0, .75, -.1), '#ffffff'], [ball(.3, 10, 8).translate(0, 1.6, 0), '#f0bd92'], [cone(.36, .9, 9).translate(0, 2.15, -.05), '#ffffff'], [cyl(.55, .55, .07, 12).translate(0, 1.8, 0), '#ffffff'], [box(.9, .06, 1.5).rotateX(.35).translate(0, .8, -1), '#ffffff']]), m = new THREE.InstancedMesh(g, paintM, n), o = new THREE.Object3D(); m.frustumCulled = false; group.add(m);
      const ride = Array.from({ length: n }, (_, i) => { m.setColorAt(i, new THREE.Color(['#8d63d6', '#d64f6b', '#4f8fd6', '#48b48a', '#e2a53a'][i % 5])); return { r: 21 + rnd() * 42, y: 20 + rnd() * 24, a: rnd() * 6.283, v: (i % 3 ? 1 : -1) * (6 + rnd() * 6) }; });
      tick.push(t => { ride.forEach((q, i) => { const a = q.a + t * q.v / q.r, [x, z] = polar(a, q.r); o.position.set(x, q.y + Math.sin(t * .8 + i) * 2, z); o.rotation.set(0, -a + (q.v < 0 ? Math.PI : 0), 0, 'YXZ'); o.rotateZ(q.v > 0 ? .25 : -.25); o.scale.setScalar(1.15); o.updateMatrix(); m.setMatrixAt(i, o.matrix); }); m.instanceMatrix.needsUpdate = true; }); }

    /* spells: sparks winding up from rooftops */
    for (const id of [...DISTRICTS.map(d => d.id), 'research']) { const b = buildings[id], n = 90, p = []; for (let i = 0; i < n; i++) { const u = i / n; p.push(Math.cos(u * 24) * (.6 + u * 2.6), u * 42, Math.sin(u * 24) * (.6 + u * 2.6)); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); const m = new THREE.Points(g, trims['spark-' + id] = new THREE.PointsMaterial({ map: dot, size: 1.5, transparent: true, opacity: .9, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })); m.position.y = b.hs.wizard; b.skins.wizard.add(m); tick.push(t => m.rotation.y = -t * 1.1); b.spark = m; }
    tick.push(t => flags.forEach((f, i) => f.rotation.y = .6 + Math.sin(t * 2.2 + i) * .3));

    /* the dragon sleeps on the forge and circles the castle in a storm */
    const dragon = makeDragon(), nest = buildings.energy; group.add(dragon.o); const home = V(), look = V(); let air = 0;
    tick.push((t, dt) => { air = REDUCED ? +World.storm : Math.max(0, Math.min(1, air + (World.storm ? dt : -dt) * .35)); const e = air * air * (3 - 2 * air), a = t * .3; home.copy(nest.pos).setY(15.4); const [x, z] = polar(a, 31), [u, v] = polar(a + .1, 31), h = 45 + Math.sin(t * .5) * 4;
      dragon.o.position.lerpVectors(home, V(x, h, z), e); look.lerpVectors(V(0, 17, 0), V(u, h + .3, v), e); dragon.o.lookAt(look); dragon.o.rotateZ(-.3 * e); dragon.o.scale.setScalar(.5 + e * .85); dragon.flap(e > .02 ? Math.sin(t * 3.4) * .55 + .15 : 1.15 + Math.sin(t * 1.2) * .04);
      const blow = e > .95 ? Math.max(0, Math.sin(t * .9) - .45) * 1.8 : 0; dragon.fire.visible = blow > 0; dragon.fire.scale.setScalar(blow * (1 + Math.sin(t * 31) * .08)); dragon.o.visible = nest.root.visible || e > .3; });

    W.hooks.push(st => { const c = new THREE.Color(), white = new THREE.Color('#fff'), warm = (m, s) => m.emissive.copy(white).lerp(c, s);
      for (const { id } of DISTRICTS) { const s = st.d[id].sig; c.set(SIG[s].hex); lights[id].forEach(m => warm(m, .5)); warm(keep[id], .95); keep[id].emissiveIntensity = 1.35; for (const m of [trims[id], trims['floor-' + id], trims['letter-' + id], trims['spark-' + id], ...trims[id + '+']]) m.color.copy(c); buildings[id].spark.visible = !!s; }
      c.set('#6ec6ff'); lights.research.forEach(m => warm(m, .3)); for (const m of [trims.research, trims['letter-research'], trims['spark-research'], ...trims['research+']]) m.color.copy(c);
      c.set(SIG[st.state].hex); for (const m of [trims.regime, ...trims['regime+']]) m.color.copy(c); lights.regime.concat(lights.spire).forEach(m => warm(m, .15)); api.tilt = (st.d.spreads.sig || 0) * .1; });
  };

  /* ---------- the study: furniture around the same five screens ---------- */
  api.study = (room, S, light) => {
    const g = new THREE.Group(); room.add(g); const put = (geo, m, x, y, z, p = g) => { const k = new THREE.Mesh(geo, m); k.position.set(x, y, z); p.add(k); return k; };
    const oak = std('#7a4a2c', { roughness: .6 }), dark = std('#4a2a1c', { roughness: .6 }), glow = c => new THREE.MeshBasicMaterial({ color: c, toneMapped: false }), extras = [];
    const floor = canvasTex(1024, 1024, (c, w) => { for (let i = 0; i < 16; i++) for (let j = -1; j < 4; j++) { const v = rnd() * 26 | 0; c.fillStyle = `rgb(${104 + v},${66 + v * .7 | 0},${44 + v * .5 | 0})`; c.fillRect(i * 64 + 1, j * 256 + (i % 2) * 128 + 1, 62, 254); }
      c.translate(w / 2, w / 2); c.fillStyle = '#4b2470'; c.beginPath(); c.arc(0, 0, 330, 0, 7); c.fill(); c.strokeStyle = '#e8b04a'; c.lineWidth = 12; for (const r of [312, 270]) { c.beginPath(); c.arc(0, 0, r, 0, 7); c.stroke(); } c.lineWidth = 7; c.beginPath(); for (let i = 0; i <= 8; i++) { const a = i * 2.356; c.lineTo(Math.cos(a) * 262, Math.sin(a) * 262); } c.stroke(); });
    put(cyl(11, 11, .5, 64), [dark, new THREE.MeshStandardMaterial({ map: floor, roughness: .75 }), dark], 0, -.25, 0); put(new THREE.TorusGeometry(11, .1, 8, 80), light, 0, .06, 0).rotation.x = 1.571; { const r = put(new THREE.TorusGeometry(11, .34, 8, 80), stoneM, 0, 11.3, 0); r.rotation.x = 1.571; }
    for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283 + .262, x = Math.cos(a) * 11, z = Math.sin(a) * 11; put(cyl(.2, .2, 11, 10), stoneM, x, 5.5, z); put(cyl(.42, .24, .7, 10), stoneM, x, 10.7, z); put(cyl(.28, .42, .5, 10), stoneM, x, .25, z); }
    put(box(13.4, .34, 3.6), oak, 0, 2.08, 2.4); put(box(13.4, .1, .1), goldM, 0, 1.9, .6); for (const x of [-6.2, -2.1, 2.1, 6.2]) put(new THREE.LatheGeometry([[.36, 0], [.2, .4], [.34, .9], [.18, 1.4], [.36, 1.95]].map(p => new THREE.Vector2(...p)), 14), dark, x, 0, 2.6);
    /* gold frames */
    S.forEach(s => { const f = new THREE.Group(); s.k.add(f); extras.push(f); for (const y of [-1.3, 1.3]) put(cyl(.1, .1, 4.6, 10).rotateZ(1.571), goldM, 0, y, .02, f); for (const x of [-2.27, 2.27]) put(cyl(.1, .1, 2.6, 10), goldM, x, 0, .02, f); for (const x of [-2.27, 2.27]) for (const y of [-1.3, 1.3]) put(ball(.19, 12, 10), goldM, x, y, .02, f); });
    /* desk things: crystal ball, candles, potions, books */
    const orb = put(ball(.62, 28, 20), std('#b79bff', { emissive: '#6a3fd0', emissiveIntensity: .9, roughness: .15, transparent: true, opacity: .9 }), -.7, 2.98, 1.15); put(cyl(.42, .56, .28, 20), goldM, -.7, 2.36, 1.15);
    const flames = []; for (const [x, h, z] of [[1, 1, 1.5], [1.4, .7, 1.1], [-6.2, 1.1, 1.3], [-5.8, .75, .95]]) { put(cyl(.15, .17, h, 12), std('#fff1d4', { emissive: '#5a3a18' }), x, 2.25 + h / 2, z); flames.push(put(ball(.12, 10, 10).scale(.8, 1.9, .8), glow('#ffd070'), x, 2.45 + h, z)); }
    [['#52e09a', -2.6, 1.3, 1], ['#ff6fae', -3.3, 1.05, .8], ['#62c4ff', -2.9, .85, .62]].forEach(([c, x, z, s]) => { const b = put(new THREE.LatheGeometry([[0, 0], [.34, .02], [.42, .3], [.3, .58], [.12, .74], [.12, 1.02], [.17, 1.05]].map(p => new THREE.Vector2(...p)), 18), std(c, { emissive: c, emissiveIntensity: .45, transparent: true, opacity: .88, roughness: .2, side: 2 }), x, 2.25, z); b.scale.setScalar(s); put(cyl(.1, .1, .2, 8), oak, x, 2.25 + 1.1 * s, z).scale.setScalar(s); });
    ['#7d2f45', '#2f4f86', '#3a7a56', '#8a6a2c'].forEach((c, i) => { const b = new THREE.Group(); b.position.set(-4.6, 2.36 + i * .27, 1.3); b.rotation.y = i * .4 - .5; g.add(b); put(box(1.5, .25, 1.05), std(c), 0, 0, 0, b); put(box(1.44, .17, 1.08), std('#f3e4c0'), .05, 0, 0, b); });
    /* robed wizard in a tall chair */
    const P = new THREE.Group(); P.position.set(4.9, 0, -1.1); g.add(P); const robe = std('#6b3fa8'), skin = std('#e3a06f'), limb = (a, b, r, m, p) => { const A = V(...a), B = V(...b), k = new THREE.Mesh(new THREE.CapsuleGeometry(r, A.distanceTo(B), 6, 12), m); k.position.lerpVectors(A, B, .5); k.quaternion.setFromUnitVectors(V(0, 1, 0), B.sub(A).normalize()); p.add(k); };
    put(box(2, .25, 1.8), oak, 0, 1.3, 0, P); put(box(2, 2.5, .22), dark, 0, 2.5, -1, P); for (const x of [-.85, .85]) for (const z of [-.8, .8]) put(cyl(.1, .13, 1.3, 8), dark, x, .65, z, P); for (const x of [-1, 1]) { put(cyl(.11, .11, 3.9, 8), dark, x, 2, -1, P); put(ball(.2), goldM, x, 4.05, -1, P); }
    put(new THREE.LatheGeometry([[1.12, 0], [.92, .9], [.66, 1.7], [.3, 2.35]].map(p => new THREE.Vector2(...p)), 22), std('#6b3fa8', { side: 2 }), 0, 1.2, 0, P); limb([0, 1.5, .2], [0, 1.45, 1.2], .5, robe, P); limb([-.35, 1.3, 1.2], [-.35, .3, 1.2], .26, robe, P); limb([.35, 1.3, 1.2], [.35, .3, 1.2], .26, robe, P); { const s = put(new THREE.TorusGeometry(.38, .15, 8, 20), std('#e8b04a'), 0, 3.42, 0, P); s.rotation.x = 1.571; }
    const head = new THREE.Group(); head.position.set(0, 3.95, .05); P.add(head); put(ball(.48, 22, 16), skin, 0, 0, 0, head); put(ball(.52, 20, 14).scale(1, 1.05, .8), std('#5a3524'), 0, -.06, -.16, head); put(cyl(.98, .98, .08, 26), robe, 0, .28, 0, head).rotation.x = -.1; put(hat(.5, 1.7, .5), std('#6b3fa8', { side: 2 }), 0, .3, -.03, head); put(cyl(.55, .57, .16, 22), goldM, 0, .38, -.02, head);
    const arms = [-1, 1].map(s => { const a = new THREE.Group(); P.add(a); limb([s * .55, 3.05, .05], [s * .8, 2.5, .8], .22, robe, a); limb([s * .8, 2.5, .8], [s * .45, 2.7, 1.75], .2, robe, a); put(ball(.16, 12, 10), skin, s * .42, 2.74, 2, a); return a; }); const wand = put(cyl(.03, .06, 1.3, 8), dark, -.35, 3.1, 2.4, arms[0]); wand.rotation.x = .75; const tip = put(ball(.11, 10, 10), glow('#ffe9a8'), -.35, 3.57, 2.84, arms[0]);
    /* a watching owl */
    const perch = new THREE.Group(); perch.position.set(-7.8, 0, 1.4); g.add(perch); put(cyl(.09, .14, 3.4, 8), goldM, 0, 1.7, 0, perch); put(cyl(.09, .09, 1.6, 8).rotateZ(1.571), goldM, 0, 3.4, 0, perch); const owl = put(owlBody(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9 }), 0, 4.15, 0, perch); owl.scale.setScalar(1.05); owl.rotation.set(-.55, 2.6, 0, 'YXZ');
    return { gold: goldM, show: v => { g.visible = v; extras.forEach(e => e.visible = v); }, place: (x, tall) => { P.position.x = x; perch.position.x = tall ? -3.6 : -7.8; perch.position.z = tall ? .2 : 1.4; },
      tick: t => { flames.forEach((f, i) => f.scale.set(1, 1 + Math.sin(t * 11 + i * 2) * .14, 1)); orb.material.emissiveIntensity = .8 + Math.sin(t * 1.6) * .3; head.rotation.y = Math.sin(t * .6) * .25; arms[0].rotation.x = Math.sin(t * 1.8) * .07; arms[1].rotation.x = Math.sin(t * 1.1) * .03; tip.scale.setScalar(1 + Math.sin(t * 7) * .3); owl.rotation.y = 2.6 + Math.sin(t * .5) * .3; } };
  };
  return api;
})();
