import "server-only";
import { defer } from "@/lib/email/booking-emails";
import { notifyMatchCancelled } from "@/lib/email/match-updates";
import { createAdminClient } from "@/lib/supabase/admin";
import type { createClient } from "@/lib/supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** Cancela (no borra) un partido abierto propio y avisa a los porteros con candidatura pendiente. Devuelve el error, si lo hay. */
export async function cancelOwnOpenMatch(supabase: Supabase, matchId: string): Promise<string | null> {
  // Se leen antes: al cancelar, las candidaturas pendientes pasan a rechazadas.
  const { data: pending } = await supabase.from("applications").select("goalkeeper_id").eq("match_id", matchId).eq("status", "pending");
  const { error } = await supabase.rpc("cancel_open_match", { p_match_id: matchId });
  if (error) {
    console.error("cancel_open_match failed", error);
    return error.message;
  }
  const keeperIds = (pending ?? []).map((a) => a.goalkeeper_id as string);
  if (keeperIds.length > 0) defer(() => notifyMatchCancelled(matchId, keeperIds));
  await createAdminClient().from("match_invites").update({ status: "cancelled" }).eq("match_id", matchId).eq("status", "pending");
  return null;
}
