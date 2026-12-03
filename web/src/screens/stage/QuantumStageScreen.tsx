import { useEffect } from 'react';
import { Scroll } from '../../layout/Page';
import { quantumProgress, substepState } from '../../pipeline/quantum';
import { QUANTUM_SUBSTEPS, type QuantumSubstepKey } from '../../pipeline/stages';
import { useRun } from '../../run/context';
import { Button, cx } from '../../ui';
import { NotReleased } from './NotReleased';
import { QuantumHandoffPanel } from './QuantumHandoffPanel';
import { QuantumCountSheet } from './QuantumCount';
import { QuantumOptions } from './QuantumOptions';

const POLL_MS = 4000;
const STEP_MARK = { done: '✓', available: '→', waiting: '…', failed: '✕', idle: '', locked: '🔒' } as const;

/** Stage 4.5: six steps, one status card, and Quantum Studio where the work is done. */
export function QuantumStageScreen({ step: stepKey = 'handoff' }: { step?: QuantumSubstepKey }) {
  const { detail, reload, go } = useRun();
  const progress = quantumProgress(detail);
  const studioUrl = `${window.location.protocol}//${window.location.hostname}:8501`;
  const current = QUANTUM_SUBSTEPS.find((item) => item.key === stepKey) ?? QUANTUM_SUBSTEPS[0];
  const handoffId = progress.sent ? detail.quantum?.handoff?.handoffId ?? null : null;
  // The frame address changes only with the package, so moving between steps keeps the Studio session.
  const frameUrl = `${studioUrl}/${handoffId ? `?dacn_handoff=${encodeURIComponent(handoffId)}` : ''}`;

  // Quantum writes receipts as the reviewer works there; follow them while a package is open.
  const following = progress.sent && !progress.refused;
  const optimizer = progress.optimized ? detail.quantum?.receipt?.optimizer : null;
  useEffect(() => {
    if (!following) return;
    const timer = window.setInterval(() => { void reload(); }, POLL_MS);
    return () => window.clearInterval(timer);
  }, [following, reload]);

  return (
    <Scroll>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="font-mono text-meta uppercase tracking-[0.06em] text-accent">Stage 4.5 · Quantum · round {progress.round}</div>
          <h1 className="m-0 text-title font-semibold tracking-[-0.02em]">{current.title}</h1>
          <p className="m-0 text-ink-2">{current.action}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2"><NotReleased preview /><Button onClick={() => go('stage-4.4')}>← 4.4 Review</Button></div>
      </div>

      <nav aria-label="Quantum steps" className="grid grid-cols-3 gap-1.5 xl:grid-cols-6">
        {QUANTUM_SUBSTEPS.map((item, index) => {
          const { state, sub } = substepState(item.key, progress);
          return <button key={item.key} type="button" disabled={state === 'locked'} aria-current={item.key === current.key ? 'step' : undefined}
            onClick={() => go(item.view)}
            className={cx('min-h-14 border px-2 py-1.5 text-left', item.key === current.key ? 'border-accent bg-accent-soft text-accent'
              : state === 'done' ? 'border-ink bg-sheet text-ink' : state === 'failed' ? 'border-bad bg-sheet text-bad' : 'border-line bg-sheet text-ink-2',
              index >= 1 && 'border-t-2 border-t-accent/40')}>
            <span className="block font-mono text-tag">{index + 1} {STEP_MARK[state]}{index === 5 ? ' ↻ 2' : ''}</span>
            <b className="text-meta">{item.name}</b>
            <span className="block text-tag text-muted">{sub}</span>
          </button>;
        })}
      </nav>

      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_340px]">
        <section className="flex min-h-[720px] min-w-0 flex-col overflow-hidden border-[1.5px] border-ink bg-sheet shadow-sheet">
          <div className="flex items-center justify-between gap-2 bg-ink px-3.5 py-1.5 text-white">
            <span className="font-mono text-meta uppercase">Quantum Studio</span>
            <a href={`${frameUrl}${current.anchor}`} target="_blank" rel="noreferrer" className="font-mono text-meta text-white underline">Open separately ↗</a>
          </div>
          {handoffId
            ? <iframe key={handoffId} title="Quantum Studio" src={frameUrl} className="min-h-[720px] w-full flex-1 border-0 bg-white" loading="lazy" />
            : <p className="m-0 p-6 text-ink-2">{progress.accepted ? 'Send the accepted revision; Quantum Studio opens here with it.' : 'Accept the revision in 4.4 first.'}</p>}
        </section>
        <aside className="flex min-w-0 flex-col gap-3">
          <QuantumHandoffPanel progress={progress} studioUrl={studioUrl} />
        </aside>
      </div>
      {optimizer?.quantum_count ? <QuantumCountSheet count={optimizer.quantum_count} /> : null}
      {optimizer?.options?.length ? <QuantumOptions options={optimizer.options} tied={optimizer.tied_with_leader} round={progress.round} /> : null}
    </Scroll>
  );
}
