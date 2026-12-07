import { createAdminClient } from "@/lib/supabase/admin";
import { signedCheckInPhotoUrls } from "@/lib/data/checkin-photos";
import { keeperVideoCounts } from "@/lib/data/keeper-videos";
import { createClient } from "@/lib/supabase/server";
import { completeness, profileChecklist, valuesFromRow, type Role } from "@/lib/profile";
import type { AdminMatchTab } from "@/lib/match-list-status";
import { isActiveStrike, keeperStanding } from "@/lib/strikes";

type Client = Awaited<ReturnType<typeof createClient>>;

export type AdminProfile = {
  id: string;
  role: Role;
  display_name: string;
  avatar_url: string | null;
  bio: string | null;
  city: string | null;
  level: string | null;
  experience_years: number | null;
  age_range?: string | null;
  approved: boolean;
  is_admin: boolean;
  created_at: string;
  player_kind?: string | null;
  category?: string | null;
  phone?: string | null;
  instagram?: string | null;
  deletion_requested_at?: string | null;
  /** Radio de la zona preferida; null si el portero no la ha puesto. */
  area_km?: number | null;
};

const count = async (q: PromiseLike<{ count: number | null }>) => (await q).count ?? 0;

/** Suma móvil e Instagram (profile_contacts, solo legible por admins) y la solicitud de borrado a cada perfil. */
export async function withPhones<T extends { id: string }>(
  supabase: Client,
  rows: T[],
): Promise<(T & { phone: string | null; instagram: string | null; deletion_requested_at: string | null })[]> {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const [{ data }, { data: deletions }] = await Promise.all([
    supabase.from("profile_contacts").select("profile_id, phone, instagram").in("profile_id", ids),
    supabase.from("deletion_requests").select("profile_id, requested_at").in("profile_id", ids),
  ]);
  const contacts = new Map((data ?? []).map((c) => [c.profile_id as string, c as { phone: string; instagram: string | null }]));
  const requested = new Map((deletions ?? []).map((d) => [d.profile_id as string, d.requested_at as string]));
  return rows.map((r) => ({
    ...r,
    phone: contacts.get(r.id)?.phone ?? null,
    instagram: contacts.get(r.id)?.instagram ?? null,
    deletion_requested_at: requested.get(r.id) ?? null,
  }));
}

export async function namesOf(supabase: Client, ids: string[]) {
  const map = new Map<string, { name: string; avatarUrl: string | null; role: string }>();
  if (ids.length === 0) return map;
  const { data } = await supabase.from("profiles").select("id, display_name, avatar_url, role").in("id", [...new Set(ids)]);
  for (const p of data ?? []) map.set(p.id, { name: p.display_name, avatarUrl: p.avatar_url, role: p.role });
  return map;
}

export function profileRating(p: AdminProfile) {
  const role: Role = p.role === "goalkeeper" ? "goalkeeper" : "player";
  return completeness(profileChecklist(role, valuesFromRow(p, "")));
}

export async function loadAdminOverview() {
  const supabase = await createClient();
  const nowIso = new Date().toISOString();
  const weekAgo = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const head = { count: "exact", head: true } as const;

  const [
    users,
    players,
    keepers,
    pendingKeepers,
    newUsers,
    openMatches,
    bookedMatches,
    totalMatches,
    applications,
    bookings,
    openReports,
    { data: pendingList },
    { data: reportList },
  ] = await Promise.all([
    count(supabase.from("profiles").select("id", head)),
    count(supabase.from("profiles").select("id", head).eq("role", "player")),
    count(supabase.from("profiles").select("id", head).eq("role", "goalkeeper")),
    count(supabase.from("profiles").select("id", head).eq("role", "goalkeeper").eq("approved", false)),
    count(supabase.from("profiles").select("id", head).gte("created_at", weekAgo)),
    count(supabase.from("matches").select("id", head).eq("status", "open").gte("ends_at", nowIso)),
    count(supabase.from("matches").select("id", head).eq("status", "assigned").gte("ends_at", nowIso)),
    count(supabase.from("matches").select("id", head)),
    count(supabase.from("applications").select("id", head)),
    count(supabase.from("bookings").select("id", head)),
    count(supabase.from("reports").select("id", head).eq("status", "open")),
    supabase.from("profiles").select("*").eq("role", "goalkeeper").eq("approved", false).order("created_at", { ascending: true }).limit(4),
    supabase.from("reports").select("id, reporter_id, reported_id, reason, created_at").eq("status", "open").order("created_at", { ascending: true }).limit(3),
  ]);

  const reports = reportList ?? [];
  const names = await namesOf(supabase, reports.flatMap((r) => [r.reporter_id, r.reported_id]));

  return {
    counts: { users, players, keepers, pendingKeepers, newUsers, openMatches, bookedMatches, totalMatches, applications, bookings, openReports },
    pending: await withPhones(supabase, (pendingList ?? []) as AdminProfile[]),
    reports,
    names,
  };
}

