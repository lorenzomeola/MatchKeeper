-- Partidos recurrentes (cada 1, 2 o 4 semanas) e invitaciones al portero habitual.
-- Se pega entero en el SQL Editor de Supabase. Idempotente. Usa is_admin (policies.sql).
-- Correr en Preview y en Prod ANTES de desplegar el codigo que lo usa.
--
-- Cada fecha de una serie es un partido normal de public.matches: reservas, pagos y cancelaciones no cambian.
-- La serie solo guarda la plantilla y genera las fechas de las proximas 4 semanas (app/api/cron/series).

create table if not exists public.match_series (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null references public.profiles(id) on delete cascade,
  team_id uuid references public.teams(id) on delete set null,
  interval_weeks smallint not null,
  -- Primera fecha y hora de pared de Londres: asi el cambio de horario no mueve la hora del partido.
  first_date date not null,
  start_time time not null,
  duration_minutes smallint not null,
  ends_on date,
  address text not null,
  lat double precision not null,
  lng double precision not null,
  format smallint,
  surface text,
  level text,
  budget_suggested numeric(10, 2),
  keepers_needed smallint not null default 1,
  pref_age_min text,
  pref_age_max text,
  notes text,
  -- Portero habitual: se le invita a cada fecha nueva con esta tarifa.
  regular_keeper_id uuid references public.profiles(id) on delete set null,
  regular_rate numeric(10, 2),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.match_series drop constraint if exists match_series_interval_check;
alter table public.match_series
  add constraint match_series_interval_check check (interval_weeks in (1, 2, 4));
alter table public.match_series drop constraint if exists match_series_keepers_check;
alter table public.match_series
  add constraint match_series_keepers_check check (keepers_needed in (1, 2));

create index if not exists match_series_created_by_idx on public.match_series (created_by);

alter table public.match_series enable row level security;

grant select, insert, delete on table public.match_series to authenticated;
revoke update on table public.match_series from authenticated;
grant update (active, regular_keeper_id, regular_rate) on table public.match_series to authenticated;
grant all on table public.match_series to service_role;

drop policy if exists "match_series_select_own_or_admin" on public.match_series;
create policy "match_series_select_own_or_admin"
on public.match_series for select
to authenticated
using (created_by = auth.uid() or public.is_admin());

drop policy if exists "match_series_insert_own" on public.match_series;
create policy "match_series_insert_own"
on public.match_series for insert
to authenticated
with check (created_by = auth.uid());

drop policy if exists "match_series_update_own" on public.match_series;
create policy "match_series_update_own"
on public.match_series for update
to authenticated
using (created_by = auth.uid())
with check (created_by = auth.uid());

drop policy if exists "match_series_delete_own" on public.match_series;
create policy "match_series_delete_own"
on public.match_series for delete
to authenticated
using (created_by = auth.uid());

-- ============ matches: a que serie pertenece cada fecha ============
alter table public.matches add column if not exists series_id uuid references public.match_series(id) on delete set null;
-- Hora prevista por la serie. No cambia al editar la fecha, asi una fecha movida o cancelada no se vuelve a crear.
alter table public.matches add column if not exists series_slot timestamptz;
-- Copia del intervalo para mostrar "Every week" a cualquiera que vea el partido, sin abrirle la serie.
alter table public.matches add column if not exists repeat_weeks smallint;

create unique index if not exists matches_series_slot_uq on public.matches (series_id, series_slot);

-- Nadie puede colgar partidos de la serie de otro (bloquearia sus fechas).
create or replace function public.check_match_series()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.series_id is not null and not exists (
    select 1 from public.match_series s where s.id = new.series_id and s.created_by = new.created_by
  ) then
    raise exception 'series_mismatch' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

drop trigger if exists matches_series_check on public.matches;
create trigger matches_series_check
before insert on public.matches
for each row execute function public.check_match_series();

-- ============ match_invites: el equipo vuelve a llamar al mismo portero ============
create table if not exists public.match_invites (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches(id) on delete cascade,
  goalkeeper_id uuid not null references public.profiles(id) on delete cascade,
  rate numeric(10, 2) not null,
  status text not null default 'pending',
  created_at timestamptz not null default now(),
  responded_at timestamptz
);

alter table public.match_invites drop constraint if exists match_invites_status_check;
alter table public.match_invites
  add constraint match_invites_status_check check (status in ('pending', 'accepted', 'declined', 'cancelled'));

create unique index if not exists match_invites_match_keeper_uq on public.match_invites (match_id, goalkeeper_id);
create index if not exists match_invites_keeper_idx on public.match_invites (goalkeeper_id, status);

alter table public.match_invites enable row level security;

-- Solo lectura para usuarios: las invitaciones se crean y responden desde el servidor tras comprobar permisos.
grant select on table public.match_invites to authenticated;
grant all on table public.match_invites to service_role;

drop policy if exists "match_invites_select_keeper_or_owner" on public.match_invites;
create policy "match_invites_select_keeper_or_owner"
on public.match_invites for select
to authenticated
using (
  goalkeeper_id = auth.uid()
  or exists (select 1 from public.matches m where m.id = match_id and m.created_by = auth.uid())
  or public.is_admin()
);
