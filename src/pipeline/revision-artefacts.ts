import type { RunHandle } from '../store/run-store.js';
import { readReviews } from './review-run.js';

// Lookups of a model revision's artefacts that stages 4.5 and 4.6 share. Revision 0 is the model of
// steps 3–6; revision n > 0 is the model step 7 produced in pass n − 1 (7-restructure/rev-(n−1)).

export const object = (value: unknown): Record<string, any> => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, any> : {};
export const list = (value: unknown): Record<string, any>[] => Array.isArray(value) ? value.map(object) : [];
export const strings = (value: unknown): string[] => Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];

/** The revision of the run's current model; null when the run has no model yet. */
export async function currentRevision(run: RunHandle): Promise<number | null> {
  const model = await run.json<{ revision?: unknown }>('model.json');
  return typeof model?.revision === 'number' ? model.revision : null;
}

/** Whether the latest Human Review (step 9) of `revision` is "accept". */
export async function isAccepted(run: RunHandle, revision: number): Promise<boolean> {
  return [...await readReviews(run)].reverse().find((r) => r.revision === revision)?.decision === 'accept';
}

/** Components of the revision with the step 2 operations they hold: step 3 for revision 0, else step 7's model. */
export async function revisionComponents(run: RunHandle, revision: number): Promise<Record<string, any>[]> {
  if (revision === 0) return list(object(await run.json('3-components/output.json')).components);
  return list(object(object(await run.json(`7-restructure/rev-${revision - 1}/output.json`)).model).components);
}

/** Operation id → id of the first component holding it. */
export function operationHolders(components: readonly Record<string, any>[]): Map<string, string> {
  const holder = new Map<string, string>();
  for (const c of components) for (const op of strings(c.operationIds)) if (!holder.has(op)) holder.set(op, String(c.id));
  return holder;
}

/** The requirement mapping of the revision: step 4 for revision 0, else step 7's updated mapping. */
export async function revisionMapping(run: RunHandle, revision: number): Promise<Record<string, any>> {
  if (revision === 0) return object(await run.json('4-mapping/output.json'));
  return object(object(await run.json(`7-restructure/rev-${revision - 1}/output.json`)).mapping);
}

/** Step 6 output of the revision (older runs kept it without the rev-<n> folder). */
export async function revisionCharacteristics(run: RunHandle, revision: number): Promise<Record<string, any>> {
  return object((await run.json(`6-characteristics/rev-${revision}/output.json`)) ?? (await run.json('6-characteristics/output.json')));
}
