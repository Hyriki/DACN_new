import { useEffect, useState } from 'react';
import { Spinner } from '../../ui';
import type { QuantumAction, QuantumActions } from './useQuantum';

/** 502 and 503 messages already say that the model failed; nothing was recorded and the call can be tried again. */
const REFUSED: Record<number, string> = { 409: 'Refused', 400: 'Not accepted' };

/** Under an action's button: a running clock while it runs (`slow` says how long it may take), else its error. */
export function ActionNote({ q, action, slow }: { q: QuantumActions; action: QuantumAction; slow?: string }) {
  const running = q.busy === action;
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    if (!running) return;
    setSeconds(0);
    const timer = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [running]);

  if (running) {
    return (
      <p role="status" className="m-0 flex items-center gap-2 text-meta text-ink-2">
        <Spinner /> Working… {seconds} s{slow ? ` (usually ${slow})` : ''}
      </p>
    );
  }
  const error = q.error?.action === action ? q.error : null;
  if (!error) return null;
  const head = error.status !== null ? REFUSED[error.status] : null;
  const retry = error.status === 502 || error.status === 503 ? ' Nothing was recorded; try again.' : '';
  return <p role="alert" className="m-0 border-l-2 border-bad pl-2 text-meta text-bad">{head ? `${head}: ` : ''}{error.message}{retry}</p>;
}
