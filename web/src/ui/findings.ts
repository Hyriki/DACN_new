import type { Finding, Severity } from '../api/types';

// Findings in reading order: what blocks first, then warnings, then information.

export const SEVERITIES: Severity[] = ['blocking', 'warning', 'info'];

const rank = (severity: string) => {
  const i = SEVERITIES.indexOf(severity as Severity);
  return i === -1 ? SEVERITIES.length : i;
};

/** Blocking, then warning, then info, then anything else; the order within a severity is kept. */
export function bySeverity<T extends Pick<Finding, 'severity'>>(findings: T[]): T[] {
  return findings.map((f, i) => ({ f, i })).sort((a, b) => rank(a.f.severity) - rank(b.f.severity) || a.i - b.i).map((x) => x.f);
}

/** How many findings of each severity, in SEVERITIES order, leaving out the ones with none. */
export function severityCounts(findings: Pick<Finding, 'severity'>[]): { severity: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const f of bySeverity(findings)) counts.set(f.severity, (counts.get(f.severity) ?? 0) + 1);
  return [...counts].map(([severity, count]) => ({ severity, count }));
}
