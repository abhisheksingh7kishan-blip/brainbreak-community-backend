-- Adds the long "details" text shown on the full announcement page. Safe to re-run.
alter table public.announcements add column if not exists details text not null default '';
alter table public.announcements drop constraint if exists announcements_details_len;
alter table public.announcements add constraint announcements_details_len check (char_length(details) <= 900);
