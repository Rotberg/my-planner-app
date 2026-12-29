/**
 * Undoes the change that turned `before` into `after`, by row id. Rows changed
 * since then by something else are left alone. Unchanged rows must be the same
 * object in both lists, which is how edited ones are told apart.
 */
export function revertRows<T extends { id: string }>(current: T[], before: T[], after: T[]): T[] {
  const old = new Map(before.map((r) => [r.id, r]));
  const changed = new Map(after.map((r) => [r.id, r]));

  const next = current
    // Drop rows the change added.
    .filter((r) => old.has(r.id) || !changed.has(r.id))
    // Put edited rows back as they were.
    .map((r) => {
      const from = old.get(r.id);
      const to = changed.get(r.id);
      return from && to && from !== to ? from : r;
    });

  // Put deleted rows back where they were.
  const ids = new Set(next.map((r) => r.id));
  before.forEach((r, index) => {
    if (!changed.has(r.id) && !ids.has(r.id)) next.splice(Math.min(index, next.length), 0, r);
  });
  return next;
}
