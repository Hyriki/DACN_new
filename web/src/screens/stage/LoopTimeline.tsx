import type { LlmReviewArtifact, ReviewInputGuard } from '../../api/types';
import { cx } from '../../ui';

// The rounds of one review loop and the input guard report, as the LLM review panel shows them.

type Loop = NonNullable<LlmReviewArtifact['loop']>;

const GATE: Record<Loop['gate'], { text: string; tone: string }> = {
  PASSED: { text: 'Gate passed · no code-detected issue', tone: 'border-accent text-accent' },
  PASSED_WITH_WARNINGS: { text: 'Gate passed with warnings', tone: 'border-wait text-wait' },
  FAILED: { text: 'Gate failed · hard issues remain', tone: 'border-bad text-bad' },
  NOT_RUN: { text: 'Gate not run', tone: 'border-line text-muted' },
};
const STOP: Record<Loop['stopReason'], string> = {
  converged: 'stopped: no issues left',
  no_progress: 'stopped: no further improvement',
  max_iterations: 'stopped: round limit reached',
  unavailable: 'stopped: model unavailable',
  context_budget: 'stopped: context window full',
};

export function LoopTimeline({ loop }: { loop: Loop }) {
  const gate = GATE[loop.gate];
  return (
    <div className="grid gap-1.5">
      <div className="flex flex-wrap items-center gap-2 text-meta">
        <span className={cx('border px-2 py-0.5 font-mono text-tag font-semibold uppercase', gate.tone)}>{gate.text}</span>
        <span className="text-ink-2">{loop.iterations.length}/{loop.maxIterations} round{loop.maxIterations === 1 ? '' : 's'} · {STOP[loop.stopReason]}
          {loop.selectedIteration !== null && <> · kept round {loop.selectedIteration}</>}</span>
      </div>
      <ol aria-label="Review rounds" className="m-0 grid list-none gap-1 p-0">
        {loop.iterations.map((round) => {
          const hard = round.issues.filter((i) => i.level === 'hard').length;
          const soft = round.issues.length - hard;
          const kept = round.index === loop.selectedIteration;
          return (
            <li key={round.index} className={cx('grid gap-0.5 border px-2 py-1.5 text-meta', kept ? 'border-accent bg-accent-soft' : 'border-line-2')}>
              <span className="flex flex-wrap items-center justify-between gap-1">
                <b>Round {round.index}{kept ? ' · kept' : ''}</b>
                <span className="font-mono text-tag text-ink-2">
                  {round.status === 'PROPOSED' ? `${round.findings} findings · ${hard} hard · ${soft} soft · score ${round.score}` : round.status}
                  {' · '}{(round.latencyMs / 1000).toFixed(1)} s
                </span>
              </span>
              {round.issues.length > 0 && (
                <details>
                  <summary className="cursor-pointer text-ink-2">What code sent back</summary>
                  <ul className="m-0 mt-1 grid list-none gap-0.5 p-0">
                    {round.issues.map((issue, i) => <li key={i} className={issue.level === 'hard' ? 'text-bad' : 'text-ink-2'}>
                      <span className="font-mono text-tag">{issue.code}</span> {issue.message}
                    </li>)}
                  </ul>
                </details>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export function GuardReport({ guard }: { guard: ReviewInputGuard }) {
  const shown = guard.flags.filter((flag) => flag.severity !== 'info' || flag.code === 'INPUT-COMPACTED');
  return (
    <div className="grid gap-1 text-meta">
      <span className="font-mono text-tag text-muted">Input size check · ~{guard.approxTokens} / {guard.budgetTokens} tokens · compaction: {guard.compaction}</span>
      {shown.map((flag) => (
        <span key={flag.code} role={flag.severity === 'warn' ? 'alert' : undefined} className={flag.severity === 'warn' ? 'text-wait' : 'text-ink-2'}>
          <span className="font-mono text-tag">{flag.code}</span> {flag.message}{flag.recordIds.length ? ` (${flag.recordIds.join(', ')})` : ''}
        </span>
      ))}
    </div>
  );
}
