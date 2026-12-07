"use server";

import { revalidatePath } from "next/cache";
import { submitApplication } from "@/lib/application-submit";
import { defer } from "@/lib/email/booking-emails";
import { notifyNewApplication } from "@/lib/email/marketplace-emails";
import { MIN_PAY } from "@/lib/pricing";
import { createClient } from "@/lib/supabase/server";

export type ApplicationActionState = { error: string | null; done?: boolean };

const RATE_MAX = 500;
const MESSAGE_MAX = 300;

export async function applyToMatchAction(
  _prevState: ApplicationActionState,
  formData: FormData,
): Promise<ApplicationActionState> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "You need to be logged in." };

  const matchId = String(formData.get("matchId") ?? "");
  const rateRaw = String(formData.get("rate") ?? "").trim();
  const message = String(formData.get("message") ?? "").trim();
  const rate = Number(rateRaw);

  if (!matchId || !rateRaw || Number.isNaN(rate) || rate <= 0) return { error: "Enter the rate you want for this match." };
  if (rate < MIN_PAY) return { error: `The minimum rate is £${MIN_PAY}. Keepers are paid for their time.` };
  if (rate > RATE_MAX) return { error: `The rate can't be more than £${RATE_MAX}.` };
  if (message.length > MESSAGE_MAX) return { error: `Keep your message under ${MESSAGE_MAX} characters.` };

  const res = await submitApplication(supabase, user.id, matchId, rate, message || null);
  if ("error" in res) return { error: res.error };

  const createdId = res.id;
  if (createdId) defer(() => notifyNewApplication(createdId));
  revalidatePath(`/matches/${matchId}`);
  return { error: null, done: true };
}

export async function withdrawApplicationAction(
  applicationId: string,
  matchId: string,
): Promise<ApplicationActionState> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "You need to be logged in." };

  const { error } = await supabase
    .from("applications")
    .update({ status: "withdrawn" })
    .eq("id", applicationId)
    .eq("goalkeeper_id", user.id)
    .eq("status", "pending");

  if (error) {
    console.error("withdrawApplicationAction failed", error);
    return { error: "We couldn't withdraw your application. Please try again." };
  }

  revalidatePath(`/matches/${matchId}`);
  return { error: null, done: true };
}
