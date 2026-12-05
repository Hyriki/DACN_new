import type { Finding } from '../../contracts/finding.js';
import { Basis, type DeploymentFact, FactKind } from './contract.js';
import { finding, RULES } from './rules.js';

// The answer of `deployment-facts` → facts, record by record. Normalize before validate: case and spacing,
// a value outside a list becomes `unknown` (warning), an unknown requirement id is removed (the fact stays),
// an unknown appliesTo drops the fact. Ids F1.. are given to the kept facts in answer order.

export interface FactsKnown {
  requirementIds: readonly string[];
  /** 'system', quantum ids, store ids. */
  appliesTo: readonly string[];
}

const key = (value: unknown) => (typeof value === 'string' ? value.trim().toLowerCase().replace(/[\s-]+/g, '_') : '');
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** Exact id first, then the same id ignoring case and spacing. */
function matchId(value: unknown, known: readonly string[]): string | null {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  if (known.includes(text)) return text;
  const loose = text.toLowerCase().replace(/\s+/g, '');
  return known.find((id) => id.toLowerCase().replace(/\s+/g, '') === loose) ?? null;
}

export function normalizeFacts(data: unknown, known: FactsKnown): { facts: DeploymentFact[]; findings: Finding[] } {
  const findings: Finding[] = [];
  const rows = isRecord(data) ? data.facts : undefined;
  if (!Array.isArray(rows)) return { facts: [], findings: [finding(RULES.SCHEMA, 'warning', '/facts', 'The answer has no facts list; no fact is kept.')] };
  const facts: DeploymentFact[] = [];
  const seen = new Set<string>();

  rows.forEach((row, index) => {
    const path = `/facts/${index}`;
    if (!isRecord(row)) {
      findings.push(finding(RULES.SCHEMA, 'warning', path, `Fact ${index} is not an object; dropped.`));
      return;
    }
    const statement = typeof row.statement === 'string' ? row.statement.trim().replace(/\s+/g, ' ') : '';
    if (!statement) {
      findings.push(finding(RULES.SCHEMA, 'warning', `${path}/statement`, `Fact ${index} has no statement; dropped.`));
      return;
    }
    const appliesTo = matchId(row.appliesTo, known.appliesTo) ?? (key(row.appliesTo) === 'system' ? 'system' : null);
    if (!appliesTo) {
      findings.push(finding(RULES.UNKNOWN_REF, 'warning', `${path}/appliesTo`, `Fact ${index} applies to ${JSON.stringify(row.appliesTo)}, which is neither the system nor a quantum or store of the input; dropped.`));
      return;
    }
    const requirementId = matchId(row.requirementId, known.requirementIds);
    if (requirementId === null) {
      findings.push(finding(RULES.UNKNOWN_REF, 'warning', `${path}/requirementId`, `Fact ${index} cites ${JSON.stringify(row.requirementId)}, which is not a requirement of the input; the id is removed.`));
    }
    const kindParsed = FactKind.safeParse(key(row.kind));
    const kind = kindParsed.success ? kindParsed.data : 'unknown';
    if (!kindParsed.success) findings.push(finding(RULES.UNKNOWN_VALUE, 'warning', `${path}/kind`, `Fact ${index} has kind ${JSON.stringify(row.kind)}, which is not in the list; set to unknown.`));
    const basisParsed = Basis.safeParse(key(row.basis));
    const basis = basisParsed.success ? basisParsed.data : 'unknown';
    if (!basisParsed.success) findings.push(finding(RULES.UNKNOWN_VALUE, 'warning', `${path}/basis`, `Fact ${index} has basis ${JSON.stringify(row.basis)}, which is not in the list; set to unknown.`));

    const signature = JSON.stringify([requirementId, kind, appliesTo, statement.toLowerCase()]);
    if (seen.has(signature)) {
      findings.push(finding(RULES.DUPLICATE_FACT, 'info', path, `Fact ${index} repeats an earlier fact; dropped.`));
      return;
    }
    seen.add(signature);
    facts.push({ id: `F${facts.length + 1}`, requirementId, kind, appliesTo, statement, basis, review: 'proposed' });
  });
  return { facts, findings };
}
