"use client";

import { useState, useTransition } from "react";
import { useToast } from "@/components/app/toast";
import { setMatchDigestAction, setReminderEmailsAction } from "@/lib/actions/support";

/** Preferencias de email; `digest` es null para quien no es portero. */
export function DigestToggle({ digest, reminders }: { digest: boolean | null; reminders: boolean }) {
  return (
    <section className="mt-12 border-t border-line pt-6">
      <h2 className="pl-display text-fg [font-size:var(--t-xl)]">Emails</h2>
      {digest !== null && (
        <EmailToggle
          initial={digest}
          save={setMatchDigestAction}
          title="Open match emails"
          body="An email when a new match is posted in your category, and on Wednesdays a short list of matches that still need a keeper and that you haven't applied to."
          onMessage="You'll get open match emails."
          offMessage="Open match emails turned off."
        />
      )}
      <EmailToggle
        initial={reminders}
        save={setReminderEmailsAction}
        title="Reminders from MatchKeeper"
        body="The occasional reminder from our team, for example to post your next match. Bookings, messages and account emails still arrive."
        onMessage="You'll get reminders from MatchKeeper."
        offMessage="Reminders turned off."
      />
    </section>
  );
}

function EmailToggle({
  initial,
  save,
  title,
  body,
  onMessage,
  offMessage,
}: {
  initial: boolean;
  save: (enabled: boolean) => Promise<{ error: string | null }>;
  title: string;
  body: string;
  onMessage: string;
  offMessage: string;
}) {
  const { toast } = useToast();
  const [on, setOn] = useState(initial);
  const [pending, startTransition] = useTransition();

  function change(next: boolean) {
    setOn(next);
    startTransition(async () => {
      const res = await save(next);
      if (res.error) {
        setOn(!next);
        toast(res.error, "error");
        return;
      }
      toast(next ? onMessage : offMessage);
    });
  }

  return (
    <label className="mt-4 flex cursor-pointer items-start gap-3">
      <input
        type="checkbox"
        checked={on}
        disabled={pending}
        onChange={(e) => change(e.target.checked)}
        className="mt-1 h-5 w-5 shrink-0 accent-[var(--accent)]"
      />
      <span>
        <span className="block text-[15px] font-medium text-fg">{title}</span>
        <span className="mt-0.5 block text-sm text-muted">{body}</span>
      </span>
    </label>
  );
}
