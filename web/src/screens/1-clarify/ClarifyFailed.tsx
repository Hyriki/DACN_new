import { useState } from 'react';
import { api } from '../../api/client';
import { failureOf } from '../../layout/failure';
import { useRun } from '../../run/context';
import { Button, Sheet, Spinner } from '../../ui';

// Step 1 failed: no question was asked, so nothing here reads like a result. The reason in plain words, the raw
// error behind a details element, and the one way on: a new run of the same case (a clarify phase cannot be repeated).

export function ClarifyFailed() {
  const { detail, caseName } = useRun();
  const failure = failureOf(detail);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const start = async () => {
    setStarting(true);
    setError(null);
    try {
      const { run } = await api.startRun(caseName, false);
      window.location.hash = `/${encodeURIComponent(caseName)}/${encodeURIComponent(run)}`;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setStarting(false);
    }
  };

  return (
    <Sheet className="grid max-w-[760px] gap-3 border-bad px-[18px] py-4">
      <p className="m-0 text-lead font-semibold text-bad">{failure?.reason ?? 'Step 1 stopped on an error.'}</p>
      <p className="m-0 text-ink-2">
        No question was asked and no answer is recorded. Nothing after step 1 ran. Start a new run of <b className="text-ink">{caseName}</b> to
        ask the questions again; this run stays in the history as it is.
      </p>
      {failure && (
        <details>
          <summary className="cursor-pointer text-meta font-semibold">Error details{failure.code ? ` · ${failure.code}` : ''}</summary>
          <p className="m-0 mt-1.5 break-words font-mono text-meta text-ink-2">{failure.message}</p>
        </details>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="accent" disabled={starting || detail.job !== null} onClick={() => void start()}>
          {starting && <Spinner />}Start a new run of {caseName} <span aria-hidden>→</span>
        </Button>
        <a href={`#/${encodeURIComponent(caseName)}/new`} className="text-meta">or pick another input</a>
      </div>
      {error && <p role="alert" className="m-0 text-meta text-bad">{error}</p>}
    </Sheet>
  );
}
