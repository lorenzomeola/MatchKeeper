/**
 * Google Analytics 4. Mismo criterio que el Meta Pixel: solo páginas públicas,
 * solo con ID configurado y solo tras aceptar las cookies (PECR).
 */
import { cookieDomainsFor } from "./meta-pixel.ts";

const GA_SCRIPT_SRC = "https://www.googletagmanager.com/gtag/js";

export function normalizeGaId(raw: string | undefined): string | null {
  const id = raw?.trim() ?? "";
  return /^G-[A-Z0-9]{6,12}$/.test(id) ? id : null;
}

export const GA_ID = normalizeGaId(process.env.NEXT_PUBLIC_GA_ID);

type GaWindow = Window & {
  dataLayer?: unknown[];
  gtag?: (...args: unknown[]) => void;
} & Record<string, unknown>;

const gaWindow = () => window as unknown as GaWindow;

/** Cookies propias de GA4: `_ga` y `_ga_<ID sin "G-">`. */
export function gaCookieNames(id: string): string[] {
  return ["_ga", `_ga_${id.replace(/^G-/, "")}`];
}

/** Snippet oficial de gtag.js tipado. Idempotente. */
export function loadGoogleAnalytics(id: string) {
  const w = gaWindow();
  if (w.gtag) {
    w[`ga-disable-${id}`] = false;
    return;
  }

  w.dataLayer = w.dataLayer ?? [];
  // gtag.js exige objetos `arguments`, no arrays: no sustituir por parámetros rest.
  w.gtag = function () {
    // eslint-disable-next-line prefer-rest-params
    w.dataLayer!.push(arguments);
  };

  const script = document.createElement("script");
  script.async = true;
  script.src = `${GA_SCRIPT_SRC}?id=${encodeURIComponent(id)}`;
  document.head.appendChild(script);

  w.gtag("js", new Date());
  // Los page_view los mandamos nosotros por ruta (navegación del cliente).
  w.gtag("config", id, { send_page_view: false });
}

export function trackGaPageView(path: string) {
  gaWindow().gtag?.("event", "page_view", {
    page_path: path,
    page_location: window.location.href,
    page_title: document.title,
  });
}

export function grantGoogleAnalytics(id: string) {
  gaWindow()[`ga-disable-${id}`] = false;
}

/** Al retirar el consentimiento: GA deja de enviar y se borran sus cookies. */
export function revokeGoogleAnalytics(id: string) {
  gaWindow()[`ga-disable-${id}`] = true;
  const domains = cookieDomainsFor(window.location.hostname);
  for (const name of gaCookieNames(id)) {
    document.cookie = `${name}=; Max-Age=0; path=/`;
    for (const domain of domains) document.cookie = `${name}=; Max-Age=0; path=/; domain=.${domain}`;
  }
}
