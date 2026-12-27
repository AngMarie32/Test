/* One glass office that moves to whichever building is open. */
const Office = (() => {
  const g = new THREE.Group(), M = new THREE.Group(); g.visible = false; g.add(M); World.scene.add(g);
  const mat = (c, r = .7) => new THREE.MeshStandardMaterial({ color: c, roughness: r }), basic = c => new THREE.MeshBasicMaterial({ color: c, toneMapped: false });
  const put = (geo, m, x, y, z, p = M) => { const k = new THREE.Mesh(geo, m); k.position.set(x, y, z); p.add(k); return k; };
  const frameM = mat(0x44598f, .4), deskM = mat(0x5c6c9c, .5), black = mat(0x1a2030, .5), light = basic(0xffd76a), CEIL = 11.2;

  const floorM = mat(0x4d62a4, .8), hairM = mat(0x2f2430); put(new THREE.CylinderGeometry(11, 11, .5, 64), floorM, 0, -.25, 0);
  for (const y of [.06, CEIL]) { const r = put(new THREE.TorusGeometry(11, y < 1 ? .09 : .16, 8, 80), y < 1 ? light : frameM, 0, y, 0); r.rotation.x = Math.PI / 2; }
  for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283 + .262; put(new THREE.CylinderGeometry(.1, .1, CEIL, 8), frameM, Math.cos(a) * 11, CEIL / 2, Math.sin(a) * 11); }
  const lamp = new THREE.PointLight(0xffe3b5, 1.1, 34, 1.3); lamp.position.set(-2, 9.6, -3); g.add(lamp);
  const cool = new THREE.PointLight(0x8fb4ff, .7, 16, 1.4); cool.position.set(0, 5, 1); g.add(cool);

  const cyl2 = (a, b, h) => new THREE.CylinderGeometry(a, b, h, 28);
  /* desk */
  put(new THREE.BoxGeometry(13.4, .28, 3.6), deskM, 0, 2.1, 2.4); put(new THREE.BoxGeometry(13.4, .07, .07), light, 0, 1.95, .6);
  for (const x of [-6.2, 6.2]) put(new THREE.BoxGeometry(.3, 2, 3), deskM, x, 1, 2.5);
  const K = new THREE.Group(); M.add(K); put(new THREE.BoxGeometry(2.7, .1, .85), black, 0, 2.3, 1, K);
  for (let r = 0; r < 3; r++) put(new THREE.BoxGeometry(2.5, .05, .16), mat(0x8b9abb), 0, 2.37, .75 + r * .25, K);
  put(new THREE.CylinderGeometry(.3, .25, .7, 20), mat(0xf2efe8), -.6, 2.6, 1.3); { const h = put(new THREE.TorusGeometry(.2, .05, 8, 16), mat(0xf2efe8), -.95, 2.6, 1.3); h.name = 'mug'; }

  { const l = [[cyl2(.42, .3, .8).translate(-5.4, 2.65, 1.4), '#e9e4dc'], [cyl2(.38, .38, .05).translate(-5.4, 3.03, 1.4), '#3b2a20']]; for (let i = 0; i < 13; i++) { const s = new THREE.SphereGeometry(.5, 10, 8).scale(.24, 1, .06).translate(0, .5, 0).rotateX(.35 + (i % 3) * .28).rotateY(i * 2.4).translate(-5.4, 3, 1.4); l.push([s, ['#3f8f63', '#57a877', '#2f7a52'][i % 3]]); } put(join(l), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .7 }), 0, 0, 0); // plant, pad and pen
    put(join([[new THREE.BoxGeometry(1.5, .06, 1.1), '#2b3350'], [new THREE.BoxGeometry(1.4, .05, 1).translate(0, .04, 0), '#f6f3ea'], [new THREE.CylinderGeometry(.04, .04, 1, 8).rotateZ(1.571).rotateY(.7).translate(.2, .12, 0), '#d9486a']]), new THREE.MeshStandardMaterial({ vertexColors: true }), 1.2, 2.28, 1.3).rotation.y = .25; }

  /* chair and trader */
  const P0 = new THREE.Group(); P0.position.set(3, 0, -1.1); M.add(P0); const P = new THREE.Group(); P.scale.setScalar(.92); P0.add(P);
  put(new THREE.CylinderGeometry(.95, .9, .26, 24), black, 0, 1.45, 0, P); put(new THREE.CylinderGeometry(.1, .1, 1.2, 8), frameM, 0, .8, 0, P);
  for (let i = 0; i < 5; i++) { const l = put(new THREE.BoxGeometry(1.2, .1, .15), frameM, Math.cos(i * 1.257) * .55, .16, Math.sin(i * 1.257) * .55, P); l.rotation.y = -i * 1.257; }
  { const b = put(new THREE.CapsuleGeometry(.72, .9, 6, 16), black, 0, 2.75, -.82, P); b.scale.z = .22; }
  const limb = (a, b, r, m, p = P) => { const A = V(...a), B = V(...b), k = new THREE.Mesh(new THREE.CapsuleGeometry(r, A.distanceTo(B), 6, 12), m); k.position.lerpVectors(A, B, .5); k.quaternion.setFromUnitVectors(V(0, 1, 0), B.sub(A).normalize()); p.add(k); return k; };
  const top = mat(0xd9486a), skin = mat(0xe3a06f), jean = mat(0x35456e), shoe = mat(0xf2f4f8);
  limb([0, 1.95, -.1], [0, 3, -.02], .52, top); limb([0, 3.4, 0], [0, 3.75, 0], .17, skin);
  const head = new THREE.Group(); head.position.set(0, 4.2, .04); P.add(head);
  put(new THREE.SphereGeometry(.52, 24, 18), skin, 0, 0, 0, head); { const h = put(new THREE.SphereGeometry(.58, 24, 14, 0, 6.3, 0, 1.75), hairM, 0, .03, -.07, head); h.rotation.x = -.42; }
  put(new THREE.TorusGeometry(.62, .06, 8, 24, Math.PI), black, 0, .02, -.02, head); for (const s of [-1, 1]) { const e = put(new THREE.CylinderGeometry(.21, .21, .16, 16), black, s * .6, -.04, 0, head); e.rotation.z = 1.571; }
  const hands = []; for (const s of [-1, 1]) {
    limb([s * .3, 1.75, .1], [s * .38, 1.75, 1.35], .27, jean); limb([s * .38, 1.7, 1.35], [s * .38, .45, 1.2], .2, jean); { const f = put(new THREE.BoxGeometry(.36, .26, .8), shoe, s * .38, .14, 1.4, P); f.name = 'shoe'; }
    limb([s * .6, 3.05, 0], [s * .82, 2.45, .75], .18, top); const a = new THREE.Group(); P.add(a); limb([s * .82, 2.45, .75], [s * .42, 2.55, 1.95], .15, top, a); put(new THREE.SphereGeometry(.17, 12, 10), skin, s * .4, 2.56, 2.2, a); hands.push(a);
  }

  /* monitors: canvases drawn from the market state */
  const W = 1024, H = 576, S = [0, 1, 2, 3, 4].map(i => {
    const c = document.createElement('canvas'); c.width = W; c.height = H; const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = 8;
    const k = new THREE.Group(); g.add(k); const back = put(new THREE.BoxGeometry(4.5, 2.6, .12), black, 0, 0, .08, k); const s = put(new THREE.PlaneGeometry(4.36, 2.45), new THREE.MeshBasicMaterial({ map: t, toneMapped: false }), 0, 0, 0, k); s.rotation.y = Math.PI; s.userData.id = 'screen:' + i; World.picks.push(s); return { c: c.getContext('2d'), t, k, back };
  });
  put(new THREE.CylinderGeometry(.12, .12, 5, 8), frameM, 0, 4.6, 3.75);
  function layout() { // x is mirrored: +x is on the viewer's left
    const tall = World.camera.aspect < .85, pos = tall ? [[0, 8.6], [0, 5.95], [4.6, 5.95], [0, 3.3], [-4.6, 5.95]] : [[2.3, 6.45], [-2.3, 6.45], [4.5, 3.8], [0, 3.8], [-4.5, 3.8]];
    S.forEach((s, i) => { const [x, y] = pos[i], side = Math.abs(x) > 4; s.k.position.set(x, tall && i === 3 ? 3.75 : y + (tall ? .45 : 0), side ? 3 : 3.45); s.k.rotation.y = side ? Math.sign(x) * .3 : 0; });
    P0.position.x = K.position.x = tall ? 2.3 : 4.9; if (study) study.place(P0.position.x, tall); return tall;
  }
  const LOOK = { modern: { bg: '#10172a', bar: '#25335a', face: '"Barlow Semi Condensed","Arial Narrow",sans-serif', head: '"Barlow Semi Condensed","Arial Narrow",sans-serif' }, wizard: { bg: '#1c1230', bar: '#4a2a5e', face: '"Quattrocento Sans",sans-serif', head: 'Cinzel,Georgia,serif' }, spy: { bg: '#060d1a', bar: '#0d2c42', face: 'Inter,"Segoe UI",sans-serif', head: '"JetBrains Mono",monospace' } };
  let look = LOOK.modern, study = null;
  const font = (px, w = 500) => `${w} ${px}px ${look.face}`;
  function screen(i, title, draw) { const { c, t } = S[i]; c.fillStyle = look.bg; c.fillRect(0, 0, W, H); c.fillStyle = look.bar; c.fillRect(0, 0, W, 74); c.fillStyle = look === LOOK.wizard ? '#ffdf9a' : look === LOOK.spy ? '#5fe8fb' : '#e8eefc'; c.font = `600 36px ${look.head}`; c.textAlign = 'left'; c.textBaseline = 'alphabetic'; c.fillText(title, 36, 50); draw(c); t.needsUpdate = true; }
  const text = (c, s, x, y, px, col = '#f3f6fc', w = 500, al = 'left', max) => { c.font = font(px, w); c.fillStyle = col; c.textAlign = al; c.fillText(s, x, y, max); };
  function wrap(c, s, x, y, px, col, max) { c.font = font(px); c.fillStyle = col; c.textAlign = 'left'; let l = ''; for (const w of s.split(' ')) { if (c.measureText(l + w).width > max) { c.fillText(l, x, y); y += px * 1.25; l = ''; } l += w + ' '; } c.fillText(l, x, y); return y + px * 1.25; }
  function candles(c, bars, n = 28) { const b = bars.slice(-n), lo = Math.min(...b.map(x => x.l)), hi = Math.max(...b.map(x => x.h)), Y = v => 520 - (v - lo) / (hi - lo) * 400, w = 850 / b.length;
    b.forEach((x, i) => { const X = 40 + i * w + w / 2; c.fillStyle = x.c >= x.o ? SIG[1].hex : SIG[-1].hex; c.fillRect(X - 2, Y(x.h), 4, Y(x.l) - Y(x.h)); c.fillRect(X - w * .33, Math.min(Y(x.o), Y(x.c)), w * .66, Math.max(3, Math.abs(Y(x.o) - Y(x.c)))); });
    text(c, sig3(hi), 990, 128, 30, '#b9c4da', 500, 'right'); text(c, sig3(lo), 990, 530, 30, '#b9c4da', 500, 'right'); }
  function line(c, v, col, zero) { const lo = Math.min(...v, zero ? -1 : 1e9), hi = Math.max(...v, zero ? 1 : -1e9), X = i => 40 + i / (v.length - 1) * 830, Y = y => 520 - (y - lo) / (hi - lo || 1) * 390;
    c.beginPath(); v.forEach((y, i) => c.lineTo(X(i), Y(y))); c.lineWidth = 6; c.lineJoin = 'round'; c.strokeStyle = col; c.stroke(); c.lineTo(870, zero ? Y(0) : 540); c.lineTo(40, zero ? Y(0) : 540); c.globalAlpha = .22; c.fillStyle = col; c.fill(); c.globalAlpha = 1;
    c.beginPath(); c.arc(870, Y(v[v.length - 1]), 11, 0, 7); c.fill(); const f = zero ? x => signed(x, 0) : sig3; text(c, f(hi), 1000, 140, 30, '#b9c4da', 500, 'right'); text(c, f(lo), 1000, 530, 30, '#b9c4da', 500, 'right'); }
  const rows = (c, list) => list.slice(0, 8).forEach(([a, b, col], i, l) => { const s = Math.min(82, 470 / l.length), y = 74 + s * (i + .72), px = Math.min(44, s * .7); text(c, a, 36, y, px, '#b9c4da'); text(c, b, 988, y, px, col || '#f3f6fc', 600, 'right'); });
  const none = c => text(c, 'No data yet', W / 2, 320, 48, '#94a0b8', 500, 'center');

  function draw(id, st, sc) {
    if (!st) return S.forEach((s, i) => screen(i, i ? '' : App.NAMES[id], c => i === 3 ? text(c, 'Loading live prices', W / 2, 320, 48, '#94a0b8', 500, 'center') : 0));
    if (id === 'metals') return; // the desk draws this one
    const src = st.store.sample ? ', sample data' : ', live', today = s => { const d = (st.store.day || {})[s]; return d && d.bars.length > 2 ? d : null; }, session = (s, bars) => { const d = today(s); return d ? [`${s} ${d.name}, 5 minute bars`, c => candles(c, d.bars, 78)] : [s + ', last 28 sessions', c => bars ? candles(c, bars) : none(c)]; };
    if (id === 'regime') {
      const col = SIG[st.state].hex;
      screen(0, 'Regime' + src, c => { text(c, st.word, 36, 200, 96, col, 700); text(c, `Score ${signed(st.score, 0)} from ${st.n} votes`, 36, 280, 48); [['▲ supportive', st.up, 1], ['● neutral', st.flat, 0], ['▼ risk', st.down, -1]].forEach(([a, n, k], i) => { text(c, String(n), 36 + i * 320, 430, 96, SIG[k].hex, 700); text(c, a, 36 + i * 320, 490, 36, '#b9c4da'); }); });
      screen(1, ...session('SPY', st.d.equities.bars));
      screen(2, 'Votes', c => rows(c, DISTRICTS.map(d => { const s = SIG[st.d[d.id].sig]; return [d.name, s.mark + ' ' + s.word, s.hex]; })));
      screen(3, 'Score by day', c => st.hist.length > 5 ? line(c, st.hist.slice(-60).map(x => x.c), col, true) : none(c));
      screen(4, 'Alerts', c => { let y = 140; if (!st.alerts.length) text(c, 'No alerts today', 36, y, 44); st.alerts.slice(0, 4).forEach(a => y = wrap(c, a.text, 36, y, 42, SIG[a.kind].hex, 940) + 24); });
    } else if (id === 'research') {
      const col = '#55c1ff', best = sc && sc.rules[0];
      screen(0, 'Research' + src, c => { if (!sc) return none(c); text(c, `${sc.passed} pass`, 36, 200, 96, col, 700); text(c, `${sc.rules.length} rules scanned on SPY`, 36, 280, 48); wrap(c, 'A rule passes when both halves of the history make 1.2 times what they lose.', 36, 390, 40, '#b9c4da', 940); });
      screen(1, 'Top rule, growth of 1', c => sc ? line(c, best.eq.map(x => x.c), col) : none(c));
      screen(2, 'Top rule', c => sc ? rows(c, [['Trades', String(best.n)], ['Net', signed(best.net * 100) + '%'], ['Worst drop', (best.dd * 100).toFixed(1) + '%'], ['Factor, first half', best.a.toFixed(2)], ['Factor, second half', best.b.toFixed(2)]]) : none(c));
      screen(3, 'Buy and hold, growth of 1', c => sc ? line(c, sc.hold.map(x => x.c), '#b9c4da') : none(c));
      screen(4, 'Rule', c => { if (!sc) return none(c); const y = wrap(c, best.name, 36, 150, 50, '#f3f6fc', 940); wrap(c, 'Open the Backtests panel for the full list.', 36, y + 30, 40, '#b9c4da', 940); });
    } else {
      const r = st.d[id], s = SIG[r.sig], d = DISTRICTS.find(x => x.id === id);
      screen(0, r.name + src, c => { text(c, r.value, 36, 185, 76, s.hex, 700, 'left', 950); text(c, s.mark + ' ' + s.word, 36, 275, 54); if (r.range == null) return; c.fillStyle = '#33446f'; c.fillRect(36, 400, 950, 14); c.fillStyle = s.hex; c.fillRect(30 + r.range * 945, 376, 14, 62); text(c, `${r.keyName}: ${Math.round(r.range * 100)}% of its ${r.days} day range`, 36, 500, 40, '#b9c4da', 500, 'left', 950); });
      screen(1, ...session(d.syms[0], r.bars));
      screen(2, 'Key numbers', c => rows(c, [...r.rows.map(x => [x[0], x[1] + (x[2] == null ? '' : '  ' + signed(x[2], 2) + '%'), x[2] == null ? 0 : x[2] < 0 ? SIG[-1].hex : SIG[1].hex]), ...(r.f ? [['20 day average', sig3(r.f)], ['50 day average', sig3(r.s)]] : [])]));
      screen(3, (r.keyName || r.name) + ' trend', c => r.series ? line(c, r.series.slice(-90).map(x => x.c), s.hex) : none(c));
      screen(4, 'In and out', c => { text(c, 'Sends', 36, 140, 40, '#ffb638', 600); const y = wrap(c, r.reason, 36, 195, 42, '#f3f6fc', 940); text(c, 'Gets back', 36, y + 40, 40, '#55c1ff', 600); const a = st.alerts.find(x => x.from === id); wrap(c, a ? a.text : 'No alert. This vote only feeds the score.', 36, y + 95, 42, '#f3f6fc', 940); });
    }
  }

  function enter(id, ms, area) {
    World.region(area || null);
    const b = World.buildings[id]; for (const k in World.buildings) World.buildings[k].root.visible = k !== id; if (b.beam) b.beam.visible = false;
    const y = Math.max(16, b.h * .74); g.position.copy(b.pos).setY(y); if (id === 'regime') g.lookAt(-30, y, 30); else g.lookAt(0, y, 0);
    g.visible = World.inside = true; g.updateMatrixWorld(true); const tall = layout();
    const p = tall ? V(-1.2, 8.2, -14.6) : V(area ? 0 : -4.4, 7.1, -9.2 * Math.max(1, (area ? 1.72 : 1.5) / World.camera.aspect)), t = tall ? V(0, 4.7, 3) : V(-.1, 4.3, 3);
    World.go(g.localToWorld(p), g.localToWorld(t), { minDistance: 6, maxDistance: 24, maxPolarAngle: 1.62, autoRotate: false }, ms);
  }
  function leave() { World.region(null); accent(null); g.visible = World.inside = false; for (const k in World.buildings) World.buildings[k].root.visible = true; }
  /* spy office: a field agent in a hat, a turning globe and an open case of gadgets */
  let den = null; const plain = [floorM, frameM, deskM, top, jean, shoe].map(m => [m, m.color.getHex()]);
  function buildDen() {
    den = new THREE.Group(); M.add(den); const hat = new THREE.Group(); hat.position.set(0, .3, -.03); hat.rotation.x = -.08; head.add(hat); const felt = mat(0x1c2940, .85), cy = basic('#22dbf9');
    put(new THREE.CylinderGeometry(1, 1, .06, 32), felt, 0, .06, 0, hat).scale.z = .9; put(new THREE.CylinderGeometry(.46, .58, .56, 24), felt, 0, .36, 0, hat); put(new THREE.CylinderGeometry(.585, .595, .12, 24), cy, 0, .15, 0, hat);
    const stand = put(new THREE.CylinderGeometry(.5, .9, 2.2, 20), frameM, -7.7, 1.1, 1.2, den); stand.name = 'stand'; const globe = new THREE.Group(); globe.position.set(-7.7, 4, 1.2); den.add(globe); put(new THREE.IcosahedronGeometry(1.5, 2), new THREE.MeshBasicMaterial({ color: '#22dbf9', wireframe: true, transparent: true, opacity: .65, toneMapped: false }), 0, 0, 0, globe); put(new THREE.SphereGeometry(1.25, 24, 16), new THREE.MeshStandardMaterial({ color: '#0d2438', emissive: '#0f6d86', emissiveIntensity: .7 }), 0, 0, 0, globe); const ring = put(new THREE.TorusGeometry(1.9, .05, 8, 48), basic('#ffb020'), -7.7, 4, 1.2, den); ring.rotation.x = 1.3;
    const c = join([[new THREE.BoxGeometry(2, .4, 1.2).translate(0, .2, 0), '#38485f'], [new THREE.BoxGeometry(1.84, .06, 1.04).translate(0, .4, 0), '#0c1626'], [new THREE.BoxGeometry(2, 1.2, .14).rotateX(.25).translate(0, .95, .72), '#38485f'], ...[-.6, -.1, .4].map((x, i) => [new THREE.CylinderGeometry(.14, .14, .3, 14).translate(x, .5, -.2), ['#ffb020', '#22dbf9', '#ff4655'][i]]), [new THREE.BoxGeometry(1.1, .12, .24).translate(-.1, .47, .22), '#c3d2e8']]); const c0 = put(c, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .4, metalness: .3 }), -2.7, 2.24, 1.5, den);
    den.hat = hat; den.tick = t => { globe.rotation.y = t * .5; }; const S = 3.15;
    Promise.all([People.crowd('people-spy', 'trench', [{ clip: 'desk', phase: .1, speed: .1 }], P0), Models.put('room-spy', 'chair', P0, 0, 0, -.35, 0, S)]).then(([c, chair]) => { c.set(0, 0, (.50 - c.hip) * S, 0, 0, S); den.agent = [c.m, chair]; dress(); }).catch(() => { });
    for (const [n, x, y, z, a, s] of [['radio', -4.5, 2.24, 1.7, Math.PI, 3.2], ['camera', -1.35, 2.24, 1.15, 2.6, 3.6], ['binoculars', .9, 2.24, 1.5, 2.2, 3.6], ['case', 8.3, 0, -.6, .5, 2.6], ['lamp', 6.3, 2.24, 2.5, 2.4, 2.3]]) Models.put('room-spy', n, den, x, y, z, a, s).catch(() => { }); c0.visible = false;
  }
  const dress = () => { const on = !!(den && den.agent && World.theme === 'spy'); if (den && den.agent) den.agent.forEach(o => o.visible = on); P.visible = !on; }; // the modelled agent takes the chair once he has loaded
  function setTheme(name) {
    if (lamps) accent(null); const spy = name === 'spy'; if (spy && !den) buildDen(); if (den) den.visible = den.hat.visible = spy; const suit = ['#122036', '#2f6f88', '#33475f', '#1b2536', '#18212f', '#0b0f17']; plain.forEach(([m, c], i) => spy ? m.color.set(suit[i]) : m.color.setHex(c)); light.color.set(spy ? '#22dbf9' : 0xffd76a); hairM.visible = !spy; dress();
    look = LOOK[name]; if (name === 'wizard' && !study) study = Wizard.study(g, S, light);
    M.visible = name !== 'wizard'; if (study) study.show(name === 'wizard'); S.forEach(s => s.back.material = name === 'wizard' ? study.gold : black);
    lamp.color.set(name === 'wizard' ? '#ffc98a' : '#ffe3b5'); cool.color.set(name === 'wizard' ? '#c49bff' : spy ? '#22dbf9' : '#8fb4ff'); if (spy) lamp.color.set('#cdefff');
  }
  const tick = t => { if (!g.visible) return; if (study && !M.visible) return study.tick(t); if (den && den.visible) den.tick(t); hands.forEach((h, i) => h.position.y = Math.abs(Math.sin(t * 9 + i * 1.7)) * .05); head.rotation.y = Math.sin(t * .6) * .22; };
  /* the alert rooms: a sign over the monitors, and lamps in the colour of the room */
  const board = canvasTex(1024, 144, () => { }), sign = put(new THREE.PlaneGeometry(6.4, .9), new THREE.MeshBasicMaterial({ map: board, transparent: true, toneMapped: false }), 0, 8.45, 3.4, g); sign.rotation.y = Math.PI; sign.visible = false; let lamps;
  function accent(name, hex) {
    sign.visible = !!name; if (!name) { if (lamps) { light.color.copy(lamps[0]); cool.color.copy(lamps[1]); lamps = null; } return; } if (!lamps) lamps = [light.color.clone(), cool.color.clone()]; light.color.set(hex); cool.color.set(hex);
    const c = board.image.getContext('2d'); c.clearRect(0, 0, 1024, 144); c.font = `700 84px ${look.head}`; const w = c.measureText(name).width + 90; c.fillStyle = look.bg; c.fillRect(512 - w / 2, 6, w, 132); c.lineWidth = 7; c.strokeStyle = hex; c.strokeRect(512 - w / 2, 9, w, 126); c.fillStyle = hex; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(name, 512, 78); board.needsUpdate = true;
  }
  return { enter, leave, draw, tick, setTheme, accent, screen, text, wrap, rows, line, candles, W, H };
})();
