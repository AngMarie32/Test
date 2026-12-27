// node --test test/   (from the market-city folder)
// The engine runs here without a page, a theme, a network or a language model: that is itself one of the tests.
import { test } from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import vm from 'node:vm';
const ROOT = new URL('..', import.meta.url), read = f => fs.readFileSync(new URL(f, ROOT), 'utf8'), QUANT = ['calendar', 'math', 'instruments', 'feed', 'registry', 'departments', 'engine', 'research', 'briefing'].map(f => 'js/quant/' + f + '.js'), FILES = ['js/strategies.js', 'js/data.js', 'js/sources.js', 'js/alerts.js', ...QUANT];
const box = vm.createContext({ console, Intl }); vm.runInContext(FILES.map(read).join('\n') + ';Object.assign(this,{Q,Calendar,Instruments,Feed,Registry,Departments,Engine,Research,Briefing,sampleStore,nyDay})', box);
const { Q, Calendar, Instruments, Feed, Registry, Departments, Engine, Research, Briefing } = box, { data: { p, x, a }, ref } = JSON.parse(read('test/reference.json')), near = (got, want, tol, what) => assert.ok(Math.abs(got - want) <= tol, `${what}: ${got} is not ${want}`), plain = o => JSON.parse(JSON.stringify(o));
/* a market of invented prices that ends on a chosen day */
function market(end = '2026-12-23', o = {}) {
  const days = []; for (let d = end; days.length < (o.n || 520); d = Calendar.prev(d)) days.unshift(d); let seed = 7; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647, bars = {}, make = (c0, vol, drift) => { let c = c0; return days.map(t => { const op = c * (1 + (r() - .5) * vol * .4); c = op * (1 + drift + (r() + r() + r() - 1.5) * vol); return { t, o: op, c, h: Math.max(op, c) * (1 + r() * vol * .3), l: Math.min(op, c) * (1 - r() * vol * .3), v: 1e6 }; }); };
  for (const s of Instruments.SERIES) bars[s] = make(100, .012, (o.drift || {})[s] || 0); for (const s of o.without || []) delete bars[s]; const v = make(17, .03, 0); return { sample: false, bars, quotes: {}, vixBars: v, vix: v[v.length - 1].c, day: {} };
}
const NOW = Date.parse('2026-12-23T23:30:00Z'), store = market(), E = Engine.build(store, NOW);

