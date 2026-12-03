"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  BellIcon,
  BoltIcon,
  ChatIcon,
  CheckIcon,
  InfoIcon,
  MailIcon,
  PinIcon,
  ShieldCheckIcon,
} from "@/components/platform/icons";
import { TIPS_COOKIE, type Tip, type TipIcon } from "@/lib/tips";

const ICONS: Record<TipIcon, (p: { className?: string }) => React.ReactNode> = {
  pin: PinIcon,
  info: InfoIcon,
  shield: ShieldCheckIcon,
  bolt: BoltIcon,
  mail: MailIcon,
  bell: BellIcon,
  chat: ChatIcon,
  check: CheckIcon,
};

const pad = (n: number) => String(n).padStart(2, "0");

const control =
  "grid h-11 w-11 touch-manipulation select-none place-items-center rounded-[var(--r-sm)] border border-line-strong text-fg transition-[transform,border-color,color,opacity] duration-150 hover:border-accent hover:text-accent-strong active:scale-[0.94] disabled:pointer-events-none disabled:opacity-35";

/** Consejos del Home en carrusel: scroll nativo con snap (el dedo manda en móvil), flechas en escritorio y plegable. */
export function HomeTips({ tips, initialHidden }: { tips: Tip[]; initialHidden: boolean }) {
  const [hidden, setHidden] = useState(initialHidden);
  const [active, setActive] = useState(0);
  const [edges, setEdges] = useState({ start: true, end: tips.length <= 1 });
  const trackRef = useRef<HTMLUListElement>(null);

  const persist = (value: boolean) => {
    document.cookie = value
      ? `${TIPS_COOKIE}=hidden; path=/; max-age=31536000; samesite=lax`
      : `${TIPS_COOKIE}=; path=/; max-age=0; samesite=lax`;
    setHidden(value);
  };

  // Posición real del carril en "pasos" de tarjeta; con dos o tres visibles el último punto se marca al llegar al final.
  const position = useCallback(() => {
    const el = trackRef.current;
    if (!el || el.children.length === 0) return { index: 0, atStart: true, atEnd: true };
    const slides = el.children as HTMLCollectionOf<HTMLElement>;
    const step = slides.length > 1 ? slides[1].offsetLeft - slides[0].offsetLeft : el.clientWidth;
    const atEnd = el.scrollLeft >= el.scrollWidth - el.clientWidth - 2;
    return { index: Math.round(el.scrollLeft / step), atStart: el.scrollLeft <= 2, atEnd };
  }, []);

  useEffect(() => {
    const el = trackRef.current;
    if (hidden || !el) return;
    let raf = 0;
    const sync = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const p = position();
        setActive(p.atEnd ? tips.length - 1 : p.index);
        setEdges({ start: p.atStart, end: p.atEnd });
      });
    };
    sync();
    el.addEventListener("scroll", sync, { passive: true });
    window.addEventListener("resize", sync);
    return () => {
      cancelAnimationFrame(raf);
      el.removeEventListener("scroll", sync);
      window.removeEventListener("resize", sync);
    };
  }, [hidden, position, tips.length]);

  const go = (i: number) => {
    const el = trackRef.current;
    if (!el) return;
    const slides = el.children as HTMLCollectionOf<HTMLElement>;
    const target = slides[Math.max(0, Math.min(i, slides.length - 1))];
    if (!target) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollTo({ left: target.offsetLeft - slides[0].offsetLeft, behavior: reduce ? "auto" : "smooth" });
  };

  if (tips.length === 0) return null;

  if (hidden) {
    return (
      <button
        type="button"
        onClick={() => persist(false)}
        className="pl-lift group mt-10 flex min-h-14 w-full touch-manipulation select-none items-center gap-3.5 rounded-[var(--r-lg)] border border-line bg-surface p-4 text-left"
      >
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[var(--r-md)] bg-accent-soft text-accent-strong">
          <InfoIcon className="h-5 w-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-semibold text-fg">Tips for you</span>
          <span className="block text-[13px] text-muted">{tips.length} quick ways to get more from MatchKeeper</span>
        </span>
        <span className="text-sm font-semibold text-accent-strong">Show</span>
      </button>
    );
  }

  return (
    <section aria-roledescription="carousel" aria-labelledby="tips-title" className="mt-10">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-baseline gap-3">
          <h2 id="tips-title" className="pl-display text-fg [font-size:var(--t-xl)]">
            Tips for you
          </h2>
          <span aria-live="polite" aria-atomic="true" className="pl-tnum font-mono text-xs text-muted">
            <span className="sr-only">Tip </span>
            {pad(active + 1)}
            <span aria-hidden> / </span>
            <span className="sr-only"> of </span>
            {pad(tips.length)}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <button type="button" onClick={() => go(position().index - 1)} disabled={edges.start} aria-label="Previous tip" className={`${control} hidden sm:grid`}>
            <ArrowLeftIcon className="h-4 w-4" />
          </button>
          <button type="button" onClick={() => go(position().index + 1)} disabled={edges.end} aria-label="Next tip" className={`${control} hidden sm:grid`}>
            <ArrowRightIcon className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => persist(true)}
            className="inline-flex min-h-11 touch-manipulation select-none items-center rounded-[var(--r-sm)] px-3 text-sm font-medium text-muted transition-colors duration-150 hover:text-fg"
          >
            Hide
          </button>
        </div>
      </div>

      {/* En móvil el carril sangra hasta el borde y deja asomar la siguiente tarjeta: así se entiende que se desliza. */}
      <ul
        ref={trackRef}
        tabIndex={0}
        aria-label="Tips"
        className="pl-snap-track relative -mx-5 -my-2 flex snap-x snap-mandatory scroll-px-5 gap-3 overflow-x-auto overscroll-x-contain px-5 py-2 outline-none focus-visible:outline-2 focus-visible:outline-accent sm:mx-0 sm:scroll-px-0 sm:px-0"
      >
        {tips.map((tip, i) => (
          <li
            key={tip.id}
            role="group"
            aria-roledescription="slide"
            aria-label={`${i + 1} of ${tips.length}`}
            className="flex shrink-0 basis-[86%] snap-start sm:basis-[calc((100%-0.75rem)/2)] xl:basis-[calc((100%-1.5rem)/3)]"
          >
            <TipCard tip={tip} n={i + 1} />
          </li>
        ))}
      </ul>

      <div className="mt-2 flex justify-center">
        {tips.map((tip, i) => (
          <button
            key={tip.id}
            type="button"
            onClick={() => go(i)}
            aria-label={`Show tip ${i + 1}`}
            aria-current={i === active ? "true" : undefined}
            className="grid h-11 w-6 touch-manipulation select-none place-items-center"
          >
            <span
              aria-hidden
              className={`h-1.5 rounded-full transition-colors duration-200 ${i === active ? "w-5 bg-accent" : "w-1.5 bg-line-strong"}`}
            />
          </button>
        ))}
      </div>
    </section>
  );
}

