import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AdminCheckIn } from "@/components/app/admin-checkin";
import { ApplicantStatus } from "@/components/app/applicant-list";
import { Avatar } from "@/components/app/avatar";
import { EmptyState } from "@/components/app/empty-state";
import { MatchHero } from "@/components/app/match-hero";
import { Section } from "@/components/app/page-header";
import { StatusBadge } from "@/components/app/status-badge";
import { ArrowLeftIcon, ArrowRightIcon, ChatIcon, UsersIcon } from "@/components/platform/icons";
import { loadAdminMatchDetail, type AdminApplication } from "@/lib/data/admin";
import { daysAway, isPast, money, moneyPence, shortWhen } from "@/lib/format";
import { adminMatchStatus } from "@/lib/match-list-status";
import { durationText, isDuration, matchMinutes } from "@/lib/pricing";

export const metadata: Metadata = { title: "Match", robots: { index: false } };

const BOOKING: Record<string, { label: string; tone: "success" | "accent" | "warning" | "neutral" | "danger" }> = {
  confirmed: { label: "Booked", tone: "accent" },
  completed: { label: "Played", tone: "success" },
  under_review: { label: "Under review", tone: "warning" },
  cancelled: { label: "Cancelled", tone: "neutral" },
};

const CANCELLED_BY: Record<string, string> = { team: "by the team", keeper: "by the keeper" };

const RESPONSE: Record<string, string> = {
  confirmed: "Team confirmed the match",
  reported_no_show: "Team reports the keeper did not show up",
  reported_other: "Team reports another problem",
};

const STANDING: Record<string, { label: string; tone: "warning" | "danger" }> = {
  warned: { label: "Warned", tone: "warning" },
  review: { label: "Strikes: in review", tone: "warning" },
  suspended: { label: "Suspended", tone: "danger" },
};

function budgetNote(rate: string | number, budget: string | number | null) {
  if (budget == null || budget === "") return null;
  const diff = Number(rate) - Number(budget);
  if (Number.isNaN(diff)) return null;
  if (diff === 0) return "Same as the budget";
  return `${money(Math.abs(diff))} ${diff > 0 ? "above" : "below"} the budget`;
}

