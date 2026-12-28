/** How the user arranged the buttons or icons: ids in their order, and the ones to leave out. */
export interface Arrangement {
  order: string[];
  hidden: string[];
}

export const AS_IS: Arrangement = { order: [], hidden: [] };

/** `ids` in the user's order. Ones they never moved (new ones, too) come after, as they were. */
export function ordered(ids: string[], a: Arrangement): string[] {
  const moved = a.order.filter((id) => ids.includes(id));
  return [...moved, ...ids.filter((id) => !moved.includes(id))];
}

/** Keeps the places of ids that aren't in the list now (a plugin that is off), at the end. */
export function withOrder(a: Arrangement, order: string[]): Arrangement {
  return { ...a, order: [...order, ...a.order.filter((id) => !order.includes(id))] };
}

export function withShown(a: Arrangement, id: string, shown: boolean): Arrangement {
  const hidden = a.hidden.filter((h) => h !== id);
  return { ...a, hidden: shown ? hidden : [...hidden, id] };
}

/** Moves an id one place up (-1) or down (1). */
export function moved(order: string[], id: string, by: -1 | 1): string[] {
  const from = order.indexOf(id);
  const to = from + by;
  if (from < 0 || to < 0 || to >= order.length) return order;
  const next = [...order];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}

/** Puts `id` next to `other`, on the side it was dragged to: for the buttons, where ones that don't show may sit between. */
export function movedPast(order: string[], id: string, other: string, to: "left" | "right"): string[] {
  const rest = order.filter((o) => o !== id);
  const at = rest.indexOf(other);
  if (at < 0 || !order.includes(id)) return order;
  rest.splice(to === "left" ? at : at + 1, 0, id);
  return rest;
}

/** A saved arrangement; whatever isn't one (missing, or damaged) is dropped. */
export function cleanArrangement(value: unknown): Arrangement {
  const ids = (v: unknown) => (Array.isArray(v) ? [...new Set(v.filter((id): id is string => typeof id === "string"))] : []);
  const saved = (value ?? {}) as Partial<Record<keyof Arrangement, unknown>>;
  return { order: ids(saved.order), hidden: ids(saved.hidden) };
}
