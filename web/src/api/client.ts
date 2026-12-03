import type {
  CaseBrief, Finding, Job, LlmReviewArtifact, Providers, QuantumStatus, ReviewAnswer, RunBrief, RunDetail, RunHistory, StyleDecisionRequest,
  StyleDecisionResult, StyleStatus, User,
} from './types';

// Every call the UI makes to src/server/app.ts. A screen shows something wrong while the response
// is right: the screen. The response itself is wrong: server/app.ts.

/** A refused request: the HTTP status, the server's message and, for a 400, the field it blames. */
export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly field?: string) {
    super(message);
  }
}

/** Called when a request outside /api/auth/ answers 401: the session is gone. */
let onUnauthorized: (() => void) | null = null;
export const setUnauthorizedHandler = (handler: (() => void) | null) => {
  onUnauthorized = handler;
};
const checkSession = (path: string, status: number) => {
  if (status === 401 && !path.startsWith('/api/auth/')) onUnauthorized?.();
};

async function request<T>(path: string, init?: { body?: unknown }): Promise<T> {
  const res = await fetch(path, init?.body === undefined
    ? undefined
    : { method: 'POST', body: JSON.stringify(init.body), headers: { 'Content-Type': 'application/json' } });
  checkSession(path, res.status);
  const data = await res.json().catch(() => ({}));
  if (!res.ok && res.status !== 422) throw new ApiError(data?.error ?? `HTTP ${res.status}`, res.status, data?.field);
  return data as T;
}

const enc = encodeURIComponent;
const runBase = (caseName: string, run: string) => `/api/cases/${enc(caseName)}/runs/${enc(run)}`;

export const api = {
  auth: {
    providers: () => request<Providers>('/api/auth/providers'),
    /** Throws an ApiError with status 401 when nobody is signed in. */
    me: () => request<{ user: User }>('/api/auth/me'),
    signup: (body: { email: string; password: string; name?: string }) => request<{ user: User }>('/api/auth/signup', { body }),
    login: (body: { email: string; password: string }) => request<{ user: User }>('/api/auth/login', { body }),
    logout: () => request<{ ok: boolean }>('/api/auth/logout', { body: {} }),
    /** A page to navigate to, not a fetch: the server sends the browser on to GitHub. */
    githubUrl: '/api/auth/github',
  },
  /** `busy`: a job runs on the server, even when it is someone else's (then `job` is null). */
  cases: () => request<{ cases: CaseBrief[]; job: Job | null; external: string | null; busy?: boolean }>('/api/cases'),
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
    const url = `${runBase(caseName, run)}/files/${path.split('/').map(enc).join('/')}`;
    const res = await fetch(url);
    checkSession(url, res.status);
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${path}`);
    return (await res.json()) as T;
  },
  answer: (caseName: string, run: string, answers: { issueId: string; answer: string }[]) => request<{ answers: number }>(`${runBase(caseName, run)}/answers`, { body: { answers } }),
  review: (caseName: string, run: string, body: { revision: number; decision: 'accept' | 'reject'; comment: string }) =>
    request<{ ok: boolean; findings: Finding[] }>(`${runBase(caseName, run)}/reviews`, { body }),
  /** The guarded review loop on the local model; maxIterations 1-4 (default 3). */
  llmReview: (caseName: string, run: string, body: { revision: number; maxIterations?: number }) =>
    request<{ artifact: LlmReviewArtifact; error?: string }>(`${runBase(caseName, run)}/llm-review`, { body }),
  /** Builds the package on the server and puts it in Quantum Studio's inbox folder. */
  quantumHandoff: (caseName: string, run: string, body: { revision: number }) =>
    request<{ handoff: NonNullable<QuantumStatus['handoff']> }>(`${runBase(caseName, run)}/quantum-handoff`, { body }),
  quantumStatus: (caseName: string, run: string) => request<QuantumStatus>(`${runBase(caseName, run)}/quantum-status`),
  /** Stage 4.6 on the run's accepted revision: its profile, recommendation, answers and decisions. */
  style: (caseName: string, run: string) => request<StyleStatus>(`${runBase(caseName, run)}/style`),
  /** A new profile and recommendation; without `groups` the quanta are Quantum Studio's confirmed choice. Answers start empty. */
  computeStyle: (caseName: string, run: string, groups?: string[][]) =>
    request<StyleStatus>(`${runBase(caseName, run)}/style`, { body: groups ? { groups } : {} }),
  /** The whole list of review card answers; it replaces the one before. */
  answerStyle: (caseName: string, run: string, answers: ReviewAnswer[]) =>
    request<StyleStatus>(`${runBase(caseName, run)}/style/answers`, { body: { answers } }),
  /** A refused decision (422) comes back with ok false and its findings, not as an error. */
  decideStyle: (caseName: string, run: string, body: StyleDecisionRequest) =>
    request<StyleDecisionResult>(`${runBase(caseName, run)}/style/decision`, { body }),
  stopJob: () => request<{ stopped: boolean }>('/api/job/stop', { body: {} }),
  svgUrl: (caseName: string, run: string, version: string) => `${runBase(caseName, run)}/diagram.svg?v=${enc(version)}`,
  pumlUrl: (caseName: string, run: string) => `${runBase(caseName, run)}/diagram.puml`,
};