function TipCard({ tip, n }: { tip: Tip; n: number }) {
  const Icon = ICONS[tip.icon];
  return (
    <article className="pl-surface relative flex w-full flex-col overflow-hidden rounded-[var(--r-lg)] p-5">
      <span aria-hidden className="pl-display pl-tnum pointer-events-none absolute -right-1 -top-3 select-none text-[5.5rem] leading-none text-fg opacity-[0.05]">
        {pad(n)}
      </span>
      <span className="grid h-10 w-10 place-items-center rounded-[var(--r-md)] bg-accent-soft text-accent-strong">
        <Icon className="h-5 w-5" />
      </span>
      <p className="pl-eyebrow mt-4">{tip.topic}</p>
      <h3 className="mt-1.5 text-[17px] font-semibold leading-snug text-fg [text-wrap:balance]">{tip.title}</h3>
      <p className="mt-2 text-sm leading-relaxed text-muted [text-wrap:pretty]">{tip.body}</p>
      {tip.copy && <CopyChip value={tip.copy} />}
      {tip.action && (
        <Link
          href={tip.action.href}
          className="group mt-auto inline-flex min-h-11 items-center gap-1.5 self-start pt-3 text-sm font-semibold text-accent-strong"
        >
          {tip.action.label}
          <ArrowRightIcon className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5" />
        </Link>
      )}
    </article>
  );
}

/** Dirección del remitente con botón de copiar: es lo que el usuario necesita para añadirnos a contactos. */
function CopyChip({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 1800);
    return () => clearTimeout(t);
  }, [copied]);

  return (
    <div className="mt-3 flex min-w-0 items-center gap-2 rounded-[var(--r-sm)] border border-line bg-surface-2 py-1 pl-3 pr-1">
      <code className="min-w-0 flex-1 truncate font-mono text-[12.5px] text-fg-2">{value}</code>
      <button
        type="button"
        onClick={() => navigator.clipboard?.writeText(value).then(() => setCopied(true), () => {})}
        className="inline-flex min-h-11 shrink-0 touch-manipulation select-none items-center gap-1 rounded-[var(--r-xs)] px-2.5 text-[13px] font-semibold text-accent-strong transition-transform duration-150 active:scale-[0.96]"
      >
        {copied ? (
          <>
            <CheckIcon className="h-3.5 w-3.5" />
            Copied
          </>
        ) : (
          "Copy"
        )}
      </button>
      <span aria-live="polite" className="sr-only">
        {copied ? "Address copied" : ""}
      </span>
    </div>
  );
}
