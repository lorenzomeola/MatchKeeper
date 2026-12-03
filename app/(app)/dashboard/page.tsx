import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { HomeTips } from "@/components/app/home-tips";
import { fromAddress } from "@/lib/email/resend";
import { createClient } from "@/lib/supabase/server";
import { completeness, profileChecklist, valuesFromRow } from "@/lib/profile";
import { getOrCreateProfile, loadMyContact } from "@/lib/profile-ensure";
import { senderEmail, TIPS_COOKIE, tipsFor } from "@/lib/tips";
import { KeeperHome } from "./keeper-home";
import { PlayerHome } from "./player-home";

export const metadata: Metadata = { title: "Home", robots: { index: false } };

export default async function DashboardPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const profile = await getOrCreateProfile(supabase, user);
  if (!profile) redirect("/signup");

  const isKeeper = profile.role === "goalkeeper";

  let teamName = "";
  if (!isKeeper) {
    const { data: team } = await supabase
      .from("teams")
      .select("name")
      .eq("owner_id", user.id)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    teamName = team?.name ?? "";
  }

  const values = valuesFromRow({ ...profile, ...(await loadMyContact(supabase, user.id)) }, teamName);
  const rating = completeness(profileChecklist(isKeeper ? "goalkeeper" : "player", values));

  const tips = (
    <HomeTips
      tips={tipsFor(isKeeper ? "goalkeeper" : "team", {
        sender: senderEmail(fromAddress()),
        profileIncomplete: rating.requiredMissing.length > 0 || rating.percent < 100,
      })}
      initialHidden={(await cookies()).get(TIPS_COOKIE)?.value === "hidden"}
    />
  );

  return isKeeper ? (
    <KeeperHome userId={user.id} profile={profile} rating={rating} tips={tips} />
  ) : (
    <PlayerHome userId={user.id} profile={profile} teamName={teamName} kind={values.playerKind} rating={rating} tips={tips} />
  );
}
