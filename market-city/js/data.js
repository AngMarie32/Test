/* Market data and signal engine. No drawing here.
   To change how a district votes, edit DISTRICTS: `key` picks the series,
   `flip` reverses the vote. */
const SMA_FAST = 20, SMA_SLOW = 50, RISK_ON = 3, RISK_OFF = -3;

const DISTRICTS = [
  { id: 'equities', name: 'Equities', syms: ['SPY', 'QQQ', 'IWM'], key: s => s.SPY, keyName: 'SPY',
    up: 'US shares are trending up', down: 'US shares are trending down' },
  { id: 'fixed', name: 'Fixed income', syms: ['TLT', 'IEF', 'SHY'], key: s => s.TLT, keyName: 'TLT',
    up: 'long bonds are rising, so yields are easing', down: 'long bonds are falling, so yields are rising' },
  { id: 'macro', name: 'Macro', syms: ['CPER', 'GLD'], key: s => ratio(s.CPER, s.GLD), keyName: 'Copper/gold',
    up: 'copper is beating gold, a growth signal', down: 'gold is beating copper, a caution signal' },
  { id: 'currencies', name: 'Currencies', syms: ['UUP', 'FXY'], key: s => s.UUP, keyName: 'UUP (dollar)', flip: true,
    up: 'the dollar is weakening', down: 'the dollar is strengthening' },
  { id: 'energy', name: 'Energy', syms: ['USO', 'UNG', 'XLE'], key: s => s.USO, keyName: 'USO (crude)',
    up: 'crude is trending up, read as demand', down: 'crude is trending down, read as weak demand' },
  { id: 'global', name: 'Global markets', syms: ['EFA', 'EEM', 'EWJ'], key: s => s.EFA, keyName: 'EFA',
    up: 'markets abroad are trending up', down: 'markets abroad are trending down' },
  { id: 'spreads', name: 'Credit', syms: ['HYG', 'LQD', 'IEF'], key: s => ratio(s.HYG, s.IEF), keyName: 'HYG/IEF',
    up: 'junk bonds are beating Treasuries', down: 'junk bonds are lagging Treasuries' },
  { id: 'options', name: 'Volatility', syms: ['VIXY'], key: s => s.VIXY, keyName: 'VIXY', flip: true,
    up: 'volatility futures are falling', down: 'volatility futures are rising' }
];
const ALL_SYMS = [...new Set(DISTRICTS.flatMap(d => d.syms))];
const SIG = {
  '1': { word: 'Supportive', mark: '▲', cls: 'up', hex: '#35d98a' },
  '0': { word: 'Neutral', mark: '●', cls: 'flat', hex: '#ffb638' },
  '-1': { word: 'Risk', mark: '▼', cls: 'down', hex: '#ff5476' },
  'null': { word: 'No data', mark: '○', cls: 'none', hex: '#94a0b8' }
};

function ratio(a, b) {
  if (!a || !b) return null;
  const m = new Map(b.map(x => [x.t, x.c]));
  return a.filter(x => m.get(x.t)).map(x => ({ t: x.t, c: x.c / m.get(x.t) }));
}
function sma(v, n) {
  const out = []; let s = 0;
  v.forEach((x, i) => { s += x; if (i >= n) s -= v[i - n]; out.push(i >= n - 1 ? s / n : null); });
  return out;
}
const sig3 = n => n >= 100 ? n.toFixed(1) : n >= 1 ? n.toFixed(2) : n.toFixed(4);
const signed = (n, d = 1) => (n < 0 ? '−' : n > 0 ? '+' : '') + Math.abs(n).toFixed(d);

/* +1 above both averages, -1 below both, 0 between them, null without data */
function votes(series, flip) {
  const c = series.map(b => b.c), f = sma(c, SMA_FAST), s = sma(c, SMA_SLOW);
  return c.map((x, i) => s[i] == null ? null : (x > f[i] && x > s[i] ? 1 : x < f[i] && x < s[i] ? -1 : 0) * (flip ? -1 : 1) + 0);
}
/* Bollinger bands (20, 2) sitting inside Keltner channels (20, 1.5 x average range) */
function squeeze(bars) {
  if (!bars || bars.length < 21) return false;
  const b = bars.slice(-20), prev = bars.slice(-21, -1), m = b.reduce((a, x) => a + x.c, 0) / 20;
  const sd = Math.sqrt(b.reduce((a, x) => a + (x.c - m) ** 2, 0) / 20);
  const tr = b.reduce((a, x, i) => a + Math.max(x.h, prev[i].c) - Math.min(x.l, prev[i].c), 0) / 20;
  return 2 * sd < 1.5 * tr;
}

