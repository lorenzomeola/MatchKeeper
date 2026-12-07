"use client";

import { useActionState, useId, useState, useTransition } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { DateTile, MatchChips } from "@/components/app/match-card";
import { LevelPicker } from "@/components/app/level-picker";
import { MinPayInfo } from "@/components/app/min-pay-info";
import { CtaAction } from "@/components/platform/cta-button";
import { Field, FormError, RequirementTag, SelectField, SubmitButton, TextField } from "@/components/platform/form-fields";
import { createMatchAction, updateMatchAction, type MatchActionState } from "@/lib/actions/matches";
import { londonLocalToIso, longDate, timeRange, todayLondon } from "@/lib/format";
import { searchPlaces, type Place } from "@/lib/geocode";
import { FORMAT_OPTIONS, NOTES_MAX, SURFACE_OPTIONS } from "@/lib/match-options";
import { DURATION_OPTIONS, MIN_PAY, durationText, rangeText, recommendedRange, suggestedBudget } from "@/lib/pricing";
import { AGE_FROM_OPTIONS, AGE_TO_OPTIONS } from "@/lib/profile";
import { REPEAT_OPTIONS, repeatSentence } from "@/lib/recurrence";
import { KEEPER_OPTIONS } from "@/lib/slots";
import { ArrowRightIcon, CalendarIcon, RepeatIcon } from "@/components/platform/icons";

const MapPicker = dynamic(() => import("@/components/map-picker"), {
  ssr: false,
  loading: () => <div className="pl-skeleton h-60 w-full sm:h-72" />,
});

const initialState: MatchActionState = { error: null };

// Centro de Londres: punto de partida del mapa.
const LONDON = { lat: 51.5074, lng: -0.1278 };

type Values = {
  date: string;
  startTime: string;
  duration: string;
  address: string;
  format: string;
  surface: string;
  level: string;
  keepers: string;
  budget: string;
  prefAgeMin: string;
  prefAgeMax: string;
  notes: string;
};

type Errors = Partial<Record<keyof Values, string>>;

const NOT_LOCATED = "Search for the pitch and choose it from the list, or place the pin on the map.";

const STEP_ONE: (keyof Values)[] = ["date", "startTime", "duration", "address"];

function validateStepOne(v: Values, today: string): Errors {
  const e: Errors = {};
  if (!v.date) e.date = "Pick a date.";
  else if (v.date < today) e.date = "That date has already passed.";
  if (!v.startTime) e.startTime = "Pick a start time.";
  if (!v.duration) e.duration = "Choose how long the match lasts.";
  if (!v.address.trim()) e.address = "Add the pitch name or address.";
  return e;
}

export type MatchFormInitial = Values & { lat: number; lng: number };

