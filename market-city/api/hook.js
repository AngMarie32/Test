/* Strategies post here: https://your-site/hook/<their own link token> */
import { box, guard, reply, Problem } from '../server/inbox.js';
export default { fetch: guard(async (req, url) => {
  if (req.method !== 'POST') throw new Problem(405, 'Send signals here with POST.');
  await box().hook(url.searchParams.get('token') || url.pathname.split('/').pop(), await req.text()); return reply({ ok: true });
}) };
