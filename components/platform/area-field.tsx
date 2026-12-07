"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { RequirementTag } from "@/components/platform/form-fields";
import { PinIcon } from "@/components/platform/icons";
import { AREA_RADII, DEFAULT_AREA_RADIUS, type Area } from "@/lib/coverage";
import { LONDON_CENTER } from "@/lib/map";

const AreaPicker = dynamic(() => import("@/components/area-picker"), {
  ssr: false,
  loading: () => <div className="pl-skeleton h-64 w-full sm:h-80" />,
});

/** Zona preferida del portero (opcional). Sin zona no se envían campos y el servidor la borra. */
export function AreaField({ initial, error }: { initial: Area | null; error?: string }) {
  const [area, setArea] = useState<Area | null>(initial);
  const [locating, setLocating] = useState(false);
  const [locNote, setLocNote] = useState<string | null>(null);

  function locate() {
    if (!("geolocation" in navigator)) {
      setLocNote("Your browser can't share its location. Tap the map instead.");
      return;
    }
    setLocating(true);
    setLocNote(null);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setArea((a) => ({ radiusKm: a?.radiusKm ?? DEFAULT_AREA_RADIUS, lat: p.coords.latitude, lng: p.coords.longitude }));
        setLocating(false);
      },
      () => {
        setLocating(false);
        setLocNote("We couldn't get your location. Tap the map instead.");
      },
      { timeout: 8000, maximumAge: 60_000 },
    );
  }

  return (
    <fieldset className="grid gap-3">
      <legend className="mb-1 flex w-full items-baseline justify-between text-sm font-medium text-fg-2">
        Where do you prefer to play?
        <RequirementTag tag="optional" />
      </legend>
      <p className="text-[13px] leading-relaxed text-muted">
        Put the pin roughly where you like to play and choose how far you&apos;re happy to travel. Only the MatchKeeper team sees it, and
        we save the pin to within about 500 m, never your exact address.
      </p>

      {area ? (
        <>
          <input type="hidden" name="areaLat" value={area.lat} />
          <input type="hidden" name="areaLng" value={area.lng} />
          <AreaPicker lat={area.lat} lng={area.lng} radiusKm={area.radiusKm} onChange={(lat, lng) => setArea({ ...area, lat, lng })} />

          <div role="radiogroup" aria-label="How far you'll travel" className="flex flex-wrap gap-2">
            {AREA_RADII.map((km) => (
              <span key={km}>
                <input
                  type="radio"
                  name="areaRadius"
                  value={km}
                  id={`area-radius-${km}`}
                  className="sr-only"
                  checked={area.radiusKm === km}
                  onChange={() => setArea({ ...area, radiusKm: km })}
                />
                <label htmlFor={`area-radius-${km}`} className="pl-chip">
                  {km} km
                </label>
              </span>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-x-5">
            <button
              type="button"
              onClick={locate}
              disabled={locating}
              className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-accent-strong disabled:opacity-60"
            >
              <PinIcon className="h-4 w-4" />
              {locating ? "Finding you…" : "Use my location"}
            </button>
            <button
              type="button"
              onClick={() => setArea(null)}
              className="inline-flex min-h-11 items-center text-sm font-medium text-muted underline underline-offset-4 hover:text-fg"
            >
              Remove my area
            </button>
          </div>
        </>
      ) : (
        <button
          type="button"
          onClick={() => setArea({ ...LONDON_CENTER, radiusKm: DEFAULT_AREA_RADIUS })}
          className="inline-flex min-h-11 w-fit items-center gap-2 rounded-full border border-line-strong bg-surface px-4 text-sm font-semibold text-fg transition-colors duration-200 hover:border-accent/60"
        >
          <PinIcon className="h-4 w-4 text-accent-strong" />
          Add your area
        </button>
      )}

      {locNote && <p className="text-[13px] text-danger">{locNote}</p>}
      {error && <p className="text-[13px] text-danger">{error}</p>}
    </fieldset>
  );
}
