/* The inbox: receives strategy signals, keeps them, and hands them to the city.
   One-way by design: nothing here can place, change or cancel an order.

   Storage is Redis. hooks: link token -> strategy id. strategies: id -> details.
   events: a stream of signals, oldest dropped after KEEP. key: a hash of the owner's city key. */
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

const KEEP = 20000, PAGE = 1000, NINJA = '*ninja';
const sha = s => createHash('sha256').update(s).digest('hex'), token = n => randomBytes(n).toString('base64url');
export class Problem extends Error { constructor(status, message) { super(message); this.status = status; } }

/* Redis over HTTPS (Upstash). Vercel adds these variables when the database is connected. */
export function upstash(env = process.env) {
  const find = end => env[Object.keys(env).find(k => k.endsWith(end) && !k.includes('READ_ONLY'))];
  const url = find('REDIS_REST_URL') || find('KV_REST_API_URL'), auth = find('REDIS_REST_TOKEN') || find('KV_REST_API_TOKEN');
  if (!url || !auth) return async () => { throw new Problem(503, 'No database is connected to this project yet. Add Upstash Redis in Vercel, then redeploy.'); };
  return async (...cmds) => {
    const r = await fetch(url + '/pipeline', { method: 'POST', headers: { Authorization: 'Bearer ' + auth }, body: JSON.stringify(cmds) });
    if (!r.ok) throw new Problem(502, 'The database did not answer.');
    return (await r.json()).map(x => { if (x.error) throw new Problem(502, 'The database refused a command.'); return x.result; });
  };
}

const text = (v, n) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n);
const num = v => { if (v == null || v === '') return undefined; const n = Number(String(v).replace(/[$,\s]/g, '')); return Number.isFinite(n) ? n : undefined; };

/* Turn whatever a platform sent into one small record.
   a: b buys, s sells. q: size. p: price. m: position afterwards, signed. k: market. f: timeframe.
   v: dollars per point. c: commission. n: profit the sender worked out. x: fill id. w: words. */
export function readSignal(raw) {
  let d; try { d = JSON.parse(raw); } catch { d = null; }
  if (!d || typeof d !== 'object' || Array.isArray(d)) { const w = text(raw, 200); if (!w) throw new Problem(400, 'Empty message.'); return { w }; }
  const e = {}, act = text(d.action ?? d.signal ?? d.side, 20).toLowerCase().replace(/[^a-z]/g, ''), where = text(d.position ?? d.market_position, 10).toLowerCase();
  const q = num(d.qty ?? d.quantity ?? d.contracts), size = num(d.size ?? d.position_size), sign = { long: 1, short: -1, flat: 0 }[where];
  if (['buy', 'buytocover'].includes(act)) e.a = 'b'; else if (['sell', 'sellshort'].includes(act)) e.a = 's';
  if (e.a) e.q = q > 0 ? q : 1;
  if (sign === 0) e.m = 0; else if (sign && size !== undefined) e.m = sign * Math.abs(size); else if (sign && !e.a) e.m = sign * (q || 1);
  if (!e.a && e.m === undefined) { if (['long', 'enterlong'].includes(act)) e.m = q || 1; else if (['short', 'entershort'].includes(act)) e.m = -(q || 1); else if (['flat', 'exit', 'close'].includes(act)) e.m = 0; }
  for (const [k, v] of [['p', d.price], ['v', d.point_value], ['c', d.commission], ['n', d.pnl]]) { const x = num(v); if (x !== undefined) e[k] = x; }
  for (const [k, v, n] of [['k', d.ticker ?? d.market ?? d.symbol, 40], ['f', d.tf ?? d.interval, 10], ['x', d.id, 80], ['w', d.text ?? d.message, 200]]) { const x = text(v, n); if (x && !x.includes('{{')) e[k] = x; }
  if (d.test) e.t = 1;
  if (!e.a && e.m === undefined && e.n === undefined && !e.w && !e.t) e.w = text(raw, 200);
  return e;
}

