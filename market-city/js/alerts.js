/* Alerts: what type each one is, which New York day and send it belongs to, and the archive.
   No screen code here. The rooms that show them are in rooms.js. */
const KINDS = [
  { id: 'stocks', name: 'Stocks', one: 'stock', hex: '#35d98a' }, { id: 'options', name: 'Options', one: 'options', hex: '#ffb638' },
  { id: 'futures', name: 'Futures', one: 'futures', hex: '#55c1ff' }, { id: 'forex', name: 'Forex', one: 'forex', hex: '#c49bff' }, { id: 'perps', name: 'Perps', one: 'perps', hex: '#ff8a5c' }
];
/* the four daily sends, New York time: name, hour, and the hour after which an alert counts as the next send */
const SENDS = [['7am', 7, 8], ['9am', 9, 12], ['3pm', 15, 17], ['7pm', 19, 30]];
/* today's list clears at this hour, New York time: before the first send, so the 7pm alerts stay up overnight */
const CLEARS_AT = 6;

const nyClock = (() => { const f = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }); return t => { const p = Object.fromEntries(f.formatToParts(t).map(x => [x.type, +x.value])); return p.hour % 24 + p.minute / 60; }; })();
const alertDay = t => nyDay(nyClock(t) < CLEARS_AT ? t - 432e5 : t);
const sendOf = a => { if (a.send) return a.send; const h = nyClock(a.at) + (nyClock(a.at) < CLEARS_AT ? 24 : 0); return SENDS.find(s => h < s[2])[0]; };
/* the moment a New York clock shows an hour on a day such as 2027-01-04 */
function nyTime(day, hour) { const t = Date.parse(day + 'T00:00:00Z') + (hour + 5) * 36e5, off = nyClock(t) - hour % 24; return t - (Math.abs(off) > 12 ? off - Math.sign(off) * 24 : off) * 36e5; }

const MONEY = ['USD', 'EUR', 'GBP', 'JPY', 'CHF', 'CAD', 'AUD', 'NZD', 'MXN', 'ZAR', 'SEK', 'NOK', 'SGD', 'HKD', 'CNH', 'TRY', 'PLN', 'XAU', 'XAG'], COINS = ['BTC', 'ETH', 'SOL', 'XRP', 'DOGE', 'ADA', 'AVAX', 'LINK', 'LTC', 'BNB', 'SUI', 'HYPE', 'PEPE', 'SHIB', 'DOT', 'NEAR', 'APT', 'ARB', 'OP', 'UNI', 'AAVE', 'TON', 'TRX', 'BCH', 'WIF', 'BONK'];
const coinOf = s => { const m = String(s).toUpperCase().split(':').pop().match(/^(?:1000)?([A-Z]{2,6}?)(?:[-_/ ]?(?:USD[TC]?|PERP|SWAP|\.P))*$/); return m ? m[1] : ''; };
/* the site's own word for the market wins; otherwise the symbol gives it away */
function kindOf(symbol, market, entry) {
  const w = String(market || '').toLowerCase(), by = [[/perp|crypto|swap/, 'perps'], [/forex|\bfx\b|currenc/, 'forex'], [/future/, 'futures'], [/option/, 'options'], [/stock|equit|share|etf/, 'stocks']].find(x => x[0].test(w)); if (by) return by[1];
  const s = String(symbol || '').toUpperCase().trim(), bare = s.split(':').pop();
  if (/\s\$?\d+(\.\d+)?\s?[CP]$|\b(CALL|PUT)S?\b|^[A-Z.]{1,6}\s*\d{6}[CP]\d{8}$/.test(s)) return 'options';
  if (/PERP|SWAP|\.P$|USD[TC]$/.test(bare) || COINS.includes(coinOf(bare)) && /USD/.test(bare) || ['BTC', 'ETH', 'SOL', 'XRP', 'DOGE'].includes(bare)) return 'perps';
  if (bare[0] === '/' && bare.length > 1 || /\d!$/.test(bare) || pointValue(bare)) return 'futures';
  const fx = bare.replace(/=X$/, '').match(/^([A-Z]{3})[/_-]?([A-Z]{3})$/); if (fx && MONEY.includes(fx[1]) && MONEY.includes(fx[2])) return 'forex';
  if (bare === 'ZS' && entry < 600) return 'stocks'; // Zscaler, not soybeans
  return pointValue(bare, true) ? 'futures' : 'stocks';
}
/* known fields only, always in the same order, so two copies of an alert can be compared as text */
function cleanAlert(a, id) {
  const symbol = word(a.symbol, 40), o = { id, at: figure(a.at), symbol, kind: KINDS.some(k => k.id === a.kind) ? a.kind : kindOf(symbol, word(a.market, 30), figure(a.entry)), side: /^(sell|short)$/i.test(a.side) ? 'sell' : 'buy' };
  for (const k of ['entry', 'stop', 'target']) { const x = figure(a[k]); if (x !== undefined) o[k] = x; }
  o.status = ['waiting', 'active', 'closed'].includes(a.status) ? a.status : 'closed'; if (['win', 'loss', 'expired'].includes(a.result) && o.status === 'closed') o.result = a.result;
  const send = word(a.send, 10).toLowerCase().replace(/[\s.]/g, ''); if (SENDS.some(s => s[0] === send)) o.send = send; const note = word(a.note, 240); if (note) o.note = note; return o;
}

