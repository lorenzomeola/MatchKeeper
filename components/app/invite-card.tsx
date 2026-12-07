"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useToast } from "@/components/app/toast";
import { RepeatIcon } from "@/components/platform/icons";
import { respondToInviteAction } from "@/lib/actions/series";

/** Invitación del equipo a su portero habitual: decir que sí crea la candidatura con la misma tarifa. */
export function InviteCard({
  inviteId,
  teamName,
  rate,
  free,
}: {
  inviteId: string;
  teamName: string;
  /** "£30". */
  rate: string;
  free: boolean;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [pending, startTransition] = useTransition();
  const [choice, setChoice] = useState<boolean | null>(null);

  function answer(accept: boolean) {
    setChoice(accept);
    startTransition(async () => {
      const res = await respondToInviteAction(inviteId, accept);
      if (res.error) {
        toast(res.error, "error");
        setChoice(null);
        return;
      }
      if (res.message) toast(res.message);
      router.refresh();
    });
  }

  return (
    <section className="pl-surface relative overflow-hidden rounded-[var(--r-xl)] !border-accent/50 p-5 sm:p-6">
      <span
        aria-hidden
        className="pointer-events-none absolute inset-x-6 top-0 h-px bg-gradient-to-r from-transparent via-accent to-transparent"
      />
      <span
        aria-hidden
        className="pointer-events-none absolute -right-12 -top-16 h-44 w-44 rounded-full bg-accent opacity-[0.12] blur-3xl"
      />
      <div className="relative">
        <p className="inline-flex items-center gap-1.5 font-mono text-[11px] font-medium uppercase tracking-[0.16em] text-accent-strong">
          <RepeatIcon className="h-3.5 w-3.5" />
          You&apos;re invited
        </p>
        <p className="pl-display mt-2 text-fg [font-size:var(--t-xl)]">{teamName} want you back</p>
        <p className="pl-prose mt-1.5 text-[15px]">
          They&apos;d like you in goal again for this date, at your rate of{" "}
          <span className="pl-tnum font-semibold text-fg">{rate}</span>. Say yes and the team confirms the booking.
          {free && " You agree the payment with them directly."}
        </p>
        <div className="mt-5 grid gap-2.5 sm:grid-cols-2">
          <button
            type="button"
            disabled={pending}
            onClick={() => answer(true)}
            className="inline-flex min-h-12 items-center justify-center rounded-[var(--r-md)] bg-accent px-5 text-[15px] font-semibold text-accent-ink transition-[background-color,transform] duration-150 hover:bg-accent-strong active:scale-[0.98] disabled:opacity-60"
          >
            {pending && choice === true ? "Saving…" : "I'm in"}
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={() => answer(false)}
            className="inline-flex min-h-12 items-center justify-center rounded-[var(--r-md)] border border-line-strong px-5 text-[15px] font-medium text-fg transition-[border-color,transform] duration-150 hover:border-accent active:scale-[0.98] disabled:opacity-50"
          >
            {pending && choice === false ? "Saving…" : "Can't make this one"}
          </button>
        </div>
      </div>
    </section>
  );
}
