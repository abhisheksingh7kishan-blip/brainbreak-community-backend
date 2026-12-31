// /api/health.js
//
// GET /api/health
// Quick way to confirm (from a phone browser, no tools needed) that env
// vars are set and Supabase is reachable, right after deploying. Never
// returns key values — only whether each is present, and whether a basic
// public query succeeds.

import { clientFor, handleCors, serviceClient } from './_lib/supabaseClients.js';
import { devConfigured, isDevSession } from './_lib/devAuth.js';

export default async function handler(req, res) {
  if (handleCors(req, res)) return;

  const envOk = {
    SUPABASE_URL: !!process.env.SUPABASE_URL,
    SUPABASE_ANON_KEY: !!process.env.SUPABASE_ANON_KEY,
    SUPABASE_SERVICE_ROLE_KEY: !!process.env.SUPABASE_SERVICE_ROLE_KEY,
  };

  let dbOk = false;
  let dbError = null;
  try {
    const supabase = clientFor(req);
    const { error } = await supabase.rpc('get_creator_leaderboard', { p_category: 'most_played', p_page: 1, p_limit: 1 });
    if (error) throw error;
    dbOk = true;
  } catch (e) {
    dbError = e.message;
  }

  // Optional features: reported separately so a missing optional setup never turns the whole backend red.
  let storyTable = false, storyFloors = 0, announcementsTable = false;
  try {
    const sb = serviceClient();
    const s = await sb.from('story_levels').select('*', { count: 'exact', head: true });
    if (!s.error) { storyTable = true; storyFloors = s.count || 0; }
    const a = await sb.from('announcements').select('*', { count: 'exact', head: true });
    announcementsTable = !a.error;
  } catch (e) { /* ignore */ }
  const allOk = Object.values(envOk).every(Boolean) && dbOk;
  if (!isDevSession(req)) return res.status(allOk ? 200 : 500).json({ ok: allOk, database: dbOk });   // public: no internals
  return res.status(allOk ? 200 : 500).json({
    ok: allOk, env: envOk, database: dbOk, dbError,
    live: { migration13: storyTable && announcementsTable, storyFloors },
    dev: { passwordSet: devConfigured() },
  });
}
