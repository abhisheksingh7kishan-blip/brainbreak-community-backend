// /api/dev/* — developer page + story write endpoints. Deliberately NO wildcard CORS: same-origin only.
import { pathSegments } from '../_lib/supabaseClients.js';
import { handle } from '../../src/controllers/dev.js';

export default async function handler(req, res) {
  let seg = pathSegments(req, '/api/dev');
  if (!seg.length) {                       // pretty URL: /dev is rewritten to this function
    const p = String(req.url || '').split('?')[0];
    if (p === '/dev' || p === '/dev/') seg = ['page'];
    if (p === '/status' || p === '/status/') seg = ['status'];
  }
  return handle(req, res, seg);
}
