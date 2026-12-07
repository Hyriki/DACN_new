import { useCallback, useEffect, useState } from 'react';
import { ApiError, api } from '../../api/client';
import type { Finding, ReviewAnswer, StyleDecisionRequest, StyleStatus } from '../../api/types';
import { useRun } from '../../run/context';
import { useLatest } from '../../ui/latest';

// Stage 4.6 data: GET .../style when the screen opens and whenever the run's revision or reviews change,
// and the three actions. Each action answers with the new status (and calls `onChanged`: 4.7 and 4.8 read the
// 4.6 decision, so the track fetches them again); no polling, the server computes at once. Answers that come back
// out of order are dropped (ui/latest.ts): a slow GET never overwrites an action's answer.

export type StyleAction = 'compute' | 'answers' | 'decision';

/** A refused or failed action: which one, the server's message, and its HTTP status (409: refused). */
export interface ActionError { action: StyleAction; message: string; status: number | null }

export function useStyle(onChanged: () => void = () => undefined) {
  const { caseName, run, detail } = useRun();
  const [status, setStatus] = useState<StyleStatus | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState<StyleAction | null>(null);
  const [error, setError] = useState<ActionError | null>(null);
  /** Findings of the last decision; on a refusal (422) they say why. */
  const [decisionFindings, setDecisionFindings] = useState<Finding[]>([]);
  const revision = detail.model?.revision ?? null;
  const reviews = detail.reviews.length;
  const latest = useLatest();

  useEffect(() => {
    const apply = latest.begin();
    setLoadError(null);
    api.style(caseName, run)
      .then((next) => apply(() => setStatus(next)))
      .catch((cause: unknown) => apply(() => setLoadError(cause instanceof Error ? cause.message : String(cause))));
  }, [caseName, run, revision, reviews, latest]);

  const act = useCallback(async <T,>(action: StyleAction, call: () => Promise<T>, done: (result: T) => void): Promise<boolean> => {
    setBusy(action);
    setError(null);
    try {
      const result = await call();
      latest.now(() => done(result));
      onChanged();
      return true;
    } catch (cause) {
      setError({ action, message: cause instanceof Error ? cause.message : String(cause), status: cause instanceof ApiError ? cause.status : null });
      return false;
    } finally {
      setBusy(null);
    }
  }, [onChanged, latest]);

  const compute = (groups?: string[][]) => act('compute', () => api.computeStyle(caseName, run, groups), (next) => {
    setStatus(next);
    setDecisionFindings([]);
  });
  const saveAnswers = (answers: ReviewAnswer[]) => act('answers', () => api.answerStyle(caseName, run, answers), setStatus);
  const decide = (body: StyleDecisionRequest) => act('decision', () => api.decideStyle(caseName, run, body), (result) => {
    setDecisionFindings(result.findings ?? []);
    if (result.status) setStatus(result.status);
    if (!result.ok) throw new Error('The decision was refused; see the findings below.');
  });

  return { status, loadError, busy, error, decisionFindings, compute, saveAnswers, decide, running: detail.state === 'running' };
}