export function NewMatchForm({
  initialDate = "",
  category = "men",
  edit,
}: {
  initialDate?: string;
  category?: string;
  /** Editar un partido ya publicado; con `notesOnly` (portero reservado) solo se cambian las notas. */
  edit?: { matchId: string; initial: MatchFormInitial; notesOnly: boolean; inSeries?: boolean };
}) {
  const notesOnly = edit?.notesOnly ?? false;
  const [state, formAction, pending] = useActionState(edit ? updateMatchAction : createMatchAction, initialState);
  const [, startTransition] = useTransition();
  const [today] = useState(todayLondon);
  const [placeholderIso] = useState(() => new Date().toISOString());
  const [step, setStep] = useState<1 | 2>(edit ? 2 : 1);
  const [v, setV] = useState<Values>(
    edit
      ? edit.initial
      : {
          date: initialDate,
          startTime: "19:00",
          duration: "60",
          address: "",
          format: "",
          surface: "",
          level: "",
          keepers: "1",
          budget: "",
          prefAgeMin: "",
          prefAgeMax: "",
          notes: "",
        },
  );
  const [pos, setPos] = useState(edit ? { lat: edit.initial.lat, lng: edit.initial.lng } : LONDON);
  // Lo primero que elige quien publica: un partido suelto o uno que se repite. Al editar no se pregunta.
  const [kind, setKind] = useState<"single" | "repeat" | null>(edit ? "single" : null);
  const repeating = kind === "repeat";
  const [repeat, setRepeat] = useState("1");
  const [until, setUntil] = useState("");
  const [untilError, setUntilError] = useState<string | null>(null);
  // El presupuesto sigue a formato y duración hasta que el jugador lo edita; al editar parte del que ya tiene.
  const [budgetTouched, setBudgetTouched] = useState(Boolean(edit));
  // La ubicación solo cuenta como puesta si salió de un resultado de búsqueda o el usuario movió el pin.
  const [placed, setPlaced] = useState<{ by: "search" | "map"; label: string } | null>(
    edit ? { by: "search", label: edit.initial.address } : null,
  );
  const addressId = useId();
  const [errors, setErrors] = useState<Errors>({});
  const [finding, setFinding] = useState(false);
  const [findNote, setFindNote] = useState<string | null>(null);
  const [places, setPlaces] = useState<Place[]>([]);
  const [searched, setSearched] = useState(false);

  const set = <K extends keyof Values>(key: K, value: Values[K]) => {
    setV((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => (prev[key] ? { ...prev, [key]: undefined } : prev));
  };

  const server = state.fieldErrors ?? {};
  const err = (k: keyof Values) => errors[k] ?? server[k as keyof typeof server];
  const serverStepOne = STEP_ONE.some((k) => server[k as keyof typeof server]) || Boolean(server.repeat || server.until);

  function goNext() {
    const e = validateStepOne(v, today);
    if (!e.address && !placed) e.address = NOT_LOCATED;
    setErrors(e);
    const badUntil = Boolean(repeating && until && v.date && until < v.date);
    setUntilError(badUntil ? "The last match can't be before the first one." : null);
    if (Object.keys(e).length === 0 && !badUntil) setStep(2);
    else if (e.address === NOT_LOCATED && !finding && !searched) void findOnMap();
  }

  function onAddressChange(value: string) {
    set("address", value);
    // Si el texto cambia tras elegir un resultado, la ubicación ya no corresponde: hay que buscar de nuevo.
    if (placed?.by === "search" && value.trim() !== placed.label) setPlaced(null);
  }

  function onPinMoved(lat: number, lng: number) {
    setPos({ lat, lng });
    setPlaced((prev) => ({ by: "map", label: prev?.label ?? "" }));
    setErrors((prev) => (prev.address === NOT_LOCATED ? { ...prev, address: undefined } : prev));
  }

  async function findOnMap() {
    const q = v.address.trim();
    if (!q) {
      setErrors((p) => ({ ...p, address: "Type the pitch name or address first." }));
      return;
    }
    setFinding(true);
    setFindNote(null);
    setPlaces([]);
    setSearched(false);
    try {
      const found = await searchPlaces(q);
      setPlaces(found);
      setSearched(true);
    } catch {
      setFindNote("The search failed. Tap the map to drop the pin yourself.");
    } finally {
      setFinding(false);
    }
  }

  function pickPlace(p: Place) {
    setPos({ lat: p.lat, lng: p.lng });
    set("address", p.label);
    setPlaced({ by: "search", label: p.label });
    setPlaces([]);
    setSearched(false);
    setFindNote("Pin placed. Drag it if it is not on the exact pitch.");
  }

  const minutes = Number(v.duration);
  const formatNum = v.format ? Number(v.format) : null;
  const range = recommendedRange(formatNum, minutes);
  const autoBudget = suggestedBudget(formatNum, minutes);
  const budget = budgetTouched ? v.budget : autoBudget != null ? String(autoBudget) : "";

  const startIso = v.date && v.startTime ? londonLocalToIso(`${v.date}T${v.startTime}`) : null;
  const endIso = startIso && minutes > 0 ? new Date(Date.parse(startIso) + minutes * 60_000).toISOString() : null;
  const timeText = startIso && endIso ? timeRange(startIso, endIso) : "Date and time to be set";
  const repeatWeeks = repeating ? Number(repeat) : null;
  const repeatText =
    repeatWeeks && startIso ? repeatSentence(repeatWeeks, longDate(startIso).split(" ")[0], v.startTime) : null;
  const preview = {
    id: "preview",
    starts_at: startIso ?? placeholderIso,
    ends_at: endIso ?? placeholderIso,
    address: v.address.trim() || null,
    level: v.level || null,
    format: v.format ? Number(v.format) : null,
    surface: v.surface || null,
    category,
    budget_suggested: budget || null,
    keepers_needed: Number(v.keepers),
    pref_age_min: v.prefAgeMin || null,
    pref_age_max: v.prefAgeMax || null,
    repeat_weeks: repeatWeeks,
  };

  const editHref = state.duplicateMatchId
    ? `/matches/${state.duplicateMatchId}/edit?${new URLSearchParams({
        format: v.format,
        surface: v.surface,
        level: v.level,
        keepers: v.keepers,
        budget,
        prefAgeMin: v.prefAgeMin,
        prefAgeMax: v.prefAgeMax,
        notes: v.notes,
      }).toString()}`
    : null;

  if (kind === null) return <KindChooser onPick={setKind} />;

  return (
    <div className="grid grid-cols-1 gap-10 xl:grid-cols-[minmax(0,34rem)_minmax(0,1fr)] xl:gap-14">
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (step === 1) {
            goNext();
            return;
          }
          const e1 = validateStepOne(v, today);
          if (!e1.address && !placed) e1.address = NOT_LOCATED;
          const e2: Errors = {};
          if (!v.format) e2.format = "Choose the format.";
          if (!v.surface) e2.surface = "Choose the surface.";
          const budgetNum = Number(budget);
          if (!budget) e2.budget = `Set a budget of at least £${MIN_PAY}.`;
          else if (Number.isNaN(budgetNum) || budgetNum < MIN_PAY) e2.budget = `The minimum budget is £${MIN_PAY}. Keepers are paid for their time.`;
          const all: Errors = notesOnly ? {} : { ...e1, ...e2 };
          if (Object.keys(all).length > 0) {
            setErrors(all);
            if (Object.keys(e1).length > 0) setStep(1);
            return;
          }
          // Sin action={}: React reiniciaría el formulario tras un error del servidor y vaciaría los selects.
          const data = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
          startTransition(() => formAction(data));
        }}
        className="grid min-w-0 grid-cols-1 gap-7"
      >
        <div>
          {!edit && (
            <div className="mb-4 flex items-center justify-between gap-3 rounded-[var(--r-md)] border border-line bg-surface py-1 pl-3 pr-1">
              <span className="inline-flex min-w-0 items-center gap-2 text-sm font-semibold text-fg">
                {repeating ? (
                  <RepeatIcon className="h-4 w-4 shrink-0 text-accent" />
                ) : (
                  <CalendarIcon className="h-4 w-4 shrink-0 text-accent" />
                )}
                <span className="truncate">{repeating ? "Repeating match" : "One match"}</span>
              </span>
              <button
                type="button"
                onClick={() => {
                  setKind(null);
                  setStep(1);
                }}
                className="inline-flex min-h-11 shrink-0 items-center px-3 text-sm font-semibold text-accent-strong"
              >
                Change
              </button>
            </div>
          )}
          <div className="flex items-baseline justify-between gap-3">
            <p className="pl-eyebrow">Step {step} of 2</p>
            <p className="text-sm font-medium text-fg-2">{step === 1 ? "When and where" : "The match"}</p>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2" aria-hidden>
            <div className="h-1 rounded-full bg-accent" />
            <div className={`h-1 rounded-full transition-colors duration-300 ${step === 2 ? "bg-accent" : "bg-surface-2"}`} />
          </div>
        </div>

        {state.error && step === 2 && (
          <FormError>
            {state.error}
            {state.duplicateMatchId && edit && (
              <>
                {" "}
                <Link href={`/matches/${state.duplicateMatchId}`} className="font-semibold underline underline-offset-4">
                  View that match
                </Link>
              </>
            )}
            {state.duplicateMatchId && !edit && editHref && (
              <span className="mt-3 grid gap-2">
                <span>
                  Want to change something, like the budget? Edit your existing match instead. Keepers who applied, and nearby
                  keepers, get an email about the change.
                </span>
                <Link
                  href={editHref}
                  className="inline-flex min-h-11 items-center justify-center rounded-[var(--r-md)] bg-accent px-4 text-sm font-semibold text-accent-ink transition-colors duration-200 hover:bg-accent-strong"
                >
                  Edit my existing match with these details
                </Link>
                <span className="mt-2 text-[13px]">
                  Or start over: this cancels the earlier match, its applications are lost, and this one is posted as new.
                </span>
                <button
                  type="submit"
                  name="replaceMatchId"
                  value={state.duplicateMatchId}
                  disabled={pending}
                  className="inline-flex min-h-11 items-center justify-center rounded-[var(--r-md)] border border-line-strong px-4 text-sm font-semibold text-fg transition-colors duration-200 hover:border-accent disabled:opacity-60"
                >
                  Cancel the earlier match and post this one
                </button>
                <Link href={`/matches/${state.duplicateMatchId}`} className="text-[13px] font-semibold underline underline-offset-4">
                  View the existing match
                </Link>
              </span>
            )}
            {serverStepOne && (
              <>
                {" "}
                <button type="button" onClick={() => setStep(1)} className="font-semibold underline underline-offset-4">
                  Go back to step 1
                </button>
              </>
            )}
          </FormError>
        )}

        <input type="hidden" name="lat" value={pos.lat} />
        <input type="hidden" name="lng" value={pos.lng} />
        {edit && <input type="hidden" name="matchId" value={edit.matchId} />}

        {/* Los dos pasos permanecen montados para que ambos viajen en el formulario. */}
        <div className={step === 1 ? "grid grid-cols-1 gap-6" : "hidden"}>
          {repeating && (
            <fieldset className="grid min-w-0 gap-2.5">
              <legend className="mb-1 text-sm font-medium text-fg-2">How often</legend>
              <div className="grid grid-cols-3 gap-1 rounded-[var(--r-md)] border border-line bg-surface p-1">
                {REPEAT_OPTIONS.map((o) => {
                  const id = `repeat-${o.value}`;
                  return (
                    <span key={id} className="min-w-0">
                      <input
                        type="radio"
                        name="repeat"
                        value={o.value}
                        id={id}
                        className="peer sr-only"
                        checked={repeat === o.value}
                        onChange={() => setRepeat(o.value)}
                      />
                      <label
                        htmlFor={id}
                        className="flex min-h-11 cursor-pointer select-none items-center justify-center rounded-[calc(var(--r-md)-4px)] px-1.5 text-center text-sm font-medium leading-tight text-fg-2 transition-[background-color,color] duration-200 peer-checked:bg-accent peer-checked:font-semibold peer-checked:text-accent-ink peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent"
                      >
                        {o.label}
                      </label>
                    </span>
                  );
                })}
              </div>
              {server.repeat && <p className="text-[13px] font-medium text-danger">{server.repeat}</p>}
            </fieldset>
          )}
          <TextField
            label={repeating ? "First match" : "Date"}
            name="date"
            type="date"
            min={today}
            value={v.date}
            onChange={(e) => set("date", e.target.value)}
            error={err("date")}
          />
          <div className="grid grid-cols-2 gap-4">
            <TextField
              label="Starts"
              name="startTime"
              type="time"
              step={300}
              value={v.startTime}
              onChange={(e) => set("startTime", e.target.value)}
              error={err("startTime")}
            />
            <SelectField
              label="Duration"
              name="duration"
              placeholder="Choose"
              options={DURATION_OPTIONS}
              value={v.duration}
              onChange={(e) => set("duration", e.target.value)}
              error={err("duration")}
            />
          </div>
          {repeating && (
            <div className="grid min-w-0 gap-4 rounded-[var(--r-lg)] border border-line bg-surface p-4">
              <p className="flex items-start gap-2.5 text-[15px] font-semibold leading-snug text-fg" aria-live="polite">
                <RepeatIcon className="mt-0.5 h-[18px] w-[18px] shrink-0 text-accent" />
                {repeatText ?? "Pick the first match date to see the schedule."}
              </p>
              <TextField
                label="Last match"
                name="until"
                type="date"
                tag="optional"
                min={v.date || today}
                value={until}
                onChange={(e) => {
                  setUntil(e.target.value);
                  setUntilError(null);
                }}
                hint="Leave it empty to keep going until you stop it."
                error={untilError ?? server.until}
              />
              <p className="text-[13px] leading-relaxed text-muted">
                We post the next 4 weeks and add each new date automatically. Once a keeper plays one, you can invite them
                back for the rest.
              </p>
            </div>
          )}
          <div className="grid gap-3">
            <Field
              label="Pitch name or address"
              htmlFor={addressId}
              error={err("address")}
              hint="Search it, then pick the right place from the list."
            >
              <div className="flex gap-2">
                <input
                  id={addressId}
                  name="address"
                  type="text"
                  autoComplete="off"
                  placeholder="Hackney Marshes, London"
                  className="pl-input min-w-0 flex-1"
                  value={v.address}
                  onChange={(e) => onAddressChange(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      void findOnMap();
                    }
                  }}
                  aria-invalid={err("address") ? true : undefined}
                  aria-describedby={err("address") ? `${addressId}-error` : `${addressId}-hint`}
                />
                <button
                  type="button"
                  onClick={findOnMap}
                  disabled={finding}
                  className="pl-focus inline-flex min-h-12 shrink-0 items-center rounded-[var(--r-md)] bg-accent px-5 text-sm font-semibold text-accent-ink transition-opacity duration-200 hover:opacity-90 disabled:opacity-60"
                >
                  {finding ? "Searching…" : "Search"}
                </button>
              </div>
            </Field>
            {places.length > 0 && (
              <ul className="pl-surface divide-y divide-line overflow-hidden rounded-[var(--r-md)]" aria-label="Matching places">
                {places.map((p) => (
                  <li key={p.id}>
                    <button
                      type="button"
                      onClick={() => pickPlace(p)}
                      className="flex min-h-14 w-full flex-col justify-center px-4 py-2 text-left transition-colors duration-200 hover:bg-surface-2"
                    >
                      <span className="truncate text-[15px] font-medium text-fg">{p.name}</span>
                      <span className="truncate text-[13px] text-muted">{p.detail}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {searched && (
              <div className="rounded-[var(--r-md)] border border-line bg-surface px-4 py-3 text-[13px] leading-relaxed text-muted">
                <p className="font-semibold text-fg">
                  {places.length === 0 ? "We couldn't find that pitch." : "Not the pitch you meant?"}
                </p>
                <ol className="mt-1.5 list-decimal space-y-1 pl-5">
                  <li>Search the street or the postcode instead of the pitch name.</li>
                  <li>Or tap the map where the pitch is, or drag the pin onto it.</li>
                  <li>Keep the pitch name in the field above, so keepers know which pitch it is.</li>
                </ol>
              </div>
            )}
            {findNote && <p className="text-[13px] text-muted">{findNote}</p>}
          </div>
          <div>
            <MapPicker lat={pos.lat} lng={pos.lng} onChange={onPinMoved} />
            <p className="mt-2 text-[13px] text-muted">
              Tap the map or drag the pin to the exact pitch. Keepers see this location.
            </p>
          </div>
          <CtaAction type="button" onClick={goNext} className="-mx-[7px] w-[calc(100%+14px)]">
            Continue
          </CtaAction>
        </div>

        <div className={step === 2 ? "grid min-w-0 grid-cols-1 gap-6" : "hidden"}>
          {notesOnly && (
            <p className="rounded-[var(--r-md)] bg-accent-soft px-4 py-3 text-[13px] leading-relaxed text-fg-2">
              A keeper is already booked for this match, so you can only edit the notes. To change anything else, cancel the
              booking first.
            </p>
          )}
          <fieldset disabled={notesOnly} className="contents">
          <div className="flex items-center gap-4 rounded-[var(--r-lg)] border border-line bg-surface p-4 xl:hidden">
            <DateTile iso={preview.starts_at} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[15px] font-semibold text-fg">{preview.address ?? "Pitch to be confirmed"}</p>
              <p className="text-sm text-muted">{timeText}</p>
              {repeatText && (
                <p className="mt-1 flex items-center gap-1.5 text-[13px] font-semibold text-accent-strong">
                  <RepeatIcon className="h-3.5 w-3.5" />
                  {repeatText}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => setStep(1)}
              className="inline-flex min-h-11 items-center px-2 text-sm font-semibold text-accent-strong"
            >
              Edit
            </button>
          </div>

          <div className="grid gap-6 sm:grid-cols-2">
            <SelectField
              label="Format"
              name="format"
              placeholder="Choose"
              options={FORMAT_OPTIONS}
              value={v.format}
              onChange={(e) => set("format", e.target.value)}
              error={err("format")}
            />
            <SelectField
              label="Surface"
              name="surface"
              placeholder="Choose"
              options={SURFACE_OPTIONS}
              value={v.surface}
              onChange={(e) => set("surface", e.target.value)}
              error={err("surface")}
            />
          </div>

          {category === "women" && (
            <p className="rounded-[var(--r-md)] bg-accent-soft px-4 py-3 text-[13px] leading-relaxed text-fg-2">
              This is a women&apos;s football match. Only female keepers see it and can apply.
            </p>
          )}

          <LevelPicker
            label="Level of the match"
            intro="Pick the standard this match usually is."
            value={v.level}
            onChange={(l) => set("level", l)}
            tag="recommended"
          />

          <fieldset className="grid min-w-0 gap-2.5">
            <legend className="mb-1 flex w-full flex-wrap items-baseline justify-between gap-2 text-sm font-medium text-fg-2">
              Preferred keeper age
              <RequirementTag tag="optional" />
            </legend>
            <div className="grid gap-4 sm:grid-cols-2">
              <SelectField
                label="From"
                name="prefAgeMin"
                placeholder="No minimum"
                options={AGE_FROM_OPTIONS}
                value={v.prefAgeMin}
                onChange={(e) => set("prefAgeMin", e.target.value)}
              />
              <SelectField
                label="To"
                name="prefAgeMax"
                placeholder="No maximum"
                options={AGE_TO_OPTIONS}
                value={v.prefAgeMax}
                onChange={(e) => set("prefAgeMax", e.target.value)}
                error={err("prefAgeMax")}
              />
            </div>
            <p className="text-[13px] text-muted">Just a preference. Keepers of any age can still apply.</p>
          </fieldset>

          <SelectField
            label="Keepers needed"
            name="keepers"
            placeholder="Choose"
            options={KEEPER_OPTIONS}
            value={v.keepers}
            onChange={(e) => set("keepers", e.target.value)}
            error={err("keepers")}
            hint={v.keepers === "2" ? "Each keeper applies, is booked and is paid separately." : undefined}
          />

          <TextField
            label={v.keepers === "2" ? "Suggested budget per keeper (£)" : "Suggested budget (£)"}
            name="budget"
            type="number"
            inputMode="decimal"
            min={MIN_PAY}
            step="0.5"
            placeholder="30"
            aside={<MinPayInfo audience="team" />}
            hint={
              range
                ? `Minimum £${MIN_PAY}. Usual for ${durationText(minutes)} of ${v.format}-a-side: ${rangeText(range)}. Keepers still apply with their own rate.`
                : `Minimum £${MIN_PAY}. What you expect to pay. Keepers still apply with their own rate.`
            }
            value={budget}
            onChange={(e) => {
              setBudgetTouched(true);
              set("budget", e.target.value);
            }}
            error={err("budget")}
          />
          </fieldset>

          <Field
            label="Notes for the keeper"
            htmlFor="match-notes"
            tag="optional"
            error={err("notes")}
            hint="Parking, kit colour, how to find the pitch."
          >
            <textarea
              id="match-notes"
              name="notes"
              maxLength={NOTES_MAX}
              className="pl-input"
              value={v.notes}
              onChange={(e) => set("notes", e.target.value)}
              aria-describedby="match-notes-hint"
            />
            <span className="pl-tnum text-right text-xs text-muted">
              {v.notes.length}/{NOTES_MAX}
            </span>
          </Field>

          <div className="grid gap-3">
            {edit && !notesOnly && (
              <p className="rounded-[var(--r-md)] bg-surface px-4 py-3 text-[13px] leading-relaxed text-muted">
                Saving keeps this same match. If you change the date, pitch, format, budget or other details, the keepers who
                applied and nearby keepers get an email about the update. Changing only the notes doesn&apos;t email anyone.
                {edit.inSeries && " This only changes this date: the other dates of the repeating match stay as they are."}
              </p>
            )}
            <SubmitButton pending={pending} pendingLabel={edit ? "Saving…" : "Posting…"}>
              {edit ? "Save changes" : repeating ? "Post repeating match" : "Post match"}
            </SubmitButton>
            {edit ? (
              <Link
                href={`/matches/${edit.matchId}`}
                className="inline-flex min-h-11 items-center justify-center text-sm font-medium text-muted underline underline-offset-4 hover:text-fg"
              >
                Discard changes
              </Link>
            ) : (
              <button
                type="button"
                onClick={() => setStep(1)}
                className="inline-flex min-h-11 items-center justify-center text-sm font-medium text-muted underline underline-offset-4 hover:text-fg"
              >
                Back to step 1
              </button>
            )}
          </div>
        </div>
      </form>

      <aside className="hidden xl:block" aria-label="Preview">
        <div className="sticky top-10">
          <p className="pl-eyebrow">How keepers see it</p>
          <div className="pl-surface mt-4 rounded-[var(--r-lg)] p-4">
            <div className="flex items-start gap-4">
              <DateTile iso={preview.starts_at} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[15px] font-semibold text-fg">{preview.address ?? "Pitch to be confirmed"}</p>
                <p className="mt-0.5 text-sm text-muted">{timeText}</p>
                <MatchChips match={preview} />
              </div>
            </div>
          </div>
          <p className="pl-prose mt-4 max-w-[26rem] text-[15px]">
            {repeating
              ? "Each date shows up as its own match. Keepers apply with their own rate, and you pick one for each date."
              : "Keepers nearby see this card, then apply with their own rate. You compare them and pick one."}
          </p>
        </div>
      </aside>
    </div>
  );
}

const KINDS = [
  {
    value: "single",
    icon: CalendarIcon,
    title: "One match",
    body: "A single game on one date. Keepers apply and you pick one.",
    example: "A friendly, a cup game, a one-off booking",
  },
  {
    value: "repeat",
    icon: RepeatIcon,
    title: "Repeating match",
    body: "Same pitch and time every week, every 2 weeks or every 4 weeks. We post each date for you.",
    example: "A league night, a regular Monday kickabout",
  },
] as const;

/** Primera pantalla de "Post a match": partido suelto o recurrente. Lo elegido cambia el formulario. */
function KindChooser({ onPick }: { onPick: (kind: "single" | "repeat") => void }) {
  return (
    <section aria-labelledby="kind-title" className="grid max-w-[46rem] gap-4">
      <h2 id="kind-title" className="pl-display text-fg [font-size:var(--t-xl)]">
        What are you posting?
      </h2>
      <div className="grid gap-3 sm:grid-cols-2">
        {KINDS.map((k) => {
          const Icon = k.icon;
          return (
            <button
              key={k.value}
              type="button"
              onClick={() => onPick(k.value)}
              className="pl-surface group relative flex select-none items-center gap-4 overflow-hidden rounded-[var(--r-xl)] p-4 text-left transition-[border-color,transform] duration-200 [touch-action:manipulation] hover:!border-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent active:scale-[0.98] sm:min-h-[13rem] sm:flex-col sm:items-start sm:gap-0 sm:p-6"
            >
              <span
                aria-hidden
                className="pointer-events-none absolute -right-10 -top-14 h-36 w-36 rounded-full bg-accent opacity-0 blur-3xl transition-opacity duration-300 group-hover:opacity-[0.14]"
              />
              <span className="grid h-12 w-12 shrink-0 place-items-center rounded-[var(--r-md)] bg-accent-soft text-accent-strong">
                <Icon className="h-6 w-6" />
              </span>
              <span className="min-w-0 flex-1 sm:flex-none">
                <span className="pl-display block text-fg [font-size:var(--t-lg)] sm:mt-4 sm:[font-size:var(--t-xl)]">{k.title}</span>
                <span className="mt-1 block text-sm leading-relaxed text-fg-2 sm:mt-1.5 sm:text-[15px]">{k.body}</span>
              </span>
              <ArrowRightIcon className="h-5 w-5 shrink-0 text-accent sm:hidden" />
              <span aria-hidden className="mt-4 hidden gap-1.5 sm:flex">
                {(k.value === "repeat" ? [1, 0.7, 0.45, 0.25] : [1]).map((o) => (
                  <span
                    key={o}
                    style={{ opacity: o }}
                    className="grid h-9 w-9 place-items-center rounded-[var(--r-sm)] bg-accent-soft font-mono text-[9px] font-semibold uppercase tracking-[0.12em] text-accent-strong"
                  >
                    {k.value === "repeat" ? "Mon" : "Sat"}
                  </span>
                ))}
              </span>
              <span className="mt-auto hidden w-full items-end justify-between gap-3 pt-4 sm:flex">
                <span className="text-[13px] text-muted">{k.example}</span>
                <ArrowRightIcon className="h-5 w-5 shrink-0 text-accent transition-transform duration-200 group-hover:translate-x-0.5" />
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
