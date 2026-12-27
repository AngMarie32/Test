/* The desk's controller: builds the engine when prices change, keeps briefings, settings and AI use.
   No screen code. It reads prices and strategies; it has no way to send an order or change a strategy. */
{
  const KEY = 'market-city-desk', clone = x => JSON.parse(JSON.stringify(x)), BASE = { watch: ['NQ', 'ES', 'GC', 'CL', 'EURUSD', 'BTC'], weights: {}, slots: Calendar.SLOTS.map(s => s[0]), updates: true, every: 60, ai: { ...Briefing.DEFAULT } };
  const hear = [], say = what => hear.forEach(f => f(what)), state = { E: null, loading: null, set: clone(BASE), use: {}, briefs: new Map(), draft: null, ready: false, where: 'opening', error: '', db: null, ask: null, asking: null, aiError: '', wait: 0, tests: null, opt: { sym: 'SPY', state: 'idle' } };
  const EVERY = [30, 60, 300, 900]; const sane = s => { const o = clone(BASE); if (!s || typeof s !== 'object') return o; if (Array.isArray(s.watch)) { const w = [...new Set(s.watch)].filter(id => Instruments.get(id)).slice(0, 16); if (w.length) o.watch = w; } if (Array.isArray(s.slots)) o.slots = BASE.slots.filter(x => s.slots.includes(x)); if (s.updates === false) o.updates = false; if (EVERY.includes(s.every)) o.every = s.every; for (const k in s.weights || {}) if (Instruments.get(k)) { const w = {}; for (const d of Departments.LIST) { const v = +s.weights[k][d.id]; if (s.weights[k][d.id] != null && v >= 0 && v <= 1) w[d.id] = v; } if (Object.keys(w).length) o.weights[k] = w; } for (const k in BASE.ai) { const v = (s.ai || {})[k]; if (k === 'mode' ? Briefing.MODES[v] : v >= 0 && isFinite(v)) o.ai[k] = k === 'mode' ? v : +v; } o.styles = {}; for (const k of Object.keys(s.styles || {}).slice(0, 200)) if (Engine.STYLES.some(t => t[0] === s.styles[k])) o.styles[k] = s.styles[k]; return o; };

  /* ---- keeping things: the page's own database on claude.ai, this browser elsewhere ---- */
  const local = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { return {}; } }, today = () => nyDay(Date.now()), used = () => state.use[today()] || (state.use[today()] = Briefing.blank(today()));
  async function open() {
    const db = window.claude && claude.use ? await claude.use('db').catch(() => null) : null, fromLocal = () => { const d = local(); state.set = sane(d.set); state.use = d.use || {}; for (const b of d.briefs || []) if (b && b.key) state.briefs.set(b.key, b); };
    if (!db) { fromLocal(); state.where = 'browser'; state.ready = true; say('set'); return tick(); }
    let left = 2; const done = () => { if (--left) return; state.db = db; state.ready = true; state.where = 'page'; state.error = ''; say('set'); tick(); }, fail = () => { if (state.ready) return; state.where = 'none'; state.error = 'Saved briefings and settings did not load. New ones are kept only until you close the page.'; state.ready = true; say('set'); tick(); };
    const once = f => { let first = true; return s => { f(s); if (!s.metadata.fromCache && first) { first = false; done(); } else if (state.ready) say('set'); }; };
    db.collection('desk').limit(10).onSnapshot(once(s => { for (const x of s.docs) { if (x.id === 'settings' && !busy.has('desk/settings')) state.set = sane(x.data().v); if (x.id === 'usage' && !busy.has('desk/usage')) state.use = x.data().v || {}; } }), fail);
    db.collection('briefings').orderBy('made', 'desc').limit(60).onSnapshot(once(s => { for (const x of s.docs) { const b = x.data(); if (b && b.key && !busy.has('briefings/' + b.key)) state.briefs.set(b.key, b); } }), fail); setTimeout(() => { if (!state.ready) fail(); }, 12000);
  }
  const busy = new Map(); async function put(path, value) { // one write at a time for each document, newest value wins
    if (state.where === 'browser') { try { localStorage.setItem(KEY, JSON.stringify({ set: state.set, use: state.use, briefs: list().slice(0, 40) })); } catch (e) { state.error = 'This browser is not letting the page save.'; } return; } if (!state.db) return;
    if (busy.has(path)) { busy.set(path, value); return; } busy.set(path, null); try { await state.db.doc(path).set(clone(value)); state.error = ''; } catch (e) { state.error = e && e.code === 'quota_exceeded' ? 'The page’s storage is full, so new briefings are not being saved.' : 'The last save failed. It tries again next time.'; } const next = busy.get(path); busy.delete(path); if (next) put(path, next);
  }
  const list = () => [...state.briefs.values()].filter(b => b.digest && !b.sample).sort((a, b) => b.made - a.made), saveSet = () => { put('desk/settings', { v: state.set }); rebuild(true); say('set'); }, saveUse = () => { const keep = Object.keys(state.use).sort().slice(-60); state.use = Object.fromEntries(keep.map(k => [k, state.use[k]])); put('desk/usage', { v: state.use }); };

  /* ---- the engine follows the prices, and is rebuilt only when they changed ---- */
  let store = null, mark = '', timer = 0, built = 0; const stamp = s => (s.sample ? 'S' : 'L') + Object.keys(s.bars).map(k => s.bars[k].length).join() + '|' + Object.values(s.quotes).map(q => q.p).join() + '|' + (s.vixBars || []).length + s.vix + '|' + Object.values(s.index || {}).concat(Object.values(s.crypto || {})).map(q => q.p).join() + '|' + (s.earnings || []).length;
  hear.push(k => { if (k === 'set') App.pace(); });
  function take(s, loading) { store = s; state.loading = loading; const gap = state.E && state.E.sample !== !!s.sample ? 0 : loading ? 1500 : 200; if (!timer) timer = setTimeout(() => { timer = 0; rebuild(); }, Math.max(0, built + gap - Date.now())); }
  function rebuild(force) { if (!store) return; const m = stamp(store) + Math.floor(Date.now() / 3e5); /* and every five minutes, so old prices are noticed */ if (m === mark && !force) { say('same'); return; } mark = m; built = Date.now(); try { state.E = Engine.build(store, Date.now(), { weights: state.set.weights }); state.broken = ''; } catch (e) { state.broken = 'The desk could not read these prices.'; console.error(e); } state.tests = null; say('engine'); tick(); }
  const tests = () => { if (!state.tests && state.E) state.tests = Research.validate(state.E); return state.tests; };

  /* ---- briefings ---- */
  const slots = () => Calendar.SLOTS.filter(s => state.set.slots.includes(s[0])), ripe = () => state.E && !state.E.sample && !state.loading; let seen = null;
  function tick() {
    const E = state.E; if (!E) return; if (E.sample) { if (!state.draft || state.draft.data !== E.T.days[E.last]) { state.draft = Briefing.build(E, { slot: Calendar.slot(), watch: state.set.watch }); say('brief'); } return; } if (state.draft) { state.draft = null; say('brief'); } if (!ripe() || !state.ready) return;
    const now = Date.now(), last = list()[0], S = slots(), slot = S.length && Calendar.slot(now, S); if (slot && !state.briefs.has(slot.key)) { const at = S.find(s => s[0] === slot.id)[2]; return make(slot, { late: slot.day !== nyDay(now) || nyClock(now) > at + .25 }); }
    if (!state.set.updates || !last || !Calendar.status('equity', now).open || now - last.made < 18e5) return; const big = Briefing.changes(Briefing.digest(E, state.set.watch), last.digest).filter(c => c.big), hot = big.some(c => /^MARKET_(REGIME|STRESS)/.test(c.code)) || big.length >= 3, sig = big.map(c => c.code).join(); if (!hot) { seen = null; return; } if (!seen || seen.sig !== sig) { seen = { sig, at: now }; return; } if (now - seen.at < 6e4) return; seen = null; // it has to last a minute
    const h = nyClock(now), hm = String(Math.floor(h)).padStart(2, '0') + String(Math.floor(h % 1 * 60)).padStart(2, '0'); make({ key: today() + '-' + hm, day: today(), name: 'Update, ' + new Date(now).toLocaleTimeString('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' }).replace(' ', '').toLowerCase() }, { extra: true });
  }
  function make(slot, o) { if (Date.now() - state.E.now > 6e4) state.E = Engine.build(store, Date.now(), { weights: state.set.weights }); const b = Briefing.build(state.E, { slot, watch: state.set.watch, prev: list()[0] || null, ...o }); state.briefs.set(b.key, b); const u = used(); u.briefings++; const twin = same(b); if (twin) { b.ai = { ...twin.ai, reused: true }; u.reused++; } put('briefings/' + b.key, b); saveUse(); say('brief'); if (state.set.ai.mode === 'auto' && !b.ai && !b.quiet && !document.hidden) explain(b); return b; }
  const same = b => list().find(x => x !== b && x.ai && x.hash === b.hash && !x.ai.reused);

  /* ---- Claude, only ever to put a finished briefing into plain words ---- */
  async function explain(b, again) {
    if (state.asking || !b) return; const u = used(), S = state.set.ai, text = Briefing.prompt(b, S.maxOut), need = Briefing.tokens(text) + S.maxOut; state.aiError = ''; if (b.ai && !again) return; if (Date.now() < state.wait) { state.aiError = 'Claude is busy. Try again in a minute.'; return say('ai'); } const twin = !again && same(b); if (twin) { b.ai = { ...twin.ai, reused: true }; u.reused++; if (!b.sample) put('briefings/' + b.key, b); saveUse(); return say('ai'); }
    const no = Briefing.allow(S, u, need); if (no) { state.aiError = no; return say('ai'); } if (!state.ask) { state.aiError = 'Claude is not available on this page.'; return say('ai'); }
    state.asking = b.key; say('ai'); try { const r = await state.ask(text, { modelTier: 'default' }), out = String(r.text || '').trim(); if (!out) throw new Error('empty'); u.calls++; u.in += Briefing.tokens(text); u.out += Briefing.tokens(out); b.ai = { text: out.slice(0, 4000), at: Date.now(), cut: !!r.truncated }; if (!b.sample) put('briefings/' + b.key, b); }
    catch (e) { u.failed++; if (e && e.code === 'not_granted') { state.ask = null; state.aiError = 'Claude was not allowed for this page. The briefing works without it.'; } else if (e && e.code === 'rate_limited') { state.wait = Date.now() + 12e4; state.aiError = 'Claude is at its limit for now. Try again later.'; } else state.aiError = 'Claude did not answer. The briefing above is complete without it.'; }
    state.asking = null; saveUse(); say('ai');
  }

  /* ---- option prices, only when asked for ---- */
  const num = x => { const n = parseFloat(x); return isFinite(n) ? n : null; }, data = r => { let d = r.payload; if (typeof d === 'string') d = JSON.parse(d); return d.data || d; };
  async function options(sym, day) {
    const api = App.live.api, O = state.opt; if (O.state === 'loading') return; if (!api) { state.opt = { sym, state: 'off' }; return say('opt'); } const turn = state.opt = { sym, day, state: 'loading', days: sym === O.sym ? O.days : null, chain: sym === O.sym ? O.chain : null }; say('opt');
    try {
      if (!turn.days) { const c = data(await api.callTool('Robinhood', 'get_option_chains', { underlying_symbol: sym })).chains.filter(x => (x.expiration_dates || []).length).sort((a, b) => b.expiration_dates.length - a.expiration_dates.length)[0]; if (!c) throw new Error('none'); turn.chain = c.id; turn.days = c.expiration_dates.filter(d => d > today()); }
      if (!turn.day) turn.day = turn.days.find(d => Calendar.between(today(), d) >= 15) || turn.days[0]; const q = store.quotes[sym], spot = q && q.p; if (!spot) throw new Error('spot'); const rows = new Map();
      await Promise.all(['call', 'put'].map(async type => { let cursor, page = 0; do { const d = data(await api.callTool('Robinhood', 'get_option_instruments', { chain_id: turn.chain, expiration_dates: turn.day, type, ...(cursor ? { cursor } : {}) })); let top = 0; for (const x of d.instruments || []) { const k = num(x.strike_price), z = x.quote; top = Math.max(top, k); if (!z || k < spot * .85 || k > spot * 1.15) continue; const r = rows.get(k) || rows.set(k, { k }).get(k); r[type] = { mid: num(z.mark_price), bid: num(z.bid_price), ask: num(z.ask_price), iv: num(z.implied_volatility), delta: num(z.delta), oi: z.open_interest, vol: z.volume, t: Date.parse(z.updated_at) || null }; } cursor = top < spot * 1.15 ? d.next : null; } while (cursor && ++page < 8); }));
      Object.assign(turn, { spot, at: Date.now(), state: 'on', quoted: q.t, rows: [...rows.values()].sort((a, b) => a.k - b.k) }); if (!turn.rows.length) throw new Error('none');
    } catch (e) { Object.assign(turn, { state: 'failed', error: e.message === 'spot' ? 'There is no price for ' + sym + ' yet.' : e.message === 'none' ? 'Robinhood returned no options for ' + sym + '.' : 'Option prices did not load' + (e.code ? ' (' + e.code + ')' : '') + '.' }); } if (state.opt === turn) say('opt');
  }
  /* numbers worked out from the loaded chain. The forward price comes from put-call parity, so no dividend guess is needed */
  function chain(O = state.opt, rate = .04) {
    if (O.state !== 'on') return null; const T = Math.max(.5, (Date.parse(O.day + 'T21:00:00Z') - Date.now()) / 864e5) / 365, full = O.rows.filter(r => r.call && r.put && r.call.mid > 0 && r.put.mid > 0); if (full.length < 5) return null; const near = [...full].sort((a, b) => Math.abs(a.k - O.spot) - Math.abs(b.k - O.spot)).slice(0, 5), F = Q.median(near.map(r => r.k + Math.exp(rate * T) * (r.call.mid - r.put.mid))), iv = (r, side) => Q.impliedVol(r[side].mid, { cp: side === 'call' ? 1 : -1, F, K: r.k, T, r: rate }, Q.black76);
    const list = full.map(r => { const side = r.k >= F ? 'call' : 'put', v = iv(r, side), g = v && Q.black76({ cp: side === 'call' ? 1 : -1, F, K: r.k, T, r: rate, v }); return { k: r.k, call: r.call, put: r.put, side, v, theirs: r[side].iv, delta: g && g.delta, parity: r.call.mid - r.put.mid - Math.exp(-rate * T) * (F - r.k) }; }).filter(r => r.v), atm = [...list].sort((a, b) => Math.abs(a.k - F) - Math.abs(b.k - F))[0], by = (s, d) => list.filter(r => r.side === s).sort((a, b) => Math.abs(Math.abs(a.delta) - d) - Math.abs(Math.abs(b.delta) - d))[0], p = by('put', .25), c = by('call', .25), m = near[0];
    return { T, days: Math.round(T * 365), F, list, atm, skew: p && c ? p.v - c.v : null, put25: p, call25: c, straddle: m.call.mid + m.put.mid, move: atm.v * Math.sqrt(T) * O.spot };
  }

  App.brain = { state, take, on: f => hear.push(f), list, slots, explain, tests, options, chain, used, today, latest: () => state.draft || list()[0] || null, change(f) { f(state.set); state.set = sane(state.set); saveSet(); }, BASE, EVERY,
    /* closed trades by strategy, read from the Great Hall's books. Reading only */
    strategies: () => App.books ? App.books() : [] };
  take(App.state.store, App.live.loading); open(); setInterval(() => { rebuild(); tick(); }, 20000); if (window.claude && claude.use) claude.use('sample').then(s => { state.ask = s; say('ai'); }).catch(() => { });
}
