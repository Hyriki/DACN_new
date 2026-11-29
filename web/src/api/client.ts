import type { CaseBrief, Finding, Job, RunBrief, RunDetail, RunHistory } from './types';

// Every call the UI makes to src/server/app.ts. A screen shows something wrong while the response
// is right: the screen. The response itself is wrong: server/app.ts.

async function request<T>(path: string, init?: { body?: unknown }): Promise<T> {
  const res = await fetch(path, init?.body === undefined
    ? undefined
    : { method: 'POST', body: JSON.stringify(init.body), headers: { 'Content-Type': 'application/json' } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok && res.status !== 422) throw new Error(data?.error ?? `HTTP ${res.status}`);
  return data as T;
}

const enc = encodeURIComponent;
const runBase = (caseName: string, run: string) => `/api/cases/${enc(caseName)}/runs/${enc(run)}`;

export const api = {
  cases: () => request<{ cases: CaseBrief[]; job: Job | null; external: string | null }>('/api/cases'),
  /** cases/<case>/input.json as it is on disk. */
  caseInput: (caseName: string) => request<unknown>(`/api/cases/${enc(caseName)}/input`),
  /** Step 0 on a candidate input; nothing is written. */
  checkInput: (input: unknown) => request<{ ok: boolean; findings: Finding[] }>('/api/check-input', { body: { input } }),
  /** Writes a new case once. `error` is set when step 0 blocks it (422); other refusals throw. */
  addCase: (name: string, input: unknown) => request<{ name?: string; error?: string; findings: Finding[] }>('/api/cases', { body: { name, input } }),
  runs: (caseName: string) => request<{ runs: RunBrief[] }>(`/api/cases/${enc(caseName)}/runs`),
  /** Every run of the case with its cost and what it produced, for the history screen. */
  history: (caseName: string) => request<{ runs: RunHistory[] }>(`/api/cases/${enc(caseName)}/history`),
  /** useCache false: every LLM call is new (run-case --fresh); true replays cached responses. */
  startRun: (caseName: string, useCache: boolean) => request<{ run: string }>(`/api/cases/${enc(caseName)}/runs`, { body: { useCache } }),
  run: (caseName: string, run: string) => request<RunDetail>(runBase(caseName, run)),
  /** A JSON artefact of the run, e.g. '5-interactions/rev-1/output.json'; null when the step did not write it. */
  file: async <T,>(caseName: string, run: string, path: string): Promise<T | null> => {
    const res = await fetch(`${runBase(caseName, run)}/files/${path.split('/').map(enc).join('/')}`);
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${path}`);
    return (await res.json()) as T;
  },
  answer: (caseName: string, run: string, answers: { issueId: string; answer: string }[]) => request<{ answers: number }>(`${runBase(caseName, run)}/answers`, { body: { answers } }),
  review: (caseName: string, run: string, body: { revision: number; decision: 'accept' | 'reject'; comment: string }) =>
    request<{ ok: boolean; findings: Finding[] }>(`${runBase(caseName, run)}/reviews`, { body }),
  stopJob: () => request<{ stopped: boolean }>('/api/job/stop', { body: {} }),
  svgUrl: (caseName: string, run: string, version: string) => `${runBase(caseName, run)}/diagram.svg?v=${enc(version)}`,
  pumlUrl: (caseName: string, run: string) => `${runBase(caseName, run)}/diagram.puml`,
};
