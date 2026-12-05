import type { IntegrationStatus } from '../../api/types';
import { Sheet } from '../../ui';
import { FindingRow } from './FindingRow';
import { FAMILY, FAMILY_ORDER } from './labels';
import type { IntegrationState } from './useIntegration';

/** The findings of the last computation by check family, each with its ATAM label and its current resolution. */
export function IntegrationFindings({ status, integration }: { status: IntegrationStatus; integration: IntegrationState }) {
  const { findings } = status;
  const resolved = new Map(status.resolutions.filter((r) => r.current).map((r) => [r.findingId, r]));
  const warnings = findings.filter((f) => f.severity === 'warning');
  const open = warnings.filter((f) => !resolved.has(f.id)).length;
  const editable = !status.stale && !integration.running;

  return (
    <Sheet strip={['Findings', `${findings.filter((f) => f.severity === 'blocking').length} blocking · ${warnings.length} warning · ${open} open`]}>
      {findings.length === 0 && <p className="m-0 px-3.5 py-3 text-ink-2">No findings.</p>}
      {FAMILY_ORDER.map((family) => {
        const list = findings.filter((f) => f.family === family);
        if (list.length === 0) return null;
        return (
          <details key={family} open className="border-b border-line-2 last:border-b-0">
            <summary className="cursor-pointer px-3.5 py-2 text-meta">
              <b>{FAMILY[family].title} ({list.length})</b> <span className="text-muted">· {FAMILY[family].source}</span>
            </summary>
            <ul className="m-0 grid list-none gap-px bg-line-2 p-0">
              {list.map((f) => <FindingRow key={f.id} finding={f} resolution={resolved.get(f.id)} integration={integration} editable={editable} />)}
            </ul>
          </details>
        );
      })}
    </Sheet>
  );
}
