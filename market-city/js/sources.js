/* Where strategies and alerts come from. Every source answers the same read-only request, read_city,
   so another site can join by offering that one tool and being listed here and in the page's declaration. */
const SOURCES = [
  { id: 'tp', server: 'Trade Pulse', gives: 'Your NinjaTrader and TradingView strategies', address: 'https://freeagenttradertradepulse.lovable.app/mcp' },
  { id: 'fa', server: 'Free Agent Trader', gives: 'The alerts you publish', address: 'https://cdaypprhgryzhonfmcss.supabase.co/functions/v1/mcp' },
  { id: 'in', server: 'Market City', gives: 'Extra webhooks you add here', inbox: true }
];
const word = (v, n = 80) => v == null ? '' : String(v).slice(0, n), figure = v => { if (v == null || v === '') return undefined; const n = Number(v); return Number.isFinite(n) ? n : undefined; };
/* trust nothing about a reply's shape: keep known fields only, as plain text and finite numbers */
function readSource(src, d) {
  if (!d || typeof d !== 'object' || !Array.isArray(d.strategies) && !Array.isArray(d.events) && !Array.isArray(d.alerts)) throw new Error('sent a reply this page cannot read.');
  const own = id => src.id + '.' + word(id, 90), list = x => Array.isArray(x) ? x : [];
  return {
    strategies: list(d.strategies).filter(s => s && s.id != null).map((s, i) => ({ id: own(s.id), raw: word(s.id, 90), src: src.id, name: word(s.name, 60) || 'Unnamed strategy', platform: word(s.platform, 30), market: word(s.market, 40), account: word(s.account, 30), pv: figure(s.pv) > 0 ? figure(s.pv) : src.id === 'tp' ? pointValue(s.market, true) : null, at: figure(s.at) || i, token: src.inbox && s.token ? word(s.token) : '' })),
    events: list(d.events).filter(e => Array.isArray(e) && /^\d{12,14}-/.test(e[0]) && e[1] && typeof e[1] === 'object').map(([id, e]) => {
      const o = { s: own(e.s) }; if (e.a === 'b' || e.a === 's') { o.a = e.a; o.q = figure(e.q) > 0 ? figure(e.q) : 1; } for (const k of ['p', 'm', 'v', 'c', 'n']) { const x = figure(e[k]); if (x !== undefined) o[k] = x; }
      for (const k of ['k', 'f', 'x', 'w']) if (e[k]) o[k] = word(e[k], 200); if (e.t) o.t = 1; return [word(id, 120), o]; }),
    alerts: Array.isArray(d.alerts) ? d.alerts.filter(a => a && a.id != null && figure(a.at)).slice(0, 600).map(a => cleanAlert(a, own(a.id))) : null,
    asOf: figure(d.asOf) || 0, // set by sites that can answer "what changed since then"
    more: d.more === true, origin: /^https:\/\/[\w.:-]+$/.test(d.origin || '') ? d.origin : ''
  };
}

