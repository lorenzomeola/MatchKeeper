"use server";

import { revalidatePath } from "next/cache";
import { submitApplication } from "@/lib/application-submit";
import { defer } from "@/lib/email/booking-emails";
import { notifyInviteResponse, notifyKeeperInvited } from "@/lib/email/marketplace-emails";
import { cancelOwnOpenMatch } from "@/lib/match-cancel";
import { cancelPendingInvites, inviteRegularKeeper, type SeriesRow } from "@/lib/series";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export type SeriesActionResult = { error: string | null; message?: string };

async function ownSeries(seriesId: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { supabase, series: null, error: "You need to be logged in." };
  // RLS: solo devuelve la serie si es del usuario.
  const { data } = await supabase.from("match_series").select("*").eq("id", seriesId).eq("created_by", user.id).maybeSingle();
  if (!data) return { supabase, series: null, error: "We couldn't find this repeating match." };
  return { supabase, series: data as SeriesRow, error: null };
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Deja de repetir: cancela las próximas fechas sin portero reservado; las ya reservadas se mantienen. */
export async function stopSeriesAction(seriesId: string): Promise<SeriesActionResult> {
  const { supabase, series, error } = await ownSeries(seriesId);
  if (!series) return { error };

  const { error: updateError } = await supabase.from("match_series").update({ active: false }).eq("id", series.id);
  if (updateError) {
    console.error("stopSeriesAction failed", updateError);
    return { error: "We couldn't stop the repeating match. Please try again." };
  }

  const { data: upcoming } = await supabase
    .from("matches")
    .select("id, bookings(status)")
    .eq("series_id", series.id)
    .eq("status", "open")
    .gt("starts_at", new Date().toISOString());
  let cancelled = 0;
  let kept = 0;
  for (const m of upcoming ?? []) {
    const booked = ((m.bookings ?? []) as { status: string }[]).some((b) => b.status !== "cancelled");
    if (booked || (await cancelOwnOpenMatch(supabase, m.id))) kept++;
    else cancelled++;
  }
  await cancelPendingInvites(createAdminClient(), series.id);

  revalidatePath("/matches");
  const parts = [
    cancelled > 0 ? `${plural(cancelled, "upcoming date", "upcoming dates")} cancelled.` : null,
    kept > 0 ? `${plural(kept, "date with a keeper stays", "dates with a keeper stay")} on.` : null,
  ].filter(Boolean);
  return { error: null, message: ["It won't repeat any more.", ...parts].join(" ") };
}

/** Vuelve a llamar al portero de una fecha de la serie: queda como habitual y se le invita a las próximas. */
export async function setRegularKeeperAction(seriesId: string, applicationId: string): Promise<SeriesActionResult> {
  const { supabase, series, error } = await ownSeries(seriesId);
  if (!series) return { error };
  if (!series.active) return { error: "This match no longer repeats." };

  const { data: app } = await supabase
    .from("applications")
    .select("goalkeeper_id, rate, status, matches!inner(series_id)")
    .eq("id", applicationId)
    .maybeSingle();
  const appSeries = (app?.matches as unknown as { series_id: string | null } | null)?.series_id;
  if (!app || app.status !== "accepted" || appSeries !== series.id) {
    return { error: "You can only invite a keeper you booked for this match." };
  }

  const { error: updateError } = await supabase
    .from("match_series")
    .update({ regular_keeper_id: app.goalkeeper_id, regular_rate: app.rate })
    .eq("id", series.id);
  if (updateError) {
    console.error("setRegularKeeperAction failed", updateError);
    return { error: "We couldn't save your regular keeper. Please try again." };
  }

  const admin = createAdminClient();
  // Si antes había otro habitual, sus invitaciones pendientes dejan de valer.
  if (series.regular_keeper_id && series.regular_keeper_id !== app.goalkeeper_id) await cancelPendingInvites(admin, series.id);
  const invited = await inviteRegularKeeper(admin, { ...series, regular_keeper_id: app.goalkeeper_id, regular_rate: app.rate });
  if (invited.length > 0) defer(() => notifyKeeperInvited(app.goalkeeper_id, invited));

  revalidatePath("/matches", "layout");
  return {
    error: null,
    message:
      invited.length > 0
        ? `Invite sent for ${plural(invited.length, "upcoming date", "upcoming dates")}. New dates get one automatically.`
        : "Saved. They'll be invited to each new date automatically.",
  };
}

export async function clearRegularKeeperAction(seriesId: string): Promise<SeriesActionResult> {
  const { supabase, series, error } = await ownSeries(seriesId);
  if (!series) return { error };

  const { error: updateError } = await supabase
    .from("match_series")
    .update({ regular_keeper_id: null, regular_rate: null })
    .eq("id", series.id);
  if (updateError) {
    console.error("clearRegularKeeperAction failed", updateError);
    return { error: "We couldn't update this. Please try again." };
  }
  await cancelPendingInvites(createAdminClient(), series.id);
  revalidatePath("/matches", "layout");
  return { error: null, message: "They won't be invited to new dates." };
}

/** El portero responde a una invitación. Decir que sí crea su candidatura con la tarifa de la invitación. */
export async function respondToInviteAction(inviteId: string, accept: boolean): Promise<SeriesActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "You need to be logged in." };

  const { data: invite } = await supabase
    .from("match_invites")
    .select("id, match_id, rate, status, matches(status, starts_at)")
    .eq("id", inviteId)
    .eq("goalkeeper_id", user.id)
    .maybeSingle();
  const match = (invite?.matches ?? null) as unknown as { status: string; starts_at: string } | null;
  if (!invite || !match || invite.status !== "pending") return { error: "This invite is no longer active." };

  if (accept) {
    if (match.status !== "open" || Date.parse(match.starts_at) <= Date.now()) {
      return { error: "This match is no longer open." };
    }
    const res = await submitApplication(supabase, user.id, invite.match_id, Number(invite.rate), null);
    if ("error" in res) return { error: res.error };
  }

  const { error } = await createAdminClient()
    .from("match_invites")
    .update({ status: accept ? "accepted" : "declined", responded_at: new Date().toISOString() })
    .eq("id", invite.id)
    .eq("status", "pending");
  if (error) {
    console.error("respondToInviteAction failed", error);
    return { error: "We couldn't save your answer. Please try again." };
  }

  defer(() => notifyInviteResponse(invite.id));
  revalidatePath(`/matches/${invite.match_id}`);
  return { error: null, message: accept ? "You're in. The team confirms the booking next." : "Thanks. The team knows you can't make it." };
}