export async function loadKeepers(tab: "pending" | "approved" | "all", q: string) {
  const supabase = await createClient();
  let query = supabase.from("profiles").select("*").eq("role", "goalkeeper");
  if (tab === "pending") query = query.eq("approved", false);
  if (tab === "approved") query = query.eq("approved", true);
  if (q) query = query.ilike("display_name", `%${q.replace(/[%_]/g, "")}%`);
  const { data } = await query.order("created_at", { ascending: tab !== "approved" }).limit(100);

  const [pending, approved, all] = await Promise.all([
    count(supabase.from("profiles").select("id", { count: "exact", head: true }).eq("role", "goalkeeper").eq("approved", false)),
    count(supabase.from("profiles").select("id", { count: "exact", head: true }).eq("role", "goalkeeper").eq("approved", true)),
    count(supabase.from("profiles").select("id", { count: "exact", head: true }).eq("role", "goalkeeper")),
  ]);
  const list = await withPhones(supabase, (data ?? []) as AdminProfile[]);
  const { data: areas } = list.length
    ? await supabase.from("keeper_areas").select("profile_id, radius_km").in("profile_id", list.map((p) => p.id))
    : { data: [] };
  const radius = new Map((areas ?? []).map((a) => [a.profile_id as string, a.radius_km as number]));
  return { list: list.map((p) => ({ ...p, area_km: radius.get(p.id) ?? null })), counts: { pending, approved, all } };
}

export type CoverageKeeper = {
  id: string;
  name: string;
  avatarUrl: string | null;
  approved: boolean;
  category: string;
  lat: number;
  lng: number;
  radiusKm: number;
};

/** Zonas preferidas de los porteros (keeper_areas, solo legible por admins) y cuántos aprobados la tienen. */
export async function loadCoverage(category: "men" | "women" | "all", status: "approved" | "all") {
  const supabase = await createClient();
  let query = supabase
    .from("keeper_areas")
    .select("profile_id, lat, lng, radius_km, profiles!inner(display_name, avatar_url, approved, category, role)")
    .eq("profiles.role", "goalkeeper");
  if (status === "approved") query = query.eq("profiles.approved", true);
  if (category !== "all") query = query.eq("profiles.category", category);

  const [{ data }, approvedKeepers, approvedWithArea] = await Promise.all([
    query,
    count(supabase.from("profiles").select("id", { count: "exact", head: true }).eq("role", "goalkeeper").eq("approved", true)),
    count(
      supabase
        .from("keeper_areas")
        .select("profile_id, profiles!inner(approved, role)", { count: "exact", head: true })
        .eq("profiles.role", "goalkeeper")
        .eq("profiles.approved", true),
    ),
  ]);

  type Row = {
    profile_id: string;
    lat: number;
    lng: number;
    radius_km: number;
    profiles: { display_name: string; avatar_url: string | null; approved: boolean; category: string };
  };
  const keepers: CoverageKeeper[] = ((data ?? []) as unknown as Row[]).map((r) => ({
    id: r.profile_id,
    name: r.profiles.display_name,
    avatarUrl: r.profiles.avatar_url,
    approved: r.profiles.approved,
    category: r.profiles.category,
    lat: r.lat,
    lng: r.lng,
    radiusKm: r.radius_km,
  }));
  keepers.sort((a, b) => a.name.localeCompare(b.name));
  return { keepers, approvedKeepers, approvedWithArea };
}

export type InfoRequest = { question: string; askedAt: string };

