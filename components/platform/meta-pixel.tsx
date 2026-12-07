"use client";

import { useEffect, useId, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CtaAction } from "@/components/platform/cta-button";
import {
  ADS_CONSENT_STORAGE_KEY,
  COOKIE_SETTINGS_EVENT,
  META_PIXEL_ID,
  grantMetaPixel,
  isPixelPage,
  loadMetaPixel,
  parseAdsConsent,
  revokeMetaPixel,
  trackMetaEvent,
  type AdsConsent,
} from "@/lib/meta-pixel";
import {
  GA_ID,
  grantGoogleAnalytics,
  loadGoogleAnalytics,
  parseSignupLink,
  revokeGoogleAnalytics,
  trackGaEvent,
  trackGaPageView,
} from "@/lib/google-analytics";

/* El consentimiento vive en localStorage (como el tema) y React se suscribe a
   él: en el servidor es "unknown" para no pintar el aviso antes de leerlo. */
type ConsentSnapshot = AdsConsent | "unset" | "unknown";

const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  window.addEventListener("storage", onChange);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onChange);
  };
}

function getSnapshot(): ConsentSnapshot {
  try {
    return parseAdsConsent(localStorage.getItem(ADS_CONSENT_STORAGE_KEY)) ?? "unset";
  } catch {
    return "unset";
  }
}

const getServerSnapshot = (): ConsentSnapshot => "unknown";

// Evita un PageView doble para la misma ruta (StrictMode o un layout que se vuelve a montar).
let lastTrackedPath: string | null = null;

function saveConsent(next: AdsConsent) {
  const previous = getSnapshot();
  try {
    localStorage.setItem(ADS_CONSENT_STORAGE_KEY, next);
  } catch {
    /* modo privado: la elección dura lo que dure la página */
  }
  if (next === "denied" && previous === "granted") {
    revokeMetaPixel();
    if (GA_ID) revokeGoogleAnalytics(GA_ID);
    lastTrackedPath = null;
  }
  if (next === "granted" && previous === "denied") {
    grantMetaPixel();
    if (GA_ID) grantGoogleAnalytics(GA_ID);
  }
  emit();
}

/**
 * Píxel de Meta + Google Analytics + aviso de cookies de las páginas públicas.
 * Se monta en sus layouts; sin `NEXT_PUBLIC_META_PIXEL_ID` ni `NEXT_PUBLIC_GA_ID`
 * no pinta ni carga nada.
 */
export function MetaPixel() {
  const consent = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const pathname = usePathname();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const enabled = (META_PIXEL_ID !== null || GA_ID !== null) && isPixelPage(pathname);

  useEffect(() => {
    if (!enabled || consent !== "granted") return;
    if (META_PIXEL_ID) loadMetaPixel(META_PIXEL_ID);
    if (GA_ID) loadGoogleAnalytics(GA_ID);
    if (lastTrackedPath === pathname) return;
    lastTrackedPath = pathname;
    if (META_PIXEL_ID) trackMetaEvent("PageView");
    if (GA_ID) trackGaPageView(pathname);
  }, [enabled, consent, pathname]);

  // Clics en los CTA hacia el registro; no cuenta los enlaces entre pantallas de registro.
  useEffect(() => {
    if (!enabled || !GA_ID || consent !== "granted" || pathname.startsWith("/signup")) return;
    const onClick = (event: MouseEvent) => {
      const anchor = (event.target as Element | null)?.closest?.("a[href]");
      if (!anchor) return;
      const link = parseSignupLink(anchor.getAttribute("href") ?? "", window.location.origin);
      if (!link) return;
      const index = Array.from(document.querySelectorAll('a[href^="/signup"]')).indexOf(anchor) + 1;
      trackGaEvent("cta_click", {
        role: link.role ?? "unknown",
        category: link.category ?? "unset",
        cta_text: (anchor.textContent ?? "").trim().slice(0, 60),
        cta_index: index,
        landing: pathname,
      });
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [enabled, consent, pathname]);
  useEffect(() => {
    const open = () => setSettingsOpen(true);
    window.addEventListener(COOKIE_SETTINGS_EVENT, open);
    return () => window.removeEventListener(COOKIE_SETTINGS_EVENT, open);
  }, []);

  if (!enabled || consent === "unknown") return null;
  if (consent !== "unset" && !settingsOpen) return null;

  return (
    <CookieBanner
      current={consent === "unset" ? null : consent}
      onChoose={(next) => {
        saveConsent(next);
        setSettingsOpen(false);
      }}
    />
  );
}

function CookieBanner({
  current,
  onChoose,
}: {
  current: AdsConsent | null;
  onChoose: (next: AdsConsent) => void;
}) {
  const titleId = useId();

  return (
    <section
      aria-labelledby={titleId}
      className="fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-50 mx-auto max-w-[34rem] rounded-[var(--r-xl)] border border-line bg-surface p-5 text-fg shadow-[var(--shadow-2),var(--ring-inset)] sm:inset-x-6"
    >
      <h2 id={titleId} className="text-base font-semibold text-fg">
        Cookies for analytics and ads
      </h2>
      <p className="mt-2 text-sm leading-relaxed text-fg-2">
        With your OK, we use Google Analytics to see how people use our public pages, and the Meta Pixel to
        see which of our ads bring people to MatchKeeper. They set cookies and tell Google and Meta which
        public pages you visit and, for Meta, when you sign up. Nothing loads unless you accept.{" "}
        <Link href="/privacy#cookies" className="pl-focus font-semibold text-accent-strong underline underline-offset-4">
          Privacy Policy
        </Link>
      </p>
      {current && (
        <p className="mt-2 text-[13px] text-muted">
          Current choice: {current === "granted" ? "accepted" : "rejected"}.
        </p>
      )}
      <div className="mt-4 grid grid-cols-2 gap-3">
        <CtaAction variant="secondary" size="sm" className="w-full" onClick={() => onChoose("denied")}>
          Reject
        </CtaAction>
        <CtaAction variant="secondary" size="sm" className="w-full" onClick={() => onChoose("granted")}>
          Accept
        </CtaAction>
      </div>
    </section>
  );
}

/** Enlace del footer para cambiar la elección. Solo aparece si el píxel está configurado. */
export function CookieSettingsButton({ className = "" }: { className?: string }) {
  if (!META_PIXEL_ID && !GA_ID) return null;
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new Event(COOKIE_SETTINGS_EVENT))}
      className={className}
    >
      Cookie settings
    </button>
  );
}
