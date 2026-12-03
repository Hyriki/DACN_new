import { useState } from 'react';
import { api } from '../../api/client';
import type { QuantumProgress } from '../../pipeline/quantum';
import { useRun } from '../../run/context';
import { Button, cx, Sheet, Spinner } from '../../ui';

// Stage 4.5 status from records only: the handoff, then Quantum's receipt for the current round,
// and the one action DACN owns here (sending the package).

type Mark = 'done' | 'todo' | 'bad';
const MARK: Record<Mark, string> = { done: '✓', todo: '○', bad: '✕' };
const ORIGIN = { SOLVER: 'solver', LLM: 'LLM', BOTH: 'solver + LLM' } as const;

export function QuantumHandoffPanel({ progress, studioUrl }: { progress: QuantumProgress; studioUrl: string }) {
  const { detail, caseName, run, reload } = useRun();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const status = progress.status;
  const optimizer = progress.sent ? status?.receipt?.optimizer : null;

  async function send() {
    if (!detail.model || busy) return;
    setBusy(true);
    setError(null);
    try {
      await api.quantumHandoff(caseName, run, { revision: detail.model.revision });
      await reload();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  }

  const rows: { mark: Mark; text: string }[] = [
    { mark: progress.accepted ? 'done' : progress.rejectedInDacn ? 'bad' : 'todo', text: progress.accepted ? `DACN rev ${detail.model?.revision} accepted` : 'Accept in 4.4 first' },
    { mark: progress.sent ? 'done' : 'todo', text: progress.sent ? 'Sent to Quantum' : 'Not sent yet' },
    { mark: progress.refused ? 'bad' : progress.imported ? 'done' : 'todo',
      text: progress.refused ? 'Quantum refused the package' : progress.imported ? `Imported${status?.shaMatches ? ' · SHA-256 matches' : ''}` : 'Waiting for import' },
    { mark: progress.reviewed ? 'done' : 'todo', text: progress.reviewed ? `Round ${progress.round} reviewed (steps 2–5)` : `Round ${progress.round}: review steps 2–5` },
    { mark: progress.optimized ? 'done' : 'todo',
      text: progress.optimized && optimizer ? `Lead ${optimizer.recommended_candidate} · ${ORIGIN[optimizer.leader_origin ?? 'SOLVER']}` : 'Candidates not computed' },
  ];

  return (
    <Sheet strip={['Status', progress.sent ? `round ${progress.round}` : 'not sent']}>
      <div className="grid gap-2.5 px-3.5 py-3">
        <ol className="m-0 grid list-none gap-1 p-0">
          {rows.map((row, i) => <li key={i} className={cx('grid grid-cols-[16px_1fr] gap-1 text-meta', row.mark === 'done' ? 'text-ink' : row.mark === 'bad' ? 'text-bad' : 'text-muted')}>
            <span aria-hidden className="font-mono font-bold">{MARK[row.mark]}</span><span>{row.text}</span>
          </li>)}
        </ol>
        {progress.optimized && optimizer?.groups && <p className="m-0 font-mono text-tag text-ink-2">{optimizer.groups.map((g) => `[${g.join(', ')}]`).join(' ')}
          {optimizer.cross_quantum_sync?.length ? ` · SYNC across: ${optimizer.cross_quantum_sync.join(', ')}` : ''}</p>}
        {progress.feedback && <p className="m-0 border-l-2 border-accent pl-2 text-meta text-ink-2">Feedback for round {progress.round}: {progress.feedback}</p>}
        {progress.optimized && <p className="m-0 text-meta text-ink-2">To change something: write feedback at the end of step 6 in Studio → round {progress.round + 1} starts at step 2 with new LLM suggestions.</p>}
        {status?.receiptError && <p role="alert" className="m-0 text-meta text-wait">Receipt ignored: {status.receiptError}</p>}
        {error && <p role="alert" className="m-0 text-meta text-bad">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <Button variant={progress.sent ? 'outline' : 'accent'} size="sm" disabled={!progress.accepted || busy || detail.state === 'running'} onClick={send}>
            {busy ? <><Spinner /> Sending…</> : progress.sent ? 'Send again' : 'Send to Quantum →'}
          </Button>
          {progress.sent && <a className="inline-flex items-center text-meta underline" target="_blank" rel="noreferrer"
            href={`/api/cases/${encodeURIComponent(caseName)}/runs/${encodeURIComponent(run)}/files/${status!.handoff!.artefactPath.split('/').map(encodeURIComponent).join('/')}`}
            download={`${status!.handoff!.handoffId}.json`}>JSON</a>}
          {progress.sent && <a className="inline-flex items-center text-meta underline" target="_blank" rel="noreferrer"
            href={`${studioUrl}/?dacn_handoff=${encodeURIComponent(status!.handoff!.handoffId)}`}>Studio ↗</a>}
        </div>
      </div>
    </Sheet>
  );
}