/** Preguntas que el admin ya envió a cada portero (la cola de emails hace de registro), la más reciente primero. */
export async function loadInfoRequests(keeperIds: string[]): Promise<Map<string, InfoRequest[]>> {
  const out = new Map<string, InfoRequest[]>();
  if (keeperIds.length === 0) return out;
  // La cola solo la lee el servidor: antes se comprueba que quien pide es admin.
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return out;
  const { data: me } = await supabase.from("profiles").select("is_admin").eq("id", user.id).maybeSingle();
  if (!me?.is_admin) return out;

  const { data } = await createAdminClient()
    .from("email_outbox")
    .select("to_user_id, payload, created_at")
    .eq("template", "keeper_info_request")
    .in("to_user_id", keeperIds)
    .order("created_at", { ascending: false });
  for (const r of data ?? []) {
    const question = (r.payload as { question?: string } | null)?.question;
    if (!r.to_user_id || !question) continue;
    out.set(r.to_user_id, [...(out.get(r.to_user_id) ?? []), { question, askedAt: r.created_at }]);
  }
  return out;
}

export async function loadUsers(tab: "all" | "player" | "goalkeeper", q: string) {
  const supabase = await createClient();
  let query = supabase.from("profiles").select("*");
  if (tab !== "all") query = query.eq("role", tab);
  if (q) query = query.ilike("display_name", `%${q.replace(/[%_]/g, "")}%`);
  const { data } = await query.order("created_at", { ascending: false }).limit(100);

  const [all, players, keepers] = await Promise.all([
    count(supabase.from("profiles").select("id", { count: "exact", head: true })),
    count(supabase.from("profiles").select("id", { count: "exact", head: true }).eq("role", "player")),
    count(supabase.from("profiles").select("id", { count: "exact", head: true }).eq("role", "goalkeeper")),
  ]);
  return { list: await withPhones(supabase, (data ?? []) as AdminProfile[]), counts: { all, player: players, goalkeeper: keepers } };
}

export async function loadAdminMatches(tab: AdminMatchTab, limit = 100) {
  const supabase = await createClient();
  const nowIso = new Date().toISOString();
  const base = () => supabase.from("matches").select("*, applications(id, status, goalkeeper_id)");

  let query = base();
  if (tab === "upcoming") query = query.neq("status", "cancelled").gte("ends_at", nowIso);
  if (tab === "past") query = query.neq("status", "cancelled").lt("ends_at", nowIso);
  if (tab === "cancelled") query = query.eq("status", "cancelled");
  const { data } = await query.order("starts_at", { ascending: tab === "upcoming" }).limit(limit);

  const head = { count: "exact", head: true } as const;
  const [upcoming, past, cancelled, all] = await Promise.all([
    count(supabase.from("matches").select("id", head).neq("status", "cancelled").gte("ends_at", nowIso)),
    count(supabase.from("matches").select("id", head).neq("status", "cancelled").lt("ends_at", nowIso)),
    count(supabase.from("matches").select("id", head).eq("status", "cancelled")),
    count(supabase.from("matches").select("id", head)),
  ]);

  const rows = (data ?? []) as {
    id: string;
    created_by: string;
    starts_at: string;
    ends_at: string;
    address: string | null;
    status: string;
    format: number | null;
    surface: string | null;
    level: string | null;
    budget_suggested: string | number | null;
    keepers_needed: number;
    applications: { id: string; status: string; goalkeeper_id: string }[];
  }[];

  const names = await namesOf(supabase, [
    ...rows.map((r) => r.created_by),
    ...rows.flatMap((r) => r.applications.filter((a) => a.status === "accepted").map((a) => a.goalkeeper_id)),
  ]);
  return { rows, names, counts: { upcoming, past, cancelled, all } };
}

export type AdminApplication = {
  id: string;
  status: string;
  rate: string | number;
  message: string | null;
  createdAt: string;
  keeperId: string;
  keeper: {
    name: string;
    avatarUrl: string | null;
    city: string | null;
    bio: string | null;
    level: string | null;
    experienceYears: number | null;
    ageRange: string | null;
    approved: boolean;
  };
  clips: number;
  messages: number;
  standing: ReturnType<typeof keeperStanding>;
  bookings: {
    id: string;
    status: string;
    payment_status: string;
    rate_pence: number | null;
    total_pence: number | null;
    commission_pct: string | number;
    cancelled_by: string | null;
    team_response: string | null;
    team_report_note: string | null;
    keeper_checked_in_at: string | null;
    check_in_distance_m: number | null;
    check_in_lat: number | null;
    check_in_lng: number | null;
    photoUrl: string | null;
    created_at: string;
  }[];
};

