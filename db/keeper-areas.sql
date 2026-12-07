-- Zona preferida del portero (opcional): centro redondeado a ~500 m y radio en km. Solo informativa.
-- Tabla aparte porque profiles la pueden leer otros usuarios; esto solo lo ven su dueno y los admins.
-- Se pega entero en el SQL Editor de Supabase. Idempotente. Usa is_admin (policies.sql).

create table if not exists public.keeper_areas (
  profile_id uuid primary key references public.profiles(id) on delete cascade,
  lat double precision not null,
  lng double precision not null,
  radius_km smallint not null,
  updated_at timestamptz not null default now()
);

alter table public.keeper_areas drop constraint if exists keeper_areas_point_check;
alter table public.keeper_areas
  add constraint keeper_areas_point_check
  check (lat between 49.8 and 61 and lng between -8.7 and 2);

alter table public.keeper_areas drop constraint if exists keeper_areas_radius_check;
alter table public.keeper_areas
  add constraint keeper_areas_radius_check
  check (radius_km between 1 and 50);

alter table public.keeper_areas enable row level security;

grant select, insert, update, delete on table public.keeper_areas to authenticated;
grant all on table public.keeper_areas to service_role;

drop policy if exists "keeper_areas_select_own_or_admin" on public.keeper_areas;
create policy "keeper_areas_select_own_or_admin"
on public.keeper_areas for select
to authenticated
using (profile_id = auth.uid() or public.is_admin());

drop policy if exists "keeper_areas_insert_own_keeper" on public.keeper_areas;
create policy "keeper_areas_insert_own_keeper"
on public.keeper_areas for insert
to authenticated
with check (
  profile_id = auth.uid()
  and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'goalkeeper')
);

drop policy if exists "keeper_areas_update_own" on public.keeper_areas;
create policy "keeper_areas_update_own"
on public.keeper_areas for update
to authenticated
using (profile_id = auth.uid())
with check (profile_id = auth.uid());

drop policy if exists "keeper_areas_delete_own" on public.keeper_areas;
create policy "keeper_areas_delete_own"
on public.keeper_areas for delete
to authenticated
using (profile_id = auth.uid());
