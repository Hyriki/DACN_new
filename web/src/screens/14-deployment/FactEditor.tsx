import { useState } from 'react';
import { type DeploymentFact, type DeploymentStatus, FACT_KINDS, type FactKind } from '../../api/types';
import { label } from '../../pipeline/format';
import { Button, cx, INPUT, TAG } from '../../ui';
import type { DeploymentApi } from './useDeployment';

/** Ids a fact may apply to: the system, the quanta and the stores of the current model. */
function targetsOf(status: DeploymentStatus): string[] {
  const artifacts = status.model?.artifacts ?? [];
  return ['system', ...new Set(artifacts.flatMap((a) => (a.kind === 'deployable_unit' && a.quantumId ? [a.quantumId] : []))), ...new Set(artifacts.flatMap((a) => a.dataIds))];
}

/** The reviewer's edit of one fact: kind, what it applies to, the statement. An edited fact counts as explicit. */
export function FactEditor({ fact, status, deployment, onDone }: { fact: DeploymentFact; status: DeploymentStatus; deployment: DeploymentApi; onDone: () => void }) {
  const [kind, setKind] = useState<FactKind>(fact.kind);
  const [appliesTo, setAppliesTo] = useState(fact.appliesTo);
  const [statement, setStatement] = useState(fact.statement);
  const changed = kind !== fact.kind || appliesTo !== fact.appliesTo || statement.trim() !== fact.statement;

  const save = async () => {
    const ok = await deployment.reviewFact({
      factId: fact.id, action: 'edit',
      ...(kind !== fact.kind ? { kind } : {}), ...(appliesTo !== fact.appliesTo ? { appliesTo } : {}), ...(statement.trim() !== fact.statement ? { statement: statement.trim() } : {}),
    });
    if (ok) onDone();
  };

  return (
    <div className="grid gap-2 md:grid-cols-[160px_160px_minmax(0,1fr)_auto] md:items-end">
      <label className="grid gap-0.5"><span className={TAG}>KIND</span>
        <select aria-label={`Kind of ${fact.id}`} className={cx(INPUT, 'py-1')} value={kind} onChange={(e) => setKind(e.target.value as FactKind)}>
          {FACT_KINDS.map((k) => <option key={k} value={k}>{label(k)}</option>)}
        </select>
      </label>
      <label className="grid gap-0.5"><span className={TAG}>APPLIES TO</span>
        <select aria-label={`Target of ${fact.id}`} className={cx(INPUT, 'py-1')} value={appliesTo} onChange={(e) => setAppliesTo(e.target.value)}>
          {targetsOf(status).map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
      </label>
      <label className="grid gap-0.5"><span className={TAG}>STATEMENT</span>
        <input aria-label={`Statement of ${fact.id}`} className={INPUT} value={statement} maxLength={500} onChange={(e) => setStatement(e.target.value)} />
      </label>
      <Button size="sm" variant="accent" disabled={!changed || statement.trim() === '' || deployment.busy !== null} onClick={() => void save()}>Save edit</Button>
    </div>
  );
}
