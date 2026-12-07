import { addDays, londonLocalToIso } from "./format.ts";

export type RepeatWeeks = 1 | 2 | 4;

export const isRepeatWeeks = (n: number): n is RepeatWeeks => n === 1 || n === 2 || n === 4;

export const REPEAT_OPTIONS = [
  { value: "1", label: "Weekly" },
  { value: "2", label: "Every 2 weeks" },
  { value: "4", label: "Every 4 weeks" },
] as const;

/** Cuántos días por delante se publican las fechas de una serie. */
export const HORIZON_DAYS = 28;

/** Máximo de series activas por usuario. */
export const MAX_ACTIVE_SERIES = 3;

/** Fechas seguidas sin portero reservado que paran una serie: el equipo ya no la usa. */
export const UNBOOKED_STREAK_LIMIT = 4;

export type SeriesRule = {
  /** yyyy-mm-dd, día de Londres de la primera fecha. */
  firstDate: string;
  /** "19:00" (también acepta "19:00:00", como lo devuelve Postgres). */
  startTime: string;
  intervalWeeks: RepeatWeeks;
  /** Última fecha posible, incluida. */
  endsOn: string | null;
};

/** Fechas de la serie que empiezan después de `now` y dentro del horizonte, en hora de Londres. */
export function upcomingSlots(rule: SeriesRule, now = new Date(), horizonDays = HORIZON_DAYS): { date: string; startsIso: string }[] {
  const out: { date: string; startsIso: string }[] = [];
  const nowMs = now.getTime();
  const limit = nowMs + horizonDays * 86_400_000;
  const time = rule.startTime.slice(0, 5);
  for (let k = 0; k < 1000; k++) {
    const date = addDays(rule.firstDate, k * 7 * rule.intervalWeeks);
    if (rule.endsOn && date > rule.endsOn) break;
    const startsIso = londonLocalToIso(`${date}T${time}`);
    if (!startsIso) break;
    const ms = Date.parse(startsIso);
    if (ms > limit) break;
    if (ms > nowMs) out.push({ date, startsIso });
  }
  return out;
}

export function repeatLabel(weeks: number | null | undefined) {
  if (weeks === 1) return "Every week";
  if (weeks === 2) return "Every 2 weeks";
  if (weeks === 4) return "Every 4 weeks";
  return null;
}

/** Chip corto para tarjetas: "Weekly", "Every 2 weeks". */
export function repeatChip(weeks: number | null | undefined) {
  return weeks === 1 ? "Weekly" : repeatLabel(weeks);
}

/** "Every Monday at 19:00", "Every other Monday at 19:00", "Every 4 weeks on Monday at 19:00". */
export function repeatSentence(weeks: number, weekday: string, time: string) {
  if (weeks === 2) return `Every other ${weekday} at ${time}`;
  if (weeks === 4) return `Every 4 weeks on ${weekday} at ${time}`;
  return `Every ${weekday} at ${time}`;
}

/** La serie lleva demasiadas fechas jugadas sin portero: `statuses` de las últimas no canceladas, la más reciente primero. */
export function staleSeries(pastStatuses: string[]) {
  return pastStatuses.length >= UNBOOKED_STREAK_LIMIT && pastStatuses.slice(0, UNBOOKED_STREAK_LIMIT).every((s) => s === "open");
}
