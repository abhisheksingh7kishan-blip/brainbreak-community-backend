// Admin-only tools (Supabase admin login required): stats, community levels, creators/bans,
// slider announcements, and live Story Mode management. All writes go through service-role-only SQL functions.
import { requireAdmin, serviceClient } from '../../api/_lib/supabaseClients.js';
import { validateFloorDef, STORY_BASE_FLOOR } from '../../api/_lib/storyValidate.js';

const PAGE = 25;
const isUuid = (s) => typeof s === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
const safeQ = (q) => String(q || '').replace(/[^\p{L}\p{N} _-]/gu, '').trim().slice(0, 40);
const fail = (res, code, msg) => res.status(code).json({ error: msg });
function dbMsg(e) {
  const m = (e && e.message) || '';
  if (/restricted|not found|built into the app|next free floor|cannot be banned|cannot be deleted/i.test(m)) return m;
  console.error('admin tool error', e);
  return 'Something went wrong. Please try again.';
}

export async function handle(req, res, seg) {
  const auth = await requireAdmin(req, res);
  if (!auth) return;
  const sb = serviceClient();
  const body = req.body || {};
  const q = req.query || {};
  const [a, b] = seg;
  const get = req.method === 'GET', post = req.method === 'POST';
  try {
    // ---------- overview ----------
    if (a === 'stats' && get) {
      const count = async (t, f) => { let r = sb.from(t).select('*', { count: 'exact', head: true }); if (f) r = f(r); const { count: c, error } = await r; if (error) throw error; return c || 0; };
      const [published, removed, pendingReports, banned, story, announcements] = await Promise.all([
        count('levels', (r) => r.eq('status', 'published')), count('levels', (r) => r.eq('status', 'removed')),
        count('level_reports', (r) => r.eq('status', 'pending')), count('creator_bans'), count('story_levels'),
        count('announcements', (r) => r.eq('active', true))]);
      return res.status(200).json({ publishedLevels: published, removedLevels: removed, pendingReports, bannedCreators: banned, storyLiveFloors: story, storyBase: STORY_BASE_FLOOR(), activeAnnouncements: announcements });
    }

    // ---------- community levels ----------
    if (a === 'levels' && b === 'list' && get) {
      const page = Math.max(1, parseInt(q.page, 10) || 1);
      const status = ['published', 'removed'].includes(q.status) ? q.status : 'published';
      let r = sb.from('levels').select('id, title, status, creator_id, play_count, like_count, published_at').eq('status', status)
        .order('published_at', { ascending: false, nullsFirst: false }).range((page - 1) * PAGE, page * PAGE - 1);
      const s = safeQ(q.q); if (s) r = r.ilike('title', `%${s}%`);
      const { data, error } = await r; if (error) throw error;
      const ids = [...new Set((data || []).map((l) => l.creator_id))];
      const names = {};
      if (ids.length) { const { data: p } = await sb.from('profiles').select('id, username, display_name').in('id', ids); (p || []).forEach((x) => { names[x.id] = x.display_name || x.username; }); }
      return res.status(200).json({ page, hasMore: (data || []).length === PAGE, items: (data || []).map((l) => ({ id: l.id, title: l.title, status: l.status, creatorId: l.creator_id, creator: names[l.creator_id] || 'Unknown', plays: l.play_count, likes: l.like_count, publishedAt: l.published_at })) });
    }
    if (a === 'levels' && b === 'remove' && post) {
      if (!isUuid(body.levelId)) return fail(res, 400, 'levelId required');
      const { error } = await sb.rpc('admin_remove_level', { p_level_id: body.levelId, p_reason: String(body.reason || '').slice(0, 200) || null, p_source: 'manual' });
      if (error) throw error; return res.status(200).json({ ok: true });
    }
    if (a === 'levels' && b === 'restore' && post) {
      if (!isUuid(body.levelId)) return fail(res, 400, 'levelId required');
      const { error } = await sb.rpc('admin_restore_level', { p_level_id: body.levelId });
      if (error) throw error; return res.status(200).json({ ok: true });
    }

    // ---------- creators ----------
    if (a === 'creators' && b === 'list' && get) {
      const page = Math.max(1, parseInt(q.page, 10) || 1);
      const bansOnly = q.banned === '1';
      const { data: bans } = await sb.from('creator_bans').select('user_id, reason, banned_at');
      const banMap = {}; (bans || []).forEach((x) => { banMap[x.user_id] = x; });
      let rows;
      if (bansOnly) {
        const ids = Object.keys(banMap).slice((page - 1) * PAGE, page * PAGE);
        if (!ids.length) rows = [];
        else { const { data, error } = await sb.from('creator_stats').select('creator_id, username, display_name, total_published, total_plays').in('creator_id', ids); if (error) throw error; rows = data; }
      } else {
        let r = sb.from('creator_stats').select('creator_id, username, display_name, total_published, total_plays')
          .order('total_published', { ascending: false }).order('creator_id').range((page - 1) * PAGE, page * PAGE - 1);
        const s = safeQ(q.q);
        if (s) r = r.or(`display_name.ilike.%${s}%,username.ilike.%${s}%`);
        const { data, error } = await r; if (error) throw error; rows = data;
      }
      return res.status(200).json({ page, hasMore: (rows || []).length === PAGE, items: (rows || []).map((c) => ({ id: c.creator_id, name: c.display_name || c.username, published: c.total_published, plays: c.total_plays, banned: !!banMap[c.creator_id], banReason: (banMap[c.creator_id] || {}).reason || null })) });
    }
    if (a === 'creators' && b === 'ban' && post) {
      if (!isUuid(body.creatorId)) return fail(res, 400, 'creatorId required');
      const { data, error } = await sb.rpc('admin_ban_creator', { p_creator: body.creatorId, p_reason: String(body.reason || '').slice(0, 200) || 'Banned by moderator', p_admin: auth.userId });
      if (error) throw error; return res.status(200).json({ ok: true, levelsRemoved: data });
    }
    if (a === 'creators' && b === 'erase' && post) {   // handles emailed deletion requests
      if (!isUuid(body.creatorId)) return fail(res, 400, 'creatorId required');
      const { error } = await sb.rpc('delete_user_data', { p_user: body.creatorId });
      if (error) throw error; return res.status(200).json({ ok: true });
    }
    if (a === 'creators' && b === 'unban' && post) {
      if (!isUuid(body.creatorId)) return fail(res, 400, 'creatorId required');
      const { data, error } = await sb.rpc('admin_unban_creator', { p_creator: body.creatorId, p_restore: body.restore !== false });
      if (error) throw error; return res.status(200).json({ ok: true, levelsRestored: data });
    }

    // ---------- slider announcements ----------
    if (a === 'announcements' && b === 'list' && get) {
      const { data, error } = await sb.from('announcements').select('*').order('sort').order('created_at', { ascending: false });
      if (error) throw error; return res.status(200).json({ items: data || [] });
    }
    if (a === 'announcements' && b === 'save' && post) {
      const title = String(body.title || '').trim().slice(0, 60);
      if (!title) return fail(res, 400, 'Title is required.');
      const color = /^#[0-9A-Fa-f]{6}$/.test(body.color || '') ? body.color : '#36D9FF';
      const date = (v) => { if (!v) return null; const d = new Date(v); return isNaN(d) ? null : d.toISOString(); };
      const row = { kicker: String(body.kicker || 'ANNOUNCEMENT').trim().slice(0, 30) || 'ANNOUNCEMENT', title, body: String(body.body || '').trim().slice(0, 160), color,
        active: body.active !== false, starts_at: date(body.startsAt), ends_at: date(body.endsAt), sort: parseInt(body.sort, 10) || 0, updated_at: new Date().toISOString() };
      // 'details' only when used, so saving still works before migration 14 has been run
      const details = String(body.details || '').trim().slice(0, 900);
      if (details || isUuid(body.id)) row.details = details;
      if (row.starts_at && row.ends_at && row.ends_at <= row.starts_at) return fail(res, 400, 'End must be after start.');
      const r = isUuid(body.id) ? sb.from('announcements').update(row).eq('id', body.id) : sb.from('announcements').insert(row);
      const { error } = await r;
      if (error) { if (/details/i.test(error.message || '')) return fail(res, 400, 'Run sql/14_announcement_details.sql in Supabase first (adds the details column).'); throw error; }
      return res.status(200).json({ ok: true });
    }
    if (a === 'announcements' && b === 'delete' && post) {
      if (!isUuid(body.id)) return fail(res, 400, 'id required');
      const { error } = await sb.from('announcements').delete().eq('id', body.id); if (error) throw error; return res.status(200).json({ ok: true });
    }

    // ---------- live story ----------
    if (a === 'story' && b === 'list' && get) {
      const base = STORY_BASE_FLOOR();
      const { data, error } = await sb.from('story_levels').select('floor, version, updated_at, level_data').gt('floor', base).order('floor');
      if (error) throw error;
      return res.status(200).json({ base, items: (data || []).map((r) => ({ floor: r.floor, version: r.version, updatedAt: r.updated_at, objects: (r.level_data.objects || []).length, platforms: (r.level_data.platforms || []).length, timeLimit: r.level_data.timeLimit ?? null })) });
    }
    if (a === 'story' && b === 'get' && get) {
      const floor = parseInt(q.floor, 10);
      const { data, error } = await sb.from('story_levels').select('floor, version, level_data').eq('floor', floor).maybeSingle();
      if (error) throw error; if (!data) return fail(res, 404, 'Floor not found.');
      return res.status(200).json({ floor: data.floor, version: data.version, def: data.level_data });
    }
    if (a === 'story' && b === 'move' && post) {
      const floor = parseInt(body.floor, 10), other = body.dir === 'up' ? floor - 1 : floor + 1;
      const { error } = await sb.rpc('story_swap', { p_a: floor, p_b: other, p_base: STORY_BASE_FLOOR() });
      if (error) throw error; return res.status(200).json({ ok: true });
    }
    if (a === 'story' && b === 'delete' && post) {
      const { error } = await sb.rpc('story_delete_shift', { p_floor: parseInt(body.floor, 10), p_base: STORY_BASE_FLOOR() });
      if (error) throw error; return res.status(200).json({ ok: true });
    }
    if (a === 'story' && b === 'import' && post) {
      const floors = body.floors && typeof body.floors === 'object' ? body.floors : null;
      if (!floors) return fail(res, 400, 'Send {"floors": {"168": {...}, ...}}');
      const base = STORY_BASE_FLOOR();
      const ids = Object.keys(floors).map(Number).filter((n) => Number.isInteger(n) && n > base).sort((x, y) => x - y);
      if (!ids.length) return fail(res, 400, `No floors above ${base} found in that file.`);
      let saved = 0;
      for (const id of ids) {
        const v = validateFloorDef(floors[id], id);
        if (!v.ok) return fail(res, 400, `Floor ${id}: ${v.error} (${saved} floors were imported before this one)`);
        const { error } = await sb.rpc('story_save', { p_floor: id, p_data: v.def, p_base: base });
        if (error) return fail(res, 400, `Floor ${id}: ${dbMsg(error)} (${saved} floors were imported before this one)`);
        saved++;
      }
      return res.status(200).json({ ok: true, imported: saved });
    }
    return fail(res, 404, 'not_found');
  } catch (e) {
    return fail(res, 400, dbMsg(e));
  }
      }
        
