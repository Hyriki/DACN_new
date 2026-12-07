import { type ReactNode, useState } from 'react';
import type { DeploymentFact, DeploymentStatus } from '../../api/types';
import { label } from '../../pipeline/format';
import { ScrollX } from '../../layout/ScrollX';
import { useRun } from '../../run/context';
import { BasisLegend, BasisMark, Button, cx, Req, Sheet } from '../../ui';
import { FactEditor } from './FactEditor';
import type { DeploymentApi } from './useDeployment';

const REVIEW_TONE: Record<DeploymentFact['review'], string> = { proposed: 'text-wait', accepted: 'text-ink', edited: 'text-accent', rejected: 'text-bad line-through' };

/** The facts of the one LLM call, each with its source requirement; the reviewer accepts, rejects or edits each. */
export function FactsTable({ status, deployment }: { status: DeploymentStatus; deployment: DeploymentApi }) {
  const { requirement } = useRun();
  const [editing, setEditing] = useState<string | null>(null);
  const [showNone, setShowNone] = useState(false);
  const facts = status.facts.filter((f) => showNone || f.kind !== 'none');
  const hidden = status.facts.length - facts.length;
  const busy = deployment.busy !== null || deployment.running;
  const pending = status.facts.filter((f) => f.review === 'proposed' && f.kind !== 'none').length;

  return (
    <Sheet strip={['Deployment facts · one LLM call', `${status.facts.length} facts · ${pending} to review`]}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line-2 px-3.5 py-2">
        <BasisLegend />
        {hidden > 0 || showNone ? (
          <label className="inline-flex items-center gap-1.5 text-meta text-ink-2">
            <input type="checkbox" checked={showNone} onChange={(e) => setShowNone(e.target.checked)} />
            show requirements with no deployment content{hidden ? ` (${hidden})` : ''}
          </label>
        ) : null}
      </div>
      {facts.length === 0 && <p className="m-0 px-3.5 py-3 text-ink-2">No fact. The derivation falls back to one node of unstated kind.</p>}
      <ScrollX>
        <table className="w-full min-w-[880px] table-fixed border-collapse text-meta">
          <colgroup>
            <col className="w-[56px]" /><col className="w-[104px]" /><col className="w-[124px]" /><col className="w-[96px]" />
            <col /><col className="w-[88px]" /><col className="w-[212px]" />
          </colgroup>
          <thead>
            <tr className="text-left font-mono text-tag text-muted">
              {['ID', 'REQUIREMENT', 'KIND', 'APPLIES TO', 'STATEMENT', 'REVIEW', 'EDIT'].map((h) => <th key={h} className="border-b border-line-2 px-2 py-1.5 font-normal first:pl-3.5">{h === 'EDIT' ? <span className="sr-only">Edit</span> : h}</th>)}
            </tr>
          </thead>
          <tbody>
            {facts.map((f) => (
              <FactRow key={f.id} fact={f} editing={editing === f.id} busy={busy} status={status} deployment={deployment}
                requirementChip={f.requirementId ? <Req id={f.requirementId} requirement={requirement} /> : <span className="text-bad">no source</span>}
                onEdit={() => setEditing(editing === f.id ? null : f.id)} onDone={() => setEditing(null)} />
            ))}
          </tbody>
        </table>
      </ScrollX>
      {deployment.error?.action === 'fact' && <p role="alert" className="m-0 px-3.5 py-2 text-meta text-bad">{deployment.error.message}</p>}
    </Sheet>
  );
}

interface RowProps {
  fact: DeploymentFact;
  editing: boolean;
  busy: boolean;
  status: DeploymentStatus;
  deployment: DeploymentApi;
  requirementChip: ReactNode;
  onEdit: () => void;
  onDone: () => void;
}

function FactRow({ fact: f, editing, busy, status, deployment, requirementChip, onEdit, onDone }: RowProps) {
  const cell = 'border-b border-line-2 px-2 py-1.5 align-top first:pl-3.5';
  return (
    <>
      <tr>
        <td className={cx(cell, 'font-mono')}>{f.id}</td>
        <td className={cell}>{requirementChip}</td>
        <td className={cx(cell, 'whitespace-nowrap', f.kind === 'unknown' && 'text-wait')}>{label(f.kind)}</td>
        <td className={cx(cell, 'font-mono')}>{f.appliesTo}</td>
        <td className={cell}><span className="inline-flex items-start gap-1.5"><BasisMark basis={f.basis} /><span>{f.statement}</span></span></td>
        <td className={cx(cell, 'font-mono text-tag', REVIEW_TONE[f.review])}>{f.review}</td>
        <td className={cx(cell, 'whitespace-nowrap pr-3.5 text-right')}>
          <span className="inline-flex gap-1">
            <Button size="sm" variant="quiet" disabled={busy || f.review === 'accepted'} onClick={() => void deployment.reviewFact({ factId: f.id, action: 'accept' })}>Accept</Button>
            <Button size="sm" variant="quiet" disabled={busy} onClick={onEdit}>{editing ? 'Close' : 'Edit'}</Button>
            <Button size="sm" variant="quiet" disabled={busy || f.review === 'rejected'} onClick={() => void deployment.reviewFact({ factId: f.id, action: 'reject' })}>Reject</Button>
          </span>
        </td>
      </tr>
      {editing && (
        <tr><td colSpan={7} className="border-b border-line-2 bg-wash px-3.5 py-2.5"><FactEditor fact={f} status={status} deployment={deployment} onDone={onDone} /></td></tr>
      )}
    </>
  );
}