const APP_ORDER: Record<string, number> = { accepted: 0, pending: 1, rejected: 2, withdrawn: 3 };

/** Partido con todas sus candidaturas, reservas y el número de mensajes de cada chat. Solo lectura. */
export async function loadAdminMatchDetail(id: string) {
  const supabase = await createClient();
  const { data: match } = await supabase.from("matches").select("*").eq("id", id).maybeSingle();
  if (!match) return null;

  const [{ data: apps }, { data: bks }, { data: team }, names] = await Promise.all([
    supabase
      .from("applications")
      .select(
        "id, status, rate, message, created_at, goalkeeper_id, profiles:goalkeeper_id(display_name, avatar_url, city, bio, level, experience_years, age_range, approved)",
      )
      .eq("match_id", id)
      .order("created_at", { ascending: true }),
    supabase
      .from("bookings")
      .select(
        "id, application_id, status, payment_status, rate_pence, total_pence, commission_pct, cancelled_by, team_response, team_report_note, keeper_checked_in_at, check_in_distance_m, check_in_lat, check_in_lng, check_in_photo_path, created_at",
      )
      .eq("match_id", id)
      .neq("status", "pending_payment")
      .order("created_at", { ascending: true }),
    supabase.from("teams").select("name").eq("owner_id", match.created_by).order("created_at", { ascending: true }).limit(1).maybeSingle(),
    namesOf(supabase, [match.created_by]),
  ]);

  const rows = (apps ?? []) as unknown as {
    id: string;
    status: string;
    rate: string | number;
    message: string | null;
    created_at: string;
    goalkeeper_id: string;
    profiles: {
      display_name: string;
      avatar_url: string | null;
      city: string | null;
      bio: string | null;
      level: string | null;
      experience_years: number | null;
      age_range: string | null;
      approved: boolean;
    } | null;
  }[];
  const bookings = bks ?? [];
  const keeperIds = rows.map((r) => r.goalkeeper_id);
  const appIds = rows.map((r) => r.id);

  const [clipCounts, { data: msgs }, { data: strikes }, photoUrls] = await Promise.all([
    keeperVideoCounts(keeperIds),
    appIds.length ? supabase.from("messages").select("application_id").in("application_id", appIds) : Promise.resolve({ data: [] }),
    keeperIds.length
      ? supabase.from("strikes").select("goalkeeper_id, kind, created_at, waived_at").in("goalkeeper_id", keeperIds)
      : Promise.resolve({ data: [] }),
    signedCheckInPhotoUrls(bookings.map((b) => b.check_in_photo_path)),
  ]);

  const msgCount = new Map<string, number>();
  for (const m of (msgs ?? []) as { application_id: string }[]) msgCount.set(m.application_id, (msgCount.get(m.application_id) ?? 0) + 1);
  const now = new Date();

  const applications: AdminApplication[] = rows
    .map((a) => ({
      id: a.id,
      status: a.status,
      rate: a.rate,
      message: a.message,
      createdAt: a.created_at,
      keeperId: a.goalkeeper_id,
      keeper: {
        name: a.profiles?.display_name ?? "Goalkeeper",
        avatarUrl: a.profiles?.avatar_url ?? null,
        city: a.profiles?.city ?? null,
        bio: a.profiles?.bio ?? null,
        level: a.profiles?.level ?? null,
        experienceYears: a.profiles?.experience_years ?? null,
        ageRange: a.profiles?.age_range ?? null,
        approved: a.profiles?.approved ?? false,
      },
      clips: clipCounts.get(a.goalkeeper_id) ?? 0,
      messages: msgCount.get(a.id) ?? 0,
      standing: keeperStanding(
        ((strikes ?? []) as { goalkeeper_id: string; kind: string | null; created_at: string; waived_at: string | null }[])
          .filter((s) => s.goalkeeper_id === a.goalkeeper_id)
          .map((s) => ({ kind: s.kind, createdAt: new Date(s.created_at), waivedAt: s.waived_at ? new Date(s.waived_at) : null })),
        now,
      ),
      bookings: bookings
        .filter((b) => b.application_id === a.id)
        .map(({ check_in_photo_path, application_id: _, ...b }) => ({
          ...b,
          photoUrl: check_in_photo_path ? (photoUrls.get(check_in_photo_path) ?? null) : null,
        })),
    }))
    .sort((x, y) => (APP_ORDER[x.status] ?? 9) - (APP_ORDER[y.status] ?? 9));

  return {
    match,
    poster: { id: match.created_by as string, name: team?.name ?? names.get(match.created_by)?.name ?? "A player" },
    applications,
  };
}

