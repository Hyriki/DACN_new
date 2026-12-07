import type { Invalid } from './useCandidate';

// The text of a dropped file or of the paste box, read as JSON. Text that does not parse is kept as
// an Invalid with its origin, so the label and the error on screen always name the same input.

export type Given = { ok: true; value: unknown } | { ok: false; invalid: Invalid };

export function readGiven(text: string, origin: string): Given {
  try {
    return { ok: true, value: JSON.parse(text) as unknown };
  } catch (e) {
    return { ok: false, invalid: { origin, message: (e as Error).message } };
  }
}

/** The line that says why the input cannot be used. */
export const invalidText = (invalid: Invalid) => `${invalid.origin}: not valid JSON (${invalid.message}).`;
