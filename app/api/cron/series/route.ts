import { notifyKeeperInvited } from "@/lib/email/marketplace-emails";
import { notifyNewMatches } from "@/lib/email/match-updates";
import { fillSeries, inviteRegularKeeper, stopIfStale, type SeriesRow } from "@/lib/series";
import { createAdminClient } from "@/lib/supabase/admin";

// Vercel envía CRON_SECRET como Bearer. Publica las fechas de las próximas 4 semanas de cada serie; repetirlo no duplica nada.
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }

  const admin = createAdminClient();
  const { data, error } = await admin.from("match_series").select("*").eq("active", true);
  if (error) {
    console.error("series cron query failed", error);
    return new Response("Query failed", { status: 500 });
  }

  const summary = { series: 0, created: 0, invited: 0, stopped: 0, failed: 0 };
  for (const s of (data ?? []) as SeriesRow[]) {
    summary.series++;
    try {
      if (await stopIfStale(admin, s)) {
        summary.stopped++;
        continue;
      }
      const fresh = await fillSeries(admin, s);
      summary.created += fresh.length;
      await notifyNewMatches(fresh, s.regular_keeper_id ? [s.regular_keeper_id] : []);
      const invited = await inviteRegularKeeper(admin, s);
      if (invited.length > 0 && s.regular_keeper_id) {
        summary.invited += invited.length;
        await notifyKeeperInvited(s.regular_keeper_id, invited);
      }
    } catch (e) {
      summary.failed++;
      console.error("series cron failed", s.id, e);
    }
  }
  return Response.json(summary);
}