/** Chat de una candidatura para el admin, en solo lectura. */
export async function loadAdminConversation(applicationId: string) {
  const supabase = await createClient();
  const { data: app } = await supabase
    .from("applications")
    .select("id, rate, status, goalkeeper_id, match_id, matches(id, address, starts_at, created_by)")
    .eq("id", applicationId)
    .maybeSingle();
  if (!app) return null;
  const a = app as unknown as {
    id: string;
    rate: string | number;
    status: string;
    goalkeeper_id: string;
    match_id: string;
    matches: { id: string; address: string | null; starts_at: string; created_by: string } | null;
  };
  const { data: msgs } = await supabase
    .from("messages")
    .select("id, sender_id, body, created_at")
    .eq("application_id", applicationId)
    .order("created_at", { ascending: true })
    .limit(500);
  const messages = msgs ?? [];
  const names = await namesOf(supabase, [a.goalkeeper_id, ...(a.matches ? [a.matches.created_by] : []), ...messages.map((m) => m.sender_id)]);
  return { application: a, messages, names };
}

export type ReportRow = {
  id: string;
  reporter_id: string;
  reported_id: string;
  application_id: string | null;
  reason: string;
  details: string | null;
  status: string;
  created_at: string;
};

export async function loadReports(tab: "open" | "reviewed" | "dismissed") {
  const supabase = await createClient();
  const { data } = await supabase
    .from("reports")
    .select("*")
    .eq("status", tab)
    .order("created_at", { ascending: tab !== "open" ? false : true })
    .limit(100);
  const head = { count: "exact", head: true } as const;
  const [open, reviewed, dismissed] = await Promise.all([
    count(supabase.from("reports").select("id", head).eq("status", "open")),
    count(supabase.from("reports").select("id", head).eq("status", "reviewed")),
    count(supabase.from("reports").select("id", head).eq("status", "dismissed")),
  ]);
  const rows = (data ?? []) as ReportRow[];
  const names = await namesOf(supabase, rows.flatMap((r) => [r.reporter_id, r.reported_id]));
  return { rows, names, counts: { open, reviewed, dismissed } };
}

type ReportMatch = { id: string; address: string | null; starts_at: string };

export async function loadReportDetail(id: string) {
  const supabase = await createClient();
  const { data: report } = await supabase.from("reports").select("*").eq("id", id).maybeSingle();
  if (!report) return null;
  const r = report as ReportRow;

  const names = await namesOf(supabase, [r.reporter_id, r.reported_id]);
  let messages: { id: string; sender_id: string; body: string; created_at: string }[] = [];
  let match: ReportMatch | null = null;
  if (r.application_id) {
    const [{ data: msgs }, { data: app }] = await Promise.all([
      supabase.from("messages").select("id, sender_id, body, created_at").eq("application_id", r.application_id).order("created_at", { ascending: true }).limit(200),
      supabase.from("applications").select("matches(id, address, starts_at)").eq("id", r.application_id).maybeSingle(),
    ]);
    messages = msgs ?? [];
    match = ((app as unknown as { matches: ReportMatch | null } | null)?.matches) ?? null;
  }
  const { data: reportedProfile } = await supabase.from("profiles").select("*").eq("id", r.reported_id).maybeSingle();
  const reported = reportedProfile ? (await withPhones(supabase, [reportedProfile as AdminProfile]))[0] : null;
  return { report: r, names, messages, match, reported };
}

