/* The alerts building: a front desk, one room for each type of alert, and the archive.
   The monitors give the overview; the list beside them has every detail. */
{
  const { $, esc, extra } = App, KEY = 'market-city-alert-days', HOME = 'alerts', ROOMS = [{ id: HOME, name: 'Front desk', hex: '#ffd36b' }, ...KINDS.map(k => ({ ...k, kind: k.id, id: 'alerts-' + k.id })), { id: 'alerts-archive', name: 'Archive', hex: '#d9c7a0' }];
  const real = alertBook(), pretend = alertBook(); let feed = { mode: 'looking', error: '', at: null }, here = null, today = alertDay(Date.now()), known = null, shown = '', filter = '', span = 7;
  pretend.take(sampleAlerts(), true);
  const sample = () => feed.mode === 'sample' && !real.all().length, book = () => sample() ? pretend : real, now = kind => book().list(alertDay(Date.now())).filter(a => !kind || a.kind === kind);
  const px = n => n == null ? '' : (+n).toLocaleString('en-US', { maximumFractionDigits: 6 }), count = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`, clock = t => new Date(t).toLocaleTimeString('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' }).replace(' ', '').toLowerCase();
  const dayName = (d, long) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', weekday: long ? 'long' : 'short', month: 'short', day: 'numeric' });
  const ago = t => { const m = (Date.now() - t) / 6e4; return m < 1 ? 'just now' : m < 60 ? Math.floor(m) + ' min ago' : clock(t); }, state = a => a.status === 'active' ? ['Triggered', 'up'] : a.status === 'waiting' ? ['Waiting for entry', 'flat'] : { win: ['Win', 'up'], loss: ['Loss', 'down'], expired: ['Expired', 'none'] }[a.result] || ['Closed', 'none'];
  const HEX = { up: '#35d98a', down: '#ff5476', flat: '#ffb638', none: '#94a0b8' }, rank = { active: 0, waiting: 1, closed: 2 }, byState = l => [...l].sort((a, b) => rank[a.status] - rank[b.status] || b.at - a.at);

  /* ---- the archive: one record per day, kept with the page and readable by its owner only ---- */
  const store = { db: null, ready: false, where: 'opening', error: '', busy: false };
  async function openStore() {
    const db = window.claude && claude.use ? await claude.use('db').catch(() => null) : null;
    if (!db) { try { const d = JSON.parse(localStorage.getItem(KEY) || '{}'); for (const k in d) real.load(k, d[k]); store.where = 'browser'; store.ready = true; } catch (e) { store.where = 'none'; } save(); return draw(); }
    const slow = setTimeout(() => { store.error = 'The archive has not answered yet.'; draw(); }, 10000);
    db.collection('alert-days').orderBy('day', 'desc').limit(1000).onSnapshot(s => {
      for (const x of s.docs) { const d = x.data(); if (d && /^\d{4}-\d\d-\d\d$/.test(d.day) && Array.isArray(d.list)) real.load(d.day, d.list); }
      if (!s.metadata.fromCache && !store.ready) { clearTimeout(slow); store.error = ''; store.db = db; store.ready = true; store.where = 'page'; setTimeout(save, 0); } label(); draw();
    }, () => { clearTimeout(slow); store.ready = false; store.where = 'none'; store.error = 'The archive is not available right now. Reload the page to try again.'; draw(); });
  }
  async function save() { // only days that changed, one at a time
    if (!store.ready || store.busy || feed.mode !== 'live') return; store.busy = true;
    try {
      if (store.where === 'browser') { const days = real.days().slice(0, 120), d = {}; days.forEach(k => { d[k] = real.list(k); }); if (real.unsaved().length) { localStorage.setItem(KEY, JSON.stringify(d)); real.unsaved().forEach(k => real.saved(k, real.list(k))); } }
      else for (const day of real.unsaved()) { const list = real.list(day); await store.db.doc('alert-days/' + day).set({ day, list }); real.saved(day, list); } store.error = '';
    } catch (e) { store.error = e && e.code === 'quota_exceeded' ? 'The archive is full, so new days are not being saved.' : 'The last save to the archive failed. It tries again with the next update.'; }
    store.busy = false;
  }

  /* ---- alerts arriving ---- */
  App.alerts = { take(f) {
    feed = f; if (f.mode === 'live') {
      real.take(f.list, f.full); const fresh = known ? f.list.filter(a => !known.has(a.id) && alertDay(a.at) === today) : []; known = known || new Set(); f.list.forEach(a => known.add(a.id));
      if (fresh.length) { Sound.play('watch'); Village.announce(); } save();
    } label(); draw(); if (here) prices();
  } };
  const tag = document.createElement('button'); tag.type = 'button'; tag.innerHTML = '<b><i>✦</i><span>Alerts</span></b><small></small>'; tag.style.setProperty('--c', '#ffd36b'); tag.onclick = () => App.open(HOME); $('labels').append(tag); const mark = { id: HOME, b: tag, v: V(0, 0, 0), w: 0, h: 0 }; extra.push(mark);
  function label() { const l = now(), open = alertScore(l).open; mark.v.copy(Village.POST).setY(World.buildings.alerts.tops[World.theme]); tag.querySelector('small').textContent = feed.mode === 'looking' ? 'Looking for your alerts' : feed.mode === 'off' ? 'Not connected' : (l.length ? `${open} open of ${l.length} today` : 'None yet today') + (sample() ? ', sample' : ''); Village.postTrim.color.set(open ? '#ffd36b' : '#8d86a8'); App.measure(); }

  /* ---- live prices for the open alerts in the room (read only, through Robinhood) ---- */
  let stops = [], asked = ''; const quote = new Map(), trouble = { shares: '', coins: '' };
  const under = a => a.symbol.toUpperCase().split(':').pop().split(/\s|\d{6}[CP]/)[0], src = a => a.kind === 'stocks' || a.kind === 'options' ? 'shares' : a.kind === 'perps' ? 'coins' : '', last = a => quote.get(a.kind === 'perps' ? coinOf(a.symbol) + 'USD' : under(a));
  function stopPrices() { stops.forEach(s => typeof s === 'function' && s()); stops = []; asked = ''; }
  function prices() {
    const api = App.live.api, room = ROOMS.find(r => r.id === here); if (!api || !room || here === 'alerts-archive' || sample()) return; const l = now(room.kind).filter(a => a.status !== 'closed'), pick = (s, f) => [...new Set(l.filter(a => src(a) === s).map(f))].filter(x => /^[A-Z][A-Z.-]{0,9}$/.test(x)).sort().slice(0, 20), shares = pick('shares', under), coins = pick('coins', a => coinOf(a.symbol) + '-USD'), key = shares + '|' + coins; if (key === asked) return; stopPrices(); asked = key;
    const watch = (kind, tool, symbols, use) => symbols.length && stops.push(api.watchTool('Robinhood', tool, { symbols }, e => { if (e.type === 'error') trouble[kind] = 'Robinhood did not send live prices.'; else try { for (const r of App.body(e).results || []) use(r); trouble[kind] = ''; } catch (x) { trouble[kind] = 'Robinhood sent prices this page cannot read.'; } draw(); }, { refetchInterval: 30000 }));
    watch('shares', 'get_equity_quotes', shares, r => { const q = App.lastPrice(r.quote || {}); if (q.p) quote.set(r.symbol, q); }); watch('coins', 'get_crypto_quotes', coins, r => { const p = figure(r.mark_price); if (p) quote.set(String(r.symbol).replace('-', ''), { p, t: Date.parse(r.updated_at) || Date.now() }); });
  }
  function where(a) { // the live price against the alert's own levels
    const q = a.status === 'closed' || sample() || here === 'alerts-archive' ? null : last(a); if (!q) return ''; const old = Date.now() - q.t > 12e5, what = `${a.kind === 'options' ? esc(under(a)) + ' ' : a.kind === 'perps' ? 'Spot ' : ''}${old ? (a.kind === 'stocks' ? 'Last price ' : 'last ') : a.kind === 'stocks' ? 'Now ' : 'now '}<b>${px(q.p)}</b>`, when = old ? `, ${dayName(nyDay(q.t))} ${clock(q.t)}` : ''; if (a.kind === 'options' || a.entry == null) return what + when;
    const d = (q.p - a.entry) * (a.side === 'buy' ? 1 : -1), goal = a.target == null ? 0 : Math.abs(a.target - a.entry), risk = a.stop == null ? 0 : Math.abs(a.entry - a.stop); if (a.status === 'waiting') return `${what}, ${px(+Math.abs(q.p - a.entry).toPrecision(3))} ${q.p > a.entry ? 'above' : 'below'} entry${when}`;
    const k = d >= 0 ? goal && d / goal : risk && -d / risk; return what + (k ? `, <span class="${d >= 0 ? 'up' : 'down'}">${k >= 1 ? 'past' : Math.round(k * 100) + '% of the way to'} the ${d >= 0 ? 'target' : 'stop'}</span>` : '') + when;
  }

  /* ---- the list beside the monitors ---- */
  const levels = a => [['Entry', a.entry], ['Stop', a.stop], ['Target', a.target]].filter(x => x[1] != null).map(([n, v]) => `<div><dt>${n}</dt><dd>${px(v)}</dd></div>`).join('');
  const row = (a, showKind) => { const [m, c] = state(a), w = where(a); return `<li class="alert"><div class="alerthead"><b>${a.side === 'buy' ? '▲ Buy' : '▼ Sell'} ${esc(a.symbol)}</b><span class="${c}">${m}</span></div><dl>${levels(a)}</dl>${w ? `<p class="now">${w}</p>` : ''}${a.note ? `<p>${esc(a.note)}</p>` : ''}<p class="soft">${showKind ? KINDS.find(k => k.id === a.kind).name + ' · ' : ''}${sendOf(a)} send, arrived ${clock(a.at)}</p></li>`; };
  const list = (l, showKind) => `<ul class="alerts">${l.map(a => row(a, showKind)).join('')}</ul>`;
  const tally = s => [[s.open, 'open', 'flat'], [s.win, s.win === 1 ? 'win' : 'wins', 'up'], [s.loss, s.loss === 1 ? 'loss' : 'losses', 'down'], [s.expired, 'expired', 'none']].filter(x => x[0]).map(([n, w, c]) => `<span class="${c}">${n} ${w}</span>`).join(', ');
  function sends(kind) { // which of the day's four sends reached the city
    const l = now(kind), h = nyClock(Date.now()) + (nyClock(Date.now()) < CLEARS_AT ? 24 : 0), next = SENDS.find(s => h < s[1]);
    return SENDS.map(s => { const g = l.filter(a => sendOf(a) === s[0]), due = h < s[1]; return { name: s[0], n: g.length, at: g.length ? clock(Math.min(...g.map(a => a.at))) : '', text: g.length ? count(g.length, 'alert') : due ? s === next ? 'Next' : 'Later' : 'None', cls: g.length ? 'up' : due ? 'soft' : 'none' }; });
  }
  const sendRow = kind => `<ol class="sends">${sends(kind).map(s => `<li><b>${s.name}</b><span class="${s.cls}">${s.text}</span></li>`).join('')}</ol>`;
  const old = kind => book().all().filter(a => (!kind || a.kind === kind) && alertDay(a.at) !== alertDay(Date.now())).sort((a, b) => b.at - a.at)[0];
  const emptyRoom = r => { const o = old(r.kind); return `<p class="empty">${feed.mode === 'looking' ? 'Looking for your alerts…' : feed.mode === 'off' ? 'Connect Free Agent Trader to fill this room.' : `No ${r.kind ? r.one + ' ' : ''}alerts yet today.`}</p>${feed.mode === 'looking' || feed.mode === 'off' ? '' : o ? `<p class="soft">The last ${r.kind ? 'one' : 'send'} came on ${dayName(alertDay(o.at), true)}. It is in the archive.</p>` : r.kind ? `<p class="soft">No ${r.one} alert has reached this page yet.</p>` : ''}`; };
  /* sends and types the site has not passed on in the last week */
  function missing() { if (feed.mode !== 'live') return null; const l = real.all().filter(a => a.at > Date.now() - 7 * 864e5), days = new Set(l.map(a => alertDay(a.at))).size; if (days < 2) return null; const s = SENDS.map(x => x[0]).filter(n => !l.some(a => sendOf(a) === n)), k = KINDS.filter(x => !l.some(a => a.kind === x.id)).map(x => x.name.toLowerCase()); return s.length || k.length ? [s, k] : null; }
  const and = l => l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' and ' + l[l.length - 1];
  function gap() { const m = missing(); if (!m) return ''; const [s, k] = m, what = [s.length ? `the ${and(s)} send${s.length > 1 ? 's' : ''}` : '', k.length ? `any ${and(k)} alerts` : ''].filter(Boolean).join(' or ');
    return `<details class="source" id="gap"><summary><b>Some alerts are not reaching the city</b></summary><p>In the last 7 days Free Agent Trader’s connector did not pass on ${esc(what)}. They may still have gone out on Telegram. Paste this request into the Free Agent Trader project in Lovable, then publish it.</p><div class="copy"><label for="fixfeed">Request for Lovable</label><textarea id="fixfeed" readonly rows="7" spellcheck="false">${esc(LOVABLE.fa)}</textarea><button type="button" data-copy="fixfeed">Copy</button></div></details>`; }
  const links = l => `<ul class="slist">${l.map(r => { const a = now(r.kind), s = alertScore(a); return `<li><button type="button" data-go="${r.id}"><b><i style="color:${r.hex}">●</i> ${r.name}</b><span>${a.length ? count(a.length, 'alert') : ''}</span><span class="soft">${a.length ? tally(s) : 'None yet today'}</span><span></span></button></li>`; }).join('')}</ul>`;
  const priceNote = r => { if (sample() || here === 'alerts-archive') return ''; const open = now(r.kind).filter(a => a.status !== 'closed'); if (!open.length) return ''; const s = [...new Set(open.map(src))]; const t = [...s.map(x => trouble[x]).filter(Boolean), !App.live.api && s.some(Boolean) ? 'Live prices show when Robinhood is connected on claude.ai.' : '', s.includes('') && r.kind ? `Robinhood’s connector has no ${r.name.toLowerCase()} prices, so only your levels and results show here.` : '', r.kind === 'perps' ? 'The live price is the spot price, which can differ a little from the perp.' : '']; return [...new Set(t)].filter(Boolean).map(x => `<p class="soft">${x}</p>`).join(''); };

  function today_(r) { const l = byState(now(r.kind)), open = l.filter(a => a.status !== 'closed'), done = l.filter(a => a.status === 'closed'); return `${sendRow(r.kind)}${!l.length ? emptyRoom(r) : ''}${open.length ? `<h3>Open now</h3>${list(open)}` : ''}${done.length ? `<h3>Finished today</h3>${list(done)}` : ''}${priceNote(r)}${clears()}`; }
  const clears = () => '<p class="soft">Today’s alerts clear at 6am New York time, before the first send, and stay in the archive.</p>';
  function desk() { const l = byState(now()), open = l.filter(a => a.status !== 'closed'); return `${sendRow()}${gap()}${l.length ? '' : emptyRoom({})}<h3>Rooms</h3>${links(ROOMS.filter(r => r.kind))}${open.length ? `<h3>Open now</h3>${list(open, true)}` : ''}${priceNote({})}${clears()}`; }
  function archive() {
    const cur = alertDay(Date.now()), pick = d => book().list(d).filter(a => !filter || a.kind === filter), days = book().days().filter(d => d !== cur && pick(d).length), all = days.flatMap(pick), s = alertScore(all);
    const kept = sample() ? 'These are sample days.' : { page: 'Saved with this page. Only you can read it.', browser: 'Kept in this browser only, for the last 120 days.', opening: 'Opening the archive…', none: 'New days are not being saved.' }[store.where];
    return `${store.error && !sample() ? `<p class="down" role="alert">${store.error}</p>` : ''}<div class="row filters" role="group" aria-label="Type">${[{ id: '', name: 'All' }, ...KINDS].map(k => `<button type="button" data-filter="${k.id}" aria-pressed="${filter === k.id}">${k.name}</button>`).join('')}</div>
      ${all.length ? App.stats([['Alerts', all.length], ['Wins', s.win, s.win ? 'up' : ''], ['Losses', s.loss, s.loss ? 'down' : ''], ['Expired', s.expired], ['Days', days.length], ['Still open', s.open]]) : `<p class="empty">Nothing here yet.</p>`}
      ${days.slice(0, span).map((d, i) => `<details class="source" data-day="${d}" ${i ? '' : 'open'}><summary><b>${dayName(d, true)}</b> <span class="tally">${tally(alertScore(pick(d)))}</span></summary>${list([...pick(d)].sort((a, b) => b.at - a.at), !filter)}</details>`).join('')}
      ${days.length > span ? `<button type="button" id="older">Show older days</button>` : ''}<p class="soft">${kept} Each day moves here at 6am New York time.</p>`;
  }
  function note() {
    const connect = '<button type="button" class="text" id="sheetconnect">Connect it</button>'; return sample() ? ['flat', `Sample alerts, not yours. Free Agent Trader is not connected. ${connect}`] : feed.mode === 'live' ? feed.error ? ['down', `Not updating: ${esc(feed.error)} Trying again.`] : ['up', `● Live from Free Agent Trader, updated ${ago(feed.at)}`] : feed.mode === 'looking' ? ['soft', 'Looking for your alerts…'] : ['flat', `Free Agent Trader is not connected${feed.error ? ': it ' + esc(feed.error) : '.'} ${connect}`];
  }
  function draw() {
    if (!here) return; monitors(here); if ($('sheet').hidden) return; const r = ROOMS.find(x => x.id === here), body = $('sheetbody'), [c, n] = note(), key = document.activeElement && (document.activeElement.id || JSON.stringify(document.activeElement.dataset)), inside = $('sheet').contains(document.activeElement);
    $('sheetname').textContent = r.name; const tabs = ROOMS.map(x => { const o = x.id === 'alerts-archive' ? 0 : alertScore(now(x.kind)).open; return `<button type="button" data-go="${x.id}" ${x.id === here ? 'aria-current="page"' : ''}>${x.name}${o ? ` <span class="n">${o}<span class="hush"> open</span></span>` : ''}</button>`; }).join('');
    if ($('sheetnote').innerHTML !== n) { $('sheetnote').className = c; $('sheetnote').innerHTML = n; } const html = here === HOME ? desk() : here === 'alerts-archive' ? archive() : today_(r), all = here + tabs + html; if (all === shown) return; const same = shown.startsWith(here + '<'), y = body.scrollTop, open = new Map([...body.querySelectorAll('details')].map(d => [d.id || d.dataset.day, d.open]));
    shown = all; $('sheettabs').innerHTML = tabs; body.innerHTML = html; if (same) { body.querySelectorAll('details').forEach(d => { const o = open.get(d.id || d.dataset.day); if (o !== undefined) d.open = o; }); body.scrollTop = y; } else body.scrollTop = 0;
    $('sheet').querySelectorAll('[data-go]').forEach(b => b.onclick = () => App.open(b.dataset.go)); body.querySelectorAll('[data-filter]').forEach(b => b.onclick = () => { filter = b.dataset.filter; span = 7; draw(); }); App.copies(body); const o = $('older'); if (o) o.onclick = () => { span += 14; draw(); };
    if (inside && !$('sheet').contains(document.activeElement)) { const f = [...$('sheet').querySelectorAll('button,textarea,summary')].find(b => (b.id || JSON.stringify(b.dataset)) === key); (f || $('sheetname')).focus({ preventScroll: true }); }
    const cur = $('sheettabs').querySelector('[aria-current]'), T = $('sheettabs'); T.scrollLeft = cur.offsetLeft - T.offsetLeft - 60;
  }
  $('sheetnote').onclick = e => { if (e.target.id === 'sheetconnect') App.show('strategies'); };

  /* ---- the five monitors ---- */
  const { screen, text, wrap, rows, W, H } = Office, soft = '#b9c4da', ink = '#f3f6fc', fit = (c, s, x, y, px_, col, w, max) => text(c, s, x, y, px_, col, w, 'left', max);
  const lines = (c, l, y = 150) => { if (!l.length) return text(c, 'None yet today', 36, y + 10, 46, soft); l.slice(0, 5).forEach((a, i) => { const [m, k] = state(a); fit(c, (a.side === 'buy' ? '▲ ' : '▼ ') + a.symbol, 36, y + i * 84, 48, ink, 600, 520); text(c, m, 988, y + i * 84, 42, HEX[k], 600, 'right', 400); }); };
  function ladder(c, a) { // entry, stop and target drawn to scale, with the live price where there is one
    const q = a.kind === 'options' || sample() ? null : last(a), v = [a.entry, a.stop, a.target, q && q.p].filter(x => x != null); if (v.length < 2) return lines(c, [a]); const lo = Math.min(...v), hi = Math.max(...v), Y = x => 500 - (x - lo) / (hi - lo || 1) * 370, put = (x, n, col, w = 4) => { if (x == null) return; c.fillStyle = col; c.fillRect(210, Y(x) - w / 2, 560, w); text(c, n, 36, Y(x) + 14, 38, col, 600); text(c, px(x), 988, Y(x) + 14, 42, col, 600, 'right', 210); };
    if (a.entry != null && a.target != null) { c.fillStyle = 'rgba(53,217,138,.16)'; c.fillRect(210, Math.min(Y(a.entry), Y(a.target)), 560, Math.abs(Y(a.entry) - Y(a.target))); } if (a.entry != null && a.stop != null) { c.fillStyle = 'rgba(255,84,118,.18)'; c.fillRect(210, Math.min(Y(a.entry), Y(a.stop)), 560, Math.abs(Y(a.entry) - Y(a.stop))); }
    put(a.target, 'Target', HEX.up); put(a.stop, 'Stop', HEX.down); put(a.entry, 'Entry', ink); if (q) { c.fillStyle = '#55c1ff'; c.beginPath(); c.arc(490, Y(q.p), 15, 0, 7); c.fill(); text(c, px(q.p), 520, Y(q.p) - 16, 40, '#55c1ff', 700); }
  }
  const sendScreen = kind => c => sends(kind).forEach((s, i) => { const y = 160 + i * 106; text(c, s.name, 36, y, 56, ink, 700); text(c, s.text + (s.at ? ', ' + s.at : ''), 988, y, 46, { up: HEX.up, soft, none: HEX.none }[s.cls], 600, 'right', 760); });
  const bars = kind => c => { // wins, losses and expired for the last days that had alerts
    const d = book().days().filter(x => book().list(x).some(a => !kind || a.kind === kind)).slice(0, 7).reverse(); if (!d.length) return text(c, 'Nothing in the archive yet', W / 2, 320, 46, HEX.none, 500, 'center'); const l = d.map(x => alertScore(book().list(x).filter(a => !kind || a.kind === kind))), top = Math.max(...l.map(s => s.win + s.loss + s.expired + s.open)), w = 930 / 7;
    l.forEach((s, i) => { let y = 480; const x = 46 + i * w; for (const [k, col] of [['win', HEX.up], ['loss', HEX.down], ['expired', '#5d6a85'], ['open', HEX.flat]]) if (s[k]) { const h = s[k] / top * 340; y -= h; c.fillStyle = col; c.fillRect(x, y + 3, w - 26, h - 3); if (h > 42) text(c, String(s[k]), x + (w - 26) / 2, y + h / 2 + 14, 36, '#0c1322', 700, 'center'); } text(c, dayName(d[i]).split(', ')[1], x + (w - 26) / 2, 530, 32, soft, 500, 'center', w - 6); });
    [['Win', HEX.up], ['Loss', HEX.down], ['Expired', '#8b98b3'], ['Open', HEX.flat]].forEach(([n, col], i) => text(c, n, 988 - (3 - i) * 150, 114, 32, col, 600, 'right')); };
  function monitors(id) {
    const r = ROOMS.find(x => x.id === id), tail = sample() ? ', sample' : ''; Office.accent(r.name === 'Front desk' ? App.placeName(HOME) || 'Alerts' : r.kind ? r.one[0].toUpperCase() + r.one.slice(1) + ' alerts' : r.name, r.hex);
    if (id === HOME) return ROOMS.filter(x => x.kind).forEach((k, i) => screen(i, k.name + tail, c => { const l = byState(now(k.kind)), s = alertScore(l); c.fillStyle = k.hex; c.fillRect(0, 74, W, 8); if (!l.length) { text(c, feed.mode === 'looking' ? 'Loading' : 'None yet today', 36, 220, 66, soft, 600); return; } text(c, String(s.open || l.length), 36, 230, 130, k.hex, 700); text(c, s.open ? 'open now' : 'finished today', 60 + (String(s.open || l.length).length * 66), 226, 48, soft); lines(c, l.slice(0, 3), 330); }));
    if (id === 'alerts-archive') { const cur = alertDay(Date.now()), all = book().all().filter(a => alertDay(a.at) !== cur), s = alertScore(all), day = book().days().filter(d => d !== cur)[0];
      screen(0, 'Archive' + tail, c => { text(c, String(all.length), 36, 230, 130, r.hex, 700); text(c, `alerts from ${count(new Set(all.map(a => alertDay(a.at))).size, 'day')}`, 36, 310, 50, soft); [[s.win, 'wins', HEX.up], [s.loss, 'losses', HEX.down], [s.expired, 'expired', HEX.none]].forEach(([n, w, col], i) => { text(c, String(n), 36 + i * 320, 440, 80, col, 700); text(c, w, 36 + i * 320, 500, 40, soft); }); });
      screen(1, 'Results by day', bars()); screen(2, 'By type', c => rows(c, KINDS.map(k => { const x = all.filter(a => a.kind === k.id); return [k.name, String(x.length), k.hex]; }))); screen(3, 'By send', c => rows(c, SENDS.map(x => [x[0], String(all.filter(a => sendOf(a) === x[0]).length)]))); screen(4, day ? dayName(day, true) : 'Latest day', c => lines(c, day ? book().list(day).slice(-5).reverse() : [])); return; }
    const l = byState(now(r.kind)), s = alertScore(l), top = l.find(a => a.status !== 'closed') || l[0];
    screen(0, r.name + ', today' + tail, c => { c.fillStyle = r.hex; c.fillRect(0, 74, W, 8); if (!l.length) return wrap(c, feed.mode === 'looking' ? 'Loading your alerts' : `No ${r.one} alerts yet today`, 36, 200, 62, soft, 940); [[s.open, 'open', HEX.flat], [s.win, 'won', HEX.up], [s.loss, 'lost', HEX.down], [s.expired, 'expired', HEX.none]].forEach(([n, w, col], i) => { text(c, String(n), 36 + i * 240, 280, 130, n ? col : '#4c5975', 700); text(c, w, 36 + i * 240, 350, 44, soft); }); text(c, feed.mode === 'live' && feed.at ? 'Updated ' + clock(feed.at) + ' New York' : '', 36, 510, 38, soft); });
    screen(1, top ? (top.side === 'buy' ? 'Buy ' : 'Sell ') + top.symbol : 'Levels', c => top ? ladder(c, top) : text(c, 'Waiting for the next alert', W / 2, 320, 46, HEX.none, 500, 'center'));
    screen(2, 'Today’s alerts', c => lines(c, l)); screen(3, 'Today’s sends, New York', sendScreen(r.kind)); screen(4, 'Last 7 alert days', bars(r.kind));
  }

  /* ---- coming in, moving between rooms, going out ---- */
  function area() { const w = innerWidth, h = innerHeight, side = w > 900; return side ? { x: 0, y: 0, w: w - $('sheet').offsetWidth, h } : { x: 0, y: 0, w, h: Math.max(160, h - $('sheet').offsetHeight) }; }
  App.rooms = {
    has: id => ROOMS.some(r => r.id === id), draw: id => { here = id; draw(); }, card() { }, links: id => here === HOME && !App.touring && id.startsWith('screen:'), screen(i) { if (here === HOME) App.open(ROOMS.filter(r => r.kind)[i].id); },
    enter(id, ms) { const first = here !== id || $('sheet').hidden && !App.touring; here = id; if (!App.touring) { $('sheet').hidden = false; document.body.classList.add('insheet'); } Office.enter(HOME, ms, App.touring ? null : area()); draw(); if (first) { prices(); if (App.pull) App.pull(); if (!App.touring) $('sheetname').focus({ preventScroll: true }); } },
    turn(id) { const f = $('fade'); if (!REDUCED) { f.style.transitionDuration = '.12s'; f.classList.add('on'); setTimeout(() => { f.classList.remove('on'); setTimeout(() => f.style.transitionDuration = '', 160); }, 150); } here = id; draw(); prices(); if (App.pull) App.pull(); $('sheetname').focus({ preventScroll: true }); },
    step(n) { const i = ROOMS.findIndex(r => r.id === here); App.open(ROOMS[(i + n + ROOMS.length) % ROOMS.length].id); },
    leave() { here = null; shown = ''; stopPrices(); $('sheet').hidden = true; document.body.classList.remove('insheet'); },
    caption() { const l = now(), s = alertScore(l); return ['Alerts', 'flat', [App.placeName(HOME), sample() ? 'Sample alerts' : ''].filter(Boolean).join(' · '), l.length ? `${s.open} open of ${l.length} today. ${KINDS.map(k => [k.name, l.filter(a => a.kind === k.id).length]).filter(x => x[1]).map(([n, c]) => n + ' ' + c).join(', ')}.` : 'No alerts yet today.']; }
  };
  $('openalerts').onclick = () => App.open(HOME); $('sheetback').onclick = App.city;
  setInterval(() => { const d = alertDay(Date.now()); if (d !== today) { today = d; pretend.take(sampleAlerts(), true); label(); } if (here) draw(); }, 15000);
  App.alerts.label = label; label(); openStore();
}
