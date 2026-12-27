/* Market clocks and the event calendar. No screen code, no prices.
   EVENTS come from the official pages named in EVENT_SOURCES; refresh them once a year. */
const Calendar = (() => {
  const iso = d => d.toISOString().slice(0, 10), utc = (y, m, d) => new Date(Date.UTC(y, m - 1, d)), shift = (day, n) => { const d = new Date(day + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return iso(d); }, dow = day => new Date(day + 'T00:00:00Z').getUTCDay();
  const nth = (y, m, wd, n) => { const d = utc(y, m, 1); d.setUTCDate(1 + (wd - d.getUTCDay() + 7) % 7 + (n - 1) * 7); return iso(d); }, last = (y, m, wd) => { const d = utc(y, m + 1, 0); d.setUTCDate(d.getUTCDate() - (d.getUTCDay() - wd + 7) % 7); return iso(d); };
  function easter(y) { const a = y % 19, b = Math.floor(y / 100), c = y % 100, h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30, l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - c % 4) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), n = h + l - 7 * m + 114; return iso(utc(y, Math.floor(n / 31), n % 31 + 1)); }
  const seen = {};
  function holidays(y) { // NYSE full closures
    if (seen[y]) return seen[y]; const near = (m, d, sat = true) => { const x = iso(utc(y, m, d)), w = dow(x); return w === 6 ? sat ? shift(x, -1) : null : w === 0 ? shift(x, 1) : x; };
    return seen[y] = new Map([[near(1, 1, false), 'New Year’s Day'], [nth(y, 1, 1, 3), 'Martin Luther King Jr. Day'], [nth(y, 2, 1, 3), 'Washington’s Birthday'], [shift(easter(y), -2), 'Good Friday'], [last(y, 5, 1), 'Memorial Day'], [near(6, 19), 'Juneteenth'], [near(7, 4), 'Independence Day'], [nth(y, 9, 1, 1), 'Labor Day'], [nth(y, 11, 4, 4), 'Thanksgiving'], [near(12, 25), 'Christmas']].filter(x => x[0]));
  }
  const holiday = day => holidays(+day.slice(0, 4)).get(day) || null, tradingDay = day => dow(day) % 6 !== 0 && !holiday(day);
  function closesAt(day) { const y = +day.slice(0, 4), short = day === shift(nth(y, 11, 4, 4), 1) || (/-12-24$|-07-03$/.test(day) && dow(day) < 5); return short && tradingDay(day) ? 13 : 16; }
  const next = (day, n = 1) => { while (n > 0) { day = shift(day, 1); if (tradingDay(day)) n--; } return day; }, prev = day => { do day = shift(day, -1); while (!tradingDay(day)); return day; };
  const between = (a, b) => { let n = 0; while (a < b) { a = shift(a, 1); if (tradingDay(a)) n++; } return n; };

  /* is a market open? equity: New York cash session. futures and fx: Sunday evening to Friday 5pm. Holiday hours for futures vary by product, so they are flagged, not guessed. */
  function status(session, t = Date.now()) {
    const day = nyDay(t), h = nyClock(t), w = dow(day);
    if (session === 'crypto') return { open: true, word: 'Open all day' };
    if (session === 'equity') { if (!tradingDay(day)) return { open: false, word: holiday(day) ? 'Closed for ' + holiday(day) : 'Closed for the weekend' }; const c = closesAt(day); return h < 9.5 ? { open: false, word: 'Opens at 9:30am' } : h < c ? { open: true, word: c < 16 ? 'Open, closes early at 1pm' : 'Open' } : { open: false, word: 'Closed for the day' }; }
    const from = session === 'futures' ? 18 : 17, shut = w === 6 || w === 0 && h < from || w === 5 && h >= 17 || session === 'futures' && h >= 17 && h < 18; return shut ? { open: false, word: w === 6 || w === 0 || w === 5 && h >= 17 ? 'Closed until Sunday evening' : 'Daily break until 6pm' } : { open: true, word: holiday(day) ? 'Holiday hours may apply' : 'Open' };
  }

  const EVENT_SOURCES = { FOMC: 'federalreserve.gov', CPI: 'bls.gov', Jobs: 'bls.gov', PPI: 'bls.gov', checked: '2026-12-27' };
  const D = (name, hour, level, on, list) => list.split(' ').map(day => ({ day, name, hour, level, on }));
  const EVENTS = [
    ...D('Fed decision', 14, 3, ['rates', 'usd', 'risk', 'gold', 'vol', 'tech'], '2027-01-27 2027-03-17 2027-04-28 2027-06-09 2027-07-28 2027-09-15 2027-11-17'), ...D('Fed strategy meeting', 14, 2, ['rates', 'usd', 'risk', 'gold'], '2027-10-27'),
    ...D('CPI inflation', 8.5, 3, ['rates', 'usd', 'risk', 'gold', 'infl', 'tech'], '2027-01-13 2027-02-11 2027-03-10 2027-04-13 2027-05-12 2027-06-10 2027-07-14 2027-08-11 2027-09-14 2027-10-14 2027-11-10 2027-12-10'),
    ...D('Jobs report', 8.5, 3, ['rates', 'usd', 'risk', 'gold', 'growth'], '2027-01-08 2027-02-05 2027-03-05 2027-04-02 2027-05-07 2027-06-04 2027-07-02 2027-08-06 2027-09-03 2027-10-08 2027-11-05 2027-12-03'),
    ...D('PPI producer prices', 8.5, 2, ['rates', 'usd', 'infl'], '2027-01-14 2027-02-12 2027-03-12 2027-04-14 2027-05-13 2027-06-11 2027-07-15 2027-08-10 2027-09-10 2027-10-15 2027-11-12 2027-12-15')
  ];
  const COVERED = ['2026-12-27', '2027-12-31'];
  function events(from, days = 7) { // dated releases plus the monthly option expiry, which is a rule
    const to = shift(from, days), out = EVENTS.filter(e => e.day >= from && e.day <= to); for (let i = 0; i < 2; i++) { const y = +from.slice(0, 4), m = +from.slice(5, 7) + i, third = nth(m > 12 ? y + 1 : y, m > 12 ? 1 : m, 5, 3), day = tradingDay(third) ? third : prev(third); if (day >= from && day <= to) out.push({ day, name: 'Monthly options expiry', hour: 16, level: +day.slice(5, 7) % 3 ? 1 : 2, on: ['risk', 'vol', 'tech'] }); }
    return out.sort((a, b) => a.day < b.day ? -1 : a.day > b.day ? 1 : a.hour - b.hour);
  }
  const coverage = day => day <= COVERED[1];

  /* futures delivery months. The expiry is the exchange rule as commonly published: confirm with CME before rolling. */
  const CODES = 'FGHJKMNQUVXZ', back = (day, n) => { while (n > 0) { day = shift(day, -1); if (tradingDay(day)) n--; } return day; };
  const EXPIRY = { third: (y, m) => nth(y, m, 5, 3), fx: (y, m) => back(nth(y, m, 3, 3), 2), crude: (y, m) => { const d = m === 1 ? iso(utc(y - 1, 12, 25)) : iso(utc(y, m - 1, 25)); return back(tradingDay(d) ? d : prev(d), 3); }, notice: (y, m) => back(iso(utc(y, m, 1)), 1), gas: (y, m) => back(iso(utc(y, m, 1)), 3) };
  function contract(root, months, rule, from) {
    let y = +from.slice(0, 4), m = +from.slice(5, 7); for (let i = 0; i < 26; i++, m++) { if (m > 12) { m = 1; y++; } if (!months.includes(CODES[m - 1])) continue; const ends = EXPIRY[rule](y, m); if (ends > shift(from, rule === 'crude' || rule === 'gas' ? 1 : 0)) return { code: root + CODES[m - 1] + y, ends, notice: rule === 'notice', days: between(from, ends), roll: back(ends, rule === 'third' ? 6 : 4) }; } return null;
  }

  const SLOTS = [['0700', '7:00am', 7], ['0900', '9:00am', 9], ['1030', '10:30am', 10.5], ['1500', '3:00pm', 15], ['1900', '7:00pm', 19]];
  /* the newest scheduled briefing that should exist by now, on trading days only */
  function slot(t = Date.now(), slots = SLOTS) { let day = nyDay(t); const h = nyClock(t); if (tradingDay(day)) { const s = slots.filter(x => h >= x[2]).pop(); if (s) return { day, id: s[0], name: s[1], key: day + '-' + s[0] }; } day = prev(day); const s = slots[slots.length - 1]; return { day, id: s[0], name: s[1], key: day + '-' + s[0] }; }
  return { holidays, holiday, tradingDay, closesAt, next, prev, shift, between, status, events, coverage, contract, slot, SLOTS, EVENT_SOURCES, COVERED };
})();
