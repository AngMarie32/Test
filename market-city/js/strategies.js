/* Turns the raw signal log into positions, trades and profit. No screen code here. */
const POINT = { ES: 50, MES: 5, NQ: 20, MNQ: 2, YM: 5, MYM: .5, RTY: 50, M2K: 5, CL: 1000, MCL: 100, QM: 500, NG: 10000, GC: 100, MGC: 10, SI: 5000, SIL: 1000, HG: 25000, MHG: 2500, ZB: 1000, UB: 1000, ZN: 1000, TN: 1000, ZF: 1000, ZT: 2000, '6E': 125000, M6E: 12500, '6B': 62500, '6J': 12500000, '6A': 100000, '6C': 100000, BTC: 5, MBT: .1, ETH: 50, MET: .1, ZC: 50, ZS: 50, ZW: 50 };
/* dollars per point for a futures ticker such as MNQ1!, MNQH2027 or CME_MINI:MNQ1!; null when it isn't one */
function pointValue(ticker, bare) {
  const t = String(ticker || '').toUpperCase().split(':').pop().trim(), m = t.match(/^([A-Z0-9]+?)(?:\d!|[FGHJKMNQUVXZ]\d{1,4}| \d\d-\d\d)$/); return m && POINT[m[1]] || bare && POINT[t] || null;
}
const nyDay = (() => { const f = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }); return t => f.format(t); })();

function strategyBook(def) {
  const s = { ...def, pos: 0, avg: null, trades: [], log: [], last: null, tested: null, missed: 0, unknown: 0, tf: '', seen: new Set(), fees: 0, started: false }; s.rate = def.pv || pointValue(def.market) || null; return s;
}
/* one signal; returns what it did, for the sounds and the village */
function applySignal(s, id, e) {
  const at = +id.split('-')[0]; if (e.t) { s.tested = at; return 'test'; } if (e.x) { if (s.seen.has(e.x)) return null; s.seen.add(e.x); }
  s.last = at; if (e.k) s.market = s.market || e.k; if (e.f) s.tf = e.f; const rate = s.pv || e.v || pointValue(e.k || s.market) || 1; s.rate = rate;
  const note = (what, pnl) => { s.log.push({ at, what, price: e.p, pnl, pos: s.pos }); if (s.log.length > 60) s.log.shift(); };
  if (!e.a && e.m === undefined) { if (e.n !== undefined) { s.trades.push({ at, pnl: e.n, side: '' }); note('Reported profit', e.n); return e.n < 0 ? 'loss' : 'win'; } note(e.w || 'Message'); return 'note'; }
  let d = e.a ? (e.a === 'b' ? e.q : -e.q) : e.m - s.pos;
  if (e.a && e.m !== undefined && Math.abs(s.pos + d - e.m) > 1e-9) { if (s.started) s.missed++; s.pos = e.m - d; s.avg = null; s.fees = 0; } // the platform's own position wins
  s.started = true; if (!d) { note('No change'); return null; }
  const was = s.pos, close = was * d < 0 ? Math.min(Math.abs(d), Math.abs(was)) : 0; let pnl, out = 'entry';
  if (close) {
    const share = s.fees * close / Math.abs(was) + (e.c || 0) * close / Math.abs(d); s.fees -= s.fees * close / Math.abs(was);
    if (e.n !== undefined) pnl = e.n; else if (s.avg != null && e.p !== undefined) pnl = (e.p - s.avg) * Math.sign(was) * close * rate - share;
    if (pnl === undefined) { s.unknown++; out = 'exit'; } else { s.trades.push({ at, pnl, side: was > 0 ? 'Long' : 'Short' }); out = pnl < 0 ? 'loss' : 'win'; }
  }
  const opened = Math.abs(d) - close, now = Math.abs(was + d) < 1e-9 ? 0 : was + d;
  if (opened) { s.fees += (e.c || 0) * opened / Math.abs(d); const held = close ? 0 : Math.abs(was); s.avg = e.p === undefined || held && s.avg == null ? null : ((held ? s.avg * held : 0) + e.p * opened) / (held + opened); }
  s.pos = now; if (!now) { s.avg = null; s.fees = 0; } note((d > 0 ? 'Bought ' : 'Sold ') + Math.abs(d), pnl); return out;
}
const strategyNumbers = (s, now = Date.now()) => { const day = nyDay(now); return { ...tradeStats(s.trades), today: s.trades.reduce((a, t) => a + (nyDay(t.at) === day ? t.pnl : 0), 0), level: s.trades.length >= 50 ? 3 : s.trades.length >= 10 ? 2 : 1 }; };

/* made-up strategies, shown until an inbox is connected */
function sampleVillage(now = Date.now()) {
  const r = rng(77), defs = [['Opening range', 'NinjaTrader', 'MNQ 03-27', 22000, 70, .54, .25], ['VWAP fade', 'NinjaTrader', 'MES 03-27', 6100, 34, .5, .25], ['Trend rider', 'TradingView', 'MGC1!', 2900, 18, .52, .1], ['Night squeeze', 'TradingView', 'MCL1!', 71, 7, .48, .01], ['Gap and go', 'TradingView', 'TSLA', 410, 0, .5, .01]].map(([name, platform, market, px, n, edge, tick], i) => ({ id: 'sample' + i, name, platform, market, pv: pointValue(market) || (i < 4 ? null : 10), px, n, edge, tick, at: i })), events = [];
  for (const s of defs) for (let k = 0; k < s.n; k++) {
    const t = now - (s.n - k) * 864e5 * .6 - r() * 9e6, up = r() < .55, move = s.px * .0016 * (.4 + r()) * (r() < s.edge ? 1.15 : -1), T = x => +(Math.round(x / s.tick) * s.tick).toFixed(2), p = T(s.px * (1 + (r() - .5) * .02)), open = k === s.n - 1 && s.id !== 'sample1';
    events.push([Math.round(t) + '-0', { s: s.id, a: up ? 'b' : 's', q: 1, p, m: up ? 1 : -1, f: '5' }]); if (!open) events.push([Math.round(t + 36e5) + '-0', { s: s.id, a: up ? 's' : 'b', q: 1, p: T(p + (up ? move : -move)), m: 0, f: '5' }]);
  }
  const alerts = [['NQ', 'buy', 28275, 28225, 28400, 'active', '', 2, 'Holding above the opening range'], ['TSLA', 'buy', 398.5, 394, 407, 'waiting', '', 3, 'Break of the morning high'], ['ES', 'sell', 7495, 7507, 7465, 'closed', 'loss', 26, 'Rejection at 7,500'], ['NVDA', 'buy', 190.2, 188.4, 194, 'closed', 'win', 27, 'Pullback to VWAP']].map(([symbol, side, entry, stop, target, status, result, h, note], i) => ({ id: 'a' + i, at: now - h * 36e5, symbol, side, entry, stop, target, status, result, note }));
  return { alerts, strategies: defs, events: events.sort((a, b) => parseInt(a[0]) - parseInt(b[0])) };
}