/* store: {bars:{SYM:[{t,o,h,l,c}]}, quotes:{SYM:{p,prev}}, vix} */
function compute(store) {
  const out = { d: {}, alerts: [], store }, hist = new Map();
  for (const d of DISTRICTS) {
    const series = d.key(store.bars), r = { id: d.id, name: d.name, sig: null, series: null, bars: store.bars[d.syms[0]] || null };
    out.d[d.id] = r;
    r.rows = d.syms.map(s => {
      const b = store.bars[s], q = store.quotes[s];
      if (!b && !q) return [s, 'No data', null];
      const p = q ? q.p : b[b.length - 1].c, prev = q ? q.prev : b[b.length - 2].c;
      return [s, sig3(p), (p / prev - 1) * 100];
    });
    if (d.id === 'options' && store.vix) r.rows.unshift(['VIX', store.vix.toFixed(2), null]);
    const show = (d.id === 'macro' ? [] : r.rows.slice(0, 2)).filter(x => x[1] !== 'No data').map(x => x[0] + ' ' + x[1]);
    r.value = show.join(' · ');
    if (!series || series.length < SMA_SLOW + 1) { r.value = r.value || 'No data'; r.reason = 'Not enough price history to vote.'; continue; }
    const v = votes(series, d.flip), c = series.map(b => b.c), last = c[c.length - 1];
    r.series = series; r.sig = v[v.length - 1];
    v.forEach((x, i) => { if (x != null) { const h = hist.get(series[i].t) || { n: 0, s: 0 }; h.n++; h.s += x; hist.set(series[i].t, h); } });
    if (!r.value) r.value = d.keyName + ' ' + sig3(last);
    const six = c.slice(-126), lo = Math.min(...six), hi = Math.max(...six);
    r.range = hi > lo ? (last - lo) / (hi - lo) : .5; r.days = six.length; r.keyName = d.keyName; r.last = last;
    r.f = sma(c, SMA_FAST).pop(); r.s = sma(c, SMA_SLOW).pop();
    r.reason = r.sig === 1 ? `Votes +1 because ${d.up}.` : r.sig === -1 ? `Votes −1 because ${d.down}.`
      : `Votes 0 because ${d.keyName} sits between its ${SMA_FAST} and ${SMA_SLOW} day averages.`;
  }
  const list = DISTRICTS.map(d => out.d[d.id]), have = list.filter(r => r.sig != null);
  out.up = have.filter(r => r.sig > 0).length; out.down = have.filter(r => r.sig < 0).length;
  out.flat = have.length - out.up - out.down; out.n = have.length; out.score = out.up - out.down;
  out.state = !have.length ? null : out.score >= RISK_ON ? 1 : out.score <= RISK_OFF ? -1 : 0;
  out.word = out.state == null ? 'No data' : out.state > 0 ? 'Risk-on day' : out.state < 0 ? 'Risk-off day' : 'Neutral day';
  out.hist = [...hist].sort((a, b) => a[0] < b[0] ? -1 : 1).filter(x => x[1].n === out.n).map(x => ({ t: x[0], c: x[1].s }));

  const e = out.d.equities.sig;
  if (e === 1 && out.d.spreads.sig === -1) out.alerts.push({ from: 'spreads', kind: -1, text: 'Credit divergence · blocking long breakouts' });
  if (e === 1 && out.d.options.sig === -1) out.alerts.push({ from: 'options', kind: -1, text: 'Volatility rising with shares · cut size' });
  if (e === -1 && out.d.spreads.sig === 1) out.alerts.push({ from: 'spreads', kind: 1, text: 'Credit holding up · watch for a bounce' });
  for (const d of DISTRICTS) if (squeeze(out.d[d.id].bars) && !out.alerts.some(a => a.from === d.id))
    out.alerts.push({ from: d.id, kind: 0, text: d.syms[0] + ' squeeze · watching' });
  return out;
}

