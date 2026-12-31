# Account deletion (migration 15)
- sql/15_delete_user_data.sql: `delete_user_data(uuid)` removes a player's profile, levels, interactions and sign-in account (schema-agnostic, one transaction).
- POST /api/community/profile/me {action:'delete',confirm:'DELETE'}; Admin creators/erase; public/delete-account.html; privacy policy updated (optional email + password, deletion).

# Live Story, slider messages, moderation, developer game (migration 13)
- sql/13_story_live_admin.sql: tables `story_levels`, `announcements`, `creator_bans`, `moderation_removed`, `auth_throttle`; ban trigger on `levels`; `creator_leaderboard_live` hides banned creators; service-role functions `story_save`, `story_swap`, `story_delete_shift`, `admin_*`.
- New functions: `api/live/[...path].js` (public manifest/story/config, CDN-cached), `api/dev/[...path].js` (password-gated developer game + story save/delete). Admin dispatcher gains stats / levels / creators / announcements / story routes (src/controllers/adminTools.js). 10 serverless functions total.
- publish.js refuses banned creators; health.js reports migration/password state; status page links to Admin and Developer.
- public/admin.html rewritten as a tabbed panel and no longer needs hard-coded Supabase values.
- src/devGame.generated.js + scripts/build-dev-game.mjs: developer build of the game (music and large images stripped).
- test/live.test.mjs (23 checks) + test/mocks/fake-supabase.mjs.

## Storage diet (sql 10-12, publish.js, levels.js)
- sql/00_storage_audit.sql (read-only audit), sql/10_storage_diet.sql (migration), sql/11_reclaim_space.sql (VACUUM FULL), sql/12_optional_deep_clean.sql (version pruning + abandoned anonymous users).
- publish.js: title/description caps 40/200, unchanged republish no longer stores a new version, prunes old versions.
- levels.js: report details capped at 200. See STORAGE_DIET.md for run order.

## Unreleased — Achievements, titles & showcase
- sql/8_player_achievements_titles.sql: new tables `player_achievement_defs`, `player_achievements`, `achievement_titles`, `achievement_profile`; function `sync_my_achievements()`; `sync_creator_achievements()` extended with `architect_of_chaos` + `creator_milestone`; `get_creator_profile()` returns `equippedTitle` + `showcase`.
- `GET|POST /api/community/creators/me/achievements` (creators dispatcher + `myAchievements` controller). No new Vercel function.
- test/dispatch.test.mjs: 6 new checks.

# Backend changes since the original upload

This tree = the original `brainbreak-community-backend` + every fix made afterwards.
`vercel.json`, `package.json`, `.env.example`, `public/`, the admin/cron/health routes and sql files 1-4 are unchanged.

## SQL — run in this order (files 1-4 and community_world.sql were already run)
| File | What it does |
|---|---|
| `sql/5_leaderboard_live_fix.sql` | Creator leaderboards rank from live data (`creator_leaderboard_live`) instead of the daily snapshot; new creators and renames show immediately. |
| `sql/6_difficulty_rating.sql` | Adds `difficulty_score / difficulty_bars / difficulty_version` to `levels`, a guard so players cannot write them, `set_level_difficulty()` (service role only), and updated `get_level_public` / `get_discover_levels` ("complex" ranks by the real score). |
| `sql/7_fix_likes_unique_names_creator_search.sql` | Fixes likes/favorites never saving (triggers now set `app.bypass_level_guard`), recounts all counters, makes display names unique (case/space/_/- insensitive), adds `is_display_name_available()` and `search_creators()`. |

## Code
| File | Change |
|---|---|
| `api/_lib/communityCodec.js` (new) | Server copy of the game's level codec, used to decode stored levels. |
| `api/_lib/levelDifficulty.js` (new) | The difficulty algorithm (identical to the one in the game) + `rateStoredLevel()`. |
| `api/_lib/supabaseClients.js` | `Cache-Control: no-store` on every response; "name already taken" -> clean 409 `name_taken`. |
| `api/community/publish.js` | Rates the level server-side right after publishing (lazy-loaded, can never block a publish). |
| `api/community/profile/me.js` | `GET ?checkName=` live availability check; error `code` passthrough. |
| `api/community/creators/[...path].js` | New route `GET /creators/search?q=`. |
| `src/controllers/interactions.js` | Like/favorite accept `{levelId, action}` or `{levelId, active}`, treat duplicates as success, return live `likes`/`favorites` totals. |
| `src/controllers/levels.js` | Discover self-heals: rates any unrated published level before listing; reports `rating.error` if it cannot. |
| `src/controllers/creators.js` | Leaderboard `hasMore` + caller's own exact rank (`me=1`); `getMyLevels` supports `?status=published` and returns rating/publishedAt; new `searchCreators`. |
| `test/difficulty.test.mjs` (new) | 25 checks for the difficulty algorithm. |

## Run the tests
```
mkdir -p node_modules/@supabase/supabase-js
echo '{"name":"@supabase/supabase-js","version":"0.0.0-stub","type":"module","main":"index.js"}' > node_modules/@supabase/supabase-js/package.json
cp test/mocks/supabase-js-stub.mjs node_modules/@supabase/supabase-js/index.js
node test/dispatch.test.mjs && node test/difficulty.test.mjs
```
(Do not commit that stub `node_modules`.)
