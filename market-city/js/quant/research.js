/* Tests of the city's own readings. Every test uses only what was known on the day, splits history into an early
   and a late half, and corrects for how many things were tested. Nothing here changes a setting by itself. */
const Research = (() => {
  const VERSION = '1.0', erf = z => 2 * (1 - Q.cdf(Math.abs(z)));
  /* score on day i against the move from the next day's close, h days on. Steps of h days, so results do not overlap */
  function track(score, close, h = 5, sign = 1, full = close.length) {
    const a = [], b = [], day = []; for (let i = 0; i + h + 1 < full; i += h) if (score[i] != null && close[i + 1] != null && close[i + 1 + h] != null) { a.push(score[i]); b.push(sign * Math.log(close[i + 1 + h] / close[i + 1])); day.push(i); }
    const n = a.length; if (n < 24) return { n, short: true }; const ic = Q.spearman(a, b), m = n >> 1, early = Q.spearman(a.slice(0, m), b.slice(0, m)), late = Q.spearman(a.slice(m), b.slice(m)), t = ic * Math.sqrt((n - 2) / Math.max(1e-9, 1 - ic * ic)), up = b.filter(x => x > 0).length;
    const bucket = f => { const l = b.filter((_, i) => f(a[i])); return { n: l.length, ...Q.beta(l.filter(x => x > 0).length, l.length), avg: l.length ? Q.mean(l) : null }; };
    /* chances learned in the early half, scored on the late half against simply guessing the usual rate */
    const edge = 15, side = x => x > edge ? 2 : x < -edge ? 0 : 1, rate = [0, 1, 2].map(k => { const l = b.slice(0, m).filter((_, i) => side(a[i]) === k); return Q.beta(l.filter(x => x > 0).length, l.length).p; }), base = Q.beta(b.slice(0, m).filter(x => x > 0).length, m).p, y = b.slice(m).map(x => +(x > 0)), skill = 1 - Q.brier(a.slice(m).map(x => rate[side(x)]), y) / Q.brier(y.map(() => base), y);
    return { n, ic, early, late, p: erf(t), up: up / n, high: bucket(x => x > edge), mid: bucket(x => Math.abs(x) <= edge), low: bucket(x => x < -edge), skill, h };
  }
  /* Benjamini-Hochberg: how many of the good looking results are likely to be luck */
  function correct(list) { const l = list.filter(x => x.p != null).sort((a, b) => a.p - b.p), m = l.length; let min = 1; for (let i = m - 1; i >= 0; i--) { min = Math.min(min, l[i].p * m / (i + 1)); l[i].q = min; } return list; }
  const verdict = r => r.short ? ['Too little history', 'none'] : r.q < .1 && Math.sign(r.early) === Math.sign(r.late) && r.ic > 0 && r.skill > 0 ? ['Holding up so far', 'up'] : r.q < .1 && r.ic < 0 ? ['Points the wrong way', 'down'] : Math.sign(r.early) !== Math.sign(r.late) ? ['Changes between halves', 'flat'] : ['Not proven', 'flat'];

  function validate(E, ids = ['ES', 'NQ', 'RTY', 'GC', 'CL', 'EURUSD', 'USDJPY', 'TLT', 'BTC', 'NVDA']) {
    const T = E.T, out = [], days = 5; for (const id of ids) { const x = Instruments.get(id), dir = E.direction(x), c = E.f.close(x.series); if (dir) out.push({ kind: 'Instrument lean', id, name: x.name, against: x.flip ? x.series + ' reversed' : x.series, ...track(dir, c, days, x.flip ? -1 : 1, T.full) }); }
    for (const d of Departments.LIST) { const r = E.R[d.id], own = !d.lead0.includes('/') && d.main === 'lead', sym = own ? d.lead0 : 'SPY'; out.push({ kind: 'Department', id: d.id, name: d.name, against: sym, ...track(own ? r.lead : r.risk, E.f.close(sym), days, 1, T.full) }); } out.push({ kind: 'Whole market', id: 'market', name: 'Overall risk score', against: 'SPY', ...track(E.market.risk, E.f.close('SPY'), days, 1, T.full) });
    correct(out); out.forEach(r => r.verdict = verdict(r)); return out;
  }
  /* how long states last, from day-to-day changes */
  function states(E, id) { const r = E.R[id].regime, names = [...new Set(r.filter(Boolean).map(x => x[0]))], words = Object.fromEntries(r.filter(Boolean).map(x => [x[0], x[1]])), m = Q.markov(r.map(x => x ? names.indexOf(x[0]) : null), names.length); return names.map((k, i) => ({ id: k, word: words[k], days: m.counts[i].reduce((a, b) => a + b, 0), stay: m.p[i][i], lasts: m.stay[i] })).sort((a, b) => b.days - a.days); }

  /* pairs worth testing for a stable gap; chosen for a reason, before looking at the results */
  const PAIRS = [['GLD', 'SLV'], ['SPY', 'RSP'], ['QQQ', 'XLK'], ['USO', 'BNO'], ['USO', 'XLE'], ['HYG', 'JNK'], ['LQD', 'IEF'], ['EFA', 'VGK'], ['EEM', 'FXI'], ['FXE', 'FXF'], ['FXA', 'FXC'], ['IBIT', 'ETHA'], ['XLF', 'KRE'], ['SMH', 'NVDA']];
  function pairs(E, list = PAIRS, n = 250) {
    const f = E.f, full = E.T.full, out = []; for (const [a, b] of list) { const x = f.close(a), y = f.close(b); if (!x || !y) continue; const A = x.slice(full - n, full), B = y.slice(full - n, full); if (A.concat(B).some(v => v == null)) continue; const la = A.map(Math.log), lb = B.map(Math.log), r = Q.coint(la, lb); if (!r) continue; const h = Q.hurst(r.spread), k = Q.kalman(la, lb), need = r.crit[1] - .5; out.push({ a, b, t: r.t, crit: r.crit[5], hedge: r.hedge, now: k.beta[k.beta.length - 1], half: r.halfLife, z: r.z, hurst: h, spread: r.spread.map(v => v * 100), state: r.t < need ? ['Stable gap', 'up'] : r.t < r.crit[5] ? ['Weak evidence', 'flat'] : ['No stable gap', 'none'] }); }
    return out.sort((p, q) => p.t - q.t);
  }

  /* closed trades of one strategy, split by what the market looked like at the last close before each trade */
  function strategy(E, trades, market) {
    const x = Instruments.find(market); if (!x) return { market, x: null }; const T = E.T, days = T.days, rows = []; for (const t of trades) { const day = nyDay(t.from || t.at); let i = T.full - 1; while (i >= 0 && days[i] >= day) i--; if (i < 60) continue; const p = E.profile(x, i); if (!p || !p.state) continue; const h = t.from ? nyClock(t.from) : null, ev = day >= Calendar.COVERED[0]; rows.push({ pnl: t.pnl, at: t.at, held: t.from && t.at > t.from ? t.at - t.from : null, time: h == null ? null : h >= 9.5 && h < 12 ? 'Opened in the morning' : h >= 12 && h < 16 ? 'Opened in the afternoon' : 'Opened outside stock hours', news: !ev ? null : Calendar.events(day, 0).some(e => e.level === 3) ? 'Major news day' : 'No major news', trend: p.scores.trend >= 50 ? 'Orderly trend' : p.scores.chop >= 60 ? 'Choppy' : 'In between', vol: p.scores.volatility >= 65 ? 'High volatility' : p.scores.volatility <= 35 ? 'Low volatility' : 'Usual volatility', market: E.market.risk[i] == null ? null : E.market.risk[i] >= 10 ? 'Risk-on market' : E.market.risk[i] <= -10 ? 'Risk-off market' : 'Mixed market', side: !t.side ? null : (t.side === 'Long' ? 1 : -1) * p.direction > 8 ? 'With the lean' : (t.side === 'Long' ? 1 : -1) * p.direction < -8 ? 'Against the lean' : null }); }
    const all = tradeStats(rows), out = []; for (const k of ['trend', 'vol', 'market', 'side', 'time', 'news']) for (const name of [...new Set(rows.map(r => r[k]).filter(Boolean))]) { const l = rows.filter(r => r[k] === name), s = tradeStats(l), rest = rows.filter(r => r[k] && r[k] !== name), sd = l.length > 2 ? Q.sd(l.map(r => r.pnl)) : 0, sd2 = rest.length > 2 ? Q.sd(rest.map(r => r.pnl)) : 0, se = Math.sqrt(sd * sd / l.length + sd2 * sd2 / (rest.length || 1)), half = l.length >> 1; out.push({ group: k, name, n: l.length, win: s.win, range: Q.beta(l.filter(r => r.pnl > 0).length, l.length, 1, 1), pf: s.pf, exp: s.exp, dd: s.dd, early: half ? Q.mean(l.slice(0, half).map(r => r.pnl)) : null, late: half ? Q.mean(l.slice(half).map(r => r.pnl)) : null, p: l.length >= 15 && rest.length >= 15 && se ? erf((s.exp - Q.mean(rest.map(r => r.pnl))) / se) : null }); }
    const mid = f => { const l = rows.filter(r => r.held && f(r)).map(r => r.held); return l.length ? Q.median(l) : null; }, held = mid(() => true) && { all: mid(() => true), win: mid(r => r.pnl > 0), loss: mid(r => r.pnl < 0) };
    correct(out); for (const r of out) r.verdict = r.n < 30 ? ['Too few trades', 'none'] : r.q != null && r.q < .1 && Math.sign(r.early) === Math.sign(r.late) ? r.exp > all.exp ? ['Stronger here', 'up'] : ['Weaker here', 'down'] : ['No clear difference', 'flat']; return { x, n: rows.length, skipped: trades.length - rows.length, all, held, rows: out, now: E.profile(x) };
  }
  return { track, correct, verdict, validate, states, pairs, PAIRS, strategy, VERSION };
})();
