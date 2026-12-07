import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { staleSeries, upcomingSlots, UNBOOKED_STREAK_LIMIT, type RepeatWeeks } from "@/lib/recurrence";

export type SeriesRow = {
  id: string;
  created_by: string;
  team_id: string | null;
  interval_weeks: RepeatWeeks;
  first_date: string;
  start_time: string;
  duration_minutes: number;
  ends_on: string | null;
  address: string;
  lat: number;
  lng: number;
  format: number | null;
  surface: string | null;
  level: string | null;
  budget_suggested: string | number | null;
  keepers_needed: number;
  pref_age_min: string | null;
  pref_age_max: string | null;
  notes: string | null;
  regular_keeper_id: string | null;
  regular_rate: string | number | null;
  active: boolean;
};

/** Publica las fechas que faltan dentro del horizonte. Devuelve los ids de los partidos nuevos. */
export async function fillSeries(client: SupabaseClient, s: SeriesRow, now = new Date()): Promise<string[]> {
  if (!s.active) return [];
  const slots = upcomingSlots(
    { firstDate: s.first_date, startTime: s.start_time, intervalWeeks: s.interval_weeks, endsOn: s.ends_on },
    now,
  );
  if (slots.length === 0) return [];

  const { data: existing } = await client
    .from("matches")
    .select("series_slot")
    .eq("series_id", s.id)
    .gte("series_slot", slots[0].startsIso);
  const have = new Set((existing ?? []).map((r) => Date.parse(r.series_slot as string)));

  const created: string[] = [];
  for (const { startsIso } of slots) {
    if (have.has(Date.parse(startsIso))) continue;
    const { data, error } = await client
      .from("matches")
      .insert({
        created_by: s.created_by,
        team_id: s.team_id,
        series_id: s.id,
        series_slot: startsIso,
        repeat_weeks: s.interval_weeks,
        starts_at: startsIso,
        ends_at: new Date(Date.parse(startsIso) + s.duration_minutes * 60_000).toISOString(),
        address: s.address,
        lat: s.lat,
        lng: s.lng,
        format: s.format,
        surface: s.surface,
        level: s.level,
        budget_suggested: s.budget_suggested,
        keepers_needed: s.keepers_needed,
        pref_age_min: s.pref_age_min,
        pref_age_max: s.pref_age_max,
        notes: s.notes,
      })
      .select("id")
      .single();
    // 23505: ya hay un partido abierto propio a esa hora y en ese campo; esa fecha se salta.
    if (error) {
      if (error.code !== "23505") console.error("fillSeries insert failed", s.id, error);
      continue;
    }
    created.push(data.id);
  }
  return created;
}

/** Las últimas fechas jugadas acabaron sin portero: la serie se para para no llenar el mapa de partidos muertos. */
export async function stopIfStale(admin: SupabaseClient, s: SeriesRow, now = new Date()): Promise<boolean> {
  const { data } = await admin
    .from("matches")
    .select("status")
    .eq("series_id", s.id)
    .neq("status", "cancelled")
    .lt("ends_at", now.toISOString())
    .order("starts_at", { ascending: false })
    .limit(UNBOOKED_STREAK_LIMIT);
  if (!staleSeries((data ?? []).map((m) => m.status as string))) return false;
  await admin.from("match_series").update({ active: false }).eq("id", s.id);
  return true;
}

/**
 * Invita al portero habitual a las próximas fechas abiertas en las que aún no está. Solo con el cliente admin:
 * quien llama ya comprobó que la serie es del usuario. Devuelve los partidos a los que se le invitó.
 */
export async function inviteRegularKeeper(admin: SupabaseClient, s: SeriesRow, now = new Date()): Promise<string[]> {
  if (!s.active || !s.regular_keeper_id || s.regular_rate == null) return [];
  const keeperId = s.regular_keeper_id;

  const { data: upcoming } = await admin
    .from("matches")
    .select("id")
    .eq("series_id", s.id)
    .eq("status", "open")
    .gt("starts_at", now.toISOString());
  const ids = (upcoming ?? []).map((m) => m.id as string);
  if (ids.length === 0) return [];

  const [{ data: apps }, { data: invites }] = await Promise.all([
    admin.from("applications").select("match_id").eq("goalkeeper_id", keeperId).in("match_id", ids),
    admin.from("match_invites").select("match_id").eq("goalkeeper_id", keeperId).in("match_id", ids),
  ]);
  const skip = new Set([...(apps ?? []), ...(invites ?? [])].map((r) => r.match_id as string));
  const fresh = ids.filter((id) => !skip.has(id));
  if (fresh.length === 0) return [];

  const { data: created, error } = await admin
    .from("match_invites")
    .upsert(
      fresh.map((match_id) => ({ match_id, goalkeeper_id: keeperId, rate: s.regular_rate })),
      { onConflict: "match_id,goalkeeper_id", ignoreDuplicates: true },
    )
    .select("match_id");
  if (error) {
    console.error("inviteRegularKeeper failed", s.id, error);
    return [];
  }
  return (created ?? []).map((r) => r.match_id as string);
}

/** Retira las invitaciones pendientes de las próximas fechas de la serie. */
export async function cancelPendingInvites(admin: SupabaseClient, seriesId: string, now = new Date()) {
  const { data: upcoming } = await admin
    .from("matches")
    .select("id")
    .eq("series_id", seriesId)
    .gt("starts_at", now.toISOString());
  const ids = (upcoming ?? []).map((m) => m.id as string);
  if (ids.length === 0) return;
  await admin.from("match_invites").update({ status: "cancelled" }).in("match_id", ids).eq("status", "pending");
}