/* ---------- rule scan: long only, signal on close, fill next open ---------- */
const COST = 0.0002; // per side
function rsi(c, n) {
  let g = 0, l = 0; return c.map((x, i) => {
    if (!i) return null; const ch = x - c[i - 1], u = Math.max(ch, 0), d = Math.max(-ch, 0);
    if (i <= n) { g += u / n; l += d / n; } else { g = (g * (n - 1) + u) / n; l = (l * (n - 1) + d) / n; }
    return i < n ? null : l === 0 ? 100 : 100 - 100 / (1 + g / l);
  });
}
function runRule(bars, want, from) {
  const trades = [], eq = []; let cash = 1, pos = 0, entry = 0;
  for (let i = from; i < bars.length; i++) {
    const b = bars[i], w = want[i - 1];
    if (!pos && w === 1) { entry = b.o * (1 + COST); pos = cash / entry; }
    else if (pos && w === 0) { const x = b.o * (1 - COST); cash = pos * x; trades.push({ i, r: x / entry - 1 }); pos = 0; }
    eq.push({ t: b.t, c: pos ? pos * b.c : cash });
  }
  return { trades, eq };
}
const pf = t => { const w = t.reduce((a, x) => a + Math.max(x.r, 0), 0), l = t.reduce((a, x) => a - Math.min(x.r, 0), 0); return l ? w / l : w ? 99 : 0; };
function drawdown(eq) { let p = -1e99, m = 0; for (const x of eq) { p = Math.max(p, x.c); m = Math.max(m, 1 - x.c / p); } return m; }
function scan(bars) {
  if (!bars || bars.length < 400) return null;
  const c = bars.map(b => b.c), avg = {}, A = n => avg[n] || (avg[n] = sma(c, n)), rules = [], from = 200, mid = from + Math.floor((bars.length - from) / 2);
  for (const f of [3, 5, 8, 10, 15, 20, 30]) for (const s of [20, 30, 40, 50, 75, 100, 150]) if (f < s)
    rules.push([`${f}/${s} average cross`, c.map((x, i) => A(s)[i] == null ? 0 : +(A(f)[i] > A(s)[i]))]);
  for (const n of [10, 15, 20, 30, 40, 55]) for (const x of [5, 10, 20]) if (x < n) {
    let on = 0; rules.push([`${n} day breakout, ${x} day exit`, c.map((v, i) => {
      if (i < n) return 0;
      if (!on && v > Math.max(...bars.slice(i - n, i).map(b => b.h))) on = 1;
      else if (on && v < Math.min(...bars.slice(i - x, i).map(b => b.l))) on = 0; return on; })]);
  }
  const r2 = rsi(c, 2);
  for (const lv of [5, 10, 15, 20, 25]) for (const tr of [100, 200]) for (const ex of [3, 5, 10]) {
    let on = 0; rules.push([`RSI(2) under ${lv}, above ${tr} day, exit ${ex} day`, c.map((v, i) => {
      if (A(tr)[i] == null) return 0;
      if (!on && r2[i] < lv && v > A(tr)[i]) on = 1; else if (on && v > A(ex)[i]) on = 0; return on; })]);
  }
  const res = rules.map(([name, want]) => {
    const { trades, eq } = runRule(bars, want, from), a = trades.filter(t => t.i < mid), b = trades.filter(t => t.i >= mid);
    return { name, n: trades.length, a: pf(a), b: pf(b), net: eq[eq.length - 1].c - 1, dd: drawdown(eq), eq, pass: a.length >= 5 && b.length >= 5 && pf(a) > 1.2 && pf(b) > 1.2 };
  }).sort((x, y) => y.pass - x.pass || Math.min(y.a, y.b) - Math.min(x.a, x.b));
  const base = bars[from].o, hold = bars.slice(from).map(b => ({ t: b.t, c: b.c / base }));
  return { rules: res, passed: res.filter(r => r.pass).length, hold, holdNet: hold[hold.length - 1].c - 1, holdDD: drawdown(hold), mid: bars[mid].t };
}

