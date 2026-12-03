import type { CountOption, GuardResult, Leader, OptionLabel } from '../../api/types';

// The selection editor of stage 4.5 step 6: where it starts and whether the guard result on screen is about
// the groups being edited. The server confirms only the partition its last guard checked (same groups,
// order ignored), so Confirm is enabled on the same condition.

/** Members sorted, groups sorted by first member, empty groups dropped. */
export const canonical = (groups: string[][]): string[][] =>
  groups.filter((g) => g.length).map((g) => [...g].sort()).sort((a, b) => (a[0]! < b[0]! ? -1 : a[0]! > b[0]! ? 1 : 0));

export const sameGroups = (a: string[][], b: string[][]) => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));

/** The guard checked exactly these groups and did not block them. */
export const guardPasses = (guard: GuardResult | null | undefined, groups: string[][]): guard is GuardResult =>
  !!guard && guard.status !== 'BLOCKED' && sameGroups(guard.groups, groups);

/** Where the editor starts: the groups last guarded in the round, else option A, else the solver's leader. */
export function initialSelection(guard: GuardResult | null, options: CountOption[], leader: Leader | null): { base: OptionLabel | null; groups: string[][] } {
  if (guard) return { base: guard.baseOption ?? null, groups: guard.groups };
  const a = options[0];
  if (a) return { base: a.option, groups: a.groups };
  return { base: null, groups: leader?.groups ?? [] };
}
