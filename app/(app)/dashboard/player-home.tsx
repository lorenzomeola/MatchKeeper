import { Avatar } from "@/components/app/avatar";
import { EmptyState } from "@/components/app/empty-state";
import { NextMatchHero, ProfileNudge, UnreadNotice } from "@/components/app/home-parts";
import { LaneRow, MatchBoard, MatchLane, SlotPips } from "@/components/app/match-board";
import { PageHeader, Section, SectionLink } from "@/components/app/page-header";
import { PaymentsLink } from "@/components/app/payments-link";
import { StatCard } from "@/components/app/stat-card";
import { Button } from "@/components/platform/button";
import { ListIcon } from "@/components/platform/icons";
import { loadPlayerHome } from "@/lib/data/dashboard";
import { loadUnreadCount } from "@/lib/data/messages";
import { firstName } from "@/lib/format";
import { acceptedCount, pendingCount } from "@/lib/home-board";
import { getPaymentMode } from "@/lib/payments/mode";
import { keeperNames } from "@/lib/slots";
import type { completeness, PlayerKind } from "@/lib/profile";

const LANE_LIMIT = 5;

type Props = {
  userId: string;
  profile: { display_name: string; city: string | null };
  teamName: string;
  kind: PlayerKind;
  rating: ReturnType<typeof completeness>;
  tips: React.ReactNode;
};

