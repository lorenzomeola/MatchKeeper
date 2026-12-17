-- Preferencia de los recordatorios por email que el equipo de MatchKeeper manda de vez en cuando desde /admin/inbox.
-- Se pega entero en el SQL Editor de Supabase. Idempotente: se puede correr varias veces.
alter table public.profiles add column if not exists reminder_emails boolean not null default true;
grant update (reminder_emails) on table public.profiles to authenticated;
