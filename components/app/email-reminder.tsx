"use client";

import { useState, useTransition } from "react";
import { Sheet } from "@/components/app/sheet";
import { useToast } from "@/components/app/toast";
import { emailReminderAction } from "@/lib/actions/support";

type Audience = "keeper" | "player";

const PRESETS: { id: string; audience: Audience; label: string; subject: string; body: string }[] = [
  {
    id: "post_match",
    audience: "player",
    label: "Post your next match",
    subject: "Need a keeper for your next match?",
    body: "Hi {name},\nQuick reminder from MatchKeeper: if your team needs a goalkeeper for an upcoming match, post it and keepers nearby will apply. It only takes a minute, and you choose the keeper you like.\nIf you play every week, you can set the match to repeat so you don't have to post it each time.",
  },
  {
    id: "weekend",
    audience: "player",
    label: "Playing this weekend?",
    subject: "Playing this weekend? Find your keeper now",
    body: "Hi {name},\nPlaying this weekend and still missing a keeper? Post the match on MatchKeeper today so keepers nearby have time to apply.",
  },
  {
    id: "open_matches",
    audience: "keeper",
    label: "Open matches",
    subject: "Teams are looking for a keeper",
    body: "Hi {name},\nTeams are posting matches and looking for a keeper. Have a look at the map and apply to the ones that suit you.",
  },
];

const NOUN = { keeper: ["keeper", "keepers"], player: ["player", "players"] } as const;

/** Recordatorio por email a todos los porteros aprobados o a todos los jugadores, sin llenar el chat. */
export function EmailReminder({ audience, recipientCount }: { audience: Audience; recipientCount: number }) {
  const { toast } = useToast();
  const presets = PRESETS.filter((p) => p.audience === audience);
  const [singular, plural] = NOUN[audience];
  const audienceLabel = audience === "keeper" ? "all approved keepers" : "all players";
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [presetId, setPresetId] = useState(presets[0].id);
  const [subject, setSubject] = useState(presets[0].subject);
  const [body, setBody] = useState(presets[0].body);
  const [pending, startTransition] = useTransition();
  const ready = subject.trim().length >= 3 && body.trim().length >= 10;

  function choose(id: string) {
    const p = presets.find((x) => x.id === id)!;
    setPresetId(id);
    setSubject(p.subject);
    setBody(p.body);
    setConfirming(false);
  }

  function send(test: boolean) {
    startTransition(async () => {
      const res = await emailReminderAction({ subject, body, audience, test });
      if (res.error) {
        toast(res.error, "error");
        setConfirming(false);
        return;
      }
      if (test) {
        toast("Test email sent to you.", "success");
        return;
      }
      setOpen(false);
      setConfirming(false);
      const n = res.queued ?? 0;
      toast(
        `Sending to ${n} ${n === 1 ? singular : plural}.${res.skipped ? ` ${res.skipped} have no email.` : ""} It can take a few minutes.`,
        "success",
      );
    });
  }

  const button =
    "inline-flex min-h-12 items-center justify-center rounded-[var(--r-md)] px-5 text-[15px] font-semibold transition-[transform,opacity] duration-150 active:scale-[0.98] disabled:opacity-50";

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        disabled={recipientCount === 0}
        className={`${button} border !border-accent text-accent-strong hover:bg-surface`}
      >
        Email {audienceLabel}
      </button>

      <Sheet
        open={open}
        title={`Email ${audienceLabel}`}
        onClose={() => {
          if (pending) return;
          setOpen(false);
          setConfirming(false);
        }}
      >
        <p className="pl-prose text-[15px]">
          Goes to their inbox, not the chat. <code>{"{name}"}</code> becomes their first name. Anyone who turned reminders off in
          their profile is left out.
        </p>

        <label htmlFor="reminder-template" className="mt-4 block text-sm font-medium text-fg">
          1. Template
        </label>
        <select id="reminder-template" value={presetId} onChange={(e) => choose(e.target.value)} className="pl-input mt-1.5">
          {presets.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>

        <label htmlFor="reminder-subject" className="mt-4 block text-sm font-medium text-fg">
          2. Subject
        </label>
        <input
          id="reminder-subject"
          value={subject}
          onChange={(e) => {
            setSubject(e.target.value);
            setConfirming(false);
          }}
          maxLength={120}
          className="pl-input mt-1.5"
        />

        <label htmlFor="reminder-body" className="mt-4 block text-sm font-medium text-fg">
          3. Message
        </label>
        <textarea
          id="reminder-body"
          value={body}
          onChange={(e) => {
            setBody(e.target.value);
            setConfirming(false);
          }}
          maxLength={2000}
          rows={7}
          className="pl-input mt-1.5"
        />
        <p className="mt-1.5 text-[13px] text-muted">
          Each line becomes a paragraph. The email ends with a &quot;{audience === "player" ? "Post a match" : "See open matches"}&quot; button and
          a note on how to turn these emails off.
        </p>

        <div className="mt-5 grid gap-2">
          {confirming ? (
            <button type="button" onClick={() => send(false)} disabled={pending} className={`${button} bg-accent text-accent-ink`}>
              {pending ? "Sending…" : `Yes, email ${recipientCount} ${recipientCount === 1 ? singular : plural}`}
            </button>
          ) : (
            <button type="button" onClick={() => setConfirming(true)} disabled={!ready || pending} className={`${button} bg-accent text-accent-ink`}>
              Email {recipientCount} {recipientCount === 1 ? singular : plural}
            </button>
          )}
          {!confirming && (
            <button
              type="button"
              onClick={() => send(true)}
              disabled={!ready || pending}
              className={`${button} border border-line-strong font-medium text-fg-2 hover:text-fg`}
            >
              {pending ? "Sending…" : "Send a test to me"}
            </button>
          )}
          <button
            type="button"
            onClick={() => (confirming ? setConfirming(false) : setOpen(false))}
            disabled={pending}
            className={`${button} font-medium text-fg-2`}
          >
            {confirming ? "Back" : "Cancel"}
          </button>
        </div>
      </Sheet>
    </>
  );
}