/* every alert the page has seen, by day. `stored` holds each day as it was last written, so only changed days are saved */
function alertBook() {
  const days = new Map(), stored = new Map(); let seen = null;
  const list = day => [...(days.get(day) || new Map()).values()].sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));
  const put = a => { const d = alertDay(a.at); for (const [k, m] of days) if (k !== d) m.delete(a.id); if (!days.has(d)) days.set(d, new Map()); days.get(d).set(a.id, a); };
  /* an alert the site used to send, inside the stretch of time its last full reply covers, was removed there */
  const prune = () => { if (seen) for (const [d, m] of days) for (const a of [...m.values()]) if (!seen.ids.has(a.id) && (seen.ids.size ? a.at > seen.from : d === seen.day)) m.delete(a.id); };
  return {
    list, days: () => [...days.keys()].filter(d => days.get(d).size).sort().reverse(), all: () => [...days.values()].flatMap(m => [...m.values()]),
    take(alerts, full, now = Date.now()) { alerts.forEach(put); if (full) seen = { ids: new Set(alerts.map(a => a.id)), from: Math.min(...alerts.map(a => a.at)), day: alertDay(now) }; else if (seen) alerts.forEach(a => seen.ids.add(a.id)); prune(); },
    load(day, alerts) { const l = alerts.filter(a => a && a.id != null && figure(a.at)).map(a => cleanAlert(a, word(a.id, 100))); stored.set(day, JSON.stringify(l)); const have = new Set([...days.values()].flatMap(m => [...m.keys()])); l.forEach(a => { if (!have.has(a.id)) put(a); }); prune(); },
    unsaved: () => [...new Set([...days.keys(), ...stored.keys()])].filter(d => JSON.stringify(list(d)) !== (stored.get(d) || '[]')), saved(day, l) { stored.set(day, JSON.stringify(l)); }
  };
}
const alertScore = l => ({ win: l.filter(a => a.result === 'win').length, loss: l.filter(a => a.result === 'loss').length, expired: l.filter(a => a.result === 'expired').length, open: l.filter(a => a.status !== 'closed').length });

/* made-up alerts for every room, shown until Free Agent Trader is connected */
function sampleAlerts(now = Date.now()) {
  const P = { AAPL: 214, NVDA: 176, AMD: 158, MSFT: 462, META: 604, ES: 7120, NQ: 26400, GC: 3420, CL: 71.4, 'EUR/USD': 1.142, 'GBP/USD': 1.318, 'USD/JPY': 147.6, 'BTC-PERP': 61200, 'ETH-PERP': 2140, 'SOL-PERP': 118, 'SPY 600C': 4.2, 'QQQ 580P': 3.6 };
  const PLAN = { '7am': ['EUR/USD', 'GBP/USD', 'BTC-PERP'], '9am': ['AAPL', 'NVDA', 'ES', 'NQ', 'SPY 600C'], '3pm': ['AMD', 'META', 'CL', 'QQQ 580P', 'ETH-PERP'], '7pm': ['USD/JPY', 'SOL-PERP', 'GC', 'MSFT'] }, NOTES = ['Holding above the opening range', 'Pullback to VWAP', 'Break of the overnight high', 'Retest of support', 'Rejection at resistance'];
  const out = [], today = alertDay(now); for (let back = 0; back < 13; back++) {
    const day = nyDay(nyTime(today, 12) - back * 864e5), dow = new Date(day + 'T12:00:00Z').getUTCDay(); if (back && (dow === 0 || dow === 6)) continue; const r = rng(+day.replace(/-/g, '') % 9973 + 5);
    for (const [send, hour] of SENDS) for (const symbol of PLAN[send]) {
      const at = nyTime(day, hour) + 12e4, buy = r() < .62, px = P[symbol] * (1 + (r() - .5) * .03), risk = px * (/ \d+[CP]$/.test(symbol) ? .3 : /\//.test(symbol) ? .003 : .008), d = px < 5 && !/ /.test(symbol) ? 4 : px > 3000 ? 0 : 2, q = r(), n = NOTES[r() * NOTES.length | 0], fix = x => +x.toFixed(d), s = buy ? 1 : -1; if (at > now) continue;
      const open = !back && (now - at < 144e5 || q > .7); out.push(cleanAlert({ at, symbol: symbol.replace(/^(\w+) (\d+[CP])$/, `$1 ${day.slice(5, 7)}/${day.slice(8)} $2`), side: buy ? 'buy' : 'sell', entry: fix(px), stop: fix(px - s * risk), target: fix(px + s * risk * 2), status: open ? q > .5 ? 'active' : 'waiting' : 'closed', result: q < .42 ? 'win' : q < .78 ? 'loss' : 'expired', note: n }, 'sample.' + day + send + symbol));
    }
  }
  return out;
}
