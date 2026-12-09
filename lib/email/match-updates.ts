import "server-only";
import { longDate, splitAddress, timeRange } from "@/lib/format";
import { changeLine, type MatchChange, type UpdateKind } from "@/lib/match-changes";
import { appUrl } from "@/lib/payments/app-url";
import { sameCategory } from "@/lib/profile";
import { createAdminClient } from "@/lib/supabase/admin";
import { DIGEST_LIST_MAX, digestLine, pickDigestMatches, type DigestMatch } from "./digest-rules";
import { queueEmail } from "./outbox";

// Un partido no avisa más de una vez por hora: evita inundar a los porteros si el equipo retoca varias veces.
const THROTTLE_MS = 60 * 60_000;
const BATCH = 2;

/**
 * Partidos recién publicados: cada portero aprobado de la categoría (que no ha desactivado los emails de partidos)
 * recibe un solo aviso con todos los partidos de la tanda. `excludeKeeperIds` evita duplicar el aviso de invitación.
 */
export async function notifyNewMatches(matchIds: string[], excludeKeeperIds: string[] = []) {
  if (matchIds.length === 0) return;
  const admin = createAdminClient();

  const { data } = await admin
    .from("matches")
    .select("id, created_by, starts_at, ends_at, address, format, category, status")
    .in("id", matchIds);
  const matches = ((data ?? []) as (DigestMatch & { category: string | null; status: string })[])
    .filter((m) => m.status === "open" && Date.parse(m.starts_at) > Date.now())
    .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));
  if (matches.length === 0) return;

  const { data: keepers } = await admin
    .from("profiles")
    .select("id, category")
    .eq("role", "goalkeeper")
    .eq("approved", true)
    .eq("match_digest", true);
  const skip = new Set(excludeKeeperIds);

  const base = appUrl();
  for (let i = 0; i < (keepers ?? []).length; i += BATCH) {
    await Promise.all(
      (keepers ?? []).slice(i, i + BATCH).map(async (k) => {
        if (skip.has(k.id)) return;
        const picks = pickDigestMatches(
          matches.filter((m) => sameCategory(m.category, k.category)),
          k.id,
          new Set(),
        );
        if (picks.length === 0) return;
        const email = (await admin.auth.admin.getUserById(k.id)).data.user?.email;
        if (!email) return;
        await queueEmail({
          template: "match_new_keeper",
          toEmail: email,
          toUserId: k.id,
          dedupe: `match_new:${picks[0].id}:${k.id}`,
          data: {
            count: picks.length,
            matches: picks.slice(0, DIGEST_LIST_MAX).map(digestLine),
            matchUrl: picks.length === 1 ? `${base}/matches/${picks[0].id}` : `${base}/map`,
            profileUrl: `${base}/profile`,
          },
        });
      }),
    );
  }
}

/** Partido cancelado por el equipo: los porteros que tenían candidatura pendiente saben que se cierra. */
export async function notifyMatchCancelled(matchId: string, keeperIds: string[]) {
  const admin = createAdminClient();
  const { data: match } = await admin.from("matches").select("id, address, starts_at, ends_at, status").eq("id", matchId).maybeSingle();
  if (!match || match.status !== "cancelled") return;

  const pitch = splitAddress(match.address).name;
  const when = `${longDate(match.starts_at)}, ${timeRange(match.starts_at, match.ends_at)}`;
  for (let i = 0; i < keeperIds.length; i += BATCH) {
    await Promise.all(
      keeperIds.slice(i, i + BATCH).map(async (id) => {
        const email = (await admin.auth.admin.getUserById(id)).data.user?.email;
        if (!email) return;
        await queueEmail({
          template: "match_cancelled_applicant",
          toEmail: email,
          toUserId: id,
          dedupe: `match_cancelled:${matchId}:${id}`,
          data: { pitch, when, browseUrl: `${appUrl()}/map` },
        });
      }),
    );
  }
}

/**
 * Partido editado: los porteros que ya aplicaron reciben un aviso propio y el resto de porteros aprobados de la
 * categoría (que no han desactivado los emails de partidos) otro, distinto según qué cambió.
 */
export async function notifyMatchUpdated(matchId: string, changes: MatchChange[], kind: UpdateKind) {
  if (changes.length === 0) return;
  const admin = createAdminClient();

  const { data: match } = await admin
    .from("matches")
    .select("id, created_by, address, starts_at, ends_at, status, category")
    .eq("id", matchId)
    .maybeSingle();
  if (!match || match.status !== "open" || Date.parse(match.starts_at) <= Date.now()) return;

  const { data: recent } = await admin
    .from("email_outbox")
    .select("id")
    .like("dedupe_key", `match_updated:${matchId}:%`)
    .gte("created_at", new Date(Date.now() - THROTTLE_MS).toISOString())
    .limit(1);
  if (recent && recent.length > 0) return;

  const stamp = new Date().toISOString();
  const pitch = splitAddress(match.address).name;
  const when = `${longDate(match.starts_at)}, ${timeRange(match.starts_at, match.ends_at)}`;
  const matchUrl = `${appUrl()}/matches/${match.id}`;
  const lines = changes.map(changeLine);

  const { data: apps } = await admin.from("applications").select("goalkeeper_id, status").eq("match_id", matchId);
  const involved = new Set((apps ?? []).map((a) => a.goalkeeper_id));
  const applicants = (apps ?? []).filter((a) => a.status === "pending").map((a) => a.goalkeeper_id);

  const { data: keepers } = await admin
    .from("profiles")
    .select("id, category")
    .eq("role", "goalkeeper")
    .eq("approved", true)
    .eq("match_digest", true)
    .neq("id", match.created_by);
  const others = (keepers ?? []).filter((k) => !involved.has(k.id) && sameCategory(match.category, k.category)).map((k) => k.id);

  const emailOf = async (id: string) => (await admin.auth.admin.getUserById(id)).data.user?.email ?? null;
  const send = async (ids: string[], build: (id: string, email: string) => Promise<void>) => {
    for (let i = 0; i < ids.length; i += BATCH) {
      await Promise.all(
        ids.slice(i, i + BATCH).map(async (id) => {
          const email = await emailOf(id);
          if (email) await build(id, email);
        }),
      );
    }
  };

  await send(applicants, (id, email) =>
    queueEmail({
      template: "match_updated_applicant",
      toEmail: email,
      toUserId: id,
      dedupe: `match_updated:${matchId}:${stamp}:${id}`,
      data: { pitch, when, kind, changes: lines, matchUrl },
    }),
  );
  await send(others, (id, email) =>
    queueEmail({
      template: "match_updated_keeper",
      toEmail: email,
      toUserId: id,
      dedupe: `match_updated:${matchId}:${stamp}:${id}`,
      data: { pitch, when, kind, changes: lines, matchUrl, profileUrl: `${appUrl()}/profile` },
    }),
  );
}
