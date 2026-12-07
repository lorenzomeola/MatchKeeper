export type SeenStatus = { seen: boolean; at: string | null };

/** Estado de tu último mensaje; null si el último de la conversación es del usuario (no hay nada que "ver"). Mismo criterio que el "Seen" del chat. */
export function seenStatus(
  last: { fromAdmin: boolean; createdAt: string } | null,
  keeperReadAt: string | null,
): SeenStatus | null {
  if (!last?.fromAdmin) return null;
  const seen = !!keeperReadAt && Date.parse(keeperReadAt) >= Date.parse(last.createdAt);
  return { seen, at: seen ? keeperReadAt : null };
}
