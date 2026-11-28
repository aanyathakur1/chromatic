export type PositionLock = { slot: number; id: string };
export type CompositionLayout = { order: string[]; locks: PositionLock[] };
export type CompositionHistory = { layout: CompositionLayout; previous: CompositionLayout[] };

export const EMPTY_COMPOSITION: CompositionHistory = { layout: { order: [], locks: [] }, previous: [] };

export function reconcileLayout(layout: CompositionLayout, ids: readonly string[]): CompositionLayout {
  const available = new Set(ids);
  const ordered = [...new Set([...layout.order, ...ids])].filter((id) => available.has(id));
  const occupied = new Set<number>();
  const fixed = new Set<string>();
  const locks = layout.locks.filter(({ slot, id }) => {
    if (!Number.isInteger(slot) || slot < 0 || slot >= ordered.length ||
        !available.has(id) || occupied.has(slot) || fixed.has(id)) return false;
    occupied.add(slot);
    fixed.add(id);
    return true;
  });
  const bySlot = new Map(locks.map(({ slot, id }) => [slot, id]));
  const free = ordered.filter((id) => !fixed.has(id));
  let next = 0;
  return { order: ordered.map((_, i) => bySlot.get(i) ?? free[next++]), locks };
}

export function changeLayout(history: CompositionHistory, layout: CompositionLayout): CompositionHistory {
  if (layout.order.every((id, i) => id === history.layout.order[i]) &&
      layout.order.length === history.layout.order.length && layout.locks === history.layout.locks) return history;
  return { layout, previous: [...history.previous, history.layout] };
}

export function swapSlots(history: CompositionHistory, a: number, b: number) {
  const { layout } = history;
  if (!layout.order[a] || !layout.order[b] || a === b || layout.locks.some(({ slot }) => slot === a || slot === b)) return history;
  const order = layout.order.slice();
  [order[a], order[b]] = [order[b], order[a]];
  return changeLayout(history, { ...layout, order });
}

export function undoLayout(history: CompositionHistory): CompositionHistory {
  const layout = history.previous.at(-1);
  return layout ? { layout, previous: history.previous.slice(0, -1) } : history;
}

export function resetLayout(history: CompositionHistory, ids: string[]) {
  return changeLayout(history, { order: ids, locks: history.layout.locks.length ? [] : history.layout.locks });
}
