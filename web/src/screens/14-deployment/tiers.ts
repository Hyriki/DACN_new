import type { Finding } from '../../api/types';

// The three check tiers of stage 4.8 (src/steps/14-deployment/rules.ts), for grouping findings on screen.

export const TIERS = [
  { key: 'facts', title: 'Facts call', rules: ['STEP14-SCHEMA', 'STEP14-UNKNOWN-REF', 'STEP14-UNKNOWN-VALUE', 'STEP14-DUPLICATE-FACT', 'STEP14-NO-FACT-SOURCES'] },
  { key: 'uml', title: 'UML well-formedness', rules: ['STEP14-DANGLING-REF', 'STEP14-NOT-WELL-FORMED', 'STEP14-NO-NODES'] },
  {
    key: 'consistency', title: 'Consistency with the component model and 4.7',
    rules: ['STEP14-COMPONENT-NOT-DEPLOYED', 'STEP14-COMPONENT-IN-SEVERAL-ARTIFACTS', 'STEP14-UNPLACED-ARTIFACT', 'STEP14-CONNECTOR-WITHOUT-PATH', 'STEP14-PATH-WITHOUT-CONNECTOR'],
  },
  {
    key: 'constraints', title: 'Deployment constraints',
    rules: ['STEP14-DATA-LEAVES-ENVIRONMENT', 'STEP14-CONSTRAINT-UNRESOLVED', 'STEP14-FACT-WITHOUT-SOURCE', 'STEP14-PROVISIONAL', 'STEP14-PLACEMENT-ASSUMED'],
  },
  { key: 'render', title: 'Diagram', rules: ['STEP14-RENDER-FAILED', 'STEP14-RENDER-MISMATCH', 'STEP14-LAYOUT-FALLBACK'] },
] as const;

/** Findings by tier; anything else (LLM-* of the call) goes to the facts call. */
export function byTier(findings: Finding[]): { key: string; title: string; findings: Finding[] }[] {
  return TIERS.map((t) => ({
    key: t.key, title: t.title,
    findings: findings.filter((f) => (t.rules as readonly string[]).includes(f.ruleId) || (t.key === 'facts' && !TIERS.some((x) => (x.rules as readonly string[]).includes(f.ruleId)))),
  }));
}