export async function loadUserDetail(id: string) {
  const supabase = await createClient();
  const { data: profile } = await supabase.from("profiles").select("*").eq("id", id).maybeSingle();
  if (!profile) return null;
  const head = { count: "exact", head: true } as const;
  const [matches, applications, bookingsAs, reportsAgainst, reportsBy, { data: team }] = await Promise.all([
    count(supabase.from("matches").select("id", head).eq("created_by", id)),
    count(supabase.from("applications").select("id", head).eq("goalkeeper_id", id)),
    count(supabase.from("bookings").select("id", head).or(`player_id.eq.${id},goalkeeper_id.eq.${id}`)),
    count(supabase.from("reports").select("id", head).eq("reported_id", id)),
    count(supabase.from("reports").select("id", head).eq("reporter_id", id)),
    supabase.from("teams").select("name").eq("owner_id", id).order("created_at", { ascending: true }).limit(1).maybeSingle(),
  ]);
  const { data: reports } = await supabase.from("reports").select("id, reason, status, created_at").eq("reported_id", id).order("created_at", { ascending: false }).limit(5);
  return {
    profile: (await withPhones(supabase, [profile as AdminProfile]))[0],
    teamName: team?.name ?? "",
    counts: { matches, applications, bookings: bookingsAs, reportsAgainst, reportsBy },
    reports: reports ?? [],
  };
}

export async function loadPayments() {
  const supabase = await createClient();
  const { data } = await supabase
    .from("bookings")
    .select(
      "id, rate, commission_pct, payment_status, status, created_at, match_id, player_id, goalkeeper_id, team_response, team_report_note, keeper_checked_in_at, check_in_distance_m, check_in_lat, check_in_lng, check_in_photo_path, total_pence, matches(address, starts_at, ends_at)",
    )
    .neq("status", "pending_payment")
    .order("created_at", { ascending: false })
    .limit(50);
  const rows = (data ?? []) as unknown as {
    id: string;
    rate: string | number;
    commission_pct: string | number;
    payment_status: string;
    status: string;
    created_at: string;
    match_id: string;
    player_id: string;
    goalkeeper_id: string;
    team_response: string | null;
    team_report_note: string | null;
    keeper_checked_in_at: string | null;
    check_in_distance_m: number | null;
    check_in_lat: number | null;
    check_in_lng: number | null;
    check_in_photo_path: string | null;
    total_pence: number | null;
    matches: { address: string | null; starts_at: string; ends_at: string } | null;
  }[];
  const names = await namesOf(supabase, rows.flatMap((r) => [r.player_id, r.goalkeeper_id]));
  const photoUrls = await signedCheckInPhotoUrls(rows.map((r) => r.check_in_photo_path));
  return { rows, names, photoUrls };
}

export type StrikeGroup = {
  keeperId: string;
  name: string;
  standing: ReturnType<typeof keeperStanding>;
  strikes: { id: string; kind: string | null; reason: string; createdAt: string; waivedAt: string | null; waivedReason: string | null; active: boolean }[];
  upcoming: { id: string; matchId: string; address: string | null; startsAt: string }[];
};

/** Porteros con strikes, los más graves primero. Los suspendidos traen sus reservas próximas para que el admin decida. */
export async function loadStrikes(): Promise<StrikeGroup[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("strikes")
    .select("id, goalkeeper_id, kind, reason, created_at, waived_at, waived_reason")
    .order("created_at", { ascending: false });
  const rows = data ?? [];
  const names = await namesOf(supabase, rows.map((r) => r.goalkeeper_id));
  const now = new Date();

  const byKeeper = new Map<string, typeof rows>();
  for (const r of rows) byKeeper.set(r.goalkeeper_id, [...(byKeeper.get(r.goalkeeper_id) ?? []), r]);

  const groups: StrikeGroup[] = [...byKeeper.entries()].map(([keeperId, list]) => {
    const inputs = list.map((s) => ({ kind: s.kind, createdAt: new Date(s.created_at), waivedAt: s.waived_at ? new Date(s.waived_at) : null }));
    return {
      keeperId,
      name: names.get(keeperId)?.name ?? "Goalkeeper",
      standing: keeperStanding(inputs, now),
      strikes: list.map((s, i) => ({
        id: s.id,
        kind: s.kind,
        reason: s.reason,
        createdAt: s.created_at,
        waivedAt: s.waived_at,
        waivedReason: s.waived_reason,
        active: isActiveStrike(inputs[i], now),
      })),
      upcoming: [],
    };
  });

  const suspendedIds = groups.filter((g) => g.standing.level === "suspended").map((g) => g.keeperId);
  if (suspendedIds.length > 0) {
    const { data: bookings } = await supabase
      .from("bookings")
      .select("id, goalkeeper_id, match_id, matches(address, starts_at)")
      .in("goalkeeper_id", suspendedIds)
      .eq("status", "confirmed");
    for (const b of (bookings ?? []) as unknown as { id: string; goalkeeper_id: string; match_id: string; matches: { address: string | null; starts_at: string } | null }[]) {
      if (!b.matches || new Date(b.matches.starts_at) <= now) continue;
      groups.find((g) => g.keeperId === b.goalkeeper_id)?.upcoming.push({ id: b.id, matchId: b.match_id, address: b.matches.address, startsAt: b.matches.starts_at });
    }
  }

  const rank = { suspended: 3, review: 2, warned: 1, good: 0 } as const;
  return groups.sort((a, b) => rank[b.standing.level] - rank[a.standing.level] || b.standing.points - a.standing.points);
}

