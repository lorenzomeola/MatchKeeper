type LaneMatch = { status: string; keepers_needed: number | null; applications: { status: string }[] };

export const acceptedCount = (m: LaneMatch) => m.applications.filter((a) => a.status === "accepted").length;
export const pendingCount = (m: LaneMatch) => m.applications.filter((a) => a.status === "pending").length;

/** Reparte los próximos partidos del equipo: los que aún buscan portero (aunque tengan uno de dos) y los completos. */
export function splitByKeeper<M extends LaneMatch>(upcoming: readonly M[]) {
  const needs: M[] = [];
  const booked: M[] = [];
  for (const m of upcoming) (m.status === "assigned" ? booked : needs).push(m);
  return { needs, booked };
}
