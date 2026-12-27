/* The shared data layer. Providers say what they can give; everything else asks this file.
   One table of days, one copy of each series, each indicator worked out once. */
const Feed = (() => {
  /* what each kind of data needs, and what is connected now. state: on, proxy, manual or off */
  const SOURCES = [
    ['US stocks and funds, daily and 5 minute bars', 'on', 'Robinhood', 'One request covers every symbol.'], ['US stock and fund quotes', 'on', 'Robinhood', 'Refreshed as often as you choose below, more often in a room.'], ['SPX, NDX, Dow and VIX levels', 'on', 'Robinhood', 'The Russell 2000 index is restricted, so IWM stands in.'], ['VIX daily history', 'on', 'Robinhood', ''], ['Stock and fund options, with implied volatility and Greeks', 'on', 'Robinhood', 'Loaded when you ask for them.'], ['Bitcoin and Ether spot prices', 'on', 'Robinhood', 'Prices only. IBIT and ETHA supply the history.'], ['Company earnings dates', 'on', 'Robinhood', 'Large companies.'],
    ['Fed, CPI, jobs and PPI dates', 'manual', 'federalreserve.gov, bls.gov', 'Dates through December 2027 are built in. Results and surprises are not connected.'],
    ['Futures and micros', 'proxy', 'Funds', 'Needs CME prices, for example from NinjaTrader, Databento or Polygon.'], ['Currency pairs', 'proxy', 'Currency funds', 'Needs a currency price source, for example OANDA or Polygon.'], ['Gold, silver, copper, crude and gas', 'proxy', 'Commodity funds', 'Needs futures prices.'], ['Treasury yields', 'proxy', 'Bond funds', 'FRED or Treasury.gov would supply real yields and curve points.'], ['Credit spreads', 'proxy', 'HYG, LQD and JNK against IEF', 'FRED has the ICE spread series.'],
    ['Perpetual funding, open interest and liquidations', 'off', 'None', 'Needs an exchange feed such as Coinbase, Binance or Coinglass.'], ['Futures and currency options', 'off', 'None', 'Needs CME option prices.'], ['VIX futures curve, VVIX and SKEW', 'off', 'None', 'VIXY against VIXM is used as a rough curve.'], ['Economic results against forecasts', 'off', 'None', 'Needs a calendar source such as Trading Economics.'], ['Order book depth and spreads', 'off', 'None', 'Liquidity uses daily dollar volume only.']
  ];
  const usable = r => !!r && r.length > 2;

  /* store: { bars, quotes, vixBars, vix, sample } -> one aligned table. A live quote adds a provisional last day. */
  function table(store, now = Date.now()) {
    const spine = store.bars.SPY; if (!usable(spine)) return null; const days = spine.map(b => b.t), today = nyDay(now), q0 = store.quotes.SPY, live = !store.sample && q0 && q0.t && nyDay(q0.t) > days[days.length - 1] && nyDay(q0.t) === today ? today : null; if (live) days.push(live);
    const at = new Map(days.map((d, i) => [d, i])), n = days.length, col = {}, full = live ? n - 1 : n;
    const load = (sym, bars, q) => { if (!usable(bars)) return; const s = { o: Array(n).fill(null), h: Array(n).fill(null), l: Array(n).fill(null), c: Array(n).fill(null), v: Array(n).fill(null) }; for (const b of bars) { const i = at.get(b.t); if (i === undefined) continue; s.o[i] = b.o; s.h[i] = b.h; s.l[i] = b.l; s.c[i] = b.c; s.v[i] = b.v || null; } for (let i = 1, gap = 0; i < full; i++) { if (s.c[i] != null) { gap = 0; continue; } if (s.c[i - 1] != null && ++gap <= 3) for (const k of 'ohlc') s[k][i] = s.c[i - 1]; } if (live) s.c[n - 1] = q && nyDay(q.t) === live ? q.p : s.c[n - 2]; s.last = bars[bars.length - 1].t; s.q = q || null; col[sym] = s; };
    for (const k in store.bars) load(k, store.bars[k], store.quotes[k]); if (usable(store.vixBars)) load('VIX', store.vixBars, store.vix ? { p: store.vix, t: q0 && q0.t } : null); return { days, n, full, live, col, sample: !!store.sample, now };
  }

  /* indicators by name, each worked out once per table and shared by every department and profile */
  function features(T) {
    const memo = new Map(), stats = { made: 0, reused: 0 }, whole = a => T.full === T.n ? a : a.slice(0, T.full), pad = r => { if (T.full === T.n) return r; if (Array.isArray(r)) return [...r, r[r.length - 1]]; const o = {}; for (const k in r) o[k] = [...r[k], r[k][r[k].length - 1]]; return o; };
    const bars = s => { const b = T.col[s]; return b && { o: whole(b.o), h: whole(b.h), l: whole(b.l), c: whole(b.c), v: whole(b.v) }; };
    const once = (key, fn) => { if (memo.has(key)) { stats.reused++; return memo.get(key); } stats.made++; const v = fn(); memo.set(key, v); return v; };
    /* 'A/B' is the ratio of two series */
    const close = s => once('c:' + s, () => { if (s.includes('/')) { const [a, b] = s.split('/'); return T.col[a] && T.col[b] ? Q.ratio(T.col[a].c, T.col[b].c) : null; } return T.col[s] ? T.col[s].c : null; });
    const C = (name, s, fn) => once(name + ':' + s, () => { const c = close(s); return c && fn(c); }), B = (name, s, fn) => once(name + ':' + s, () => { const b = bars(s); return b && pad(fn(b)); });
    const f = {
      close, bars, stats, T, once,
      ret: s => C('ret', s, Q.logret), z: (s, n = 20) => C('z' + n, s, c => Q.zscore(c, n)), robust: s => C('rz', s, c => Q.robustZ(c, 60)), roc: (s, n) => C('roc' + n, s, c => Q.roc(c, n)), ema: (s, n) => C('ema' + n, s, c => Q.ema(c, n)), er: (s, n = 20) => C('er' + n, s, c => Q.efficiency(c, n)), persist: s => C('per', s, c => Q.persistence(c, 20)),
      reg: (s, n = 40) => C('reg' + n, s, c => Q.linreg(c.map(x => x == null ? null : Math.log(x)), n)), macd: s => C('macd', s, c => Q.macd(c)), rank: (s, n = 252) => C('rank' + n, s, c => Q.pctRank(c, n)), hv: (s, n = 20) => C('hv' + n, s, c => Q.realized(c, n)), ewma: s => C('ewma', s, c => Q.ewmaVol(c)),
      atr: s => B('atr', s, b => Q.atr(b)), adx: s => B('adx', s, b => Q.adx(b)), don: (s, n = 20) => B('don' + n, s, b => Q.donchian(b, n)), sq: s => B('sq', s, b => Q.squeezeRatio(b)), yz: s => B('yz', s, b => Q.yangZhang(b)), park: s => B('park', s, b => Q.parkinson(b)), gk: s => B('gk', s, b => Q.garmanKlass(b)), rs: s => B('rs', s, b => Q.rogersSatchell(b)),
      volRank: s => once('volrank:' + s, () => { const v = f.yz(s) || f.hv(s); return v && Q.pctRank(v, 252); }), sqRank: s => once('sqrank:' + s, () => { const v = f.sq(s); return v && Q.pctRank(v, 126); }), accel: s => once('accel:' + s, () => { const a = f.hv(s, 5), b = f.hv(s, 20); return a && b && Q.ratio(a, b); }),
      dollars: s => once('dollars:' + s, () => { const b = bars(s); return b && b.v.some(x => x) ? pad(Q.avg(b.c.map((c, i) => c == null || b.v[i] == null ? null : c * b.v[i]), 20)) : null; }), corr: (a, b, n = 63) => once(`corr${n}:${a}:${b}`, () => { const x = f.ret(a), y = f.ret(b); return x && y && Q.corr(x, y, n); }),
      /* one shared trend score per series, -1 to 1: four views of the same prices, averaged so they count once */
      trend: s => once('trend:' + s, () => { const c = close(s); if (!c) return null; const e20 = f.ema(s, 20), e50 = f.ema(s, 50), v = f.hv(s, 60), r = f.roc(s, 63), g = f.reg(s, 40), g2 = f.reg(s, 100).slope; return c.map((x, i) => { if (x == null || e50[i] == null || !v[i] || r[i] == null || g.slope[i] == null || g2[i] == null) return null; const d = v[i] / Math.sqrt(252); return Q.mean([Q.clamp(Math.log(x / e50[i]) / (d * 6)), Q.clamp(Math.log(e20[i] / e50[i]) / (d * 3.5)), Q.clamp(r[i] / (d * 12)), Q.clamp(g.slope[i] * Math.sqrt(g.r2[i]) / (d * .18))]); }); }),
      fast: s => once('fast:' + s, () => { const r = f.roc(s, 5), v = f.hv(s, 60); return r && v && r.map((x, i) => x == null || !v[i] ? null : Q.clamp(x / (v[i] / Math.sqrt(252) * Math.sqrt(5) * 1.6))); })
    }; return f;
  }

  /* how far a price can be trusted right now */
  function freshness(T, sym, session = 'equity', now = Date.now(), q) {
    const s = T && T.col[sym]; if (!s) return { state: 'missing', word: 'No data' }; if (T.sample) return { state: 'sample', word: 'Sample prices, not live' }; q = q || s.q; const open = Calendar.status(session, now).open, day = nyDay(now), due = Calendar.tradingDay(day) && nyClock(now) >= 20 ? day : Calendar.prev(day), age = q && q.t ? (now - q.t) / 6e4 : Infinity;
    if (Calendar.between(s.last, due) > 1) return { state: 'stale', word: 'Prices stop at ' + s.last }; if (Calendar.status('equity', now).open) return age <= 30 ? { state: 'live', word: 'Live' } : { state: 'stale', word: 'Last price is ' + (isFinite(age) ? Math.round(age) + ' min old' : 'from ' + s.last) };
    return { state: 'closed', word: open && session !== 'equity' ? 'Fund closed, market open' : 'Market closed', gap: open && session !== 'equity' };
  }
  /* sample prices for everything the city's own sample does not cover: seeded, invented, never market history */
  function sample(store) {
    const base = store.bars.SPY, FROM = { DIA: ['SPY', .8], RSP: ['SPY', .85], SMH: ['QQQ', 1.5], XLK: ['QQQ', 1], XLF: ['SPY', .9], XLU: ['TLT', .5], XLY: ['SPY', 1.1], XLP: ['SPY', .4], KRE: ['IWM', 1], SLV: ['GLD', 1.5], PPLT: ['GLD', .9], DBB: ['CPER', .8], DBC: ['USO', .5], BNO: ['USO', .95], UGA: ['USO', .9], FXE: ['UUP', -1.2], FXB: ['UUP', -1.1], FXA: ['UUP', -1.1], FXC: ['UUP', -.8], FXF: ['UUP', -1], EWG: ['EFA', 1.1], EWU: ['EFA', .9], VGK: ['EFA', 1.05], FXI: ['EEM', 1.2], IEI: ['IEF', .6], BIL: ['SHY', .1], TIP: ['IEF', .7], JNK: ['HYG', 1], EMB: ['HYG', 1], AGG: ['IEF', .8], VIXM: ['VIXY', .5], IBIT: ['QQQ', 1.8], ETHA: ['QQQ', 2.2] }, r = rng(4242);
    for (const s of [...Instruments.SERIES, 'VIX']) { if (store.bars[s]) continue; const [p, beta] = FROM[s] || (s === 'VIX' ? ['VIXY', 1.1] : ['QQQ', 1.2]), from = store.bars[p]; let c = s === 'VIX' ? 17 : 60 + r() * 160, own = (s === 'VIX' ? .01 : .003 + Math.abs(beta) * .003); const bars = from.map((b, i) => { const m = i ? b.c / from[i - 1].c - 1 : 0, o = c * (1 + (r() - .5) * own); c = Math.max(1, c * (1 + beta * m + (r() + r() - 1) * own + (s === 'VIX' ? (16 / c - 1) * .03 : 0))); return { t: b.t, o, c, h: Math.max(o, c) * (1 + r() * own), l: Math.min(o, c) * (1 - r() * own), v: Math.round(1e6 * (1 + r())) }; }); if (s === 'VIX') { const k = store.vix ? store.vix / c : 1; store.vixBars = bars.map(b => ({ ...b, o: b.o * k, h: b.h * k, l: b.l * k, c: b.c * k })); store.vix = store.vix || c; } else store.bars[s] = bars; }
    store.day = store.day || {}; return store;
  }
  return { SOURCES, table, features, freshness, sample };
})();
