# Storage diet - what to run, in order

1. `sql/00_storage_audit.sql`  (read-only) - run the blocks, send me the results.
2. `sql/10_storage_diet.sql`   - the migration. Safe to re-run. Changes no API and no level data.
3. `sql/11_reclaim_space.sql`  - run ONE line at a time; this is what actually shrinks the database size.
4. Deploy the 2 changed backend files (`api/community/publish.js`, `src/controllers/levels.js`) - same folders as before.
5. Optional: `sql/12_optional_deep_clean.sql` after you have seen the audit.

Do NOT re-run files 1-9 afterwards (file 4 would bring back the old play-cooldown function, file 1 the dropped snapshot view).

The game file needs no change: the API requests and responses are identical to before.
