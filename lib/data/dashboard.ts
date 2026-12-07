import { createClient } from "@/lib/supabase/server";
import { acceptedCount, pendingCount, splitByKeeper } from "@/lib/home-board";
import { sameCategory } from "@/lib/profile";

export type MatchRow = {
  id: string;
  created_by: string;
  starts_at: string;
  ends_at: string;
  address: string | null;
  level: string | null;
  format: number | null;
  surface: string | null;
  category?: string | null;
  created_at?: string;
  /** Último cambio relevante del partido (no las notas); null si nunca se editó. */
  updated_at?: string | null;
  applications_seen_at?: string | null;
  notes: string | null;
  budget_suggested: string | number | null;
  keepers_needed: number;
  pref_age_min?: string | null;
  pref_age_max?: string | null;
  repeat_weeks?: number | null;
  status: "open" | "assigned" | "completed" | "cancelled";
};

type AppRef = { id: string; status: string; rate: string | number; goalkeeper_id: string; created_at?: string };
export type OwnMatch = MatchRow & { applications: AppRef[] };
export type KeeperApplication = {
  id: string;
  match_id: string;
  status: string;
  rate: string | number;
  matches: MatchRow | null;
};

type Client = Awaited<ReturnType<typeof createClient>>;

const isUpcoming = (m: MatchRow, nowMs: number) => Date.parse(m.ends_at) >= nowMs;

async function namesOf(supabase: Client, ids: string[]) {
  const map = new Map<string, { name: string; avatarUrl: string | null }>();
  if (ids.length === 0) return map;
  const { data } = await supabase.from("profiles").select("id, display_name, avatar_url").in("id", ids);
  for (const p of data ?? []) map.set(p.id, { name: p.display_name, avatarUrl: p.avatar_url });
  return map;
}

export async function loadPlayerHome(userId: string) {
  const supabase = await createClient();
  const nowMs = Date.now();

  const { data } = await supabase
    .from("matches")
    .select("*, applications(id, status, rate, goalkeeper_id)")
    .eq("created_by", userId)
    .neq("status", "cancelled")
    .order("starts_at", { ascending: true });

  const matches = (data ?? []) as OwnMatch[];
  const upcoming = matches.filter((m) => isUpcoming(m, nowMs));
  const acceptedOf = (m: OwnMatch) => m.applications.filter((a) => a.status === "accepted");
  // Un partido ya pasado con algún portero reservado se jugó, aunque no llegara a llenarse.
  const played = matches.filter((m) => !isUpcoming(m, nowMs) && (m.status !== "open" || acceptedOf(m).length > 0)).length;

  const needsAttention = upcoming.filter((m) => m.status === "open" && pendingCount(m) > 0);
  const open = upcoming.filter((m) => m.status === "open");
  const bookedCount = upcoming.reduce((sum, m) => sum + acceptedCount(m), 0);

  const keeperIds = upcoming.flatMap((m) => acceptedOf(m).map((a) => a.goalkeeper_id));
  const keepers = await namesOf(supabase, keeperIds);
  const keepersOf = (m: OwnMatch) =>
    acceptedOf(m)
      .map((a) => keepers.get(a.goalkeeper_id))
      .filter((k): k is { name: string; avatarUrl: string | null } => !!k);

  const next = upcoming[0] ?? null;

  return {
    upcoming,
    lanes: splitByKeeper(upcoming),
    next,
    nextKeepers: next ? keepersOf(next) : [],
    nextNeeded: next?.keepers_needed ?? 1,
    nextPending: next ? pendingCount(next) : 0,
    openCount: open.length,
    bookedCount,
    waitingCount: needsAttention.reduce((sum, m) => sum + pendingCount(m), 0),
    playedCount: played,
    totalPosted: matches.length,
    keepersOf,
  };
}

export async function loadKeeperHome(userId: string, category: string | null = "men") {
  const supabase = await createClient();
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  const [{ data: appData }, { data: openData }] = await Promise.all([
    supabase
      .from("applications")
      .select("id, match_id, status, rate, matches(*)")
      .eq("goalkeeper_id", userId)
      .order("created_at", { ascending: false }),
    supabase
      .from("matches")
      .select("*")
      .eq("status", "open")
      .gte("ends_at", nowIso)
      .neq("created_by", userId)
      .order("starts_at", { ascending: true })
      .limit(40),
  ]);

  const apps = (appData ?? []) as unknown as KeeperApplication[];
  const appliedIds = new Set(apps.map((a) => a.match_id));

  const booked = apps
    .filter((a) => a.status === "accepted" && a.matches && a.matches.status !== "cancelled" && isUpcoming(a.matches, nowMs))
    .sort((a, b) => Date.parse(a.matches!.starts_at) - Date.parse(b.matches!.starts_at));
  const waiting = apps
    .filter((a) => a.status === "pending" && a.matches && a.matches.status === "open" && isUpcoming(a.matches, nowMs))
    .sort((a, b) => Date.parse(a.matches!.starts_at) - Date.parse(b.matches!.starts_at));
  const available = ((openData ?? []) as MatchRow[]).filter((m) => !appliedIds.has(m.id) && sameCategory(m.category, category));

  const posterIds = [
    ...new Set([...available.slice(0, 6), ...booked.map((b) => b.matches!), ...waiting.map((w) => w.matches!)].map((m) => m.created_by)),
  ];
  const posters = await namesOf(supabase, posterIds);
  const teamNames = new Map<string, string>();
  if (posterIds.length > 0) {
    const { data: teams } = await supabase
      .from("teams")
      .select("owner_id, name")
      .in("owner_id", posterIds)
      .order("created_at", { ascending: true });
    for (const t of teams ?? []) if (!teamNames.has(t.owner_id)) teamNames.set(t.owner_id, t.name);
  }
  const posterLabel = (id: string) => teamNames.get(id) ?? posters.get(id)?.name ?? "A player";

  return {
    next: booked[0] ?? null,
    booked,
    waiting,
    bookedCount: booked.length,
    waitingCount: waiting.length,
    availableCount: available.length,
    available: available.slice(0, 4),
    posterLabel,
    totalApplied: apps.length,
  };
}
