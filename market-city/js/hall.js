/* Strategies: the link to the inbox, the Strategies panel, and the Great Hall dashboard. */
{
  const { $, esc, usd, pfs, chart, stats, extra, after, views } = App, SERVER = 'Market City', KEY = 'market-city-key';
  const link = { mode: 'looking', api: null, key: null, origin: '', error: '', at: null }; try { link.key = localStorage.getItem(KEY); } catch (e) { }
  let defs = [], events = [], books = new Map(), numbers = new Map(), alerts = [], sample = true, chosen = null, freshKey = null, ninja = null, sure = null, formError = '', timer;
  const remember = k => { link.key = k; try { k ? localStorage.setItem(KEY, k) : localStorage.removeItem(KEY); } catch (e) { } };
  const side = p => p > 0 ? ['▲ Long ' + p, 'up'] : p < 0 ? ['▼ Short ' + -p, 'down'] : ['Flat', 'none'], money = n => `<span class="${n < 0 ? 'down' : n > 0 ? 'up' : 'none'}">${usd(n)}</span>`;
  const px = n => n == null ? '' : (+n).toLocaleString('en-US', { maximumFractionDigits: 6 });
  function ago(t) { if (!t) return 'Never'; const m = (Date.now() - t) / 6e4; return m < 1 ? 'Just now' : m < 60 ? Math.floor(m) + ' min ago' : m < 1440 ? Math.floor(m / 60) + ' h ago' : m < 2880 ? 'Yesterday' : Math.floor(m / 1440) + ' days ago'; }

  /* ---- data ---- */
  function take(r, first) { // r: { strategies, events } from the inbox or the samples
    const did = []; for (const d of r.strategies) { const was = books.get(d.id); if (!was) { books.set(d.id, replay(d)); } else if (was.pv !== d.pv || was.market !== d.market && d.market) books.set(d.id, replay(d)); else Object.assign(was, d, { market: d.market || was.market }); }
    for (const id of [...books.keys()]) if (!r.strategies.some(d => d.id === id)) books.delete(id); defs = r.strategies;
    for (const [id, e] of r.events) { events.push([id, e]); const b = books.get(e.s), what = b && applySignal(b, id, e); if (what && !first) did.push([e.s, what]); } if (events.length > 25000) events = events.slice(-22000);
    numbers = new Map(defs.map(d => [d.id, strategyNumbers(books.get(d.id))])); village();
    const order = ['loss', 'win', 'entry', 'exit', 'note', 'test'], loud = did.map(x => x[1]).sort((a, b) => order.indexOf(a) - order.indexOf(b))[0]; if (loud) Sound.play({ loss: 'down', win: 'good', entry: 'up', exit: 'up' }[loud] || 'watch'); did.forEach(([s]) => Village.pulse(s));
    if (r.events.length || first || !did.length) draw(); return did;
  }
  function replay(d) { const b = strategyBook(d); for (const [id, e] of events) if (e.s === d.id) applySignal(b, id, e); return b; }
  const wipe = () => { defs = []; events = []; books = new Map(); };
  function samples() { wipe(); sample = true; const v = sampleVillage(); alerts = v.alerts; take(v, true); }

  /* ---- sources: claude.ai connectors, or the inbox's own site ---- */
  const src = SOURCES.map(x => ({ ...x, state: 'off', error: '', cursor: '', defs: [], alerts: null, at: null })), inbox = src.find(x => x.inbox);
  async function call(s, op, args = {}) {
    if (link.api) {
      try { const r = await link.api.callTool(s.server, op === 'read' ? 'read_city' : 'change_village', op === 'read' ? args : { op, ...args }); let d = r.payload; if (typeof d === 'string') d = JSON.parse(d); return d; }
      catch (e) { const x = new Error(e instanceof SyntaxError ? 'sent a reply this page cannot read.' : word(e.message, 200) || 'did not answer.'); x.code = e.code; throw x; }
    }
    const r = await fetch('/api/city', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(link.key ? { Authorization: 'Bearer ' + link.key } : {}) }, body: JSON.stringify({ op, ...args }) }), d = await r.json().catch(() => null);
    if (!r.ok || !d) { const x = new Error(d && d.error || 'The inbox did not answer.'); x.status = r.status; throw x; } return d;
  }
  const ask = (op, args = {}) => call(inbox, op, args.id ? { ...args, id: args.id.replace(/^in\./, '') } : args);
  const MISSING = ['server_not_connected', 'needs_reauth', 'selection_required', 'approval_denied', 'not_authorized', 'permission_denied', 'tool_not_found'];
  /* Between full reads only newer trades are asked for. A full read starts over, so trades edited, added late or cleared
     on the site change here too. Nothing is replaced until every page has arrived. */
  const FULL = 3e5;
  async function readOne(s) {
    const full = !!s.cursor && !s.inbox && !document.hidden && Date.now() - s.fullAt > FULL, start = full || !s.cursor, had = s.all || (s.all = []), seen = new Set(start ? [] : had.map(e => e[0])), got = []; let r, since = start ? '' : s.cursor, pages = 0;
    try {
      do { r = readSource(s, await call(s, 'read', since ? { since } : {})); for (const e of r.events) if (!seen.has(e[0])) { seen.add(e[0]); got.push(e); } if (r.events.length) since = r.events[r.events.length - 1][0]; } while (r.more && r.events.length && ++pages < 40);
    } catch (e) { s.fullAt = 0; throw e; }
    s.cursor = since; s.defs = r.strategies; if (r.alerts) s.alerts = r.alerts; if (r.origin) link.origin = r.origin; s.state = 'on'; s.error = ''; s.at = Date.now(); if (start) s.fullAt = s.at;
    if (!full) { had.push(...got); return { events: got }; }
    s.all = got; const same = had.length <= got.length && had.every((e, i) => JSON.stringify(e) === JSON.stringify(got[i])); return same ? { events: got.slice(had.length) } : { events: got, reset: true };
  }
  let busy = null; const pull = retry => busy ? retry ? busy.then(() => pull(true)) : busy : (busy = pullNow(retry).finally(() => busy = null));
  async function pullNow(retry) {
    clearTimeout(timer); if (retry) src.forEach(s => s.fullAt = 0); const was = link.mode + src.map(s => s.state + s.error), use = (link.api ? src : [inbox]).filter(s => retry === true || s.state !== 'off' || !s.tried), old = new Set(src.flatMap(s => s.alerts || []).map(a => a.id)), knew = src.some(s => s.alerts);
    const got = await Promise.all(use.map(async s => {
      const first = s.state === 'off' || !s.at; s.tried = true; try { const g = await readOne(s); return { first: first || !!g.reset, reset: g.reset && s.id + '.', events: g.events }; } catch (e) {
        if (!link.api) { if (link.mode === 'on') s.error = e.message; else if (e.message === 'unclaimed') link.mode = 'new'; else if (e.status === 401) link.mode = 'key'; else { link.mode = 'none'; if (e.status) s.error = e.message; } }
        else if (MISSING.includes(e.code)) { s.state = 'off'; s.error = e.code === 'server_not_connected' ? '' : 'needs you to sign in or allow it.'; Object.assign(s, { defs: [], alerts: null, cursor: '', at: null, all: null }); events = events.filter(x => !x[1].s.startsWith(s.id + '.')); }
        else s.error = e.message; return { first: true, events: [] };
      } }));
    const live = src.filter(s => s.state === 'on'); link.error = src.filter(s => s.error && s.state === 'on').map(s => (link.api ? s.server + ': ' : '') + s.error.replace(/\.?$/, '.')).join(' ');
    if (live.length) {
      const opening = sample; if (sample) { wipe(); sample = false; } link.mode = 'on'; link.at = Math.max(...live.map(s => s.at)); alerts = src.flatMap(s => s.alerts || []).sort((a, b) => b.at - a.at);
      const strategies = live.flatMap(s => s.defs), redone = got.filter(g => g.reset).map(g => g.reset), of = id => redone.some(x => id.startsWith(x)); if (redone.length) { events = events.filter(e => !of(e[1].s)); for (const id of [...books.keys()]) if (of(id)) books.delete(id); }
      take({ strategies, events: got.filter(g => g.first).flatMap(g => g.events) }, true); if (!opening) take({ strategies, events: got.filter(g => !g.first).flatMap(g => g.events) }, false); else take({ strategies, events: got.filter(g => !g.first).flatMap(g => g.events) }, true);
      if (knew && alerts.some(a => !old.has(a.id) && a.status !== 'closed')) Sound.play('watch');
    } else if (link.api) { link.mode = 'none'; if (!sample) samples(); }
    if (was !== link.mode + src.map(s => s.state + s.error) || link.error || got.some(g => g.reset)) { draw(); if (App.panel === 'strategies' && !$('panelbody').contains(document.activeElement)) App.show('strategies'); }
    if (live.length) timer = setTimeout(pull, document.hidden ? 60000 : 20000);
  }
  async function connect() {
    if (window.claude && claude.use) { link.api = await claude.use('mcp').catch(() => null); if (!link.api) { link.mode = 'none'; return draw(); } } else if (!location.protocol.startsWith('http')) { link.mode = 'none'; return draw(); }
    await pull(true);
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden || link.mode !== 'on') return; src.forEach(s => { if (Date.now() - s.fullAt > 6e4) s.fullAt = 0; }); pull(); });

  /* ---- village labels ---- */
  const tag = (id, near) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'house'; b.innerHTML = '<b><i></i><span></span></b><small></small>'; b.onclick = () => visit(id); $('labels').append(b); const l = { id, b, v: V(0, 0, 0), w: 0, h: 0, near }; extra.push(l); return l; };
  const hallTag = tag('hall');
  const shape = d => ({ id: d.id, name: d.name, pos: books.get(d.id).pos, level: numbers.get(d.id).level });
  function village() {
    Village.sync(defs.map(shape)); for (let i = extra.length - 1; i > 0; i--) if (!Village.houses.has(extra[i].id.slice(2))) { extra[i].b.remove(); extra.splice(i, 1); }
    for (const d of defs) { const k = Village.houses.get(d.id); if (!k) continue; const l = extra.find(x => x.id === 's:' + d.id) || tag('s:' + d.id, 92), p = books.get(d.id).pos; l.v.set(k.lot.x, k.h + 5.4, k.lot.z); l.b.style.setProperty('--c', p > 0 ? SIG[1].hex : p < 0 ? SIG[-1].hex : '#cbb9ea'); l.b.querySelector('i').textContent = p > 0 ? '▲' : p < 0 ? '▼' : '●'; l.b.querySelector('span').textContent = d.name; l.b.querySelector('small').textContent = 'Today ' + usd(numbers.get(d.id).today); }
    const t = totals(); hallTag.v.copy(Village.HALL).setY(Village.hallTop); hallTag.b.style.setProperty('--c', '#ffd36b'); hallTag.b.querySelector('i').textContent = '★'; hallTag.b.querySelector('span').textContent = hallName(); hallTag.b.querySelector('small').textContent = `${defs.length} ${defs.length === 1 ? 'strategy' : 'strategies'}${sample ? ', sample' : openAlerts().length ? `, ${openAlerts().length} open alert${openAlerts().length > 1 ? 's' : ''}` : ''}`; App.measure(); return t;
  }
  const openAlerts = () => alerts.filter(a => a.status !== 'closed');
  const hallName = () => World.theme === 'spy' ? 'War Room' : 'Great Hall';
  const totals = () => { const all = defs.flatMap(d => books.get(d.id).trades).sort((a, b) => a.at - b.at); return { all, s: tradeStats(all), today: defs.reduce((a, d) => a + numbers.get(d.id).today, 0), open: defs.filter(d => books.get(d.id).pos).length }; };

  /* ---- Great Hall ---- */
  const spark = b => { let c = 0; const v = [0, ...b.trades.slice(-60).map(t => c += t.pnl)]; if (v.length < 3) return ''; const lo = Math.min(...v), hi = Math.max(...v); return `<svg class="spark" viewBox="0 0 90 26" aria-hidden="true"><polyline fill="none" stroke="${c < 0 ? '#ff5476' : '#35d98a'}" stroke-width="2" points="${v.map((x, i) => (i / (v.length - 1) * 88 + 1).toFixed(1) + ',' + (24 - (x - lo) / (hi - lo || 1) * 22).toFixed(1)).join(' ')}"/></svg>`; };
  function warnings() {
    const w = []; for (const d of defs) { const b = books.get(d.id); if (sample) break; if (!b.last && !b.tested) w.push([d, 'has not sent anything yet.']); else if (!b.last) w.push([d, 'received a test, but no signal yet.']); if (b.missed) w.push([d, `missed ${b.missed} signal${b.missed > 1 ? 's' : ''}. Its position was corrected, but the profit of those trades is unknown.`]); if (b.unknown > b.missed) w.push([d, 'was already in a trade when it joined, so that trade has no profit here.']); if (b.trades.length && b.rate === 1 && !b.pv && /\d!|\d{4}$/.test(b.market)) w.push([d, 'trades a future I have no point value for. Set its dollars per point.']); } return w;
  }
  function alertTable() {
    if (!alerts.length) return '<p>No alerts yet.</p>'; const mark = a => a.status === 'active' ? ['Triggered', 'up'] : a.status === 'waiting' ? ['Waiting for entry', 'flat'] : { win: ['Win', 'up'], loss: ['Loss', 'down'], expired: ['Expired', 'none'] }[a.result] || ['Closed', 'none'], rank = { active: 0, waiting: 1, closed: 2 };
    return `<div class="scroll"><table class="roster"><thead><tr><th>Alert</th><th>Status</th><th>Entry</th><th>Stop</th><th>Target</th><th>Sent</th></tr></thead><tbody>${[...alerts].sort((a, b) => rank[a.status] - rank[b.status] || b.at - a.at).slice(0, 12).map(a => { const [m, c] = mark(a); return `<tr><td><b>${a.side === 'buy' ? '▲ Buy' : '▼ Sell'} ${esc(a.symbol)}</b><span class="soft">${esc(a.note)}</span></td><td class="${c}">${m}</td><td>${px(a.entry)}</td><td>${px(a.stop)}</td><td>${px(a.target)}</td><td>${ago(a.at)}</td></tr>`; }).join('')}</tbody></table></div>`;
  }
  function draw() {
    if (App.touring) return; const h = $('hall'); if (h.hidden) return; const S = App.state, t = totals(), focus = document.activeElement && document.activeElement.dataset.sid, body = $('hallbody'), y = body.scrollTop, warn = warnings(), rows = defs.map(d => ({ d, b: books.get(d.id), n: numbers.get(d.id) })).sort((a, b) => !!b.b.pos - !!a.b.pos || (b.b.last || 0) - (a.b.last || 0));
    const feed = rows.flatMap(({ d, b }) => b.log.map(l => ({ ...l, d }))).sort((a, b) => b.at - a.at).slice(0, 14);
    $('hallnote').textContent = sample ? 'Sample strategies and alerts. Open Strategies to connect your own.' : link.error ? `Not updating: ${link.error} Trying again.` : `Your strategies, updated ${ago(link.at).toLowerCase()}.`; $('hallnote').className = link.error && !sample ? 'down' : 'soft';
    body.innerHTML = `<div class="hallgrid">
      <section class="wide">${stats([['Today, New York', usd(t.today), t.today < 0 ? 'down' : t.today > 0 ? 'up' : ''], ['In a trade', `${t.open} of ${defs.length}`], ['Net profit', usd(t.s.net || 0), t.s.net < 0 ? 'down' : t.s.net > 0 ? 'up' : ''], ['Win rate', t.s.n ? (t.s.win * 100).toFixed(0) + '%' : 'None yet'], ['Closed trades', t.s.n || 0], ['Worst drop', usd(t.s.dd || 0)]])}</section>
      ${warn.length ? `<section class="wide attention"><h3>Needs attention</h3><ul>${warn.map(([d, m]) => `<li><button type="button" class="text" data-sid="${esc(d.id)}">${esc(d.name)}</button> ${esc(m)}</li>`).join('')}</ul></section>` : ''}
      <section class="wide"><h3>Strategies</h3>${rows.length ? `<div class="scroll"><table class="roster"><thead><tr><th>Strategy</th><th>Position</th><th>Today</th><th>Net</th><th>Win rate</th><th>Factor</th><th>Trades</th><th>Last signal</th><th>Last 60 trades</th></tr></thead><tbody>${rows.map(({ d, b, n }) => { const [p, c] = side(b.pos); return `<tr><td><button type="button" class="text" data-sid="${esc(d.id)}">${esc(d.name)}</button><span class="soft">${esc([b.market, d.platform, d.account].filter(Boolean).join(' · '))}</span></td><td class="${c}">${p}${b.pos && b.avg != null ? `<span class="soft">at ${px(b.avg)}</span>` : ''}</td><td>${money(n.today)}</td><td>${money(n.net || 0)}</td><td>${n.n ? (n.win * 100).toFixed(0) + '%' : ''}</td><td>${n.n ? pfs(n.pf) : ''}</td><td>${n.n || 0}</td><td>${ago(b.last)}</td><td>${spark(b)}</td></tr>`; }).join('')}</tbody></table></div>` : '<p>No strategies yet. Add one and its house appears in the village.</p>'}</section>
      <section><h3>All strategies together</h3>${t.all.length > 1 ? '<p class="soft">Running profit over every closed trade</p><svg id="hallchart" role="img" aria-label="Running profit of all strategies"></svg>' : '<p>The line starts after two closed trades.</p>'}</section>
      <section><h3>Latest signals</h3>${feed.length ? `<ul class="feed">${feed.map(l => `<li><span>${esc(l.d.name)}</span><span>${esc(l.what)}${l.price != null ? ' at ' + px(l.price) : ''}${l.pnl != null ? ' · ' + money(l.pnl) : ''}</span><span class="soft">${ago(l.at)}</span></li>`).join('')}</ul>` : '<p>Signals appear here as they arrive.</p>'}</section>
      ${alerts.length || src.find(s => s.id === 'fa').state === 'on' ? `<section class="wide"><h3>Alerts from Free Agent Trader</h3>${alertTable()}</section>` : ''}
      <section class="wide"><h3>Market</h3><p><b class="${SIG[S.state].cls}">${esc(S.word)}</b>, score ${signed(S.score, 0)}${S.store.sample ? ', on sample prices' : ''}. ${S.alerts.length ? esc(S.alerts.map(a => a.text).join('. ')) + '.' : 'No alerts.'}</p><div class="votes">${DISTRICTS.map(d => { const g = SIG[S.d[d.id].sig]; return `<button type="button" data-room="${d.id}"><span>${esc(d.name)}</span><span class="${g.cls}">${g.mark} ${g.word}</span></button>`; }).join('')}</div></section>
      <p class="wide soft">Profit counts closed trades only, from the prices each source reported. Paper trades are included. An open trade shows its average entry, not its live profit. Your broker statement is the final word.</p></div>`;
    if (t.all.length > 1) chart(body, [{ v: t.s.eq.map(x => x.c), col: t.s.net < 0 ? '#ff5476' : '#35d98a' }], usd, $('hallchart'));
    body.scrollTop = y; body.querySelectorAll('[data-sid]').forEach(b => { b.onclick = () => pick(b.dataset.sid); }); body.querySelectorAll('[data-room]').forEach(b => b.onclick = () => App.open(b.dataset.room)); if (focus && !App.panel) { const b = [...body.querySelectorAll('[data-sid]')].find(x => x.dataset.sid === focus); if (b) b.focus({ preventScroll: true }); }
  }
  function openHall() { if (App.room) App.city(); App.shut(); Sound.play('door'); const v = Village.view('hall'); World.go(v.eye, v.aim, {}, 1300); document.body.classList.add('inhall'); $('hall').hidden = false; draw(); $('hallbody').scrollTop = 0; $('halltitle').focus(); }
  function leave() { if ($('hall').hidden) return false; $('hall').hidden = true; document.body.classList.remove('inhall'); return true; }
  const closeHall = () => { if (leave()) World.home(1300); };
  $('openhall').onclick = openHall; $('hallclose').onclick = closeHall; $('halladd').onclick = () => { chosen = null; App.show('strategies'); };
  addEventListener('keydown', e => { if (e.key === 'Escape' && !$('hall').hidden && !App.panel) { e.stopImmediatePropagation(); closeHall(); } }, true); addEventListener('resize', draw); setInterval(draw, 60000);
  function pick(id) { chosen = id; sure = null; formError = ''; App.show('strategies'); $('panelbody').scrollTop = 0; }
  function stand(v) { // with the panel open, look a little to the side so the house stays in view
    if (innerWidth > 900) { const s = V().crossVectors(v.aim.clone().sub(v.eye), V(0, 1, 0)).normalize().multiplyScalar(9.5 * Math.min(1, 520 / innerWidth * 2)); v.aim.add(s); v.eye.addScaledVector(s, .35); } World.go(v.eye, v.aim, { minDistance: 14, maxDistance: 260, maxPolarAngle: 1.45 }, 1300);
  }
  function visit(id) { if (id === 'hall') return openHall(); const v = Village.view(id.slice(2)); if (App.room || !v) return; Sound.play('door'); stand(v); pick(id.slice(2)); }

  /* ---- Strategies panel ---- */
  const TV = '{"action":"{{strategy.order.action}}","qty":"{{strategy.order.contracts}}","price":"{{strategy.order.price}}","position":"{{strategy.market_position}}","size":"{{strategy.market_position_size}}","ticker":"{{ticker}}","tf":"{{interval}}"}';
  const field = (id, label, value, rows) => `<div class="copy"><label for="${id}">${label}</label>${rows ? `<textarea id="${id}" readonly rows="${rows}" spellcheck="false">${esc(value)}</textarea>` : `<input id="${id}" readonly value="${esc(value)}">`}<button type="button" data-copy="${id}">Copy</button></div>`;
  const steps = l => `<ol class="steps">${l.map(x => `<li>${x}</li>`).join('')}</ol>`, hookUrl = t => `${link.origin}/hook/${t}`;
  const form = d => `<form id="sform"><label for="sname">Name</label><input id="sname" required maxlength="60" value="${esc(d ? d.name : '')}" autocomplete="off">
    ${d ? '' : `<label for="splat">Where it runs</label><select id="splat"><option>TradingView</option><option>Other</option></select>`}
    <label for="smarket">Market</label><input id="smarket" maxlength="40" value="${esc(d ? d.market || '' : '')}" placeholder="MNQ1! or AAPL" autocomplete="off">
    <label for="spv">Dollars per point, for one contract or share</label><input id="spv" inputmode="decimal" value="${d && d.pv ? d.pv : ''}" placeholder="Worked out from the market" autocomplete="off"><p class="soft" id="spvnote"></p>
    <button type="submit" class="main">${d ? 'Save changes' : 'Add strategy'}</button>${formError ? `<p class="down" role="alert">${esc(formError)}</p>` : ''}</form>`;
  const keyBox = () => `<h3>Your city key</h3><p>Save this somewhere safe. It opens your village on another computer, and it is shown only now.</p>${field('citykey', 'City key', freshKey)}${connector()}`;
  const connector = () => link.key && link.origin && !link.api ? `<h3>See it inside Claude too</h3>${steps(['On claude.ai, open Customize, then Connectors, and add a custom connector.', `Name it exactly <b>${SERVER}</b>.`, 'Paste this address, and choose no sign in.'])}${field('mcpurl', 'Connector address. It holds your key, so keep it private.', `${link.origin}/mcp/${link.key}`)}` : '';
  function setup() {
    const err = link.error ? `<p class="down" role="alert">${esc(link.error)}</p>` : '';
    if (link.mode === 'looking') return '<p>Looking for your inbox.</p>';
    if (link.mode === 'new') return `<p>This inbox has no owner yet. Set it up now to make it yours.</p><button type="button" class="main" id="claim">Make this my inbox</button>${err}`;
    if (link.mode === 'key') return `<form id="kform"><p>Enter your city key to open your village on this device.</p><label for="kin">City key</label><input id="kin" type="password" required autocomplete="off"><button type="submit" class="main">Open my village</button>${link.key ? '<p class="down" role="alert">The saved key was not accepted.</p>' : ''}</form>`;
    return `<p>The houses and alerts you see are samples. Connect your own sites below and they replace the samples.</p>${err}${sourceList()}`;
  }
  function sourceList() {
    if (!link.api) return location.protocol.startsWith('http') && !window.claude ? '' : '<p>Open this page on claude.ai, signed in, to connect your sites.</p>';
    return `<h3>Your sites</h3>${src.map(s => { const [t, c] = s.state === 'on' ? s.error ? ['Not updating', 'down'] : ['Connected', 'up'] : ['Not connected', 'flat'];
      return `<details class="source" ${!s.inbox && s.state !== 'on' ? 'open' : ''}><summary><b>${esc(s.server)}</b> <span class="${c}">${t}</span></summary><p class="soft">${esc(s.gives)}</p>${s.error ? `<p class="down">${esc(s.server)}: ${esc(s.error)}</p>` : ''}${s.state === 'on' ? '' : s.inbox ? '<p>Optional. Use it for a strategy that does not go through Trade Pulse. It is a small site of its own, and it is not set up yet.</p>'
        : steps([`Paste the request below into the ${esc(s.server)} project in Lovable, then publish it.`, 'On claude.ai, open Customize, then Connectors, and add a custom connector.', `Name it exactly <b>${esc(s.server)}</b>, paste the address, and sign in on the page that opens.`, 'Come back here and press Check again.']) + field('lov-' + s.id, 'Request for Lovable', LOVABLE[s.id], 7) + field('adr-' + s.id, 'Connector address', s.address)}</details>`; }).join('')}<button type="button" class="main" id="retry">Check again</button>`;
  }
  function detail(d) {
    const b = books.get(d.id), n = numbers.get(d.id), [p, c] = side(b.pos);
    return `<button type="button" id="sback">All strategies</button><h3>${esc(d.name)}</h3><p class="soft">${esc([b.market, d.platform, d.account].filter(Boolean).join(' · '))}${sample ? ' · Sample' : ''}</p>
      ${stats([['Position', p, c], ['Today', usd(n.today), n.today < 0 ? 'down' : n.today > 0 ? 'up' : ''], ['Net profit', usd(n.net || 0), n.net < 0 ? 'down' : n.net > 0 ? 'up' : ''], ['Trades', n.n || 0], ['Win rate', n.n ? (n.win * 100).toFixed(0) + '%' : 'None yet'], ['Worst drop', usd(n.dd || 0)]])}
      ${b.trades.length > 1 ? '<svg id="schart" role="img" aria-label="Running profit"></svg>' : ''}<p class="soft">1 point = ${usd(b.rate || 1)}. ${{ 1: `Its house grows at 10 closed trades.`, 2: 'Its house grows again at 50 closed trades.', 3: 'Its house is fully grown.' }[n.level]}</p>
      ${b.log.length ? `<h3>Signals</h3><ul class="feed">${b.log.slice(-10).reverse().map(l => `<li><span>${esc(l.what)}${l.price != null ? ' at ' + px(l.price) : ''}</span><span>${l.pnl != null ? money(l.pnl) : ''}</span><span class="soft">${ago(l.at)}</span></li>`).join('')}</ul>` : ''}
      ${sample ? '' : d.src !== 'in' ? `<p class="soft">Comes from ${esc(SOURCES.find(x => x.id === d.src).server)}. Rename, pause or remove it there and the village follows.</p>` : `${d.token ? `<h3>Connect it</h3>${d.platform === 'TradingView' ? steps(['Put the strategy on a chart and create an alert on it. Choose order fills if asked.', 'Replace the alert message with the text below.', 'Under Notifications, turn on Webhook URL and paste the link. TradingView asks for two-factor sign-in first.', 'After you edit the script, delete the alert and create it again. The link stays the same.']) : '<p>Send this message to the link with a POST request each time the strategy trades.</p>'}
        ${field('slink', 'Webhook link. Anyone who has it can post signals here.', hookUrl(d.token))}${field('smsg', 'Message', d.platform === 'TradingView' ? TV : '{"action":"buy","qty":1,"price":100.25,"position":"long","size":1,"ticker":"MNQ"}', 5)}<p class="soft">For an indicator alert, use {"signal":"long","price":"{{close}}"} and the same with "short" or "flat".</p>
        <div class="row"><button type="button" id="stest">Send a test</button><button type="button" id="srelink">Replace the link</button></div><p id="stested" class="soft" role="status">${b.tested ? 'Test received ' + ago(b.tested).toLowerCase() + '.' : ''}</p>` : '<p class="soft">Reported by the NinjaTrader add-on.</p>'}
        <h3>Details</h3>${form(d)}<button type="button" id="sremove" class="danger">${sure === d.id ? 'Remove it and its history?' : 'Remove from the village'}</button>${d.token ? '' : '<p class="soft">A NinjaTrader strategy comes back if it trades again.</p>'}`}`;
  }
  views.strategies = ['Strategies', () => {
    const d = defs.find(x => x.id === chosen); if (d) return detail(d); chosen = null;
    const list = `<ul class="slist">${defs.map(x => { const [p, c] = side(books.get(x.id).pos); return `<li><button type="button" data-pick="${esc(x.id)}"><b>${esc(x.name)}</b><span class="${c}">${p}</span><span class="soft">${esc([books.get(x.id).market, x.platform].filter(Boolean).join(' · '))}</span><span>${money(numbers.get(x.id).today)} today</span></button></li>`; }).join('')}</ul>`;
    if (link.mode !== 'on') return setup() + `<h3>Sample village</h3>${list}`;
    if (inbox.state !== 'on') return `${link.error ? `<p class="down" role="alert">Not updating: ${esc(link.error)}</p>` : ''}${defs.length ? `<h3>In the village</h3>${list}` : '<p>Connected. No strategies have been sent yet.</p>'}<p class="soft">To add a strategy, connect it in Trade Pulse as you do now. Its house appears here by itself. Trades you change or clear on your sites change here within 5 minutes, or press Check again.</p>${sourceList()}`;
    return `${freshKey ? keyBox() : ''}${link.error ? `<p class="down" role="alert">Not updating: ${esc(link.error)}</p>` : ''}${defs.length ? `<h3>In the village</h3>${list}` : '<p>Your village is ready for its first house.</p>'}
      <h3>Add a TradingView strategy</h3><p>Each one gets its own webhook link. Your Pine script stays as it is.</p>${form()}
      <h3>Add NinjaTrader strategies</h3><p>One add-on reports all of them. A strategy gets its house after its first fill.</p>${ninja ? steps(['In NinjaTrader, open New, then NinjaScript Editor.', 'Right-click AddOns and add a new add-on named MarketCityReporter.', 'Replace everything in it with this code and press F5 to compile.', 'Look for "Market City: watching strategy fills" in the NinjaScript Output window. If it is not there, restart NinjaTrader.']) + field('ncode', 'Add-on code. Your private link is already inside.', ninjaAddOn(hookUrl(ninja)), 9) + '<button type="button" id="nfresh">Replace the link</button>' : '<button type="button" id="ninja">Get the add-on</button>'}${freshKey ? '' : connector()}${link.api ? sourceList() : ''}`;
  }, body => {
    const on = (id, f) => { const e = $(id); if (e) e.onclick = async () => { e.disabled = true; try { await f(); } catch (x) { formError = x.message; App.show('strategies'); } e.disabled = false; }; }, again = () => App.show('strategies');
    body.querySelectorAll('[data-pick]').forEach(b => b.onclick = () => $('hall').hidden ? visit('s:' + b.dataset.pick) : pick(b.dataset.pick));
    body.querySelectorAll('[data-copy]').forEach(b => b.onclick = async () => { const f = $(b.dataset.copy); f.focus(); f.select(); let ok = false; try { await navigator.clipboard.writeText(f.value); ok = true; } catch (e) { try { ok = document.execCommand('copy'); } catch (e) { } } b.textContent = ok ? 'Copied' : 'Press Ctrl+C'; setTimeout(() => b.textContent = 'Copy', 2500); });
    on('sback', () => { chosen = null; formError = ''; again(); body.scrollTop = 0; }); on('retry', async () => { await pull(true); again(); }); on('claim', async () => { const r = await ask('claim'); remember(r.key); freshKey = r.key; link.origin = r.origin; await pull(true); again(); });
    on('ninja', async () => { ninja = (await ask('ninja')).token; again(); }); on('nfresh', async () => { ninja = (await ask('ninja', { fresh: true })).token; again(); });
    on('stest', async () => { await ask('test', { id: chosen }); await pull(); again(); }); on('srelink', async () => { await ask('relink', { id: chosen }); await pull(); again(); });
    on('sremove', async () => { if (sure !== chosen) { sure = chosen; again(); return; } await ask('remove', { id: chosen }); sure = chosen = null; await pull(); again(); });
    const k = $('kform'); if (k) k.onsubmit = async e => { e.preventDefault(); remember($('kin').value.trim()); await pull(true); again(); };
    const f = $('sform'); if (f) {
      const hint = () => { const p = pointValue($('smarket').value, true); $('spvnote').textContent = $('spv').value.trim() ? '' : p ? `Uses ${usd(p)} per point for ${$('smarket').value.trim().toUpperCase()}.` : 'Uses $1 per point unless the market is a future I know. Leave it for shares.'; }; f.oninput = hint; hint();
      f.onsubmit = async e => { e.preventDefault(); const m = $('smarket').value.trim(), typed = $('spv').value.trim(), a = { name: $('sname').value, market: m, pv: typed ? Number(typed) : pointValue(m) ? null : pointValue(m, true) }, was = chosen; if (typed && !(a.pv > 0)) { formError = 'Dollars per point must be a number above zero.'; return again(); }
        const save = f.querySelector('[type=submit]'); save.disabled = true; try { const r = was ? await ask('edit', { id: was, ...a }) : await ask('add', { ...a, platform: $('splat').value }); formError = ''; await pull(); chosen = 'in.' + r.strategy.id; again(); if (!was) { body.scrollTop = 0; if ($('hall').hidden) { const v = Village.view(chosen); if (v) stand(v); } } } catch (x) { formError = x.message; save.disabled = false; again(); } };
    }
    const b = books.get(chosen); if (b && $('schart')) chart(body, [{ v: strategyNumbers(b).eq.map(x => x.c), col: strategyNumbers(b).net < 0 ? '#ff5476' : '#35d98a' }], usd, $('schart'));
  }];

  /* ---- hooks for the city ---- */
  Object.assign(after, {
    visit, leave, paint: draw, theme: () => { Village.theme(); village(); $('openhall').textContent = $('halltitle').textContent = hallName(); },
    stops: () => [['visit', 'hall'], ...[...defs].filter(d => Village.houses.has(d.id)).sort((a, b) => (books.get(b.id).last || 0) - (books.get(a.id).last || 0)).slice(0, 6).map(d => ['visit', 's:' + d.id])],
    caption(id) { if (id === 'hall') { const t = totals(); return [hallName(), 'info', sample ? 'Sample strategies' : '', `${t.open} of ${defs.length} in a trade. Today ${usd(t.today)}, net ${usd(t.s.net || 0)}.`]; } const d = defs.find(x => x.id === id.slice(2)); if (!d) return ['Strategy removed', 'none', '', '']; const b = books.get(d.id), n = numbers.get(d.id), [p, c] = side(b.pos); return [d.name, c, [b.market, d.platform].filter(Boolean).join(' · ') + (sample ? ' · Sample' : ''), `${p}. Today ${usd(n.today)}, net ${usd(n.net || 0)} over ${n.n || 0} trades.`]; }
  });
  after.theme(); samples(); connect();
}
