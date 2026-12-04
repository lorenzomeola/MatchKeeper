-- Minimo de pago: 15 libras para el presupuesto de un partido y para la tarifa de un portero. Se pega entero en el SQL Editor de Supabase. Idempotente.
-- Mismo valor que MIN_PAY en lib/pricing.ts. Aplica con pagos encendidos o apagados (beta).
-- Son triggers y no CHECK: los partidos y candidaturas anteriores por debajo del minimo siguen siendo validos y pueden
-- cancelarse, completarse o aceptarse; solo se exige al crearlos o al cambiar el importe.

create or replace function public.enforce_min_budget()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'INSERT' or new.budget_suggested is distinct from old.budget_suggested then
    if new.budget_suggested is null or new.budget_suggested < 15 then
      raise exception 'The minimum budget is 15' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists matches_min_budget on public.matches;
create trigger matches_min_budget
before insert or update of budget_suggested on public.matches
for each row execute function public.enforce_min_budget();

create or replace function public.enforce_min_rate()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'INSERT' or new.rate is distinct from old.rate then
    if new.rate is null or new.rate < 15 then
      raise exception 'The minimum rate is 15' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists applications_min_rate on public.applications;
create trigger applications_min_rate
before insert or update of rate on public.applications
for each row execute function public.enforce_min_rate();
