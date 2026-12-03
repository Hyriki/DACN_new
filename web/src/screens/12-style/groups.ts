// The "group by hand" editor of stage 4.6: every component of the model gets a quantum number 1..k;
// the server takes the quanta as lists of component ids (POST .../style { groups }).

export interface GroupDraft {
  /** Number of quanta, at least 1. */
  k: number;
  /** Component id → quantum number, 1..k. */
  of: Record<string, number>;
}

/** Starts from the groups the run already has (the last profile, or Quantum Studio's), else everything in quantum 1. */
export function draftFrom(componentIds: string[], groups: string[][] | null | undefined): GroupDraft {
  const k = Math.max(1, groups?.length ?? 0);
  const of: Record<string, number> = {};
  for (const id of componentIds) {
    const index = groups?.findIndex((group) => group.includes(id)) ?? -1;
    of[id] = index >= 0 ? index + 1 : 1;
  }
  return { k, of };
}

/** The quanta in order, each with its components in the model's order; empty quanta are dropped. */
export function toGroups(draft: GroupDraft, componentIds: string[]): string[][] {
  const groups = Array.from({ length: draft.k }, (_, i) => componentIds.filter((id) => (draft.of[id] ?? 1) === i + 1));
  return groups.filter((group) => group.length > 0);
}

/** Quantum numbers that hold no component (they are dropped when sent). */
export function emptyQuanta(draft: GroupDraft, componentIds: string[]): number[] {
  return Array.from({ length: draft.k }, (_, i) => i + 1).filter((n) => !componentIds.some((id) => (draft.of[id] ?? 1) === n));
}

export const assign = (draft: GroupDraft, id: string, n: number): GroupDraft => ({ ...draft, of: { ...draft.of, [id]: n } });

export const addQuantum = (draft: GroupDraft): GroupDraft => ({ ...draft, k: draft.k + 1 });

/** Removes quantum n: its components join the quantum before it (or the next one, for quantum 1); later numbers move down. */
export function removeQuantum(draft: GroupDraft, n: number): GroupDraft {
  if (draft.k <= 1 || n < 1 || n > draft.k) return draft;
  const of: Record<string, number> = {};
  for (const [id, q] of Object.entries(draft.of)) of[id] = q > n ? q - 1 : q === n ? Math.max(1, n - 1) : q;
  return { k: draft.k - 1, of };
}