/* ---------- sample prices: seeded random walks, not market history ---------- */
function rng(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function sampleStore() {
  const start = { SPY: 480, QQQ: 420, IWM: 200, TLT: 92, IEF: 94, SHY: 82, CPER: 26, GLD: 210, UUP: 28, FXY: 62, USO: 74, UNG: 14, XLE: 88, EFA: 76, EEM: 42, EWJ: 66, HYG: 77, LQD: 108, VIXY: 48 };
  const vol = { SHY: .001, IEF: .004, HYG: .003, LQD: .004, UUP: .004, FXY: .006, SPY: .009, UNG: .03, VIXY: .03, USO: .019 };
  const recent = { TLT: 0, CPER: .0005, UUP: -.0012, USO: .0005, EFA: .0026, HYG: -.0016, IEF: .0008, VIXY: -.004, SPY: .0045, QQQ: .003, GLD: -.0005, XLE: .001 };
  const days = [], d = new Date(); d.setHours(12, 0, 0, 0);
  while (days.length < 760) { d.setDate(d.getDate() - 1); if (d.getDay() % 6) days.unshift(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`); }
  const store = { sample: true, bars: {}, quotes: {}, vix: 15.2 };
  ALL_SYMS.forEach((s, k) => {
    const r = rng(k * 977 + 41), v = vol[s] || .011; let p = start[s];
    const g = () => r() + r() + r() + r() - 2;
    store.bars[s] = days.map((t, i) => {
      const o = p * (1 + g() * v * .3), c = o * (1 + g() * v * 1.5 + (i > 715 ? recent[s] || 0 : s === 'VIXY' ? -.001 : .0004));
      p = c; return { t, o, c, h: Math.max(o, c) * (1 + r() * v * .6), l: Math.min(o, c) * (1 - r() * v * .6) };
    });
  });
  store.spyLong = store.bars.SPY;
  return store;
}

/* ---------- trade files ---------- */
function money(s) {
  if (s == null) return NaN; s = String(s).trim();
  const neg = /^\(.*\)$/.test(s) || /[-−]/.test(s), n = parseFloat(s.replace(/[^\d.]/g, ''));
  return neg ? -n : n;
}
function parseCSV(text) {
  text = text.replace(/^\uFEFF/, ''); const first = text.split(/\r?\n/, 1)[0];
  const sep = [',', ';', '\t'].sort((a, b) => first.split(b).length - first.split(a).length)[0];
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
    else if (ch === '"') q = true; else if (ch === sep) { row.push(cell); cell = ''; }
    else if (ch === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = ''; } else cell += ch;
  }
  if (cell || row.length) { row.push(cell.replace(/\r$/, '')); rows.push(row); }
  return rows.filter(r => r.some(c => c.trim()));
}
/* Reads NinjaTrader 8 Trades grid exports and TradingView List of trades exports */
function readTrades(text) {
  const rows = parseCSV(text), head = (rows.shift() || []).map(h => h.trim());
  const col = (...res) => { for (const re of res) { const i = head.findIndex(h => re.test(h)); if (i >= 0) return i; } return -1; };
  const type = col(/^type$/i), pnl = col(/^net p&l(?!.*%)/i, /^profit(?!.*(%|factor))/i), num = col(/^trade( #| number|#|-#)/i);
  if (pnl < 0) throw new Error('No profit column found. Export the Trades grid from NinjaTrader, or the List of trades from TradingView, as CSV.');
  const tv = type >= 0, when = tv ? col(/^date/i) : col(/^exit time/i), side = tv ? type : col(/^market pos/i), what = tv ? col(/^signal/i) : col(/^instrument/i);
  let list = rows.filter(r => !tv || /^exit/i.test(r[type])).map(r => ({ n: num < 0 ? 0 : +r[num] || 0, when: r[when] || '', side: /short/i.test(r[side] || '') ? 'Short' : 'Long', what: r[what] || '', pnl: money(r[pnl]) })).filter(t => isFinite(t.pnl));
  if (!list.length) throw new Error('The file has a profit column but no closed trades.');
  if (num >= 0) list.sort((a, b) => a.n - b.n);
  return { from: tv ? 'TradingView' : 'NinjaTrader', list };
}
function sampleTrades() {
  const r = rng(77), list = []; const d = new Date(); d.setDate(d.getDate() - 60);
  for (let i = 0; i < 42; i++) {
    if (i % 2) d.setDate(d.getDate() + (d.getDay() === 5 ? 3 : 1)); while (!(d.getDay() % 6)) d.setDate(d.getDate() + 1);
    const win = r() < .52; list.push({ n: i + 1, when: d.toLocaleDateString(), side: r() < .6 ? 'Long' : 'Short', what: r() < .6 ? 'MNQ' : 'MES', pnl: Math.round((win ? 40 + r() * 150 : -30 - r() * 90) * 2) / 2 });
  }
  return { from: 'sample', list };
}
function tradeStats(list) {
  let sum = 0, peak = 0, dd = 0; const eq = [{ t: 0, c: 0 }], w = list.filter(t => t.pnl > 0), l = list.filter(t => t.pnl < 0);
  for (const t of list) { sum += t.pnl; peak = Math.max(peak, sum); dd = Math.max(dd, peak - sum); eq.push({ t: eq.length, c: sum }); }
  const add = a => a.reduce((x, t) => x + t.pnl, 0);
  return { net: sum, n: list.length, win: w.length / list.length, pf: l.length ? add(w) / -add(l) : Infinity, avgW: w.length ? add(w) / w.length : 0, avgL: l.length ? add(l) / l.length : 0, exp: sum / list.length, dd, eq };
}
