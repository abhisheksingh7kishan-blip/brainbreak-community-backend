-- ============================================================================
-- 11 RECLAIM SPACE  (run AFTER 10_storage_diet.sql)
-- ============================================================================
-- Deleting rows / dropping columns only marks space as reusable; the database size Supabase counts against your
-- 500 MB only goes down after the tables are rewritten. VACUUM FULL does that.
--
-- HOW: paste ONE line at a time into the SQL Editor and Run (VACUUM cannot run together with other statements).
-- It briefly locks that table (seconds for small tables) - run it at a quiet moment. Already-small tables can be skipped.
-- Check the result with the BLOCK 1 query of 00_storage_audit.sql before and after.
-- ============================================================================

vacuum (full, analyze) public.level_play_cooldowns;
vacuum (full, analyze) public.level_play_stats_daily;
vacuum (full, analyze) public.player_achievements;
vacuum (full, analyze) public.creator_achievements;
vacuum (full, analyze) public.level_challenges;
vacuum (full, analyze) public.level_reports;
vacuum (full, analyze) public.profiles;
vacuum (full, analyze) public.levels;
vacuum (full, analyze) public.level_versions;