test('mathematics agrees with scipy, statsmodels and arch', () => {
  near(Q.adf(p).t, ref.adf_p, 1e-8, 'ADF random walk'); near(Q.adf(x).t, ref.adf_x, 1e-8, 'ADF reverting'); near(Q.kpss(p).stat, ref.kpss_p, 1e-9, 'KPSS'); near(Q.kpss(x).stat, ref.kpss_x, 1e-9, 'KPSS'); near(Q.coint(a, p).t, ref.coint, 1e-6, 'Engle-Granger'); near(Q.coint(a, p).hedge, ref.hedge, 1e-9, 'hedge ratio'); near(Q.spearman(p.slice(0, 200), a.slice(0, 200)), ref.spear, 1e-9, 'Spearman');
  [-3.1, -.4, .7, 2.5].forEach((v, i) => near(Q.cdf(v), ref.cdf[i], 1e-12, 'normal')); let k = 0; for (const cp of [1, -1]) for (const K of [90, 100, 115]) for (const T of [.1, 1]) near(Q.bsm({ cp, S: 100, K, T, r: .05, q: .02, v: .2 }).price, ref.bs[k++], 1e-9, 'Black-Scholes'); const g = Q.garch(Q.logret(p)); near(g.persistence, ref.garch[2] + ref.garch[3], .02, 'GARCH persistence');
});
test('option models agree with each other and with parity', () => {
  const o = { S: 100, K: 105, T: .5, r: .04, v: .25 }, c = Q.bsm({ ...o, cp: 1, q: .01 }), u = Q.bsm({ ...o, cp: -1, q: .01 }); near(Q.parityGap({ call: c.price, put: u.price, ...o, q: .01 }), 0, 1e-10, 'parity'); const h = 1e-3, up = Q.bsm({ ...o, S: 100 + h, cp: 1, q: .01 }).price, dn = Q.bsm({ ...o, S: 100 - h, cp: 1, q: .01 }).price; near(c.delta, (up - dn) / (2 * h), 1e-6, 'delta'); near(c.gamma, (up - 2 * c.price + dn) / h ** 2, 1e-4, 'gamma'); near(c.vega, (Q.bsm({ ...o, cp: 1, q: .01, v: .2501 }).price - Q.bsm({ ...o, cp: 1, q: .01, v: .2499 }).price) / .02, 1e-5, 'vega');
  near(Q.black76({ F: 100 * Math.exp(.03 * .5), K: 105, T: .5, r: .04, v: .25 }).price, c.price, 1e-9, 'Black-76 on the forward'); near(Q.garmanKohlhagen({ ...o, rf: .01 }).price, c.price, 1e-12, 'Garman-Kohlhagen'); near(Q.binomial({ ...o, cp: 1, q: 0, n: 400 }).price, Q.bsm({ ...o, cp: 1 }).price, .02, 'tree without dividends'); assert.ok(Q.binomial({ ...o, cp: -1, K: 130 }).price >= Q.bsm({ ...o, cp: -1, K: 130 }).price, 'early exercise is never worth less');
  near(Q.impliedVol(c.price, { ...o, cp: 1, q: .01 }), .25, 1e-7, 'implied volatility'); assert.equal(Q.impliedVol(-1, { ...o, cp: 1 }), null); near(Q.bond({ coupon: .05, y: .05, years: 10 }).price, 100, 1e-9, 'par bond');
});
test('indicators on series with a known answer', () => {
  const up = Array.from({ length: 80 }, (_, i) => 100 + i); near(Q.linreg(up, 20).r2 ? Q.linreg(up, 20).r2[79] : 0, 1, 1e-12, 'R²'); assert.equal(Q.efficiency(up, 20)[79], 1); assert.equal(Q.zscore(up, 20)[5], null); near(Q.pctRank(up, 50)[79], 1, 1e-12, 'rank'); const flat = Array(80).fill(5); assert.equal(Q.efficiency(flat, 20)[79], 0); const gap = [...up]; gap[70] = null; assert.equal(Q.linreg(gap, 20).slope[79], null, 'a hole gives no number, not a wrong one'); const m = Q.markov([0, 0, 1, 1, 1, 0], 2); assert.deepEqual(plain(m.counts), [[1, 1], [1, 2]]);
});
test('New York trading calendar', () => {
  assert.deepEqual([...Calendar.holidays(2026).keys()].sort(), ['2026-01-01', '2026-01-19', '2026-02-16', '2026-04-03', '2026-05-25', '2026-06-19', '2026-07-03', '2026-09-07', '2026-11-26', '2026-12-25']); assert.ok(Calendar.holidays(2027).has('2027-07-05')); assert.equal(Calendar.closesAt('2026-12-24'), 13); assert.equal(Calendar.closesAt('2026-12-23'), 16); assert.equal(Calendar.tradingDay('2026-12-26'), false);
  const at = s => Calendar.slot(Date.parse(s)); assert.equal(at('2026-12-23T12:00:00Z').key, '2026-12-23-0700'); assert.equal(at('2026-12-23T11:59:00Z').key, '2026-12-22-1900'); assert.equal(at('2026-12-23T15:30:00Z').key, '2026-12-23-1030'); assert.equal(at('2026-12-27T17:00:00Z').key, '2026-12-24-1900', 'no briefing on a weekend or holiday'); assert.equal(at('2026-07-15T11:00:00Z').key, '2026-07-15-0700', 'summer time'); assert.deepEqual(plain(Calendar.SLOTS.map(s => s[2])), [7, 9, 10.5, 15, 19]);
  const f = (id, d) => { const c = Instruments.front(Instruments.get(id), d); return c.code; }; assert.equal(f('NQ', '2026-12-27'), 'NQH2027'); assert.equal(f('CL', '2026-12-27'), 'CLG2027'); assert.equal(Instruments.front(Instruments.get('GC'), '2026-12-27').notice, true, 'gold shows first notice, not a last day');
});
test('each instrument is described fully', () => {
  for (const x of Instruments.LIST) { assert.ok(x.id && x.name && Instruments.CLASSES[x.cls] && x.series && x.session, x.id); assert.ok(x.series === 'VIX' || Instruments.SERIES.includes(x.series), x.id + ' has no price source'); if (x.cls === 'index-future') assert.ok(x.pv && x.tick, x.id); } for (const id of ['NQ', 'MNQ', 'ES', 'MES', 'GC', 'MGC', 'YM', 'MYM', 'RTY', 'M2K', 'CL', 'MCL', 'SI', 'XAUUSD', 'XAGUSD', 'EURUSD', 'SPY', 'QQQ', 'IWM', 'BTC', 'ETH']) assert.ok(Instruments.get(id), id); assert.equal(Instruments.get('NQ').pv, 20); assert.equal(Instruments.find('MNQ 03-27').id, 'MNQ');
});
test('models are only offered where they fit', () => {
  for (const m of Registry.LIST) for (const k of ['id', 'name', 'classes', 'assumptions', 'limits', 'inputs', 'optional', 'frame', 'update', 'calibrate', 'cost', 'out', 'version', 'quality', 'status']) assert.ok(m[k] !== undefined, `${m.id} lacks ${k}`); const ok = (m, id) => Registry.eligible(m, Instruments.get(id), E.T); assert.equal(ok('bsm', 'EURUSD').ok, false); assert.equal(ok('black76', 'NQ').ok, false, 'futures options are not connected'); assert.match(ok('black76', 'NQ').why, /./); assert.equal(ok('garch', 'VIX').ok, false); assert.equal(ok('z', 'NQ').ok, true); for (const m of Registry.LIST.filter(y => y.status === 'planned')) assert.equal(ok(m, 'SPY').ok, false);
  const young = Engine.build(market('2026-12-23', { n: 70 }), NOW); assert.match(Registry.eligible('garch', Instruments.get('SPY'), young.T).why, /needs 400 days, has 70/);
});
test('nine departments, each with the full schema and scores in range', () => {
  assert.deepEqual(plain(Departments.LIST.map(d => d.id)).sort(), ['credit', 'currencies', 'energy', 'equities', 'fixed', 'global', 'macro', 'metals', 'volatility']);
  for (const d of E.depts()) { for (const k of ['regime', 'scores', 'supporting', 'against', 'flags', 'changes', 'confidence', 'data', 'day', 'version', 'evidence']) assert.ok(k in d, d.id + ' lacks ' + k); const s = d.scores; for (const k of ['lead', 'risk', 'momentum']) assert.ok(s[k] >= -100 && s[k] <= 100, d.id + k); for (const k of ['stress', 'reversion', 'expansion']) assert.ok(s[k] >= 0 && s[k] <= 100, d.id + k); assert.ok(d.confidence >= 0 && d.confidence <= 100); }
});
test('departments stand alone: one losing its data leaves the rest unchanged', () => {
  const T = Engine.build(market('2026-12-23', { without: ['UNG', 'UGA', 'BNO', 'USO', 'XLE'] }), NOW), e = T.dept('energy'), g = T.dept('volatility'); assert.ok(!e.regime || e.confidence < 60, 'energy says it lacks data'); assert.equal(g.scores.risk, E.dept('volatility').scores.risk); assert.ok(e.data.missing.includes('USO')); const cl = T.profile('CL'); assert.ok(!cl.state && cl.empty, 'no reading without prices'); assert.equal(Engine.build({ sample: false, bars: {}, quotes: {} }, NOW), null, 'no prices, no engine, no error');
});
test('shared evidence is counted once', () => {
  const p = E.profile('GC'); assert.equal(new Set(p.groups.map(g => g.group)).size, p.groups.length); assert.ok(p.groups.some(g => g.shared > 1), 'some departments do rest on the same thing'); const w = p.groups.reduce((a, g) => a + g.w, 0); near(100 * p.groups.reduce((a, g) => a + g.push, 0) / w, p.direction, 1e-6, 'the groups explain the direction');
});
test('direction and risk are separate, and disagreement is kept', () => {
  const p = E.profile('ES'); assert.ok('volatility' in p.scores && 'stress' in p.scores && 'event' in p.scores); assert.ok(p.direction >= -100 && p.direction <= 100); assert.ok(Array.isArray(p.conflicts)); const o = E.overall(); assert.equal(o.agree.length + o.against.length + o.neutral.length, 9);
});
test('weights can be changed, and only change the market they belong to', () => {
  const W = Engine.build(store, NOW, { weights: { GC: { metals: 0, currencies: 1 } } }); assert.notEqual(W.profile('GC').direction, E.profile('GC').direction); assert.equal(W.profile('NQ').direction, E.profile('NQ').direction); assert.equal(W.profile('MGC').direction, W.profile('GC').direction, 'a micro follows its full-size contract');
});
test('no look ahead: yesterday’s reading does not change when today arrives', () => {
  const cut = { ...store, bars: Object.fromEntries(Object.entries(store.bars).map(([k, v]) => [k, v.slice(0, -1)])), vixBars: store.vixBars.slice(0, -1) }, Y = Engine.build(cut, NOW - 864e5), i = E.T.full - 2; for (const d of Departments.LIST) { near(Y.R[d.id].risk[i], E.R[d.id].risk[i], 1e-9, d.id); assert.equal((Y.R[d.id].regime[i] || [])[0], (E.R[d.id].regime[i] || [])[0]); }
});
test('old prices give no ratings and no ideas', () => {
  const late = Date.parse('2026-12-30T16:00:00Z'), S = Engine.build(store, late), p = S.profile('NQ'); assert.equal(p.fresh.state, 'stale'); assert.ok(p.styles.every(s => s.score == null)); const b = Briefing.build(S, { slot: Calendar.slot(late), watch: ['NQ', 'ES'] }); assert.equal(b.stale, true); assert.equal(b.watch.length, 0); assert.ok(b.instruments.every(q => !q.style));
  const open = Date.parse('2026-12-24T15:00:00Z'), old = { ...store, quotes: { SPY: { p: 100, prev: 100, t: open - 45 * 6e4 } } }; assert.equal(Engine.build(old, open).profile('ES').fresh.state, 'stale', 'a 45 minute old price in an open market is old');
});
test('briefings hold every part, mark what is unproven, and work without a language model', () => {
  const b = Briefing.build(E, { slot: Calendar.slot(NOW), watch: ['NQ', 'GC', 'CL'] }); for (const k of ['headline', 'summary', 'changes', 'developments', 'consensus', 'events', 'instruments', 'watch', 'risks', 'invalid', 'quality', 'codes', 'hash']) assert.ok(k in b, k); for (const l of [...b.summary, ...b.watch, ...b.risks, ...b.invalid, ...b.quality]) assert.ok(['fact', 'estimate', 'idea'].includes(l.kind)); assert.ok(b.watch.every(l => l.kind === 'idea')); assert.ok(!/\b(buy|sell) (now|at)\b|guarantee/i.test(JSON.stringify(b))); assert.ok(JSON.stringify(b).length < 20000);
  const again = Briefing.build(E, { slot: { ...Calendar.slot(NOW), key: 'later' }, watch: ['NQ', 'GC', 'CL'], prev: b }); assert.equal(again.hash, b.hash, 'nothing new, so an old explanation can be reused'); assert.equal(again.quiet, true); assert.equal(again.changes.length, 0);
});
test('slow models are fitted once for each finished day', () => {
  const m = Registry.get('garch'), a = Engine.build(store, NOW), t0 = performance.now(); assert.match(m.read(a.f, 'SPY', a.T.full - 1), /for the next day/); const first = performance.now() - t0, again = Engine.build({ ...store, quotes: { SPY: { p: 101, prev: 100, t: NOW } } }, NOW), t1 = performance.now(); assert.equal(m.read(again.f, 'SPY', 0), m.read(a.f, 'SPY', 0)); assert.ok(performance.now() - t1 < Math.max(4, first / 3), 'a new price does not refit');
});
test('AI spending limits', () => {
  const set = plain(Briefing.DEFAULT), use = plain(Briefing.blank('2026-12-23')); assert.equal(set.mode, 'ask', 'never by itself unless switched on'); assert.ok(!Briefing.allow(set, use, 900)); assert.match(Briefing.allow({ ...set, mode: 'off' }, use, 1), /off/); assert.match(Briefing.allow(set, { ...use, calls: set.calls }, 1), /limit/); assert.match(Briefing.allow(set, { ...use, in: set.tokens }, 1), /limit/); assert.match(Briefing.allow({ ...set, cost: .001 }, { ...use, out: 1000 }, 1), /limit/); near(Briefing.cost({ in: 1e6, out: 1e6 }, { inRate: 5, outRate: 25 }), 30, 1e-9, 'cost');
  const t = Briefing.prompt(Briefing.build(E, { slot: Calendar.slot(NOW), watch: ['NQ', 'ES', 'GC', 'CL', 'EURUSD', 'BTC'] })); assert.ok(Briefing.tokens(t) < 900, 'the prompt stays small: ' + Briefing.tokens(t)); assert.ok(!/bars|\[\d+\.\d+,/.test(t), 'no raw prices');
});
test('research: luck is not called skill, and trades see only the day before', () => {
  let s = 3; const r = () => (s = (s * 48271) % 2147483647) / 2147483647, c = [100]; for (let i = 1; i < 600; i++) c.push(c[i - 1] * (1 + (r() - .5) * .02)); const list = Research.correct(Array.from({ length: 20 }, () => Research.track(c.map(() => (r() - .5) * 200), c))); assert.ok(list.filter(t => Research.verdict(t)[1] === 'up').length <= 1); const ahead = c.map((v, i) => c[i + 6] ? Math.log(c[i + 6] / c[i + 1]) * 1e4 : null), [good] = Research.correct([Research.track(ahead, c)]); assert.ok(good.ic > .99, 'and a perfect signal is found');
  const day = '2026-12-22', at = Date.parse(day + 'T15:00:00Z'), one = Research.strategy(E, [{ from: at, at: at + 36e5, pnl: 100, side: 'Long' }], 'NQ'); assert.equal(one.n, 1); assert.equal(one.held.all, 36e5); assert.ok(one.rows.some(x => x.name === 'Opened in the morning')); assert.ok(!one.rows.some(x => x.group === 'news'), 'days before the calendar starts are left out'); assert.ok(one.rows.every(x => x.verdict[1] !== 'up'), 'one trade proves nothing');
});
test('the engine knows nothing about themes, the page, orders or language models', () => {
  for (const f of QUANT) { const s = read(f).replace(/\/\*[\s\S]*?\*\//g, ''); assert.ok(!/\bdocument\.|\bwindow\.|localStorage|THREE\.|\bWorld\.|\bfetch\(|claude\.use|setTheme|wizard|\bspy headquarters/i.test(s), f); }
  const page = fs.readdirSync(new URL('js/', ROOT)).filter(f => f.endsWith('.js')).map(f => read('js/' + f)).join('\n'); assert.ok(!/place_\w*order|cancel_\w*order|review_\w*order|exercise_option|preview_crypto_order/.test(page), 'no order tool anywhere'); for (const t of page.matchAll(/watch\('[^']*',\s*'(\w+)'|callTool\('Robinhood',\s*'(\w+)'/g)) assert.match(t[1] || t[2], /^get_/);
  const brain = read('js/brain.js') + read('js/desk.js'); assert.ok(!/change_village|\.trades\.push|App\.books\s*=/.test(brain), 'the desk never writes to strategies');
});
