/* Labels, navigation, panels, live data. */
{
  const $ = id => document.getElementById(id), esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const usd = n => { const a = Math.abs(n), d = a < 1000 && Math.round(a * 100) % 100 ? 2 : 0; return (n < 0 ? '−$' : '$') + a.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }); };
  const pct = (n, d = 1) => signed(n * 100, d) + '%', pfs = n => n >= 99 ? '∞' : n.toFixed(2);
  const NAV = ['regime', ...DISTRICTS.map(d => d.id), 'research'], NAMES = { regime: 'Regime', research: 'Research' };
  DISTRICTS.forEach(d => NAMES[d.id] = d.name); NAMES.metals = 'Metals';
  /* Metals has a room but no building of its own: it sits inside the Macro building */
  const ROOMS = NAV.flatMap(id => id === 'macro' ? [id, 'metals'] : [id]), home = id => id === 'metals' ? 'macro' : id, roomSyms = id => { const d = DISTRICTS.find(x => x.id === id); return d ? d.syms : id === 'metals' ? ['GLD', 'SLV', 'PPLT', 'CPER', 'DBB'] : ['SPY']; };
  let state, scanned, room = null, panel = null, trades = sampleTrades(), tradeError = '';
  const KEY = 'market-city-trades';
  try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && s.list && s.list.length) trades = s; } catch (e) { }

  /* ---- labels over buildings ---- */
  const labels = NAV.map(id => {
    const b = document.createElement('button'); b.type = 'button'; b.innerHTML = '<b><i></i><span></span></b><small></small><em></em>';
    b.querySelector('span').textContent = NAMES[id]; b.onclick = () => open(id); $('labels').append(b);
    const k = World.buildings[id]; return { id, b, v: V(k.pos.x, k.tops.modern, k.pos.z), w: 0, h: 0 };
  });
  /* rooms that belong to another building, such as the alert rooms, draw and place themselves */
  const own = id => !!(App.rooms && App.rooms.has(id)), waiting = () => live.status === 'asking';
  const paintRoom = () => { if (own(room)) return App.rooms.draw(room); Office.draw(room, waiting() ? null : state, scanned); if (App.desk) App.desk.screens(room); };
  /* the desk covers one side of the screen, so the room is drawn in the rest */
  const side = () => innerWidth > 900 || innerHeight < 521; const beside = () => { const w = innerWidth, h = innerHeight, r = $('room'); return side() ? { x: 0, y: 0, w: w - r.offsetWidth, h } : { x: 0, y: 0, w, h: Math.max(160, h - r.offsetHeight) }; };
  const enterRoom = (id, ms) => { if (own(id)) return App.rooms.enter(id, ms); Office.enter(home(id), ms, tour ? null : beside()); Office.accent(id === 'metals' ? 'Metals' : null, '#ffc861'); };
  const extra = [], App = window.App = { extra, after: {} }; // houses and the hall add their own labels here
  const measure = () => [...labels, ...extra].forEach(l => { l.w = l.b.offsetWidth; l.h = l.b.offsetHeight; });
  const p = V();
  function place() {
    const W = innerWidth, H = innerHeight, done = [], head = document.querySelector('header').getBoundingClientRect();
    const all = [...labels, ...extra], close = World.controls.target.length() > 30; all.forEach(l => { p.copy(l.v).project(World.camera); l.z = p.z; l.x = (p.x + 1) / 2 * W - l.w / 2; l.y = (1 - p.y) / 2 * H - l.h; l.off = p.z > 1 || l.x + l.w < 0 || l.x > W || !l.b.classList.contains('hot') && (close ? !extra.includes(l) || l.v.distanceTo(World.camera.position) > 48 : l.near && l.v.distanceTo(World.camera.position) > l.near); });
    for (const l of all.sort((a, b) => a.z - b.z)) { // nearest first; others step up out of the way
      l.b.style.visibility = l.off ? 'hidden' : ''; if (l.off) continue;
      l.x = Math.max(6, Math.min(W - l.w - 6, l.x)); if (l.x < head.right && l.y < head.bottom + 6) l.y = head.bottom + 6;
      for (let n = 0; n < 12; n++) { const o = done.find(d => l.x < d.x + d.w + 4 && d.x < l.x + l.w + 4 && l.y < d.y + d.h + 4 && d.y < l.y + l.h + 4); if (!o) break; l.y = o.y - l.h - 5; }
      if (l.x < head.right && l.y < head.bottom + 6) l.x = head.right + 8; // never over the title
      l.y = Math.max(4, l.y); done.push(l); l.b.style.transform = `translate(${l.x.toFixed(1)}px,${l.y.toFixed(1)}px)`; l.b.style.zIndex = Math.round((1 - l.z) * 5000);
    }
  }
  World.on.frame = t => { if (!room && !(tour && tour.close)) place(); Office.tick(t); };
  World.on.weather = (t, s) => Sound.scene(t, s); World.on.thunder = () => Sound.play('thunder'); World.on.dragon = n => Sound.play(n); World.on.quality = () => { if (panel === 'themes') show('themes'); };
  World.on.pick = id => { const scr = id.startsWith('screen:'); if (room || scr) { if (scr && own(room) && !tour) App.rooms.screen(+id.slice(7)); return; } if (id === 'hall' || id.startsWith('s:')) App.after.visit(id); else open(id); };
  World.on.hover = id => { [...labels, ...extra].forEach(l => l.b.classList.toggle('hot', !room && l.id === id)); World.el.style.cursor = (room ? own(room) && id && App.rooms.links(id) : id) ? 'pointer' : ''; };
  World.on.resize = () => { measure(); if (tour) return shoot(0); if (room) enterRoom(room, 0); };

  /* ---- state to screen ---- */
  function ring(old, now) { // sounds for real changes only, not for switching from sample to live
    if (!old || old.store.sample !== now.store.sample) return; const fresh = now.alerts.filter(a => !old.alerts.some(b => b.text === a.text));
    if (fresh.length) return Sound.play(fresh.some(a => a.kind < 0) ? 'warn' : fresh.some(a => a.kind > 0) ? 'good' : 'watch');
    let d = 0; for (const { id } of DISTRICTS) { const a = old.d[id].sig, b = now.d[id].sig; if (a != null && b != null) d += Math.sign(b - a); } if (d) Sound.play(d > 0 ? 'up' : 'down');
  }
  function refresh(store) {
    const old = state; state = compute(store); ring(old, state); scanned = scan(store.spyLong); World.paint(state);
    for (const l of labels) {
      const r = state.d[l.id], s = l.id === 'research' ? null : SIG[r ? r.sig : state.state];
      l.b.style.setProperty('--c', s ? s.hex : '#55c1ff'); l.b.querySelector('i').textContent = s ? s.mark : '◆';
      l.b.querySelector('small').textContent = r ? r.value : l.id === 'regime' ? state.word : scanned ? `${scanned.passed} of ${scanned.rules.length} rules pass` : 'Waiting for prices';
      l.b.querySelector('em').textContent = r ? (r.sig == null ? 'Sends nothing' : 'Sends ' + signed(r.sig, 0)) : 'Open office';
    }
    measure();
    $('verdict').textContent = state.state == null ? 'Waiting for market data.' : `${state.word}. ${state.up} supportive, ${state.flat} neutral, ${state.down} risk.`;
    $('source').textContent = store.sample ? 'Sample data' : 'Live · Robinhood'; $('source').classList.toggle('live', !store.sample);
    if (room) { paintRoom(); card(); if (!own(room) && World.buildings[home(room)].beam) World.buildings[home(room)].beam.visible = false; } if (App.brain) App.brain.take(store, live.loading); if (panel && !['sound', 'themes', 'strategies'].includes(panel)) show(panel); if (App.after.paint) App.after.paint(); if (tour) caption();
  }

  /* ---- themes: to add one, give World and Office a skin with the same name ---- */
  const THEMES = { wizard: ['Wizard world', 'A castle, owl post, broom riders and a sleeping dragon'], spy: ['Spy headquarters', 'Free Agent Trader colours, with a radar tower, drones and black cars'], modern: ['Modern city', 'Glass towers, traffic and paper darts'] };
  const PLACES = { wizard: { regime: 'The Castle', equities: 'The Market Hall', fixed: 'The Vault', macro: 'The Astronomy Tower', currencies: 'The Coin Exchange', energy: 'The Dragon Forge', global: 'The Portal Gate', spreads: 'The Hall of Oaths', options: 'The Potion Shop', metals: 'The Goldsmith’s Room', research: 'The Library', alerts: 'The Owlery' }, spy: { regime: 'Headquarters', equities: 'The Field Office', fixed: 'The Vault', macro: 'The Satellite Station', currencies: 'The Casino', energy: 'The Reactor', global: 'The Airfield', spreads: 'The Embassy', options: 'The Gadget Lab', metals: 'The Bullion Room', research: 'The Listening Post', alerts: 'The Wire Room' } }, placeName = id => (PLACES[theme] || {})[id] || '';
  const SKIES = [['auto', 'Follow the market'], ['1', 'Risk-on'], ['0', 'Neutral'], ['-1', 'Risk-off']]; let sky = 'auto', theme = 'wizard', quality = 'auto';
  try { const q = localStorage.getItem('market-city-quality'); if (['auto', 'high', 'light'].includes(q)) quality = q; } catch (e) { }
  try { const t = localStorage.getItem('market-city-theme'); if (THEMES[t]) theme = t; } catch (e) { }
  function setTheme(name) {
    theme = name; document.body.dataset.world = name; try { localStorage.setItem('market-city-theme', name); } catch (e) { }
    World.setTheme(name); if (App.after.theme) App.after.theme(); Office.setTheme(name); labels.forEach(l => l.v.y = World.buildings[l.id].tops[name]); measure();
    if (room) { paintRoom(); enterRoom(room, 0); card(); }
  }

  /* ---- offices ---- */
  function freshness() { // how live the prices in this room are
    const l = $('roomlive'), b = $('roomconnect'), t = live.store ? Math.max(0, ...roomSyms(room).map(s => (live.store.quotes[s] || {}).t || 0)) : 0, on = !state.store.sample, old = t && Date.now() - t > 12e5;
    l.className = on ? old ? 'soft' : 'up' : waiting() ? 'soft' : 'flat'; b.hidden = on || waiting() || live.status === 'idle'; b.textContent = live.status === 'none' ? 'How to go live' : 'Connect live prices';
    l.textContent = on ? !t ? 'Live from Robinhood' : `${old ? 'Market closed. Last price' : 'Live from Robinhood, last price'} ${new Date(t).toLocaleString([], old ? { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' } : { hour: 'numeric', minute: '2-digit', second: '2-digit' })}` : waiting() ? 'Loading live prices. Allow Robinhood if Claude asks.' : 'Sample prices, not live.';
  }
  function card() {
    if (own(room)) return App.rooms.card(); freshness();
    if (waiting()) { $('roomname').textContent = NAMES[room]; $('roomplace').textContent = placeName(room); $('roomsig').textContent = $('roomval').textContent = ''; return; }
    if (room === 'metals') { const q = state.store.quotes.GLD, l = state.store.bars.GLD, p = q ? q.p : l && l[l.length - 1].c, v = q ? q.prev : l && l[l.length - 2].c; $('roomname').textContent = NAMES[room]; $('roomplace').textContent = placeName(room); $('roomsig').textContent = ''; $('roomval').textContent = p ? `GLD ${sig3(p)} (${signed((p / v - 1) * 100, 2)}%)` : 'Waiting for prices'; return; }
    const r = state.d[room], s = room === 'research' ? null : SIG[r ? r.sig : state.state];
    $('roomname').textContent = NAMES[room]; $('roomplace').textContent = placeName(room); $('roomsig').textContent = s ? (room === 'regime' ? 'City score ' + signed(state.score, 0) : 'City vote ' + s.mark + ' ' + s.word) : scanned ? scanned.passed + ' rules pass' : 'No data'; $('roomsig').className = s ? s.cls : 'info';
    $('roomval').textContent = r ? r.value : room === 'regime' ? state.word : scanned ? 'Top rule: ' + scanned.rules[0].name : 'Waiting for prices';
  }
  function open(id) { if (location.hash !== '#' + id) location.hash = id; else route(); }
  function route() {
    const id = location.hash.slice(1); if (ROOMS.includes(id) || own(id)) {
      if (room === id || tour) return; if (room && own(room) && own(id)) { room = id; Sound.play('door'); shut(); return App.rooms.turn(id); } if (App.after.leave) App.after.leave(); Sound.play('door'); leaveRoom();
      room = id; document.body.classList.add('inroom'); $('labels').classList.add('off'); $('room').hidden = own(id); document.body.classList.toggle('insheet', !own(id)); shut(); if (!own(id)) { card(); if (App.desk) App.desk.enter(id); else follow(id); } paintRoom(); enterRoom(id, 1600); card();
    } else if (room && !tour) { leaveRoom(); room = null; $('room').hidden = true; document.body.classList.remove('inroom', 'insheet'); $('labels').classList.remove('off'); World.home(1500); }
  }
  const leaveRoom = () => { if (!room) return; if (own(room)) App.rooms.leave(); else { if (App.desk) App.desk.leave(); document.body.classList.remove('insheet'); } follow(null); Office.leave(); World.paint(state); };
  const step = n => own(room) ? App.rooms.step(n) : open(ROOMS[(ROOMS.indexOf(room) + n + ROOMS.length) % ROOMS.length]), city = () => { location.hash = ''; };
  $('prev').onclick = () => step(-1); $('next').onclick = () => step(1); $('back').onclick = city; $('roomconnect').onclick = () => live.status === 'none' ? show('live') : connect();
  $('reset').onclick = () => { shut(); if (App.after.leave) App.after.leave(); if (room) city(); else World.home(1200); };
  addEventListener('hashchange', route);
  addEventListener('keydown', e => { if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) && e.key !== 'Escape') return; if (e.key === 'Escape') panel ? shut() : room && city(); else if (room && !panel && e.key === 'ArrowRight') step(1); else if (room && !panel && e.key === 'ArrowLeft') step(-1); });

  /* ---- hands-off tour: a loop of slow shots, for a second monitor ---- */
  let tour = null, STOPS; const stops = () => [['wide'], ...(World.theme === 'modern' ? [] : [['street']]), ...(App.after.stops ? App.after.stops() : []), ...ROOMS.flatMap(id => id === 'metals' ? [['in', id]] : [['out', id], ['in', id]])];
  function caption() {
    const [kind, id] = STOPS[tour.i]; if (kind === 'visit' || own(id)) { const c = App.after.caption(id); $('tourname').textContent = c[0]; $('tourname').className = c[1]; $('tourplace').textContent = c[2]; $('tourtext').textContent = c[3]; return; }
    if (kind === 'wide' || kind === 'street') { $('tourname').textContent = kind === 'street' ? 'Street level' : state.word; $('tourplace').textContent = ''; $('tourtext').textContent = state.alerts.length ? state.alerts.map(a => a.text).join('. ') + '.' : 'No alerts.'; $('tourname').className = SIG[state.state].cls; return; }
    if (id === 'metals') { const a = App.brain.state.E && App.brain.state.E.dept('metals'), g = a && a.regime; $('tourname').textContent = 'Metals'; $('tourname').className = g ? g.tone : 'none'; $('tourplace').textContent = placeName(id); $('tourtext').textContent = g ? g.word + '.' + (a.supporting[0] ? ' ' + a.supporting[0].text + '.' : '') : 'Waiting for prices.'; return; }
    const r = state.d[id], s = id === 'research' ? null : SIG[r ? r.sig : state.state]; $('tourname').textContent = NAMES[id] + (r ? ' ' + s.mark + ' ' + s.word : ''); $('tourname').className = s ? s.cls : 'info'; $('tourplace').textContent = placeName(id);
    $('tourtext').textContent = r ? r.value + '. ' + r.reason : id === 'regime' ? `${state.word}, score ${signed(state.score, 0)} from ${state.n} votes.` : scanned ? `${scanned.passed} of ${scanned.rules.length} rules pass.` : 'Waiting for prices.';
  }
  function shoot(step) {
    if (step || !STOPS) { const at = STOPS && STOPS[tour.i].join(); STOPS = stops(); if (at) { const i = STOPS.findIndex(s => s.join() === at); if (i >= 0) tour.i = i; } } tour.i = (tour.i + step + STOPS.length) % STOPS.length; tour.t = 0; tour.cut = false; const [kind, id] = STOPS[tour.i], cam = World.camera, wide = Math.max(1, 1.25 / Math.max(.5, cam.aspect));
    if (room) { leaveRoom(); room = null; } tour.close = kind !== 'wide'; $('labels').classList.toggle('off', tour.close); caption(); tour.len = kind === 'wide' ? 16 : kind === 'street' ? 14 : 10;
    const eye = V(), aim = V(), ang = (p, r, a, y) => { const b = Math.atan2(p.z, p.x) + a; return eye.set(Math.cos(b) * r, y, Math.sin(b) * r); };
    if (kind === 'wide') { const d = tour.lap++ % 2 ? -1 : 1; tour.move = u => { ang(V(0, 0, 1), 134 * wide, d * (u - .5) * 1.1, 52 * wide - u * 6); aim.set(0, 24, 0); }; }
    else if (kind === 'street') { tour.move = u => { const a = 1.18 + u * .34; eye.set(Math.cos(a) * 20.95, 2.1 + u * .4, Math.sin(a) * 20.95); aim.set(Math.cos(a + .6) * 19.4, 3.1, Math.sin(a + .6) * 19.4); }; } // a walk along the inner ring
    else if (kind === 'visit') { const v = Village.view(id.startsWith('s:') ? id.slice(2) : id); tour.move = u => { eye.copy(v.eye).multiplyScalar(1 + .12 * (wide - 1) - u * .04).setY(v.eye.y + 3 - u * 3).applyAxisAngle(V(0, 1, 0), .1 - u * .16); aim.copy(v.aim); }; }
    else if (kind === 'out') { const b = World.buildings[id], far = id === 'regime' ? 68 : b.pos.length() + 27; tour.move = u => { ang(id === 'regime' ? V(.4, 0, 1) : b.pos, far * (id === 'regime' ? wide : 1) + 16 * (wide - 1) - u * 5, -.34 + u * .3, b.h * .72 + 9 + 7 * (wide - 1) - u * 2); aim.copy(b.pos).multiplyScalar(.93).setY(b.h * (id === 'regime' ? .62 : .56)); }; }
    else { room = id; paintRoom(); enterRoom(id, 0); if (!own(id) && World.buildings[home(id)].beam) World.buildings[home(id)].beam.visible = false; const p = cam.position.clone(), q = World.controls.target.clone(), side = V().crossVectors(q.clone().sub(p), V(0, 1, 0)).normalize(); tour.move = u => { eye.copy(p).addScaledVector(side, (u - .5) * 1.8).lerp(q, u * .1); aim.copy(q); }; }
    tour.eye = eye; tour.aim = aim; drive(0); setTimeout(() => $('fade').classList.remove('on'), 60);
  }
  function drive(dt) { if (!tour) return; tour.t += dt; const u = REDUCED ? .5 : Math.min(1, tour.t / tour.len); tour.move(u); World.camera.position.copy(tour.eye); World.controls.target.copy(tour.aim); World.camera.lookAt(tour.aim); if (tour.t > tour.len - .6 && !tour.cut) { tour.cut = true; $('fade').classList.add('on'); } if (tour.t > tour.len) shoot(1); }
  async function startTour() {
    if (tour) return; STOPS = null; leaveRoom(); room = null; if (App.after.leave) App.after.leave(); shut(); if (location.hash) history.replaceState(null, '', location.pathname + location.search); $('room').hidden = true; document.body.classList.remove('inroom', 'insheet'); document.body.classList.add('tour'); $('tour').hidden = false; labels.forEach(l => l.b.classList.remove('hot'));
    tour = { i: 0, lap: 0 }; World.go(World.camera.position.clone(), World.controls.target.clone(), {}, 0); shoot(0); World.drive = drive; if (document.activeElement) document.activeElement.blur();
    try { const w = await navigator.wakeLock.request('screen'); if (tour) tour.lock = w; else w.release(); } catch (e) { } // keeps the screen awake where the browser allows it
  }
  function stopTour() { if (!tour) return; if (tour.lock) tour.lock.release(); if (room) { leaveRoom(); room = null; } tour = null; World.drive = null; document.body.classList.remove('tour'); $('tour').hidden = true; $('fade').classList.remove('on'); $('labels').classList.remove('off'); World.home(1200); }
  addEventListener('pointerdown', e => { if (tour) { e.preventDefault(); e.stopPropagation(); stopTour(); swallow = true; } }, true); let swallow = false;
  addEventListener('click', e => { if (swallow) { swallow = false; e.preventDefault(); e.stopPropagation(); } }, true); addEventListener('keydown', e => { if (tour) { e.preventDefault(); e.stopPropagation(); stopTour(); } }, true);
  $('starttour').onclick = startTour;

  /* ---- panels ---- */
  function chart(host, sets, fmt, svg = host.querySelector('svg')) {
    if (!svg) return; const w = svg.clientWidth, h = 210, all = sets.flatMap(s => s.v), lo = Math.min(...all), hi = Math.max(...all);
    const X = (i, n) => 4 + i / Math.max(1, n - 1) * (w - 78), Y = v => 190 - (v - lo) / (hi - lo || 1) * 170;
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`); let last = -99;
    const ends = sets.map(s => ({ s, y: Y(s.v[s.v.length - 1]) })).sort((a, b) => a.y - b.y); ends.forEach(e => { e.y = Math.max(e.y, last + 17); last = e.y; });
    svg.innerHTML = [lo, hi].map(v => `<line x1="4" x2="${w - 74}" y1="${Y(v)}" y2="${Y(v)}" stroke="#3a4765"/>`).join('') + sets.map(s => `<polyline fill="none" stroke="${s.col}" stroke-width="2.2" stroke-linejoin="round" points="${s.v.map((v, i) => X(i, s.v.length).toFixed(1) + ',' + Y(v).toFixed(1)).join(' ')}"/>`).join('') + ends.map(({ s, y }) => `<text x="${w - 68}" y="${y + 5}" style="fill:${s.col}">${fmt(s.v[s.v.length - 1])}</text>`).join('');
  }
  /* Copy buttons: data-copy names the field to copy */
  const copies = host => host.querySelectorAll('[data-copy]').forEach(b => b.onclick = async () => { const f = $(b.dataset.copy); f.focus(); f.select(); let ok = false; try { await navigator.clipboard.writeText(f.value); ok = true; } catch (e) { try { ok = document.execCommand('copy'); } catch (e) { } } b.textContent = ok ? 'Copied' : 'Press Ctrl+C'; setTimeout(() => b.textContent = 'Copy', 2500); });
  const stats = l => `<dl class="stats">${l.map(([a, b, c]) => `<div><dt>${a}</dt><dd class="${c || ''}">${b}</dd></div>`).join('')}</dl>`;
  const importer = () => `<div class="drop" id="drop"><p>${trades.from === 'sample' ? 'These are sample trades. Load your own to replace them.' : `${trades.list.length} trades loaded from ${esc(trades.from)}.`}</p>
    <p class="soft">NinjaTrader 8: right-click the Trades grid in Trade Performance, then export to CSV. TradingView: export the List of trades from the Strategy Tester. The file stays in this browser.</p>
    <div class="row"><button type="button" class="main" id="load">Load a CSV</button>${trades.from === 'sample' ? '' : '<button type="button" id="clear">Remove my trades</button>'}</div>${tradeError ? `<p class="down" role="alert">${esc(tradeError)}</p>` : ''}</div>`;
  const views = App.views = {
    themes: ['Themes', () => `<div class="themes" role="group" aria-label="Theme">${Object.entries(THEMES).map(([k, [a, b]]) => `<button type="button" data-theme-id="${k}" aria-pressed="${k === theme}"><b>${a}</b><span>${b}</span></button>`).join('')}</div>
      <h3>Picture</h3><p>${quality === 'auto' ? (World.light ? 'Automatic, now on light because this device was struggling.' : 'Automatic. It drops to light if the picture stutters.') : quality === 'high' ? 'Always full detail with glow.' : 'Lower resolution and no glow, for slower devices.'}</p>
      <div class="row" role="group" aria-label="Picture">${[['auto', 'Automatic'], ['high', 'Full'], ['light', 'Light']].map(([k, n]) => `<button type="button" data-q="${k}" aria-pressed="${k === quality}">${n}</button>`).join('')}</div>
      <h3>Sky</h3><p>The weather follows the regime. Pick another to see how it looks. This changes the view only, never the votes.</p>
      <div class="row" role="group" aria-label="Sky">${SKIES.map(([k, n]) => `<button type="button" data-sky="${k}" aria-pressed="${k === sky}">${n}</button>`).join('')}</div>
      <p class="soft">${theme === 'wizard' ? 'Risk-on brings the northern lights, neutral brings snow, and risk-off wakes the dragon.' : theme === 'spy' ? 'Risk-on clears the night sky, neutral brings cloud, and risk-off brings a rainstorm.' : 'Snow gets heavier as the market turns risk-off.'}</p>`],
    sound: ['Sound', () => { const s = Sound.set; return `<div class="row"><button type="button" class="${s.on ? '' : 'main'}" id="sndon" aria-pressed="${s.on}">${s.on ? 'Turn sound off' : 'Turn sound on'}</button></div>
      <label class="slide" for="sndvol">Volume <input id="sndvol" type="range" min="0" max="1" step="0.05" value="${s.vol}"></label>
      <label class="check" for="sndmusic"><input id="sndmusic" type="checkbox" ${s.music ? 'checked' : ''}> Soft music notes</label>
      <h3>Hear each one</h3><div class="row">${[['warn', 'Risk alert'], ['good', 'Good alert'], ['watch', 'Watch alert'], ['up', 'Vote up'], ['down', 'Vote down'], ['owl', 'Owl'], ['dragon', 'Dragon'], ['thunder', 'Thunder']].map(([k, n]) => `<button type="button" data-snd="${k}">${n}</button>`).join('')}</div>
      <p class="soft">Alerts ring when a new banner appears, and votes chime when a district changes its mind. Votes use finished daily bars, so on live prices expect these about once a day, not all session.</p>`; }, b => {
      $('sndon').onclick = () => { Sound.change('on', !Sound.set.on); show('sound'); $('sndon').focus(); }; $('sndvol').oninput = e => Sound.change('vol', +e.target.value); $('sndmusic').onchange = e => Sound.change('music', e.target.checked);
      b.querySelectorAll('[data-snd]').forEach(x => x.onclick = () => { if (!Sound.set.on) { Sound.change('on', true); show('sound'); } setTimeout(() => Sound.play(x.dataset.snd), 80); }); }],
    backtests: ['Backtests', () => !scanned ? '<p>SPY history has not loaded yet, so there is nothing to test.</p>' : (() => {
      const s = scanned, r = s.rules[0];
      return `<p>${s.passed} of ${s.rules.length} rules made at least 1.2 times what they lost in both halves of the test${state.store.sample ? ', on sample prices' : ''}.</p>
      <h3>${esc(r.name)}</h3><p class="soft"><span class="info">Top rule</span> against buying and holding SPY, growth of 1</p><svg role="img" aria-label="Growth of the top rule and of buy and hold"></svg>
      ${stats([['Rule net', pct(r.net)], ['Hold net', pct(s.holdNet)], ['Trades', r.n], ['Rule worst drop', (r.dd * 100).toFixed(1) + '%'], ['Hold worst drop', (s.holdDD * 100).toFixed(1) + '%']])}
      <h3>Best 12 rules</h3><div class="scroll"><table><thead><tr><th>Rule</th><th>Trades</th><th>Factor, 1st half</th><th>Factor, 2nd half</th><th>Net</th></tr></thead><tbody>${s.rules.slice(0, 12).map(x => `<tr><td>${esc(x.name)}</td><td>${x.n}</td><td>${pfs(x.a)}</td><td>${pfs(x.b)}</td><td>${pct(x.net)}</td></tr>`).join('')}</tbody></table></div>
      <p class="soft">Long only, daily SPY. Signals on the close, fills at the next open, 0.02% cost per side. Testing this many rules guarantees some pass by luck, so treat a pass as a lead to test further.</p>`;
    })(), b => scanned && chart(b, [{ v: scanned.hold.map(x => x.c), col: '#b9c4da' }, { v: scanned.rules[0].eq.map(x => x.c), col: '#55c1ff' }], v => v.toFixed(2))],
    trades: ['Trades', () => `${importer()}<div class="scroll"><table><thead><tr><th>Exit</th><th>${trades.from === 'TradingView' ? 'Signal' : 'Market'}</th><th>Side</th><th>Profit</th></tr></thead><tbody>${trades.list.slice(-200).reverse().map(t => `<tr><td>${esc(t.when)}</td><td>${esc(t.what)}</td><td>${t.side}</td><td class="${t.pnl < 0 ? 'down' : 'up'}">${usd(t.pnl)}</td></tr>`).join('')}</tbody></table></div>`],
    performance: ['Performance', () => { const s = tradeStats(trades.list); return `<p>${trades.from === 'sample' ? 'Sample trades' : 'Your ' + esc(trades.from) + ' trades'}: running profit over ${s.n} closed trades</p><svg role="img" aria-label="Running profit"></svg>
      ${stats([['Net profit', usd(s.net), s.net < 0 ? 'down' : 'up'], ['Win rate', (s.win * 100).toFixed(0) + '%'], ['Profit factor', isFinite(s.pf) ? s.pf.toFixed(2) : '∞'], ['Average win', usd(s.avgW)], ['Average loss', usd(s.avgL)], ['Per trade', usd(s.exp)], ['Worst drop', usd(s.dd)]])}${importer()}`; },
      b => { const s = tradeStats(trades.list); chart(b, [{ v: s.eq.map(x => x.c), col: s.net < 0 ? '#ff5476' : '#35d98a' }], usd); }],
    live: ['Live data', () => `<p>${esc(liveText())}</p><div class="row"><button type="button" class="main" id="connect">${live.api ? 'Refresh now' : 'Try to connect'}</button></div>
      <div class="scroll"><table><thead><tr><th>District</th><th>Votes on</th><th>Last bar</th><th>Vote</th></tr></thead><tbody>${DISTRICTS.map(d => { const r = state.d[d.id], b = r.series && r.series[r.series.length - 1]; return `<tr><td>${d.name}</td><td>${esc(d.keyName)}</td><td>${b ? esc(b.t) : 'None'}</td><td class="${SIG[r.sig].cls}">${SIG[r.sig].mark} ${r.sig == null ? 'None' : signed(r.sig, 0)}</td></tr>`; }).join('')}</tbody></table></div>
      ${Object.keys(live.errors).length ? `<p class="down">Not loaded: ${esc(Object.entries(live.errors).map(([k, v]) => k + ' (' + v + ')').join(', '))}</p>` : ''}
      <p class="soft">A district votes +1 when its series closes above both its 20 and 50 day averages, −1 when below both, and 0 in between. The dollar and volatility votes are reversed. Votes use finished daily bars; the prices on labels update about once a minute.</p>
      <p class="soft">Funds stand in for the markets themselves: UUP for the dollar, USO for crude, HYG against IEF for credit spreads. This page can read prices only. It cannot place orders or see your account.</p>`]
  };
  function show(name) {
    const fresh = panel !== name, body = $('panelbody'); panel = name; const [title, html, after] = views[name];
    $('paneltitle').textContent = title; const y = body.scrollTop; body.innerHTML = html(); $('panel').hidden = false; if (after) after(body); body.scrollTop = fresh ? 0 : y;
    document.querySelectorAll('[data-panel]').forEach(b => b.setAttribute('aria-pressed', b.dataset.panel === name)); if (fresh) $('paneltitle').focus();
    const d = $('drop'); if (d) { $('load').onclick = () => $('csv').click(); const c = $('clear'); if (c) c.onclick = () => { trades = sampleTrades(); tradeError = ''; try { localStorage.removeItem(KEY); } catch (e) { } show(panel); };
      d.ondragover = e => { e.preventDefault(); d.classList.add('over'); }; d.ondragleave = () => d.classList.remove('over'); d.ondrop = e => { e.preventDefault(); d.classList.remove('over'); take(e.dataTransfer.files[0]); }; }
    const k = $('connect'); if (k) k.onclick = connect;
    const keep = (sel, f) => body.querySelectorAll(sel).forEach((b, i) => b.onclick = () => { f(b); show(panel); body.querySelectorAll(sel)[i].focus(); });
    keep('[data-q]', b => { quality = b.dataset.q; try { localStorage.setItem('market-city-quality', quality); } catch (e) { } World.quality(quality); });
    keep('[data-theme-id]', b => { const was = theme; setTheme(b.dataset.themeId); if (!room && was !== theme) World.home(900); }); keep('[data-sky]', b => { sky = b.dataset.sky; World.weather(sky === 'auto' ? null : +sky); });
  }
  function shut() { panel = null; $('panel').hidden = true; document.querySelectorAll('[data-panel]').forEach(b => b.setAttribute('aria-pressed', 'false')); }
  document.querySelectorAll('[data-panel]').forEach(b => b.onclick = () => panel === b.dataset.panel ? shut() : show(b.dataset.panel));
  $('close').onclick = shut; $('source').onclick = () => show('live'); $('csv').onchange = e => { take(e.target.files[0]); e.target.value = ''; };
  addEventListener('resize', () => { if (panel && views[panel][2]) views[panel][2]($('panelbody')); });
  async function take(file) {
    if (!file) return; try { trades = readTrades(await file.text()); tradeError = ''; try { localStorage.setItem(KEY, JSON.stringify(trades)); } catch (e) { } } catch (e) { tradeError = e.message; } show(panel || 'trades');
  }

  /* ---- live prices through the viewer's Robinhood connector (read only) ---- */
  const live = { api: null, status: 'idle', store: null, errors: {}, stops: [], at: null, loading: null, day: '' };
  const sample = () => Feed.sample(sampleStore()), SERVER = 'Robinhood', num = x => { const n = parseFloat(x); return isFinite(n) ? n : null; };
  const liveText = () => ({ idle: 'Sample prices are showing. Real ones come from your Robinhood connector when this page is open on claude.ai.', asking: 'Asking Robinhood for prices. Allow the request if Claude shows one.', none: 'Sample prices are showing because no connector is available here. Open the page on claude.ai, signed in, with Robinhood connected.',
    failed: 'Robinhood did not return prices, so sample prices are still showing.', on: `Prices from Robinhood${live.at ? ', received ' + new Date(live.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : ''}.` })[live.status];
  const ago = n => { const d = new Date(); d.setDate(d.getDate() - n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const DENIED = ['needs_reauth', 'server_not_connected', 'selection_required', 'approval_denied', 'not_authorized', 'permission_denied'];
  let timer; const later = () => { clearTimeout(timer); timer = setTimeout(() => { if (live.store && Object.keys(live.store.bars).length) refresh(live.store); else { if (panel === 'live') show('live'); if (room) { paintRoom(); card(); } } }, 250); };
  function body(ev) { let d = ev.result.payload; if (typeof d === 'string') d = JSON.parse(d); return d && d.data || d || {}; }
  function fault(label, code) { live.errors[label] = code || 'error'; if (live.status !== 'on') live.status = 'failed'; if (DENIED.includes(code) && live.status === 'on') { live.status = 'failed'; live.store = null; live.loading = null; refresh(sample()); } later(); }
  function watch(label, tool, input, use, every, stops = live.stops) {
    const stop = live.api.watchTool(SERVER, tool, input, ev => {
      if (ev.type === 'error') return fault(label, ev.error.code);
      try { use(body(ev)); delete live.errors[label]; if (Object.keys(live.store.bars).length) live.status = 'on'; live.at = ev.result.cache && ev.result.cache.storedAt || Date.now(); } catch (e) { live.errors[label] = 'unreadable reply'; } later();
    }, every ? { refetchInterval: every } : undefined); stops.push(stop);
  }
  const toBars = r => (r.bars || []).filter(b => !b.interpolated).map(b => ({ t: String(b.begins_at).slice(0, 10), o: num(b.open_price), h: num(b.high_price), l: num(b.low_price), c: num(b.close_price), v: num(b.volume) || 0 })).filter(b => b.o && b.h && b.l && b.c);
  /* the shared quotes, as often as the Data and AI tab says. Changing it restarts only these three */
  let pricing = [], paced = 0; const when = q => Date.parse(q.venue_timestamp) || 0;
  function pace(fresh) {
    const every = (App.brain ? App.brain.state.set.every : 60) * 1000; if (!live.api || !live.store || every === paced && !fresh) return; const changed = !fresh && paced; paced = every; pricing.forEach(s => typeof s === 'function' && s()); pricing = [];
    watch('Latest prices', 'get_equity_quotes', { symbols: live.all }, d => { quotes(d); live.done('prices'); }, every, pricing);
    watch('Index levels', 'get_index_quotes', { symbols: ['VIX', 'SPX', 'NDX', 'DJX'] }, d => { for (const q of d.quotes || []) { const p = num(q.value), k = q.symbol || 'VIX', t = when(q), b = (live.store.indexBars || {})[k] || []; if (!p) continue; if (k === 'VIX') live.store.vix = p; const prev = b.filter(x => !t || x.t < nyDay(t)).pop(); live.store.index = { ...live.store.index, [k]: { p, t, prev: prev ? prev.c : null } }; } }, every, pricing);
    watch('Coins', 'get_crypto_quotes', { symbols: ['BTC-USD', 'ETH-USD'] }, d => { for (const r of d.results || []) { const p = num(r.mark_price), k = String(r.symbol).replace('-', '').replace(/USD$/, '-USD'); if (p) live.store.crypto = { ...live.store.crypto, [k]: { p, prev: num(r.open_price), t: Date.parse(r.updated_at) || 0 } }; } }, every, pricing);
    if (changed) { const [a, b] = wanted; follow(null); follow(a, b); }
  }
  async function connect() {
    live.status = live.status === 'on' ? 'on' : 'asking'; if (panel === 'live') show('live'); if (room) { paintRoom(); card(); }
    const api = window.claude && claude.use ? await claude.use('mcp').catch(() => null) : null;
    if (!api) { live.status = 'none'; if (panel === 'live') show('live'); if (room) { paintRoom(); card(); } return; }
    live.stops.forEach(s => typeof s === 'function' && s()); live.stops = []; live.api = api; live.errors = {}; live.store = live.store || { sample: false, bars: {}, quotes: {}, vix: null, spyLong: null, day: {} };
    /* two years of daily prices, once, in batches. A batch that fails is split, then asked for with a shorter history */
    const all = [...ALL_SYMS, ...Instruments.SERIES.filter(x => !ALL_SYMS.includes(x))], todo = new Set(), done = key => { if (!todo.delete(key)) return; live.loading = todo.size ? [total - todo.size, total] : null; }; let total = 0;
    const history = (syms, days, key) => { let stop; const label = syms.join(' '), quit = () => setTimeout(() => typeof stop === 'function' && stop()); stop = api.watchTool(SERVER, 'get_equity_historicals', { symbols: syms, start_time: ago(days), interval: 'day' }, ev => {
      const fail = code => { if (DENIED.includes(code)) { fault(label, code); done(key); return; } if (syms.length > 3) { const h = syms.length >> 1; history(syms.slice(0, h), days, key + 'a'); history(syms.slice(h), days, key + 'b'); todo.add(key + 'a'); todo.add(key + 'b'); total += 2; quit(); } else if (days > 270) { for (const x of syms) { history([x], 270, key + x); todo.add(key + x); total++; } quit(); } else live.errors[label] = code; done(key); later(); };
      if (ev.type === 'error') { if (!live.store || syms.every(x => live.store.bars[x])) return done(key); return fail(ev.error.code || 'error'); }
      try { for (const r of body(ev).results || []) { const b = toBars(r); if (b.length > 2) live.store.bars[r.symbol] = b; } if (Object.keys(live.store.bars).length) live.status = 'on'; live.at = ev.result.cache && ev.result.cache.storedAt || Date.now(); } catch (e) { return fail('unreadable reply'); } done(key); later(); }); live.stops.push(stop); };
    live.day = nyDay(Date.now()); for (let i = 0; i < all.length; i += 6) { todo.add('h' + i); total++; } for (const k of ['vix', 'prices']) { todo.add(k); total++; } live.loading = [0, total]; for (let i = 0; i < all.length; i += 6) history(all.slice(i, i + 6), 760, 'h' + i); setTimeout(() => { if (live.api === api && live.loading) { todo.clear(); live.loading = null; later(); } }, 60000);
    watch('SPY history', 'get_equity_historicals', { symbols: ['SPY'], start_time: ago(1250), interval: 'day' }, d => { const r = (d.results || [])[0]; live.store.spyLong = r ? toBars(r) : null; });
    const levels = r => (r.bars || []).filter(b => !b.interpolated).map(b => ({ t: String(b.begins_at).slice(0, 10), o: num(b.open_value), h: num(b.high_value), l: num(b.low_value), c: num(b.close_value) })).filter(b => b.c);
    const IDS = { VIX: '3b912aa2-88f9-4682-8ae3-e39520bdf4db', SPX: '432fbbb8-b82c-454a-852d-eb85382c7066', NDX: '50c298f7-27a8-44a1-b049-ec153cf2892f', DJX: '54cf2743-0ecf-435e-8bb8-584f0b9e3b56' };
    const closes = d => { for (const r of d.results || []) { const b = levels(r), k = r.symbol; if (!b.length) continue; live.store.indexBars = { ...live.store.indexBars, [k]: b }; if (k === 'VIX') live.store.vixBars = b; const q = (live.store.index || {})[k]; if (q) { const prev = b.filter(x => !q.t || x.t < nyDay(q.t)).pop(); q.prev = prev ? prev.c : null; } } };
    watch('VIX history', 'get_index_historicals', { instrument_ids: [IDS.VIX], start_time: ago(760), interval: 'day' }, d => { closes(d); done('vix'); }); watch('Index closes', 'get_index_historicals', { instrument_ids: [IDS.SPX, IDS.NDX, IDS.DJX], start_time: ago(12), interval: 'day' }, closes);
    live.all = all; live.done = done; pace(true);
    watch('Earnings dates', 'get_earnings_calendar', { days: 31, symbols: Instruments.LIST.filter(x => x.cls === 'stock').map(x => x.id) }, d => { live.store.earnings = (d.results || []).filter(e => e.report && e.report.date && !(e.eps && e.eps.actual != null)).map(e => ({ symbol: e.symbol, day: e.report.date, pm: e.report.timing === 'pm', sure: !!e.report.verified })); });
    follow(null); if (room && !own(room)) { if (App.desk) App.desk.follow(); else follow(room); }
  }
  /* a page left open overnight asks for the finished day's bars once */
  setInterval(() => { if (live.status === 'on' && live.day && live.day !== nyDay(Date.now()) && nyClock(Date.now()) > .5) connect(); }, 300000);
  function lastPrice(q) { const a = num(q.last_trade_price), b = num(q.last_non_reg_trade_price), late = b && String(q.venue_last_non_reg_trade_time) > String(q.venue_last_trade_time); return { p: late ? b : a, t: Date.parse(late ? q.venue_last_non_reg_trade_time : q.venue_last_trade_time) || 0, prev: num(q.adjusted_previous_close) }; }
  function quotes(d) { for (const r of d.results || []) { const q = lastPrice(r.quote || {}); if (q.p && q.prev) live.store.quotes[r.symbol] = q; } }
  /* while someone is in a room, its own prices come twice as often, with today's five minute bars */
  let following = [], followed = '', wanted = []; function follow(id, own) { wanted = [id, own];
    const syms = id && (own || roomSyms(id)), key = id && live.api && live.store && id !== 'research' ? syms.join() : ''; if (key === followed) return; followed = key;
    following.forEach(s => typeof s === 'function' && s()); following = []; if (!key) return; const store = live.store;
    watch('Room prices', 'get_equity_quotes', { symbols: syms }, quotes, Math.max(30000, paced / 2), following);
    watch('Today, ' + syms[0], 'get_equity_historicals', { symbols: [syms[0]], start_time: ago(5), interval: '5minute' }, x => { const b = ((x.results || [])[0] || {}).bars || [], all = b.filter(y => !y.interpolated).map(y => ({ t: Date.parse(y.begins_at), o: num(y.open_price), h: num(y.high_price), l: num(y.low_price), c: num(y.close_price) })).filter(y => y.t && y.o && y.h && y.l && y.c); if (!all.length) return;
      const day = nyDay(all[all.length - 1].t); store.day[syms[0]] = { name: day === nyDay(Date.now()) ? 'today' : new Date(day + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }), bars: all.filter(y => nyDay(y.t) === day) }; }, 60000, following);
  }

  Object.defineProperties(App, Object.getOwnPropertyDescriptors({ route, follow, side, pace, copies, body, lastPrice, measure, placeName, get live() { return live; }, $, esc, usd, pfs, chart, stats, show, shut, open, city, NAMES, get state() { return state; }, get room() { return room; }, get panel() { return panel; }, get theme() { return theme; }, get touring() { return !!tour; } }));
  World.quality(quality); setTheme(theme); refresh(sample()); World.home(0);
  if (ROOMS.includes(location.hash.slice(1))) route(); else if (!REDUCED) { World.camera.position.set(70, 95, 190); World.home(2600); }
  World.start(); connect();
  if (document.fonts) Promise.all(['600 38px "Barlow Semi Condensed"', '400 38px "Quattrocento Sans"', '600 38px Cinzel'].map(f => document.fonts.load(f))).then(() => { measure(); World.setAlerts(state.alerts); if (room) paintRoom(); }).catch(() => { });
}
