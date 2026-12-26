/* The same inbox as a claude.ai connector: https://your-site/mcp/<city key> */
import { box, guard, mcp, originOf, reply, Problem } from '../server/inbox.js';
export default { fetch: guard(async (req, url) => {
  if (req.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'POST' } });
  await box().check(url.searchParams.get('key') || url.pathname.split('/').pop());
  let m; try { m = await req.json(); } catch { throw new Problem(400, 'Unreadable request.'); }
  const out = Array.isArray(m) ? (await Promise.all(m.slice(0, 20).map(x => mcp(box(), x, originOf(req))))).filter(Boolean) : await mcp(box(), m, originOf(req));
  return out && (!Array.isArray(out) || out.length) ? reply(out) : new Response(null, { status: 202 });
}) };