export function inbox(redis) {
  const put = e => ['XADD', 'events', 'MAXLEN', '~', String(KEEP), '*', 'e', JSON.stringify(e)];
  let known; // the key's hash, remembered between requests
  async function check(key) {
    known = known || (await redis(['GET', 'key']))[0]; if (!known) throw new Problem(409, 'unclaimed');
    const a = Buffer.from(sha(String(key || ''))), b = Buffer.from(known); if (!timingSafeEqual(a, b)) throw new Problem(401, 'That city key is not right.');
  }
  async function claim() { const key = token(24), [ok] = await redis(['SET', 'key', sha(key), 'NX']); if (!ok) throw new Problem(409, 'This inbox already has an owner.'); return { key }; }

  async function hook(tok, raw) {
    if (!/^[\w-]{20,60}$/.test(tok || '')) throw new Problem(404, 'Unknown link.'); if (raw.length > 8000) throw new Problem(413, 'Message too long.');
    let [id] = await redis(['HGET', 'hooks', tok]); if (!id) throw new Problem(404, 'Unknown link.');
    const e = readSignal(raw);
    if (id !== NINJA) { await redis(put({ s: id, ...e })); return; }
    const d = JSON.parse(raw), name = text(d.strategy, 60) || 'Unnamed strategy', acct = text(d.account, 30), market = e.k || ''; // the add-on names its strategy, and new ones get a house
    id = 'n' + sha([name, market, acct].join('|')).slice(0, 12);
    await redis(['HSETNX', 'strategies', id, JSON.stringify({ id, name, platform: 'NinjaTrader', market, account: acct, pv: e.v || null, at: Date.now() })], put({ s: id, ...e }));
  }

  const load = async id => { const [s] = await redis(['HGET', 'strategies', String(id)]); if (!s) throw new Problem(404, 'That strategy no longer exists.'); return JSON.parse(s); };
  function details(a, old = {}) {
    const name = a.name === undefined ? old.name : text(a.name, 60), pv = a.pv === undefined ? old.pv : a.pv === null || a.pv === '' ? null : num(a.pv); if (!name) throw new Problem(400, 'Give the strategy a name.');
    if (pv != null && !(pv > 0)) throw new Problem(400, 'Dollars per point must be more than zero.');
    return { ...old, name, pv: pv ?? null, market: a.market === undefined ? old.market || '' : text(a.market, 40) };
  }
  const ops = {
    async read({ since }) {
      const from = /^\d+-\d+$/.test(since || '') ? '(' + since : '-', [all, ev] = await redis(['HVALS', 'strategies'], ['XRANGE', 'events', from, '+', 'COUNT', String(PAGE)]);
      return { strategies: all.map(s => JSON.parse(s)).sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1)), events: ev.map(([i, f]) => [i, JSON.parse(f[1])]), more: ev.length === PAGE };
    },
    async add(a) {
      const [n] = await redis(['HLEN', 'strategies']); if (n >= 200) throw new Problem(400, 'The village is full at 200 strategies.');
      const id = 't' + token(9), tok = token(24), s = { ...details(a), id, platform: a.platform === 'Other' ? 'Other' : 'TradingView', token: tok, at: Date.now() };
      await redis(['HSET', 'strategies', id, JSON.stringify(s)], ['HSET', 'hooks', tok, id]); return { strategy: s };
    },
    async edit(a) { const s = details(a, await load(a.id)); await redis(['HSET', 'strategies', s.id, JSON.stringify(s)]); return { strategy: s }; },
    async relink(a) { const s = await load(a.id); if (!s.token) throw new Problem(400, 'NinjaTrader strategies share one link.'); const old = s.token; s.token = token(24); await redis(['HSET', 'hooks', s.token, s.id], ['HDEL', 'hooks', old], ['HSET', 'strategies', s.id, JSON.stringify(s)]); return { strategy: s }; },
    async remove(a) { const s = await load(a.id); await redis(['HDEL', 'strategies', s.id], ...(s.token ? [['HDEL', 'hooks', s.token]] : [])); return { removed: s.id }; },
    async test(a) { const s = await load(a.id); await redis(put({ s: s.id, t: 1 })); return { sent: true }; },
    async ninja({ fresh }) {
      const [old] = await redis(['GET', 'ninja']); if (old && !fresh) return { token: old };
      const t = token(24); await redis(['HSET', 'hooks', t, NINJA], ['SET', 'ninja', t], ...(old ? [['HDEL', 'hooks', old]] : [])); return { token: t };
    }
  };
  const run = async (op, args) => { if (!Object.hasOwn(ops, op)) throw new Problem(400, 'Unknown request.'); return ops[op](args || {}); };
  return { check, claim, hook, run };
}

/* The same requests as a claude.ai connector (MCP over HTTP). */
const TOOLS = [
  { name: 'read_city', title: 'Read the village', description: 'Read the strategies in Market City and their signals after an event id.', annotations: { readOnlyHint: true }, inputSchema: { type: 'object', properties: { since: { type: 'string', description: 'Last event id already held' } } } },
  { name: 'change_village', title: 'Change the village', description: 'Add, edit, test or remove a strategy in Market City. It changes the dashboard only and never trades.', annotations: { readOnlyHint: false, destructiveHint: true }, inputSchema: { type: 'object', required: ['op'], properties: { op: { type: 'string', enum: ['add', 'edit', 'relink', 'remove', 'test', 'ninja'] }, id: { type: 'string' }, name: { type: 'string' }, market: { type: 'string' }, pv: { type: ['number', 'null'], description: 'Dollars per point' }, platform: { type: 'string', enum: ['TradingView', 'Other'] }, fresh: { type: 'boolean' } } } }
];
export async function mcp(box, msg, origin) {
  const { id, method, params = {} } = msg || {}, ok = result => ({ jsonrpc: '2.0', id, result });
  if (id === undefined) return null;
  if (method === 'initialize') return ok({ protocolVersion: params.protocolVersion || '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'Market City', version: '1.0.0' } });
  if (method === 'ping') return ok({}); if (method === 'tools/list') return ok({ tools: TOOLS });
  if (method === 'tools/call') {
    try {
      const a = params.arguments || {}, op = params.name === 'read_city' ? 'read' : params.name === 'change_village' && a.op !== 'read' ? a.op : ''; const out = await box.run(op, a);
      return ok({ content: [{ type: 'text', text: JSON.stringify({ origin, ...out }) }] });
    } catch (e) { return ok({ isError: true, content: [{ type: 'text', text: e instanceof Problem ? e.message : 'The inbox had a problem.' }] }); }
  }
  return { jsonrpc: '2.0', id, error: { code: -32601, message: 'Method not found' } };
}

export const reply = (body, status = 200) => new Response(body == null ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
export const guard = f => async req => { try { return await f(req, new URL(req.url, 'https://' + (req.headers.get('host') || 'localhost'))); } catch (e) { if (!(e instanceof Problem)) console.error(e); return reply({ error: e instanceof Problem ? e.message : 'The inbox had a problem.' }, e.status || 500); } };
export const originOf = req => 'https://' + (req.headers.get('x-forwarded-host') || req.headers.get('host'));
let shared; export const box = () => shared || (shared = inbox(upstash()));
