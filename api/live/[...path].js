// /api/live/* — public, read-only: manifest, story, config. One Serverless Function.
import { handleCors, pathSegments } from '../_lib/supabaseClients.js';
import { manifest, storyBatch, config } from '../../src/controllers/live.js';

export default async function handler(req, res) {
  if (handleCors(req, res)) return;
  const seg = pathSegments(req, '/api/live');
  if (seg.length === 1 && seg[0] === 'manifest') return manifest(req, res);
  if (seg.length === 1 && seg[0] === 'story') return storyBatch(req, res);
  if (seg.length === 1 && seg[0] === 'config') return config(req, res);
  return res.status(404).json({ error: 'not_found' });
}