export async function PlayerHome({ userId, profile, teamName, kind, rating, tips }: Props) {
  const [d, unread, mode] = await Promise.all([loadPlayerHome(userId), loadUnreadCount(), getPaymentMode()]);
  const payments = mode === "paid";
  const isTeam = kind === "team";
  const { needs, booked } = d.lanes;

  const nextBooked = d.nextKeepers.length;
  const nextFull = nextBooked >= d.nextNeeded;
  const pendingText = (n: number) => `${n} ${n === 1 ? "keeper has" : "keepers have"} applied.`;

  const nextStatus = d.next ? (
    nextBooked > 0 && nextFull ? (
      <span className="flex items-center gap-3">
        <Avatar name={d.nextKeepers[0].name} src={d.nextKeepers[0].avatarUrl} size="sm" />
        <span>
          <span className="block text-fg">{keeperNames(d.nextKeepers.map((k) => k.name))}</span>
          <span className="block text-xs font-medium text-accent-strong">
            {nextBooked > 1 ? "Keepers booked" : "Keeper booked"}
          </span>
        </span>
      </span>
    ) : nextBooked > 0 ? (
      <span className="text-fg">
        <strong className="font-semibold">
          {nextBooked} of {d.nextNeeded} keepers booked ({keeperNames(d.nextKeepers.map((k) => k.name))}).
        </strong>{" "}
        <span className="text-muted">
          {d.nextPending > 0 ? `${pendingText(d.nextPending)} Pick the next one.` : "Keepers nearby can still apply for the other place."}
        </span>
      </span>
    ) : d.nextPending > 0 ? (
      <span className="text-fg">
        <strong className="font-semibold">{pendingText(d.nextPending)}</strong>{" "}
        <span className="text-muted">Compare them and pick one.</span>
      </span>
    ) : (
      <span className="text-muted">No applications yet. Keepers nearby can see this match.</span>
    )
  ) : null;

  return (
    <>
      <PageHeader
        eyebrow={`${profile.city ?? "London"} · ${isTeam ? "Team" : "Player"}`}
        title={isTeam && teamName ? `Hi, ${teamName}` : `Hi, ${firstName(profile.display_name)}`}
        description={
          isTeam && teamName
            ? "Here is where your matches stand."
            : d.next
              ? "Here is where your matches stand."
              : "Post a match and keepers nearby can apply with their rate."
        }
      />

      <div className="grid gap-6">
        <UnreadNotice count={unread} />
        {(rating.requiredMissing.length > 0 || rating.percent < 100) && (
          <ProfileNudge
            percent={rating.percent}
            tier={rating.tier}
            missing={rating.requiredMissing.map((i) => i.label)}
            hint="A level and a few words about the group help keepers decide."
          />
        )}

        {d.next ? (
          <NextMatchHero
            eyebrow="Next match"
            match={d.next}
            href={`/matches/${d.next.id}`}
            status={nextStatus}
            cta={nextFull && nextBooked > 0 ? "Open match" : d.nextPending > 0 ? "Review keepers" : "View match"}
          />
        ) : (
          <EmptyState
            icon={ListIcon}
            title="No matches coming up"
            body="Add the date, the pitch and the level. Keepers nearby can then apply with their rate."
            action={
              <Button href="/matches/new" size="md" withArrow>
                Post a match
              </Button>
            }
          />
        )}

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard label="Open matches" value={d.openCount} hint="Waiting for a keeper" href="/matches" tone="success" />
          <StatCard
            label="Keepers to review"
            value={d.waitingCount}
            hint={d.waitingCount > 0 ? "Applied to your matches" : "Nobody waiting"}
            tone={d.waitingCount > 0 ? "warning" : "default"}
            href="/matches"
          />
          <StatCard label="Keepers booked" value={d.bookedCount} hint="Across upcoming matches" href="/calendar" tone="accent" />
          <StatCard label="Matches played" value={d.playedCount} hint={`${d.totalPosted} posted in total`} />
        </div>
        {payments && <PaymentsLink role="team" />}
      </div>

      {/* Con un solo partido la tarjeta principal ya lo cuenta todo; el tablero aparece cuando hay más que ordenar. */}
      {d.upcoming.length > 1 && (
        <Section title="Upcoming matches" action={<SectionLink href="/matches">All matches</SectionLink>}>
          <MatchBoard>
            <MatchLane
              id="needs"
              title="Needs a keeper"
              hint="Keepers nearby can see these and apply."
              tone="success"
              live
              count={needs.length}
              empty="Every upcoming match has its keeper."
              more={needs.length > LANE_LIMIT ? { href: "/matches?tab=open", label: `See all ${needs.length}` } : undefined}
            >
              {needs.slice(0, LANE_LIMIT).map((m) => {
                const pending = pendingCount(m);
                const filled = acceptedCount(m);
                return (
                  <LaneRow
                    key={m.id}
                    href={`/matches/${m.id}`}
                    startsAt={m.starts_at}
                    endsAt={m.ends_at}
                    address={m.address}
                    detail={
                      pending > 0 ? (
                        <span className="font-medium text-warning">
                          {pending} {pending === 1 ? "keeper" : "keepers"} applied
                        </span>
                      ) : filled > 0 ? (
                        `${filled} of ${m.keepers_needed} booked`
                      ) : (
                        "No applications yet"
                      )
                    }
                    aside={<SlotPips filled={filled} total={m.keepers_needed} />}
                  />
                );
              })}
            </MatchLane>

            <MatchLane
              id="booked"
              title={booked.some((m) => m.keepers_needed > 1) ? "Keepers booked" : "Keeper booked"}
              hint="Confirmed and ready for match day."
              tone="accent"
              count={booked.length}
              empty="No keepers booked yet. Review applications to confirm one."
              more={booked.length > LANE_LIMIT ? { href: "/matches?tab=booked", label: `See all ${booked.length}` } : undefined}
            >
              {booked.slice(0, LANE_LIMIT).map((m) => {
                const keepers = d.keepersOf(m);
                return (
                  <LaneRow
                    key={m.id}
                    href={`/matches/${m.id}`}
                    startsAt={m.starts_at}
                    endsAt={m.ends_at}
                    address={m.address}
                    detail={keepers.length > 0 ? keeperNames(keepers.map((k) => k.name)) : "Keeper booked"}
                    aside={
                      keepers[0] ? (
                        <Avatar name={keepers[0].name} src={keepers[0].avatarUrl} size="sm" />
                      ) : (
                        <SlotPips filled={acceptedCount(m)} total={m.keepers_needed} />
                      )
                    }
                  />
                );
              })}
            </MatchLane>
          </MatchBoard>
        </Section>
      )}

      {tips}
    </>
  );
}
