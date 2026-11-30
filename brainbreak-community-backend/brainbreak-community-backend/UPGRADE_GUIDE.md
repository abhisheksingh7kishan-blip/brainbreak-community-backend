# Live Story + Admin + Developer upgrade — setup (about 10 minutes, once)

## 1. Database
Supabase → SQL Editor → run **sql/13_story_live_admin.sql** (safe to re-run).

## 2. Vercel environment variables
Add **DEV_PASSWORD** (8+ characters) → Settings → Environment Variables → redeploy.
Optional: `DEV_SESSION_SECRET`, `STORY_BASE_FLOOR` (see .env.example).

## 3. Deploy this folder to Vercel as before.
Open the status page: every row should be green, including *Story & slider tables* and *Developer password set*.
`admin.html` no longer needs your Supabase URL/key pasted in — it reads them from the backend.

## 4. Ship the new game once
Use the updated `game-1-3.html` in your APK (this is the LAST repack you need for new levels).

## Daily use
* **Make a story level:** status page → *Developer game* → enter DEV_PASSWORD → the main editor opens on the next free floor →
  build → **SAVE**. You'll see "LIVE ✓ floor N". Players receive it next time they open the game (cached for offline).
* **Slider messages / bans / removing levels / reordering story floors:** status page → *Admin panel*.
* **New game build later:** `node scripts/build-dev-game.mjs path/to/game.html` regenerates `private/dev-game.html`, then redeploy.

## Rules the system enforces
* Floors 1–167 live inside the app and can't be changed online. Online floors are 168, 169, 170… with no gaps.
* Floors added later than your APK's baked-in count are ignored if you later bake them in (the app's own copy wins).
* A banned creator's levels are removed, they can't publish (the database blocks it), and they vanish from leaderboards.
