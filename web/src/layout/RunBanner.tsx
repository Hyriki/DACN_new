import { useState } from 'react';
import { api } from '../api/client';
import { nextStep } from '../pipeline/status';
import { stepMeta } from '../pipeline/steps';
import { useRun } from '../run/context';
import { Button, Spinner } from '../ui';
import { failureOf } from './failure';

// The band under the track: which step a running run is on (with its log and a stop button), or
// why a run stopped without finishing. Nothing for a run that is done or waiting.

export function RunBanner() {
  const { detail } = useRun();
  if (detail.state === 'running') return <Running />;
  const failure = failureOf(detail);
  if (!failure) return null;
  return (
    <div role="alert" className="flex-none border-b border-bad bg-bad-soft px-4 py-2.5 sm:px-7">
      <p className="m-0 font-semibold text-bad">{failure.title}</p>
      <p className="m-0 mt-0.5 break-words font-mono text-meta text-ink">{failure.message}</p>
      {failure.hint && <p className="m-0 mt-1 text-ink-2">{failure.hint}</p>}
    </div>
  );
}

function Running() {
  const { detail, reload } = useRun();
  const [log, setLog] = useState(false);
  const key = nextStep(detail);
  const meta = key ? stepMeta(key) : undefined;
  const stop = async () => {
    await api.stopJob();
    await reload();
  };
  return (
    <div className="flex-none border-b border-line bg-accent-soft px-4 py-2 sm:px-7">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
        <span className="inline-flex items-center gap-2 font-semibold text-accent">
          <Spinner />Running{meta ? ` step ${meta.n} · ${meta.short}` : ''}
        </span>
        <span className="text-ink-2">
          {meta?.llm ? 'Waiting for the LLM; the screen updates when the step is written.' : 'The screen updates when the step is written.'}
        </span>
        <span className="ml-auto flex gap-2">
          <Button size="sm" variant="quiet" aria-pressed={log} onClick={() => setLog(!log)}>{log ? 'Hide log' : 'Show log'}</Button>
          {detail.job && <Button size="sm" onClick={stop}>Stop</Button>}
        </span>
      </div>
      {log && (
        <pre className="mb-1 mt-2 max-h-52 overflow-auto border border-line bg-sheet p-3 font-mono text-tag text-ink-2">
          {detail.log || 'No log lines yet.'}
        </pre>
      )}
    </div>
  );
}
