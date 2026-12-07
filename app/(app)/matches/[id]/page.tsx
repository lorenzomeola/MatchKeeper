import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { ApplicantList, ApplicantStatus, type Applicant } from "@/components/app/applicant-list";
import { ApplyCard, WithdrawButton } from "@/components/app/apply-card";
import { BookedKeeper } from "@/components/app/booked-keeper";
import { BookingCard, type BookingForCard } from "@/components/app/booking-card";
import { CancelMatchButton } from "@/components/app/cancel-match-button";
import { EmptyState } from "@/components/app/empty-state";
import { InviteCard } from "@/components/app/invite-card";
import { MatchHero } from "@/components/app/match-hero";
import { Section } from "@/components/app/page-header";
import { PaymentSetupCard } from "@/components/app/payment-setup-card";
import { SeriesCard, type SeriesDate } from "@/components/app/series-card";
import { StandingCard } from "@/components/app/standing-card";
import { PaymentModeNotice } from "@/components/platform/payment-mode-notice";
import { loadMyStanding } from "@/lib/data/standing";
import { signedCheckInPhotoUrls } from "@/lib/data/checkin-photos";
import { keeperVideoCounts } from "@/lib/data/keeper-videos";
import { MarkSeen } from "@/components/app/mark-seen";
import { isNewSince } from "@/lib/match-list-status";
import { PostedToast } from "@/components/app/posted-toast";
import { ReviewCard } from "@/components/app/review-card";
import { MATCH_STATUS, StatusBadge } from "@/components/app/status-badge";
import { ArrowLeftIcon, ChatIcon, StarIcon, UsersIcon } from "@/components/platform/icons";
import { daysAway, isPast, londonLocalToIso, longDate, money, splitAddress } from "@/lib/format";
import { sameCategory } from "@/lib/profile";
import { matchMinutes } from "@/lib/pricing";
import { repeatSentence } from "@/lib/recurrence";
import type { SeriesRow } from "@/lib/series";
import { getPaymentMode } from "@/lib/payments/mode";
import { slotsLabel } from "@/lib/slots";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Match", robots: { index: false } };

type KeeperEmbed = {
  display_name: string;
  avatar_url: string | null;
  city: string | null;
  bio: string | null;
  level: string | null;
  experience_years: number | null;
  age_range: string | null;
};

type ApplicationRow = {
  id: string;
  rate: string | number;
  message: string | null;
  status: string;
  created_at: string;
  goalkeeper_id: string;
  profiles: KeeperEmbed | null;
};