function ApplicationCard({
  a,
  matchId,
  startsAt,
  budget,
  minutes,
}: {
  a: AdminApplication;
  matchId: string;
  startsAt: string;
  budget: string | number | null;
  minutes: number;
}) {
  const facts = [
    a.keeper.experienceYears != null ? `${a.keeper.experienceYears} ${a.keeper.experienceYears === 1 ? "year" : "years"} as a keeper` : null,
    a.keeper.level,
    a.keeper.ageRange ? `Age ${a.keeper.ageRange}` : null,
    a.clips > 0 ? `${a.clips} ${a.clips === 1 ? "clip" : "clips"}` : null,
  ].filter((f): f is string => !!f);
  const standing = STANDING[a.standing.level];
  const note = budgetNote(a.rate, budget);
  const faded = a.status === "rejected" || a.status === "withdrawn";

  return (
    <article className={`pl-surface overflow-hidden rounded-[var(--r-lg)] ${a.status === "accepted" ? "!border-accent" : ""}`}>
      {/* En móvil el precio baja a su propia fila para no estrechar el nombre y las etiquetas. */}
      <div className={`flex flex-col gap-3.5 p-4 sm:flex-row sm:items-start sm:justify-between sm:gap-4 sm:p-5 ${faded ? "opacity-75" : ""}`}>
        <div className="flex min-w-0 flex-1 items-start gap-3.5 sm:gap-4">
          <Link href={`/admin/users/${a.keeperId}`} aria-label={`${a.keeper.name}'s profile`} className="shrink-0">
            <Avatar name={a.keeper.name} src={a.keeper.avatarUrl} size="lg" />
          </Link>
          <div className="min-w-0 flex-1">
            <Link href={`/admin/users/${a.keeperId}`} className="-my-1 block truncate py-1 text-base font-semibold text-fg hover:underline">
              {a.keeper.name}
            </Link>
            <p className="mt-0.5 text-[13px] text-muted">
              {a.keeper.city ?? "No city"} · applied {shortWhen(a.createdAt)}
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5 [&>span]:whitespace-nowrap">
              <ApplicantStatus status={a.status} />
              {!a.keeper.approved && <StatusBadge tone="warning">Not approved</StatusBadge>}
              {standing && (
                <StatusBadge tone={standing.tone}>
                  {standing.label} · {a.standing.points} pts
                </StatusBadge>
              )}
            </div>
            {facts.length > 0 && (
              <ul className="mt-3 flex flex-wrap gap-1.5">
                {facts.map((f) => (
                  <li key={f} className="rounded-[var(--r-xs)] bg-surface-2 px-2 py-1 text-xs font-medium text-fg-2">
                    {f}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <div className="flex items-baseline justify-between gap-3 rounded-[var(--r-md)] bg-accent-soft px-3.5 py-2.5 sm:block sm:shrink-0 sm:px-3 sm:py-2 sm:text-right">
          <div>
            <p className="font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-muted">Asking</p>
            {isDuration(minutes) && <p className="text-[11px] text-muted sm:hidden">for {durationText(minutes)}</p>}
          </div>
          <div className="text-right">
            <p className="pl-display pl-tnum text-fg [font-size:var(--t-2xl)]">{money(a.rate) ?? "-"}</p>
            {isDuration(minutes) && <p className="hidden text-[11px] text-muted sm:block">for {durationText(minutes)}</p>}
            {note && <p className="text-[11px] text-muted">{note}</p>}
          </div>
        </div>
      </div>

      <div className="grid gap-3 px-4 pb-4 sm:px-5 sm:pb-5">
        <div className="rounded-r-[var(--r-md)] border-l-2 border-accent bg-surface px-3.5 py-2.5 text-sm leading-snug text-fg-2">
          <span className="mb-0.5 block font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-muted">Application message</span>
          <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{a.message?.trim() || "No message."}</p>
        </div>
        {a.keeper.bio && (
          <p className="line-clamp-3 text-sm leading-relaxed text-muted [overflow-wrap:anywhere]">
            <span className="mb-0.5 block font-mono text-[10px] font-medium uppercase tracking-[0.16em]">Keeper bio</span>
            {a.keeper.bio}
          </p>
        )}

        {a.bookings.map((b) => {
          const s = BOOKING[b.status] ?? { label: b.status, tone: "neutral" as const };
          const paid = b.payment_status !== "none";
          return (
            <div key={b.id} className="grid gap-2 rounded-[var(--r-md)] border border-line bg-surface px-3.5 py-3 text-sm text-fg-2">
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge tone={s.tone}>{s.label}</StatusBadge>
                {b.status === "cancelled" && b.cancelled_by && <span className="text-muted">{CANCELLED_BY[b.cancelled_by] ?? `by ${b.cancelled_by}`}</span>}
                <span className="text-muted">
                  {paid
                    ? `${b.total_pence ? `Team paid ${moneyPence(b.total_pence)}` : "Amount unknown"} · ${b.payment_status.replace("_", " ")} · ${Number(b.commission_pct)}% commission`
                    : "Free beta, no payment"}
                </span>
              </div>
              <AdminCheckIn
                status={b.status}
                startsAt={startsAt}
                checkedInAt={b.keeper_checked_in_at}
                distanceM={b.check_in_distance_m}
                lat={b.check_in_lat}
                lng={b.check_in_lng}
                photoUrl={b.photoUrl}
              />
              {b.team_response && <p>{RESPONSE[b.team_response] ?? b.team_response}</p>}
              {b.team_report_note && <p>Note: {b.team_report_note}</p>}
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-2 gap-2.5 border-t border-line bg-surface p-3 sm:p-4">
        <Link
          href={`/admin/matches/${matchId}/chat/${a.id}`}
          className="inline-flex min-h-12 items-center justify-center gap-2 rounded-[var(--r-md)] border border-line-strong text-[15px] font-medium text-fg transition-colors duration-200 hover:border-accent"
        >
          <ChatIcon className="h-[18px] w-[18px]" />
          Chat ({a.messages})
        </Link>
        <Link
          href={`/admin/users/${a.keeperId}`}
          className="inline-flex min-h-12 items-center justify-center gap-2 rounded-[var(--r-md)] border border-line-strong text-[15px] font-medium text-fg transition-colors duration-200 hover:border-accent"
        >
          Profile
          <ArrowRightIcon className="h-4 w-4" />
        </Link>
      </div>
    </article>
  );
}

export default async function AdminMatchPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const data = await loadAdminMatchDetail(id);
  if (!data) notFound();
  const { match, poster, applications } = data;
  const status = adminMatchStatus(match.status, match.ends_at, new Date());
  const booked = applications.filter((a) => a.status === "accepted").length;
  const pending = applications.filter((a) => a.status === "pending").length;

  return (
    <>
      <Link href="/admin/matches" className="mb-4 inline-flex min-h-11 items-center gap-2 text-sm font-medium text-muted transition-colors duration-200 hover:text-fg">
        <ArrowLeftIcon className="h-4 w-4" />
        Matches
      </Link>

      <MatchHero
        match={match}
        status={status}
        live={match.status === "open" && !status.past}
        countdown={match.status !== "cancelled" && !isPast(match.ends_at) ? daysAway(match.starts_at) : null}
        canEdit={false}
        booked={booked}
      />

      <p className="mt-4 text-sm text-muted">
        Posted by{" "}
        <Link href={`/admin/users/${poster.id}`} className="font-medium text-accent-strong underline underline-offset-4">
          {poster.name}
        </Link>{" "}
        · {shortWhen(match.created_at)} · {match.keepers_needed ?? 1} {(match.keepers_needed ?? 1) === 1 ? "keeper" : "keepers"} needed, {booked} booked
      </p>

      <Section title={`Applications (${applications.length})`} className="mt-8">
        {pending > 0 && <p className="pl-prose -mt-2 mb-4 text-[15px]">{pending} waiting for the team to decide.</p>}
        {applications.length === 0 ? (
          <EmptyState icon={UsersIcon} title="No applications" body="No keeper has applied to this match." />
        ) : (
          <ul className="grid gap-3.5">
            {applications.map((a) => (
              <li key={a.id}>
                <ApplicationCard
                  a={a}
                  matchId={match.id}
                  startsAt={match.starts_at}
                  budget={match.budget_suggested}
                  minutes={matchMinutes(match.starts_at, match.ends_at)}
                />
              </li>
            ))}
          </ul>
        )}
      </Section>
    </>
  );
}
