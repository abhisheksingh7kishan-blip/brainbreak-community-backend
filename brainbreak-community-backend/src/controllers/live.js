// Public, read-only endpoints the game calls: story manifest, story level batches, slider messages, config.
// Short CDN caching keeps database load flat no matter how many players open the game.
import { serviceClient } from '../../api/_lib/supabaseClients.js';
import { STORY_BASE_FLOOR } from '../../api/_lib/storyValidate.js';

function cache(res, s) { res.setHeader('Cache-Control', `public, max-age=0, s-maxage=${s}, stale-while-revalidate=${s * 4}`); }

export async function activeAnnouncements(sb) {
  const nowIso = new Date().toISOString();
  const { data, error } = await sb.from('announcements')
    .select('*')   // '*' so this keeps working before migration 14 adds the details column
    .eq('active', true).order('sort', { ascending: true }).order('created_at', { ascending: false }).limit(20);
  if (error) throw error;
  return (data || []).filter((a) => (!a.starts_at || a.starts_at <= nowIso) && (!a.ends_at || a.ends_at > nowIso))
    .slice(0, 8).map((a) => ({ id: a.id, kicker: a.kicker, title: a.title, body: a.body, details: a.details || '', color: a.color, endsAt: a.ends_at || null }));
}

// Only the unbroken run base+1, base+2, ... is ever offered, so a player can never hit a hole in the story.
export async function storyList(sb) {
  const base = STORY_BASE_FLOOR();
  const { data, error } = await sb.from('story_levels').select('floor, version').gt('floor', base).order('floor', { ascending: true }).limit(500);
  if (error) throw error;
  const out = []; let want = base + 1;
  for (const r of data || []) { if (r.floor !== want) break; out.push({ floor: r.floor, v: r.version }); want++; }
  return { base, levels: out };
}

export async function manifest(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'method_not_allowed' });
  try {
    const sb = serviceClient();
    const [story, announcements] = await Promise.all([storyList(sb), activeAnnouncements(sb).catch(() => [])]);
    cache(res, 20);
    return res.status(200).json({ ok: true, serverTime: Date.now(), story, announcements });
  } catch (e) {
    console.error('manifest error', e);
    return res.status(500).json({ ok: false, error: 'unavailable' });
  }
}

export async function storyBatch(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'method_not_allowed' });
  const base = STORY_BASE_FLOOR();
  const floors = String((req.query && req.query.floors) || new URL(req.url, 'http://x').searchParams.get('floors') || '')
    .split(',').map((s) => parseInt(s.split('.')[0], 10)).filter((n) => Number.isInteger(n) && n > base && n <= 500);
  const uniq = [...new Set(floors)].slice(0, 30);
  if (!uniq.length) return res.status(400).json({ error: 'floors required' });
  try {
    const { data, error } = await serviceClient().from('story_levels').select('floor, version, level_data').in('floor', uniq);
    if (error) throw error;
    cache(res, 3600); // URLs carry the version, so a changed level is a new URL
    return res.status(200).json({ ok: true, levels: (data || []).map((r) => ({ floor: r.floor, v: r.version, def: r.level_data })) });
  } catch (e) {
    console.error('story batch error', e);
    return res.status(500).json({ error: 'unavailable' });
  }
}

// The admin/dev pages read the public Supabase values from here (the anon key is public by design).
export function config(req, res) {
  cache(res, 300);
  return res.status(200).json({ supabaseUrl: process.env.SUPABASE_URL || '', anonKey: process.env.SUPABASE_ANON_KEY || '' });
    }
    
