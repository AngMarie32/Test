/* The village: one house per strategy, and the Great Hall where they all meet.
   Houses grow with closed trades (10, then 50) and wear the colour of their position. */
const Village = (() => {
  const W = World, houses = new Map(), HALL = V(0, 0, 76), FLAT = '#cbb9ea', hue = p => p > 0 ? SIG[1].hex : p < 0 ? SIG[-1].hex : FLAT;
  /* building plots between the roads, nearest the front first */
  const lots = []; for (const [r, off] of [[75, [-13.5, 0, 13.5]], [101, [-15, -5, 5, 15]]]) for (let k = 0; k < 8; k++) for (const o of off) {
    const deg = k * 45 + o, a = deg * Math.PI / 180, [x, z] = W.polar(a, r); if (k === 2 || Math.hypot(x - W.buildings.research.pos.x, z - W.buildings.research.pos.z) < 17) continue;
    lots.push({ x, z, order: r * 3 + Math.abs(((deg - 90 + 540) % 360) - 180) });
  } lots.sort((a, b) => a.order - b.order);

  const crest = s => canvasTex(160, 200, g => { // a shield with the strategy's initials and position
    const c = hue(s.pos), w = s.name.replace(/[^\p{L}\p{N} ]/gu, '').split(/\s+/).filter(Boolean), t = (w.length > 1 ? w[0][0] + w[1][0] : (w[0] || '?').slice(0, 2)).toUpperCase();
    g.beginPath(); g.moveTo(12, 14); g.lineTo(148, 14); g.lineTo(148, 104); g.quadraticCurveTo(144, 158, 80, 188); g.quadraticCurveTo(16, 158, 12, 104); g.closePath(); g.fillStyle = '#24152f'; g.fill(); g.lineWidth = 11; g.strokeStyle = c; g.stroke();
    g.fillStyle = '#fff5df'; g.textAlign = 'center'; g.font = '700 66px Cinzel,Georgia,serif'; g.fillText(t, 80, 88); g.fillStyle = c; g.font = '700 48px sans-serif'; g.fillText(s.pos > 0 ? '▲' : s.pos < 0 ? '▼' : '●', 80, 146);
  });
  const tag = s => canvasTex(160, 200, g => { // a mission card inside a target frame
    const c = hue(s.pos), w = s.name.replace(/[^\p{L}\p{N} ]/gu, '').split(/\s+/).filter(Boolean), t = (w.length > 1 ? w[0][0] + w[1][0] : (w[0] || '?').slice(0, 2)).toUpperCase();
    g.fillStyle = '#060d1a'; g.fillRect(14, 14, 132, 172); g.strokeStyle = c; g.lineWidth = 10; for (const [x, y, a, b] of [[10, 10, 1, 1], [150, 10, -1, 1], [10, 190, 1, -1], [150, 190, -1, -1]]) { g.beginPath(); g.moveTo(x + a * 42, y); g.lineTo(x, y); g.lineTo(x, y + b * 42); g.stroke(); }
    g.fillStyle = '#e4fbff'; g.textAlign = 'center'; g.font = '700 68px "JetBrains Mono",monospace'; g.fillText(t, 80, 98); g.fillStyle = c; g.font = '700 52px sans-serif'; g.fillText(s.pos > 0 ? '▲' : s.pos < 0 ? '▼' : '●', 80, 164);
  }), sign = s => W.theme === 'spy' ? tag(s) : crest(s);
  const put = (p, geo, m, x = 0, y = 0, z = 0, id) => { const k = new THREE.Mesh(geo, m); k.position.set(x, y, z); k.castShadow = k.receiveShadow = !m.isMeshBasicMaterial; if (id) { k.userData.id = id; W.picks.push(k); } p.add(k); return k; };

  let mats; const wizardMats = () => mats || (mats = (() => { const P = Wizard.parts; return { timber: ['#ffffff', '#f3e0c8', '#e2e6ff'].map(c => P.skin(P.timber, c)), stone: P.skin(P.stone, '#ffffff'), hall: P.skin(P.stone, '#fff0dc') }; })());
  const ROOFS = ['plum', 'teal', 'rust', 'blue', 'green'];
  function turret(g, P, m, trim, x, z, r, h, rh, roof, id) { put(g, P.cylW(r * .95, r, h, 22), [m, P.snowM, P.stoneM], x, h / 2, z, id); put(g, P.cyl(r * 1.2, r * .95, r * .5, 22), P.stoneM, x, h, z); put(g, P.collar(r), P.paintM, x, h, z); put(g, P.hat(r * 1.15, rh, .3), P.roofs[roof], x, h + r * .22, z, id); put(g, P.ball(.2, 10, 8), P.goldM, x + .3, h + rh + r * .22, z); put(g, new THREE.TorusGeometry(r * 1.24, .1, 6, 28).rotateX(1.571), trim, x, h + r * .25, z); }
  function cottage(g, s, n, trim) {
    const P = Wizard.parts, M = wizardMats(), id = 's:' + s.id, L = s.level, wall = M.timber[n % 3], roof = ROOFS[n % 5], top = 3 + 3.4 * (L > 2 ? 2 : 1), W4 = m => [m, m, P.snowM, P.snowM, m, m];
    put(g, P.cyl(6.4, 6.9, .6, 26), P.snowM, 0, .3, 0); put(g, P.boxW(7.2, 3, 6.2), W4(M.stone), 0, 2, 0, id); for (let y = 3; y < top - 1; y += 3.4) put(g, P.boxW(7.9 + (y > 4 ? .6 : 0), 3.4, 6.9 + (y > 4 ? .6 : 0)), W4(wall), 0, y + 2.2, 0, id);
    put(g, P.box(8.8, .2, 7.8), trim, 0, top + .55, 0); put(g, P.gable(9.8, 5.2, 8.8), P.flat[roof], 0, top + .65, 0, id); put(g, P.cyl(.16, .16, 9, 6).rotateX(1.571), P.snowM, 0, top + 5.85, 0);
    put(g, join([[P.box(1, 3.4, 1), '#77706e'], [P.box(1.3, .35, 1.3).translate(0, 1.7, 0), '#c9c2cc'], [P.cyl(.22, .28, .7, 10).translate(0, 2.1, 0), '#b5543c']]), P.paintM, -2.6, top + 4, -1.6);
    P.gate(put(g, P.doorway(1.9, 2.7), P.paintM, 0, .7, 3.16), 1.9, 2.7); put(g, join([[P.box(.14, 2.6, .14).translate(3.2, 1.3, 0), '#4b2d1d'], [P.box(1.5, .14, .14).translate(3.9, 2.5, 0), '#4b2d1d'], [P.cyl(.2, .13, .5, 6).translate(4.4, 2.1, 0), '#ffd486']]), P.paintM, .4, .6, 4.4);
    if (L > 1) turret(g, P, M.stone, trim, 4, 1.8, 1.5, top + 2.2, 5.4, roof, id); if (L > 2) turret(g, P, M.stone, trim, -4.2, -1.4, 1.8, top + 5, 6.4, roof, id);
    return top + 6 + (L > 2 ? 3 : 0);
  }
  const tints = [0xc3d0e6, 0xd6c9e0, 0xc7dcd6]; let glass;
  function block(g, s, n, trim) {
    const id = 's:' + s.id, h = [0, 9, 14, 20][s.level], m = (glass || (glass = tints.map(t => W.wall('grid', t))))[n % 3], K = (w, hh, y) => { put(g, W.boxGeo(w, hh, w), [m, m, W.roof, W.roof, m, m], 0, y + hh / 2, 0, id); put(g, W.frame(w + .1, hh, w + .1), trim, 0, y, 0); };
    put(g, new THREE.BoxGeometry(10, .5, 10), W.roof, 0, .25, 0); if (s.level < 2) K(7.4, h, .5); else { K(7.6, h * .62, .5); K(5.6, h * .38, .5 + h * .62); }
    put(g, new THREE.BoxGeometry(2.6, 2.2, .2), W.glow('#ffd98f'), 0, 1.6, (s.level < 2 ? 3.7 : 3.8) + .1); return h + 1;
  }

  /* a safehouse: a bunker, then an operations floor and dish, then a watchtower */
  let safe; function safehouse(g, s, n, trim) {
    const P = Spy.parts, id = 's:' + s.id, L = s.level, m = (safe || (safe = ['#6b83a8', '#6b7fa0', '#64899c'].map(c => P.wall(c, '#aeefff'))))[n % 3], K = (w, h, d, x, y, z) => { put(g, W.boxGeo(w, h, d), [m, m, P.roof, P.roof, m, m], x, y + h / 2, z, id); put(g, W.frame(w + .1, h, d + .1, .2), trim, x, y, z); };
    put(g, P.cyl(6.6, 7, .5, 6), P.roof, 0, .25, 0); K(9, 4.4, 7.4, 0, .5, 0); const l = [[P.box(2.4, 2.8, .3).translate(0, 1.9, 3.8), '#d3f8ff'], [P.box(3, .3, 1).translate(0, 3.5, 4), '#8ea3c0'], P.rod([-3.6, 4.9, -2.6], [-3.6, 9.4, -2.6], .08, '#dbe6f6'), P.rod([-4.3, 8.2, -2.6], [-2.9, 8.2, -2.6], .05, '#dbe6f6')]; let top = 5;
    if (L > 1) { K(6.2, 4, 5.6, .8, 4.9, -.3); top = 9; const d = P.dish(1.5); d.position.set(1.6, 9.9, -.6); d.rotation.set(.7, .5, 0); g.add(d); l.push(P.rod([1.6, 8.9, -.6], [1.6, 10, -.6], .16, '#8ea3c0')); }
    if (L > 2) { K(3, 14, 3, -3, .5, 1.4); put(g, P.cyl(2.9, 2.2, 1.7, 8), m, -3, 15.3, 1.4, id); put(g, P.tor(2.9, .13, 8), trim, -3, 16.2, 1.4); l.push(...P.pad(2.3, -3, 16.4, 1.4)); top = 16; }
    put(g, join(l), P.paint); return top + 1;
  }

  function build(k, s) {
    if (k.g) { W.scene.remove(k.root); W.picks.splice(0, W.picks.length, ...W.picks.filter(m => m.userData.id !== 's:' + s.id)); k.g.traverse(o => o.isMesh && !(Wizard.parts && Wizard.parts.shared.has(o.geometry)) && o.geometry.dispose()); // the graphics card reloads a shared door if it is still wanted elsewhere
      k.flag.material.map.dispose(); }
    k.root = new THREE.Group(); k.root.position.set(k.lot.x, 0, k.lot.z); k.root.rotation.y = Math.atan2(k.lot.x, k.lot.z); k.g = new THREE.Group(); k.root.add(k.g); k.trim = k.trim || W.glow('#fff'); k.trim.color.set(hue(s.pos));
    k.h = ({ wizard: cottage, spy: safehouse }[W.theme] || block)(k.g, s, k.n, k.trim); k.flag = new THREE.Sprite(new THREE.SpriteMaterial({ map: sign(s), toneMapped: false })); k.flag.scale.set(3.1, 3.9, 1); k.flag.position.y = k.h + 2.6; k.root.add(k.flag);
    k.beam = put(k.root, new THREE.CylinderGeometry(1.6, .5, 46, 18, 1, true), new THREE.MeshBasicMaterial({ color: hue(s.pos), transparent: true, opacity: .4, side: 2, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }), 0, k.h + 23, 0); k.beam.visible = false;
    k.look = W.theme + s.level; k.face = s.pos + s.name; W.scene.add(k.root);
  }

  /* the Great Hall */
  const hall = new THREE.Group(), halls = {}; hall.position.copy(HALL); W.scene.add(hall); const hallTrim = W.glow('#ffd36b');
  function greatHall() {
    for (const n in halls) halls[n].visible = n === W.theme; if (halls[W.theme]) return; const g = halls[W.theme] = new THREE.Group(), id = 'hall'; hall.add(g);
    if (W.theme === 'modern') {
      const m = W.wall('band', 0xf1dfb8), roof = W.roof; put(g, new THREE.CylinderGeometry(14, 14.4, .6, 48), roof, 0, .3, 0).scale.z = .62; const b = put(g, W.cylGeo(10, 10, 9, 40), [m, roof, roof], 0, 5, 0, id); b.scale.z = .6; for (const y of [.8, 9.5]) { const t = put(g, new THREE.TorusGeometry(10.1, .16, 6, 60).rotateX(1.571), hallTrim, 0, y, 0); t.scale.z = .6; }
      for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283; put(g, new THREE.CylinderGeometry(.35, .35, 9.4, 12), roof, Math.cos(a) * 12, 5.2, Math.sin(a) * 7.2); } put(g, new THREE.CylinderGeometry(13, 13, .7, 48), roof, 0, 10.2, 0).scale.z = .62; const d = put(g, new THREE.SphereGeometry(6, 32, 14, 0, 6.283, 0, 1.4), m, 0, 9.6, 0, id); d.scale.set(1, .7, .7); return;
    }
    if (W.theme === 'spy') { // the War Room: a low armoured dome with a turning globe above it
      const P = Spy.parts, m = P.wall('#7489ad', '#b8f3ff'); put(g, P.cyl(14.4, 15, .6, 8), P.roof, 0, .3, 0).scale.z = .66; const a = put(g, W.cylGeo(11.4, 12.8, 6, 8), [m, P.roof, P.roof], 0, 3.6, 0, id), b = put(g, W.cylGeo(7.6, 9, 4, 8), [m, P.roof, P.roof], 0, 8.6, 0, id); a.scale.z = b.scale.z = .68; for (const [r, y] of [[12.8, .7], [11.5, 6.65], [7.7, 10.65]]) put(g, P.tor(r, .16, 8), hallTrim, 0, y, 0).scale.z = .68;
      for (const s of [-1, 1]) { const f = new THREE.Group(); f.rotation.y = s > 0 ? 0 : Math.PI; g.add(f); put(f, P.box(6.4, 5, 2.4), P.slab, 0, 3, 7.7, id); put(f, P.box(7.4, .42, 3.6), P.roof, 0, 5.7, 8, id); put(f, P.box(4.2, 3.8, .1), W.glow('#5f8796'), 0, 2.5, 8.92); put(f, join([...[-2.1, -1.05, 0, 1.05, 2.1].map(x => [P.box(x ? .1 : .18, 3.9, .16).translate(x, 2.5, 8.98), '#1b2432']), ...[.6, 3.2, 4.45].map(y => [P.box(4.3, .1, .16).translate(0, y, 8.98), '#1b2432']), ...[-.28, .28].map(x => [P.box(.05, .9, .06).translate(x, 2.2, 9.12), '#c7d2e0']), [P.box(3.6, .05, .5).translate(0, 5.46, 9.2), '#f4fbff']]), P.paint); for (const x of [-9.4, 9.4]) { const d = P.dish(1.7); d.position.set(x, 7.2, 1.6); d.rotation.set(.8, x, 0); f.add(d); } }
      const globe = new THREE.Group(); globe.position.y = 15.4; g.add(globe); put(globe, new THREE.IcosahedronGeometry(3.4, 2), new THREE.MeshBasicMaterial({ color: '#22dbf9', wireframe: true, transparent: true, opacity: .5, toneMapped: false })); put(globe, P.ball(2.7, 24, 16), P.std('#123048', { emissive: '#1391ad', emissiveIntensity: .5 })); const ring = put(g, P.tor(4.7, .13), hallTrim, 0, 15.4, 0); ring.rotation.z = .35; put(g, P.cyl(.7, 1.6, 1.8, 12), P.steel, 0, 11.4, 0); W.ticks.spy.push(t => { globe.rotation.y = t * .35; ring.rotation.y = -t * .2; }); return;
    }
    const P = Wizard.parts, M = wizardMats().hall, w = [M, M, P.snowM, P.snowM, M, M], lit = new THREE.MeshBasicMaterial({ toneMapped: false, map: canvasTex(128, 128, c => { // leaded glass
      const q = 32; for (let y = -1; y < 5; y++) for (let x = -1; x < 5; x++) for (const o of [0, q / 2]) { const v = rnd(); c.fillStyle = v < .07 ? '#d9553a' : v < .13 ? '#4f7fc9' : `hsl(${38 + v * 8},${88 - v * 18}%,${58 + v * 16}%)`; const X = x * q + o, Y = y * q + o; c.beginPath(); c.moveTo(X, Y - q / 2); c.lineTo(X + q / 2, Y); c.lineTo(X, Y + q / 2); c.lineTo(X - q / 2, Y); c.fill(); c.strokeStyle = '#2a1c14'; c.lineWidth = 2.6; c.stroke(); } }) }); lit.map.wrapS = lit.map.wrapT = THREE.RepeatWrapping; lit.map.repeat.set(.72, .72);
    put(g, P.cyl(14.5, 15, .7, 44), P.snowM, 0, .35, 0).scale.z = .62; put(g, P.boxW(20, 8.4, 10.5), w, 0, 4.8, 0, id); put(g, P.box(20.6, .22, 11.1), hallTrim, 0, 9, 0); put(g, P.gable(12.6, 7.4, 21.6).rotateY(1.571), P.flat.blue, 0, 9.1, 0, id); put(g, P.cyl(.2, .2, 21.8, 6).rotateZ(1.571), P.goldM, 0, 16.5, 0);
    for (const x of [-1, 1]) for (const z of [-1, 1]) turret(g, P, M, hallTrim, x * 10.4, z * 5, 1.7, 13, 6.4, 'plum', id);
    for (const s of [-1, 1]) { // a gabled porch with doors on both faces
      const f = new THREE.Group(); f.rotation.y = s > 0 ? 0 : Math.PI; g.add(f); put(f, P.boxW(7.4, 9.6, 2.4), w, 0, 5.4, 5.6, id); put(f, P.gable(8.8, 5, 3.4), P.flat.plum, 0, 10.2, 5.7, id); P.gate(put(f, P.doorway(3.6, 5.6), P.paintM, 0, .8, 6.86), 3.6, 5.6);
      const rose = [[new THREE.RingGeometry(1.15, 1.4, 30), '#e8b04a'], [new THREE.CircleGeometry(.3, 14), '#ffe9a8']]; for (let i = 0; i < 10; i++) rose.push([new THREE.CircleGeometry(.29, 12).translate(0, .78, 0).rotateZ(i * .6283), ['#ff7a8a', '#ffc861', '#74b8ff', '#b98bff', '#7fe0a8'][i % 5]]); put(f, join(rose), new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }), 0, 8.4, 6.86);
      for (const x of [-7.9, -5.7, 5.7, 7.9]) { const a = new THREE.Shape(); a.moveTo(-.62, 0); a.lineTo(-.62, 3.4); a.quadraticCurveTo(-.6, 4.4, 0, 5); a.quadraticCurveTo(.6, 4.4, .62, 3.4); a.lineTo(.62, 0); put(f, new THREE.ShapeGeometry(a, 8), P.stoneM, x, 2, 5.29).scale.set(1.3, 1.1, 1); put(f, new THREE.ShapeGeometry(a, 8), lit, x, 2.25, 5.34); put(f, P.box(.1, 4.6, .06), P.stoneM, x, 4.5, 5.38); put(f, P.box(1.2, .1, .06), P.stoneM, x, 5, 5.38); }
      for (const x of [-6.8, 6.8, -9, 9]) { put(f, P.box(.7, 7, 1.3), P.stoneM, x, 4.2, 5.5); put(f, P.cone(.55, 1.6, 4), P.stoneM, x, 8.5, 5.6); }
      for (const x of [-1, 1]) { put(f, P.cyl(.7, .35, .8, 12), P.goldM, x * 5.1, 1.9, 7.3); put(f, P.cyl(.14, .2, 1.4, 8), P.stoneM, x * 5.1, 1, 7.3); const fire = Models.flame(1.9, 2.7); fire.position.set(x * 5.1, 2.1, 7.3); f.add(fire); }
    }
    put(g, P.cylW(1.5, 1.7, 4, 12), [M, P.snowM, P.stoneM], 0, 17.4, 0, id); put(g, P.hat(2.1, 5.6, 0), P.roofs.blue, 0, 19.4, 0, id); const star = put(g, new THREE.OctahedronGeometry(.75), hallTrim, 0, 26, 0); W.ticks.wizard.push(t => star.rotation.y = t);
  }

  /* move filler houses and trees off the plots in use */
  function clearLots() {
    const used = [{ x: HALL.x, z: HALL.z, r: 17 }, ...[...houses.values()].map(k => ({ x: k.lot.x, z: k.lot.z, r: W.theme === 'spy' ? 12 : 9 }))], o = new THREE.Matrix4(), none = new THREE.Matrix4().makeScale(0, 0, 0);
    if (W.theme === 'spy') for (const u of [...used]) { const a = Math.atan2(u.z, u.x) + .14, r = Math.hypot(u.x, u.z); for (const d of [13, 24]) used.push({ x: Math.cos(a) * (r + d), z: Math.sin(a) * (r + d), r: 9 }); } // these blocks are tall: keep the view of each house open
    W.scene.traverse(m => { if (!m.isInstancedMesh || !m.userData.fill) return; const keep = m.userData.keep || (m.userData.keep = m.instanceMatrix.array.slice()); m.instanceMatrix.array.set(keep); for (let i = 0; i < m.count; i++) { m.getMatrixAt(i, o); const x = o.elements[12], z = o.elements[14]; if (used.some(u => Math.hypot(x - u.x, z - u.z) < u.r * m.userData.fill)) m.setMatrixAt(i, none); } m.instanceMatrix.needsUpdate = true; });
  }
  let list = [], key = '';
  function sync(l) {
    list = l; for (const [id, k] of houses) if (!l.some(s => s.id === id)) { W.scene.remove(k.root); W.picks.splice(0, W.picks.length, ...W.picks.filter(m => m.userData.id !== 's:' + id)); houses.delete(id); }
    let dirty = false; for (const s of l) {
      let k = houses.get(s.id); if (!k) { const lot = lots.find(x => ![...houses.values()].some(h => h.lot === x)); if (!lot) continue; k = { lot, n: lots.indexOf(lot) }; houses.set(s.id, k); }
      if (k.look !== W.theme + s.level) { build(k, s); dirty = true; } else if (k.face !== s.pos + s.name) { k.face = s.pos + s.name; k.trim.color.set(hue(s.pos)); k.beam.material.color.set(hue(s.pos)); k.flag.material.map.dispose(); k.flag.material.map = sign(s); }
    }
    greatHall(); const now = W.theme + [...houses.keys()].join(); if (dirty || now !== key) { key = now; clearLots(); W.recast(); }
  }
  /* a signal arrived: a column of light over the house for a few seconds */
  function pulse(id) { const k = houses.get(id); if (!k) return; k.beam.visible = true; clearTimeout(k.off); k.off = setTimeout(() => k.beam.visible = false, 7000); }
  function view(id) { // where the camera stands to look at a house or the hall
    const k = houses.get(id), at = id === 'hall' ? HALL : k && V(k.lot.x, 0, k.lot.z); if (!at) return null; const far = id === 'hall' ? 40 : 33, a = Math.atan2(at.z, at.x) + (id === 'hall' ? .13 : .16), r = at.length() + far; return { eye: V(Math.cos(a) * r, id === 'hall' ? 17 : 15, Math.sin(a) * r), aim: at.clone().setY(id === 'hall' ? 10 : k.h * .72) };
  }
  return { sync, pulse, view, houses, settle: clearLots, HALL, get hallTop() { return ({ wizard: 27, spy: 20.5 })[W.theme] || 16; }, theme() { sync(list); } };
})();
