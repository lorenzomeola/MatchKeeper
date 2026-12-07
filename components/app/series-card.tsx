"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Avatar } from "@/components/app/avatar";
import { Sheet } from "@/components/app/sheet";
import { Spotlight } from "@/components/app/spotlight";
import { useToast } from "@/components/app/toast";
import { RepeatIcon } from "@/components/platform/icons";
import { clearRegularKeeperAction, setRegularKeeperAction, stopSeriesAction, type SeriesActionResult } from "@/lib/actions/series";
import { dateTile, firstName, money } from "@/lib/format";

export type SeriesDate = {
  id: string;
  startsAt: string;
  /** Booked | Said yes | Invited | Can't make it | Open */
  label: string;
  tone: "success" | "accent" | "warning" | "muted";
  current: boolean;
};

const TONE: Record<SeriesDate["tone"], string> = {
  success: "text-success",
  accent: "text-accent-strong",
  warning: "text-warning",
  muted: "text-muted",
};

/** La serie vista por el equipo: calendario, portero habitual y parar la repetición. */
export function SeriesCard({
  seriesId,
  active,
  schedule,
  until,
  dates,
  regular,
  candidates,
}: {
  seriesId: string;
  active: boolean;
  /** "Every Monday at 19:00". */
  schedule: string;
  /** "Until Sunday 28 February" o null. */
  until: string | null;
  dates: SeriesDate[];
  regular: { name: string; avatarUrl: string | null; rate: number } | null;
  /** Porteros reservados en esta fecha que se pueden volver a invitar. */
  candidates: { applicationId: string; name: string; avatarUrl: string | null; rate: number }[];
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [pending, startTransition] = useTransition();
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmStop, setConfirmStop] = useState(false);

  function run(key: string, action: () => Promise<SeriesActionResult>, after?: () => void) {
    setBusy(key);
    startTransition(async () => {
      const res = await action();
      setBusy(null);
      if (res.error) {
        toast(res.error, "error");
        return;
      }
      after?.();
      if (res.message) toast(res.message);
      router.refresh();
    });
  }

  return (
    <Spotlight className="pl-surface relative mt-6 overflow-hidden rounded-[var(--r-xl)]">
      <div className="p-5 sm:p-6">
        <div className="flex items-start gap-3.5">
          <span
            className={`grid h-11 w-11 shrink-0 place-items-center rounded-[var(--r-md)] ${active ? "bg-accent-soft text-accent-strong" : "bg-surface-2 text-muted"}`}
          >
            <RepeatIcon className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <p className="font-mono text-[11px] font-medium uppercase tracking-[0.16em] text-muted">
              {active ? "Repeating match" : "Stopped repeating"}
            </p>
            <p className="pl-display mt-0.5 text-fg [font-size:var(--t-xl)]">{schedule}</p>
            {until && active && <p className="mt-0.5 text-sm text-muted">{until}</p>}
          </div>
        </div>

        {dates.length > 0 && (
          <div className="mt-5">
            <p className="text-sm font-medium text-fg-2">Next dates</p>
            <ul className="mt-2.5 grid grid-cols-2 gap-2 min-[420px]:grid-cols-4">
              {dates.map((d) => {
                const t = dateTile(d.startsAt);
                return (
                  <li key={d.id}>
                    <Link
                      href={`/matches/${d.id}`}
                      aria-current={d.current ? "page" : undefined}
                      className={`flex min-h-11 flex-col items-center rounded-[var(--r-md)] border px-2 py-2.5 text-center transition-[border-color,transform] duration-150 active:scale-[0.97] ${
                        d.current ? "!border-accent bg-accent-soft" : "border-line bg-surface hover:border-accent"
                      }`}
                    >
                      <span className="font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-muted">
                        {t.weekday} {t.month}
                      </span>
                      <span className="pl-display pl-tnum text-xl leading-tight text-fg">{t.day}</span>
                      <span className={`mt-0.5 text-[11px] font-semibold ${TONE[d.tone]}`}>{d.label}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>

      {active && (
        <div className="border-t border-line bg-surface px-5 py-4 sm:px-6 sm:py-5">
          {regular ? (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 items-center gap-3">
                <Avatar name={regular.name} src={regular.avatarUrl} size="md" />
                <div className="min-w-0">
                  <p className="font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-success">Regular keeper</p>
                  <p className="truncate text-[15px] font-semibold text-fg">{regular.name}</p>
                  <p className="text-[13px] leading-snug text-muted">
                    Invited to every new date at {money(regular.rate)}. They say yes to each one, then you confirm.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={pending}
                onClick={() => run("clear", () => clearRegularKeeperAction(seriesId))}
                className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-[var(--r-md)] border border-line-strong px-4 text-sm font-medium text-fg transition-[border-color,transform] duration-150 hover:border-accent active:scale-[0.98] disabled:opacity-50"
              >
                {busy === "clear" ? "Saving…" : "Stop inviting"}
              </button>
            </div>
          ) : candidates.length > 0 ? (
            <ul className="grid gap-3">
              {candidates.map((c) => (
                <li key={c.applicationId} className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex min-w-0 items-center gap-3">
                    <Avatar name={c.name} src={c.avatarUrl} size="md" />
                    <div className="min-w-0">
                      <p className="text-[15px] font-semibold text-fg">Want {firstName(c.name)} back?</p>
                      <p className="text-[13px] leading-snug text-muted">
                        We&apos;ll invite them to every upcoming date at {money(c.rate)}. You still confirm each booking.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => run(c.applicationId, () => setRegularKeeperAction(seriesId, c.applicationId))}
                    className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-[var(--r-md)] bg-accent px-4 text-sm font-semibold text-accent-ink transition-[background-color,transform] duration-150 hover:bg-accent-strong active:scale-[0.98] disabled:opacity-60"
                  >
                    <RepeatIcon className="h-4 w-4" />
                    {busy === c.applicationId ? "Inviting…" : `Invite ${firstName(c.name)} to every date`}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[13px] leading-relaxed text-muted">
              Once you book a keeper for one of these dates, you can invite them back for the rest from here.
            </p>
          )}
        </div>
      )}

      <div className="flex flex-col gap-1 border-t border-line px-5 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        {active ? (
          <>
            <p className="text-[13px] text-muted">Each date is its own match. Cancelling one doesn&apos;t stop the rest.</p>
            <button
              type="button"
              onClick={() => setConfirmStop(true)}
              className="inline-flex min-h-11 items-center self-start text-sm font-medium text-danger underline-offset-4 hover:underline sm:self-auto"
            >
              Stop repeating
            </button>
          </>
        ) : (
          <p className="py-2 text-[13px] text-muted">No new dates are added. Post a new match to start repeating again.</p>
        )}
      </div>

      <Sheet open={confirmStop} title="Stop repeating?" onClose={() => !pending && setConfirmStop(false)}>
        <div className="grid gap-4">
          <p className="pl-prose text-[15px]">
            No new dates will be added. Upcoming dates without a booked keeper are cancelled, and keepers who applied get an
            email.
          </p>
          <p className="text-sm text-muted">Dates that already have a keeper booked stay on.</p>
          <div className="grid gap-2.5 sm:grid-cols-2">
            <button
              type="button"
              disabled={pending}
              onClick={() => setConfirmStop(false)}
              className="inline-flex min-h-12 items-center justify-center rounded-[var(--r-md)] border border-line-strong px-5 text-[15px] font-medium text-fg transition-colors duration-200 hover:border-accent disabled:opacity-50"
            >
              Keep repeating
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => run("stop", () => stopSeriesAction(seriesId), () => setConfirmStop(false))}
              className="inline-flex min-h-12 items-center justify-center rounded-[var(--r-md)] bg-danger px-5 text-[15px] font-semibold text-white transition-[transform,opacity] duration-150 hover:opacity-90 active:scale-[0.98] disabled:opacity-50"
            >
              {busy === "stop" ? "Stopping…" : "Yes, stop repeating"}
            </button>
          </div>
        </div>
      </Sheet>
    </Spotlight>
  );
}
