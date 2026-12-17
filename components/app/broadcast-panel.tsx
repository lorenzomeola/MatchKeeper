"use client";

import { useState, type ReactNode } from "react";
import { ArrowRightIcon, ChatIcon, GloveIcon, MailIcon, UsersIcon } from "@/components/platform/icons";

type Channel = "chat" | "email";

const CHANNELS = {
  chat: { label: "Chat", icon: ChatIcon, hint: "Lands in each person's chat with MatchKeeper. Best when you want a reply." },
  email: { label: "Email", icon: MailIcon, hint: "Goes straight to their inbox and keeps the chat clean. Best for the odd reminder." },
} as const;

/** Envíos a todos: un selector Chat / Email y debajo las audiencias del canal elegido. */
export function BroadcastPanel({ chat, email }: { chat: ReactNode; email: ReactNode }) {
  const [channel, setChannel] = useState<Channel>("chat");

  return (
    <section aria-label="Reach everyone" className="pl-surface mb-6 rounded-[var(--r-lg)] p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-muted">Reach everyone</h2>
        <div role="group" aria-label="Channel" className="relative grid w-full grid-cols-2 rounded-full border !border-line-strong bg-[var(--bg-2)] p-1 sm:w-auto">
          <span
            aria-hidden
            className={`absolute inset-y-1 left-1 w-[calc(50%-0.25rem)] rounded-full bg-accent shadow-[var(--shadow-glow)] transition-transform duration-300 ease-[cubic-bezier(0.2,0.8,0.2,1)] motion-reduce:transition-none ${
              channel === "email" ? "translate-x-full" : ""
            }`}
          />
          {(["chat", "email"] as const).map((c) => {
            const Icon = CHANNELS[c].icon;
            const on = channel === c;
            return (
              <button
                key={c}
                type="button"
                aria-pressed={on}
                onClick={() => setChannel(c)}
                className={`relative z-10 inline-flex min-h-10 select-none items-center justify-center gap-2 rounded-full px-5 text-sm font-semibold transition-colors duration-200 [-webkit-tap-highlight-color:transparent] ${
                  on ? "text-accent-ink" : "text-fg-2 hover:text-fg"
                }`}
              >
                <Icon className="h-4 w-4" />
                {CHANNELS[c].label}
              </button>
            );
          })}
        </div>
      </div>
      <p className="mt-3 text-sm text-muted">{CHANNELS[channel].hint}</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">{channel === "chat" ? chat : email}</div>
    </section>
  );
}

/** Botón de una audiencia: a quién va, cuántos son y una flecha que abre el panel de envío. */
export function AudienceTile({
  channel,
  audience,
  count,
  onClick,
}: {
  channel: Channel;
  audience: "keeper" | "player";
  count: number;
  onClick: () => void;
}) {
  const Icon = audience === "keeper" ? GloveIcon : UsersIcon;
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={count === 0}
      className="group flex min-h-[5.25rem] w-full select-none items-center gap-4 rounded-[var(--r-md)] border !border-line-strong bg-[var(--bg-2)] p-4 text-left transition-[border-color,box-shadow,transform] duration-200 [-webkit-tap-highlight-color:transparent] hover:!border-accent hover:shadow-[var(--shadow-glow)] active:scale-[0.99] disabled:pointer-events-none disabled:opacity-50"
    >
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-accent-soft text-accent-strong">
        <Icon className="h-5 w-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-xs font-semibold uppercase tracking-[0.12em] text-muted">{channel === "chat" ? "Message" : "Email"}</span>
        <span className="mt-0.5 block truncate text-[15px] font-semibold text-fg">{audience === "keeper" ? "Approved keepers" : "All players"}</span>
      </span>
      <span className="pl-display pl-tnum text-fg [font-size:var(--t-2xl)]">{count}</span>
      <ArrowRightIcon className="h-5 w-5 shrink-0 text-accent-strong transition-transform duration-200 group-hover:translate-x-1 motion-reduce:transition-none" />
    </button>
  );
}
