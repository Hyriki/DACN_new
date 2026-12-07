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

/**
 * The option a selection starts from (as `preferredOption` in src/steps/11-quantum/count.ts): the first one that is
 * acceptable and whose count passes the guard; when there is none, or the count was recorded before options carried
 * a verdict, option A.
 */
export const preferredOption = (options: CountOption[]): CountOption | undefined =>
  options.find((o) => o.guardOk && o.acceptability?.acceptable === true) ?? options[0];

/** Where the editor starts: the groups last guarded in the round, else the preferred option, else the solver's leader. */
export function initialSelection(guard: GuardResult | null, options: CountOption[], leader: Leader | null): { base: OptionLabel | null; groups: string[][] } {
  if (guard) return { base: guard.baseOption ?? null, groups: guard.groups };
  const start = preferredOption(options);
  if (start) return { base: start.option, groups: start.groups };
  return { base: null, groups: leader?.groups ?? [] };
}