/* what to paste into each Lovable project so it can answer read_city */
const RULES = `Rules for this tool:
- Read-only. It must never place, approve, change or cancel an order, and must never write to the database.
- Require the same OAuth sign-in as an MCP connector normally does, and return only rows the signed-in owner is allowed to see. Return an error if nobody is signed in.
- Never return passwords, API keys, webhook secrets, broker credentials, email addresses or full account numbers.
- Return one text content block holding a single JSON object. Numbers must be numbers, not strings. Leave out a field you do not have. Do not invent values.`;
const LOVABLE = {
  tp: `Add one read-only tool named read_city to this app's existing MCP server at /mcp. Do not change any other tool, webhook, order route or risk rule. My Market City dashboard will call it about every 20 seconds, so keep it fast and use an index on the time column.

Input: { "since": string (optional) }. It is the id of the last event the dashboard already has.

Output:
{
  "strategies": [{ "id": "stable strategy id", "name": "ORB", "platform": "NinjaTrader" or "TradingView", "market": "MNQ", "account": "Paper" or "Live", "pv": 2, "at": 1767000000000 }],
  "events": [["1767000000000-<fill id>", { "s": "strategy id", "a": "b" or "s", "q": 1, "p": 21000.25, "m": 1, "c": 1.04, "k": "MNQ", "f": "5", "x": "<fill id>" }]],
  "more": false
}

strategies: every strategy on my Strategies page, including ones with no trades yet. market is the symbol, such as NQ. pv is the dollars per point this app already uses for its own profit: NQ 20, GC 100, RTY 50, ES 50, YM 5, and 1 for stocks. If one strategy trades several markets or accounts, return one entry for each combination with its own id. account is "Paper" for simulated trades and "Live" for real ones.
events: build these from the same paired trades that make up the trade log and Realized P&L on the Accounts & Trades page. Include paper trades. Do not wait for NinjaTrader fills, and do not use raw signals or fills that are not part of a trade. Each trade gives one event for its entry and, once it is closed, one more for its exit. A long trade is "b" then "s". A short trade is "s" then "b". q is the quantity. p is the entry or exit price. m is the strategy's position after that event, positive for long, negative for short, 0 for flat. c is the commission, only if it is stored and not already in the price. x is the trade id followed by "-in" or "-out".
The event id is the entry or exit time in epoch milliseconds, then a dash, then x. Sort by that time. When an exit and an entry have the same time, put the exit first. Return only events after "since" in that order, at most 1000, and set "more" to true when others remain. Without "since", start from my oldest trade, and do not stop at the newest 1000 signals.

Check before you finish: for each strategy, add up the profit of its closed trades from these events. It must equal the Realized P&L on the Accounts & Trades page for the same trades. Tell me both numbers.

${RULES}

When it is done, show me the output for my account with the values shortened, and list any field you could not fill.`,
  fa: `Update the read_city tool on this app's existing MCP server so it returns every alert I send to Telegram. Keep the tool name, the address, the OAuth sign-in and the admin-only check as they are, and do not change what is posted to Telegram.

The problem: I send alerts at 7am, 9am, 3pm and 7pm New York time, covering stocks, options, futures, forex and perps. The tool returns only the 9am send, with no forex and no perps.

First, find the code that posts each of the four sends to Telegram, and tell me where each one stores its alerts.
- If a send is stored in another table, read that table too.
- If a send is posted without being stored, make that send also save a copy of each alert, at the moment it is posted, in a new table named city_alerts that only admins can read. Do not use trade_signals for this, so nothing else on the site changes.

Input: { "since": string (optional) }, a time in epoch milliseconds.

Output:
{
  "strategies": [],
  "events": [],
  "asOf": 1767000000000,
  "alerts": [{ "id": "row id", "at": 1767000000000, "market": "stocks" or "options" or "futures" or "forex" or "perps", "send": "7am" or "9am" or "3pm" or "7pm", "symbol": "NQ", "side": "buy" or "sell", "entry": 28275, "stop": 28225, "target": 28400, "status": "waiting" or "active" or "closed", "result": "win" or "loss" or "expired", "note": "short thesis or trigger" }]
}

Without since: every alert from the last 30 days, newest first, at most 500. With since: only alerts created or changed after that time.
asOf is the server's time when it read the rows. If you cannot tell when an alert last changed, ignore since and leave asOf out.
at is the time the alert was sent. send is which of the four sends it belongs to. market is the type of alert. Write forex symbols like EUR/USD and perps like BTC-PERP.
side is direction, entry is entry_price, stop is stop_loss, target is take_profit. status is "closed" when is_active is false, "active" when triggered_at is set, and otherwise "waiting". Leave out result while an alert is open. note is trigger_condition if present, otherwise thesis, cut to 200 characters.
Return each alert once. If the same alert is in two tables, return one of them.
Read only the tables that hold these alerts. Never read or return learner, profile, junior, parental consent or purchase data.

Rules for the tool:
${RULES.replace(/^.*\n/, '')}

When it is done, show me a table with one row for each send of the last 2 days: its time, how many alerts it had, and which markets. If a send is missing, tell me why.`
};
