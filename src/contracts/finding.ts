import { z } from 'zod';

export const Severity = z.enum(['blocking', 'warning', 'info']);
export type Severity = z.infer<typeof Severity>;

export const Finding = z.strictObject({
  /** `STEP<n>-<NAME>`, defined only in that step's rules.ts; `LLM-<NAME>` from src/llm/rules.ts. */
  ruleId: z.string(),
  severity: Severity,
  /** JSON pointer (RFC 6901) into the record set the step checked; '' is the root. */
  path: z.string(),
  /** One English sentence naming the field and the reason. */
  message: z.string(),
  /** ID of the record the finding belongs to, when there is one. */
  recordId: z.string().optional(),
});
export type Finding = z.infer<typeof Finding>;
