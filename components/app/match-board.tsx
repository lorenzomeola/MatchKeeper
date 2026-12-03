import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowRightIcon } from "@/components/platform/icons";
import { dateTile, daysAway, splitAddress, timeRange } from "@/lib/format";

type Tone = "success" | "accent" | "warning";

const TONES: Record<Tone, { bar: string; text: string }> = {
  success: { bar: "bg-success", text: "text-success" },
  accent: { bar: "bg-accent", text: "text-accent-strong" },
  warning: { bar: "bg-warning", text: "text-warning" },
};

/** Tablero del Home: un carril por estado, lado a lado en escritorio y apilados en móvil. */
export function MatchBoard({ children }: { children: ReactNode }) {
  return <div className="grid items-start gap-4 lg:grid-cols-2">{children}</div>;
}

/** Carril de un estado ("Needs a keeper", "Keeper booked"): cabecera con color y cifra, y filas compactas. */
export function MatchLane({
  id,
  title,
  hint,
  tone,
  count,
  live,
  empty,
  more,
  children,
}: {
  id: string;
  title: string;
  hint: string;
  tone: Tone;
  count: number;
  /** Punto pulsante: el carril espera algo (buscar portero, una respuesta). */
  live?: boolean;
  empty: string;
  more?: { href: string; label: string };
  children?: ReactNode;
}) {
  const t = TONES[tone];
  return (
    <section aria-labelledby={`lane-${id}`} className="pl-surface relative overflow-hidden rounded-[var(--r-lg)]">
      <span aria-hidden className={`absolute inset-x-0 top-0 h-[3px] ${t.bar}`} />
      <header className="flex items-start gap-4 px-4 pb-4 pt-5 sm:px-5">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span aria-hidden className={`h-2 w-2 shrink-0 rounded-full bg-current ${t.text} ${live && count > 0 ? "pl-pulse" : ""}`} />
            <h3 id={`lane-${id}`} className="text-[15px] font-semibold text-fg">
              {title}
            </h3>
          </div>
          <p className="mt-1 text-[13px] leading-snug text-muted">{hint}</p>
        </div>
        <span className={`pl-display pl-tnum text-[2rem] leading-none ${count > 0 ? t.text : "text-muted opacity-60"}`}>
          {count}
          <span className="sr-only"> {count === 1 ? "match" : "matches"}</span>
        </span>
      </header>

      {count === 0 ? (
        <p className="border-t border-line px-4 py-5 text-sm text-muted sm:px-5">{empty}</p>
      ) : (
        <ul className="divide-y divide-line border-t border-line">{children}</ul>
      )}

      {more && (
        <Link
          href={more.href}
          className="group flex min-h-11 items-center justify-between gap-3 border-t border-line px-4 text-sm font-semibold text-accent-strong transition-colors duration-150 hover:bg-surface active:bg-surface sm:px-5"
        >
          {more.label}
          <ArrowRightIcon className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5" />
        </Link>
      )}
    </section>
  );
}

/** Fila de un carril: día, campo, hora con un detalle de estado y un elemento a la derecha (avatar, huecos, tarifa). */
export function LaneRow({
  href,
  startsAt,
  endsAt,
  address,
  detail,
  aside,
}: {
  href: string;
  startsAt: string;
  endsAt: string;
  address: string | null;
  detail?: ReactNode;
  aside?: ReactNode;
}) {
  const d = dateTile(startsAt);
  const soon = daysAway(startsAt);
  const isSoon = soon === "Today" || soon === "Tomorrow";
  return (
    <li>
      <Link
        href={href}
        className="group flex min-h-16 items-center gap-3 px-4 py-3 transition-colors duration-150 hover:bg-surface active:bg-surface sm:px-5"
      >
        <span className="w-11 shrink-0 text-center leading-none">
          <span className="block font-mono text-[10px] uppercase tracking-[0.14em] text-muted">{d.weekday}</span>
          <span className="pl-display pl-tnum mt-1 block text-xl text-fg">{d.day}</span>
          <span className="mt-0.5 block font-mono text-[10px] uppercase tracking-[0.14em] text-muted">{d.month}</span>
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 items-center gap-2">
            <span className="truncate text-[15px] font-medium text-fg">{splitAddress(address).name}</span>
            {isSoon && (
              <span className="shrink-0 rounded-[var(--r-xs)] bg-accent-soft px-1.5 py-0.5 text-[11px] font-semibold text-accent-strong">
                {soon}
              </span>
            )}
          </span>
          <span className="mt-0.5 block truncate text-[13px] text-muted">
            {timeRange(startsAt, endsAt)}
            {detail ? <> · {detail}</> : null}
          </span>
        </span>
        {aside && <span className="flex shrink-0 items-center gap-2">{aside}</span>}
      </Link>
    </li>
  );
}

/** Huecos de portero: uno por portero necesario, rellenos los reservados. Se lee de un vistazo "1 de 2". */
export function SlotPips({ filled, total }: { filled: number; total: number }) {
  const slots = Math.max(1, total);
  return (
    <span className="flex items-center gap-1" role="img" aria-label={`${filled} of ${slots} ${slots === 1 ? "keeper" : "keepers"} booked`}>
      {Array.from({ length: slots }, (_, i) => (
        <span
          key={i}
          className={`h-4 w-3 rounded-[3px] ${i < filled ? "bg-accent" : "border-[1.5px] border-dashed border-muted opacity-70"}`}
        />
      ))}
    </span>
  );
}
