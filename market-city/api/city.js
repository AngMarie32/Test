/* The city page's own requests, when it is opened from this site. */
import { box, guard, originOf, reply, Problem } from '../server/inbox.js';
export default { fetch: guard(async req => {
  if (req.method !== 'POST') throw new Problem(405, 'Use POST.');
  let a; try { a = await req.json(); } catch { throw new Problem(400, 'Unreadable request.'); } if (!a || typeof a !== 'object') throw new Problem(400, 'Unreadable request.');
  if (a.op === 'claim') return reply({ origin: originOf(req), ...await box().claim() });
  await box().check((req.headers.get('authorization') || '').replace(/^Bearer /, '')); return reply({ origin: originOf(req), ...await box().run(a.op, a) });
}) };