export default async function MatchDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: match } = await supabase.from("matches").select("*").eq("id", id).maybeSingle();
  if (!match) notFound();

  const { data: me } = await supabase.from("profiles").select("role, approved, category, is_admin").eq("id", user.id).maybeSingle();
  const isOwner = match.created_by === user.id;
  const isKeeper = me?.role === "goalkeeper";
  if (me?.is_admin && !isOwner && !isKeeper) redirect(`/admin/matches/${id}`);
  const otherCategory = !sameCategory(match.category, me?.category);

  let paymentsReady = false;
  let hasPayAccount = false;
  let suspended = false;
  const paymentMode = await getPaymentMode();
  const payments = paymentMode === "paid";
  const modeUnavailable = paymentMode === "unavailable";
  if (isKeeper && !isOwner) {
    suspended = (await loadMyStanding(supabase, user.id)).level === "suspended";
    if (payments) {
      const { data: payAccount } = await supabase
        .from("keeper_stripe_accounts")
        .select("payouts_enabled")
        .eq("profile_id", user.id)
        .maybeSingle();
      hasPayAccount = Boolean(payAccount);
      paymentsReady = payAccount?.payouts_enabled === true;
    } else if (paymentMode === "free") {
      paymentsReady = true;
    }
  }

  let applications: ApplicationRow[] = [];
  if (isOwner) {
    const { data } = await supabase
      .from("applications")
      .select(
        "id, rate, message, status, created_at, goalkeeper_id, profiles:goalkeeper_id(display_name, avatar_url, city, bio, level, experience_years, age_range)",
      )
      .eq("match_id", id)
      .order("created_at", { ascending: true });
    applications = (data as unknown as ApplicationRow[]) ?? [];
  }

  let mine: { id: string; status: string; rate: string | number; message: string | null } | null = null;
  let invite: { id: string; rate: string | number } | null = null;
  if (!isOwner && isKeeper) {
    const { data } = await supabase
      .from("applications")
      .select("id, status, rate, message")
      .eq("match_id", id)
      .eq("goalkeeper_id", user.id)
      .maybeSingle();
    mine = data;
    if (!mine) {
      const { data: inv } = await supabase
        .from("match_invites")
        .select("id, rate")
        .eq("match_id", id)
        .eq("goalkeeper_id", user.id)
        .eq("status", "pending")
        .maybeSingle();
      invite = inv;
    }
  }

  // Quien publica: se muestra al portero con el nombre del equipo si existe.
  let posterName = "";
  if (!isOwner) {
    const [{ data: poster }, { data: team }] = await Promise.all([
      supabase.from("profiles").select("display_name").eq("id", match.created_by).maybeSingle(),
      supabase.from("teams").select("name").eq("owner_id", match.created_by).order("created_at", { ascending: true }).limit(1).maybeSingle(),
    ]);
    posterName = team?.name ?? poster?.display_name ?? "A player";
  }

  const expired = match.status === "open" && isPast(match.ends_at);
  const needed: number = match.keepers_needed ?? 1;
  const acceptedApps = applications.filter((a) => a.status === "accepted");
  const slots = slotsLabel(needed, acceptedApps.length);
  const status = expired
    ? { label: "Expired", tone: "neutral" as const }
    : isOwner && match.status === "open" && slots && acceptedApps.length > 0
      ? { label: slots, tone: "accent" as const }
      : (MATCH_STATUS[match.status] ?? MATCH_STATUS.open);

  const pending = applications.filter((a) => a.status === "pending");
  // Se lee antes de marcar como visto: esta visita aún muestra qué aplicaciones son nuevas.
  const newApplicantIds = isOwner ? pending.filter((a) => isNewSince(a.created_at, match.applications_seen_at)).map((a) => a.id) : [];
  const clipCounts = await keeperVideoCounts(pending.map((a) => a.goalkeeper_id));
  const applicants: Applicant[] = pending.map((a) => ({
    id: a.id,
    keeperId: a.goalkeeper_id,
    rate: Number(a.rate),
    message: a.message,
    createdAt: a.created_at,
    name: a.profiles?.display_name ?? "Goalkeeper",
    avatarUrl: a.profiles?.avatar_url ?? null,
    city: a.profiles?.city ?? null,
    bio: a.profiles?.bio ?? null,
    level: a.profiles?.level ?? null,
    experienceYears: a.profiles?.experience_years ?? null,
    ageRange: a.profiles?.age_range ?? null,
    clips: clipCounts.get(a.goalkeeper_id) ?? 0,
  }));

  const canApply =
    !modeUnavailable && !isOwner && isKeeper && me?.approved && match.status === "open" && !expired && !mine && !otherCategory;

  // Reservas del partido (el equipo ve todas; el portero, solo la suya). Las pendientes de pago no se muestran.
  let bookings: (BookingForCard & { application_id: string })[] = [];
  if (isOwner || mine) {
    const { data: bk } = await supabase
      .from("bookings")
      .select(
        "id, application_id, status, payment_status, keeper_checked_in_at, check_in_photo_path, team_response, auto_release_at, cancelled_by, cancellation_charge_pct, rate_pence, commission_pct",
      )
      .eq("match_id", id)
      .order("created_at", { ascending: true });
    bookings = (bk ?? []).filter((b) => b.status !== "pending_payment");
  }
  // Las rutas salen de una consulta con RLS: solo el equipo de la reserva y el portero llegan a tener una foto que firmar.
  const photoUrls = await signedCheckInPhotoUrls(bookings.map((b) => b.check_in_photo_path));
  const photoOf = (b: { check_in_photo_path?: string | null }) => (b.check_in_photo_path ? (photoUrls.get(b.check_in_photo_path) ?? null) : null);
  const latestFor = (applicationId: string) => [...bookings].reverse().find((b) => b.application_id === applicationId) ?? null;
  const myBooking = mine ? latestFor(mine.id) : null;
  // Reserva cancelada cuyo portero ya no figura como aceptado (p. ej. el partido se reabrió): se muestra aparte.
  const orphanCancelled = isOwner
    ? ([...bookings].reverse().find((b) => b.status === "cancelled" && !acceptedApps.some((a) => a.id === b.application_id)) ?? null)
    : null;
  const freeSlot = match.status === "open" && acceptedApps.length < needed;

  // Reseñas: solo el jugador que reservó, por cada reserva vigente y cuando el partido ya terminó.
  const reviewable = isOwner && isPast(match.ends_at) ? bookings.filter((b) => b.status !== "cancelled") : [];
  const reviewOf = new Map<string, { rating: number | null; comment: string | null }>();
  if (reviewable.length > 0) {
    const { data: rvs } = await supabase
      .from("reviews")
      .select("booking_id, rating, comment")
      .in("booking_id", reviewable.map((b) => b.id));
    for (const r of rvs ?? []) reviewOf.set(r.booking_id, { rating: r.rating, comment: r.comment });
  }

  // Con el partido cancelado la candidatura aceptada sigue en base de datos, pero ya no hay reserva vigente.
  const bookingEnded = match.status === "cancelled" && (isOwner ? bookings.length > 0 : myBooking?.status === "cancelled");

  // Partido recurrente, visto por el equipo: próximas fechas, portero habitual y a quién se puede volver a invitar.
  let series: (SeriesRow & { dates: SeriesDate[]; regular: { name: string; avatarUrl: string | null; rate: number } | null }) | null = null;
  if (isOwner && match.series_id) {
    const { data: s } = await supabase.from("match_series").select("*").eq("id", match.series_id).maybeSingle();
    if (s) {
      const row = s as SeriesRow;
      const { data: rows } = await supabase
        .from("matches")
        .select("id, starts_at, status, applications(goalkeeper_id, status)")
        .eq("series_id", row.id)
        .neq("status", "cancelled")
        .gte("ends_at", new Date().toISOString())
        .order("starts_at", { ascending: true })
        .limit(4);
      const upcoming = (rows ?? []) as { id: string; starts_at: string; status: string; applications: { goalkeeper_id: string; status: string }[] }[];
      const reg = row.regular_keeper_id;
      const [{ data: invites }, { data: regProfile }] = await Promise.all([
        reg && upcoming.length > 0
          ? supabase.from("match_invites").select("match_id, status").eq("goalkeeper_id", reg).in("match_id", upcoming.map((m) => m.id))
          : Promise.resolve({ data: [] as { match_id: string; status: string }[] }),
        reg
          ? supabase.from("profiles").select("display_name, avatar_url").eq("id", reg).maybeSingle()
          : Promise.resolve({ data: null }),
      ]);
      const inviteOf = new Map((invites ?? []).map((i) => [i.match_id, i.status]));
      const dates: SeriesDate[] = upcoming.map((m): SeriesDate => {
        const regApp = reg ? m.applications.find((a) => a.goalkeeper_id === reg) : undefined;
        const applied = m.applications.filter((a) => a.status === "pending").length;
        const inv = inviteOf.get(m.id);
        const base = { id: m.id, startsAt: m.starts_at, current: m.id === match.id };
        if (m.status !== "open" || regApp?.status === "accepted") return { ...base, label: "Booked", tone: "success" };
        if (regApp?.status === "pending") return { ...base, label: "Said yes", tone: "accent" };
        if (inv === "pending") return { ...base, label: "Invited", tone: "muted" };
        if (inv === "declined") return { ...base, label: "Can't make it", tone: "warning" };
        if (applied > 0) return { ...base, label: `${applied} applied`, tone: "accent" };
        return { ...base, label: "Open", tone: "muted" };
      });
      series = {
        ...row,
        dates,
        regular: reg
          ? { name: regProfile?.display_name ?? "Your keeper", avatarUrl: regProfile?.avatar_url ?? null, rate: Number(row.regular_rate ?? 0) }
          : null,
      };
    }
  }
  const regularId = series?.regular_keeper_id ?? null;
  const rebookable = series
    ? acceptedApps
        .filter((a) => a.goalkeeper_id !== regularId && latestFor(a.id)?.status !== "cancelled" && !bookingEnded)
        .map((a) => ({
          applicationId: a.id,
          name: a.profiles?.display_name ?? "Your keeper",
          avatarUrl: a.profiles?.avatar_url ?? null,
          rate: Number(a.rate),
        }))
    : [];
  const dayAt = (day: string) => longDate(londonLocalToIso(`${day}T12:00`) ?? `${day}T12:00:00Z`);

  return (
    <>
      <Suspense>
        <PostedToast />
      </Suspense>
      {newApplicantIds.length > 0 && <MarkSeen matchId={match.id} />}

      <Link
        href="/matches"
        className="mb-4 inline-flex min-h-11 items-center gap-2 text-sm font-medium text-muted transition-colors duration-200 hover:text-fg"
      >
        <ArrowLeftIcon className="h-4 w-4" />
        {isKeeper ? "My games" : "My matches"}
      </Link>

      {modeUnavailable && <PaymentModeNotice className="mb-6" />}

      <MatchHero
        match={match}
        status={status}
        live={match.status === "open" && !expired}
        countdown={match.status !== "cancelled" && !isPast(match.ends_at) ? daysAway(match.starts_at) : null}
        posterName={isOwner ? undefined : posterName}
        canEdit={isOwner && match.status === "open" && !expired}
        editNote={
          isOwner && match.status === "open" && !expired && acceptedApps.length > 0
            ? "A keeper is booked, so only the notes can be edited. To cancel the match, cancel the booking first."
            : undefined
        }
        cancel={
          isOwner && match.status === "open" && !expired && acceptedApps.length === 0 ? (
            <CancelMatchButton
              matchId={match.id}
              pitch={splitAddress(match.address).name}
              applicants={pending.length}
              inSeries={Boolean(match.series_id)}
            />
          ) : undefined
        }
        booked={acceptedApps.length}
      />

      {series && (
        <SeriesCard
          seriesId={series.id}
          active={series.active}
          schedule={repeatSentence(series.interval_weeks, dayAt(series.first_date).split(" ")[0], series.start_time.slice(0, 5))}
          until={series.ends_on ? `Until ${dayAt(series.ends_on)}` : null}
          dates={series.dates}
          regular={series.regular}
          candidates={rebookable}
        />
      )}

      {!isOwner && myBooking && (
        <BookingCard role="keeper" booking={myBooking} startsAt={match.starts_at} endsAt={match.ends_at} photoUrl={photoOf(myBooking)} />
      )}
      {orphanCancelled && (
        <BookingCard role="owner" booking={orphanCancelled} startsAt={match.starts_at} endsAt={match.ends_at} />
      )}

      {isOwner ? (
        <>
          {acceptedApps.length > 0 && (
            <Section title={needed > 1 ? `Your keepers (${acceptedApps.length} of ${needed})` : "Your keeper"} className="mt-8">
              <ul className="grid gap-4">
                {acceptedApps.map((booked) => {
                  const bk = latestFor(booked.id);
                  return (
                    <li key={booked.id}>
                      <BookedKeeper
                        keeperId={booked.goalkeeper_id}
                        name={booked.profiles?.display_name ?? "Goalkeeper"}
                        avatarUrl={booked.profiles?.avatar_url}
                        rate={Number(booked.rate)}
                        free={!payments}
                        chatHref={`/messages/${booked.id}`}
                        ended={bookingEnded || bk?.status === "cancelled"}
                      >
                        {bk && <BookingCard role="owner" booking={bk} startsAt={match.starts_at} endsAt={match.ends_at} photoUrl={photoOf(bk)} embedded />}
                      </BookedKeeper>
                    </li>
                  );
                })}
              </ul>
            </Section>
          )}

          {match.status !== "cancelled" && (acceptedApps.length === 0 || freeSlot) && (
            <Section title="Keepers who applied" className="mt-8">
              {freeSlot && acceptedApps.length > 0 && (
                <p className="pl-prose mb-4 text-[15px]">
                  You still need {needed - acceptedApps.length} more {needed - acceptedApps.length === 1 ? "keeper" : "keepers"}.
                  {payments ? " Each one is booked and paid separately." : " Each one is booked separately."}
                </p>
              )}
              {applicants.length === 0 ? (
                <EmptyState
                  icon={UsersIcon}
                  title="No applications yet"
                  body={
                    expired
                      ? "This match has already been played."
                      : "Keepers nearby can see your match. Applications show up here with their rate, so you can compare."
                  }
                />
              ) : (
                <ApplicantList
                  matchId={match.id}
                  applicants={applicants}
                  minutes={matchMinutes(match.starts_at, match.ends_at)}
                  free={!payments}
                  newIds={newApplicantIds}
                  regularKeeperId={regularId}
                />
              )}
            </Section>
          )}

          {reviewable.length > 0 && (
            <Section title={reviewable.length > 1 ? "Your reviews" : "Your review"} className="mt-8">
              <div className="grid gap-4">
                {reviewable.map((b) => {
                  const rv = reviewOf.get(b.id);
                  const keeperName = acceptedApps.find((a) => a.id === b.application_id)?.profiles?.display_name ?? "your keeper";
                  return rv?.rating != null ? (
                    <div key={b.id} className="pl-surface rounded-[var(--r-lg)] p-4 sm:p-5">
                      {reviewable.length > 1 && <p className="mb-1 text-xs font-medium text-muted">{keeperName}</p>}
                      <span className="inline-flex items-center gap-1 text-sm font-semibold text-fg">
                        <StarIcon className="h-4 w-4 fill-current text-accent" />
                        {rv.rating}/5
                      </span>
                      {rv.comment && <p className="mt-2 text-sm leading-relaxed text-fg-2">{rv.comment}</p>}
                    </div>
                  ) : (
                    <ReviewCard key={b.id} bookingId={b.id} matchId={match.id} keeperName={keeperName} />
                  );
                })}
              </div>
            </Section>
          )}
        </>
      ) : isKeeper ? (
        <div className="mt-8 grid gap-4">
          {!me?.approved && !mine && (
            <section className="rounded-[var(--r-lg)] border border-warning/40 bg-[color-mix(in_oklab,var(--warning)_8%,transparent)] p-5">
              <StatusBadge tone="warning">In review</StatusBadge>
              <p className="mt-3 text-[15px] font-semibold text-fg">You can apply once your profile is approved</p>
              <p className="mt-1 text-sm leading-relaxed text-muted">
                A person checks every keeper profile. A complete profile is reviewed first.
              </p>
              <Link href="/profile" className="mt-3 inline-flex min-h-11 items-center text-sm font-semibold text-accent-strong underline underline-offset-4">
                Review your profile
              </Link>
            </section>
          )}

          {canApply && !suspended && paymentsReady && invite && (
            <InviteCard inviteId={invite.id} teamName={posterName} rate={money(invite.rate) ?? ""} free={!payments} />
          )}
          {canApply && !suspended && paymentsReady && !invite && (
            <ApplyCard
              matchId={match.id}
              budget={match.budget_suggested}
              format={match.format}
              minutes={matchMinutes(match.starts_at, match.ends_at)}
              free={!payments}
            />
          )}
          {canApply && !suspended && !paymentsReady && <PaymentSetupCard resume={hasPayAccount} />}
          {canApply && suspended && <StandingCard level="suspended" />}

          {mine && (
            <section className="pl-surface rounded-[var(--r-xl)] p-5 sm:p-6">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="pl-display text-fg [font-size:var(--t-xl)]">
                    {mine.status === "accepted" && !bookingEnded ? "You are booked" : "Your application"}
                  </p>
                  <p className="mt-1 text-sm text-muted">Your rate: {money(mine.rate)}</p>
                </div>
                {!bookingEnded && <ApplicantStatus status={mine.status} />}
              </div>
              {mine.message && <p className="mt-3 rounded-[var(--r-md)] bg-surface px-3 py-2.5 text-sm text-fg-2">{mine.message}</p>}
              {mine.status === "rejected" && (
                <p className="pl-prose mt-3 text-[15px]">The team picked another keeper for this match.</p>
              )}
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                {(mine.status === "pending" || mine.status === "accepted") && (
                  <Link
                    href={`/messages/${mine.id}`}
                    className="inline-flex min-h-12 items-center gap-2 rounded-[var(--r-md)] border border-line-strong px-4 text-[15px] font-medium text-fg transition-colors duration-200 hover:border-accent"
                  >
                    <ChatIcon className="h-[18px] w-[18px]" />
                    Messages
                  </Link>
                )}
                {mine.status === "pending" && <WithdrawButton applicationId={mine.id} matchId={match.id} />}
              </div>
            </section>
          )}

          {!canApply && !mine && me?.approved && (
            <p className="pl-prose text-[15px]">
              {expired
                ? "This match has already been played."
                : otherCategory && match.status === "open"
                  ? match.category === "women"
                    ? "This is a women's football match. Only female keepers can apply."
                    : "This is a men's football match. Only male keepers can apply."
                  : "This match is no longer open for applications."}
            </p>
          )}
        </div>
      ) : null}
    </>
  );
}