export type DisputeRow = {
  id: string;
  stripeDisputeId: string;
  bookingId: string | null;
  matchId: string | null;
  address: string | null;
  startsAt: string | null;
  teamName: string;
  keeperName: string;
  reason: string | null;
  status: string;
  amountPence: number;
  dueBy: string | null;
  evidenceSubmittedAt: string | null;
  evidence: { stripe: Record<string, string>; checks: { label: string; ok: boolean }[] } | null;
  fault: string | null;
  reversedPence: number;
  reversalError: string | null;
  retransferredAt: string | null;
  createdAt: string;
  debts: { id: string; amountPence: number; recoveredPence: number; status: string }[];
};

/** Disputas con su reserva, la evidencia preparada y el estado de la recuperación. Incluye el ratio de los últimos 90 días. */
export async function loadDisputes() {
  const supabase = await createClient();
  const since = new Date(Date.now() - 90 * 86_400_000).toISOString();
  const head = { count: "exact", head: true } as const;

  const [{ data }, recent, paid] = await Promise.all([
    supabase.from("disputes").select("*").order("created_at", { ascending: false }).limit(100),
    count(supabase.from("disputes").select("id", head).gte("created_at", since)),
    count(supabase.from("bookings").select("id", head).not("stripe_charge_id", "is", null).gte("created_at", since)),
  ]);
  const rows = data ?? [];

  const bookingIds = rows.map((r) => r.booking_id).filter((id): id is string => Boolean(id));
  const { data: bookings } = bookingIds.length
    ? await supabase.from("bookings").select("id, match_id, player_id, goalkeeper_id, matches(address, starts_at)").in("id", bookingIds)
    : { data: [] };
  const byBooking = new Map(
    ((bookings ?? []) as unknown as { id: string; match_id: string; player_id: string; goalkeeper_id: string; matches: { address: string | null; starts_at: string } | null }[]).map((b) => [b.id, b]),
  );
  const names = await namesOf(supabase, [...byBooking.values()].flatMap((b) => [b.player_id, b.goalkeeper_id]));

  const { data: debts } = rows.length
    ? await supabase.from("keeper_debts").select("id, dispute_id, amount_pence, recovered_pence, status").in("dispute_id", rows.map((r) => r.id))
    : { data: [] };

  const disputes: DisputeRow[] = rows.map((r) => {
    const b = r.booking_id ? byBooking.get(r.booking_id) : undefined;
    return {
      id: r.id,
      stripeDisputeId: r.stripe_dispute_id,
      bookingId: r.booking_id,
      matchId: b?.match_id ?? null,
      address: b?.matches?.address ?? null,
      startsAt: b?.matches?.starts_at ?? null,
      teamName: b ? (names.get(b.player_id)?.name ?? "Team") : "Unknown booking",
      keeperName: b ? (names.get(b.goalkeeper_id)?.name ?? "Keeper") : "-",
      reason: r.reason,
      status: r.status,
      amountPence: r.amount_pence,
      dueBy: r.due_by,
      evidenceSubmittedAt: r.evidence_submitted_at,
      evidence: r.evidence ?? null,
      fault: r.fault,
      reversedPence: r.reversed_pence,
      reversalError: r.reversal_error,
      retransferredAt: r.retransferred_at,
      createdAt: r.created_at,
      debts: (debts ?? [])
        .filter((x) => x.dispute_id === r.id)
        .map((x) => ({ id: x.id, amountPence: x.amount_pence, recoveredPence: x.recovered_pence, status: x.status })),
    };
  });

  return { disputes, ratio: { disputes: recent, paidBookings: paid } };
}
