// Server-side validation for a Story floor definition sent from the developer editor.
// Structural safety only (the game itself is the authority on gameplay) — it must accept every floor the editor can make.
export const STORY_BASE_FLOOR = () => Math.max(1, parseInt(process.env.STORY_BASE_FLOOR || '167', 10) || 167);
const MAX_BYTES = 300 * 1024;
const num = (v) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 100000;

export function validateFloorDef(def, floor) {
  if (!Number.isInteger(floor) || floor < 1 || floor > 500) return { ok: false, error: 'Floor must be a whole number from 1 to 500.' };
  if (!def || typeof def !== 'object' || Array.isArray(def)) return { ok: false, error: 'Level data is missing.' };
  let json;
  try { json = JSON.stringify(def); } catch (e) { return { ok: false, error: 'Level data is not valid JSON.' }; }
  if (json.length > MAX_BYTES) return { ok: false, error: 'Level is too large (limit 300 KB).' };
  if (!Array.isArray(def.platforms) || def.platforms.length > 800) return { ok: false, error: 'Level has no valid platforms list.' };
  if (!Array.isArray(def.objects) || def.objects.length < 1 || def.objects.length > 2000) return { ok: false, error: 'Level needs at least one object (an exit) before it can go live.' };
  if (!num(def.width) || def.width < 100 || !num(def.height) || def.height < 100) return { ok: false, error: 'Level width/height is invalid.' };
  for (const k of ['spawnA', 'spawnB']) if (!def[k] || !num(def[k].x) || !num(def[k].y)) return { ok: false, error: 'Spawn point ' + k + ' is invalid.' };
  if (def.timeLimit != null && !num(def.timeLimit)) return { ok: false, error: 'Time limit is invalid.' };
  for (const p of def.platforms) if (!p || !num(p.x) || !num(p.y) || !num(p.w) || !num(p.h)) return { ok: false, error: 'A platform has invalid numbers.' };
  for (const o of def.objects) if (!o || typeof o.type !== 'string' || o.type.length > 60 || !num(o.x) || !num(o.y)) return { ok: false, error: 'An object has invalid data.' };
  const clean = JSON.parse(json);
  clean.id = floor;
  return { ok: true, def: clean };
}
