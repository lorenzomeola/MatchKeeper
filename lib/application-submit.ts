import "server-only";
import { loadMyStanding } from "@/lib/data/standing";
import { getPaymentMode } from "@/lib/payments/mode";
import type { createClient } from "@/lib/supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** Crea la candidatura del portero con las mismas reglas que aplicar desde el partido. No envía emails. */
export async function submitApplication(
  supabase: Supabase,
  userId: string,
  matchId: string,
  rate: number,
  message: string | null,
): Promise<{ error: string } | { id: string | null }> {
  const paymentMode = await getPaymentMode();
  if (paymentMode === "unavailable") {
    return { error: "Bookings are temporarily unavailable. Please try again shortly." };
  }

  // Sin pagos (beta) el portero no necesita cuenta de cobro. La política RLS aplica la misma regla.
  if (paymentMode === "paid") {
    const { data: payAccount } = await supabase
      .from("keeper_stripe_accounts")
      .select("payouts_enabled")
      .eq("profile_id", userId)
      .maybeSingle();
    if (!payAccount?.payouts_enabled) return { error: "Set up payments from your dashboard before applying." };
  }

  if ((await loadMyStanding(supabase, userId)).level === "suspended") {
    return { error: "Your account is suspended from applying to new matches." };
  }

  const { data: created, error } = await supabase
    .from("applications")
    .insert({ match_id: matchId, goalkeeper_id: userId, rate, message })
    .select("id")
    .maybeSingle();

  if (error) {
    // 23505: ya aplicó (índice único por partido y portero).
    if (error.code === "23505") return { error: "You already applied to this match." };
    if (error.message?.includes("category_mismatch")) {
      return { error: "This match is for a different category of football than your profile." };
    }
    console.error("submitApplication failed", error);
    return { error: "We couldn't send your application. Please try again." };
  }
  return { id: created?.id ?? null };
}
