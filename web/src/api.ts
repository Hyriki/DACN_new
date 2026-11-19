// Client for src/server/app.ts. The server returns the run's artefacts as they are on disk,
// so every field below is read defensively by the views.

export type RunState = 'running' | 'awaiting_answers' | 'done' | 'failed' | 'interrupted';
export type Severity = 'blocking' | 'warning' | 'info';
export type Basis = 'explicit' | 'inferred' | 'unknown';

export interface Job { caseName: string; runId: string; phase: 'clarify' | 'build'; startedAt: string }
export interface CaseBrief { name: string; title: string; requirements: number; runs: number }
export interface RunBrief { run: string; state: RunState; phase: string; startedAt: string | null; revision: number | null; stopped: string | null; decision: 'accept' | 'reject' | null }

export interface Row { step: string; ok: boolean; summary: string; calls: number; findings: string; prompt: number; completion: number; reasoning: number | null; ms: number }
export interface Finding { ruleId: string; severity: Severity; path: string; message: string; recordId?: string }
export interface Source { requirementId: string; criterionIndex: number | null }

// Step 0
export interface Requirement { id: string; title?: string; text: string; priority: string | null; acceptance_criteria: string[] }
export interface SystemInput {
  title: string;
  context?: string;
  actors?: string[];
  functional_requirements: Requirement[];
  non_functional_requirements: Requirement[];
  constraints: Requirement[];
  design_preferences?: { metric_priorities?: string[] };
}

// Step 1
export interface Issue { id: string; kind: string; requirementIds: string[]; summary: string; affects: string; question: string | null; neededBy: string }
export interface Answer { question: string; requirementIds: string[]; answer: string }

// Step 2
export interface Operation { id: string; name: string; actors: string[]; sources: Source[]; reads: string[]; writes: string[]; ruleIds: string[]; workflowIds: string[]; basis: Basis }
export interface DataRecord { id: string; name: string; readBy: string[]; writtenBy: string[] }
export interface Rule { id: string; text: string; operationIds: string[] }
export interface Workflow { id: string; name: string; operationIds: string[]; steps: string[]; conditions: string[]; exceptions: string[]; sources: Source[] }
export interface WorkflowAnalysis { operations: Operation[]; data: DataRecord[]; rules: Rule[]; workflows: Workflow[] }

// Steps 3-7
export interface Responsibility { id: string; text: string; sourceRequirementIds: string[]; basis: Basis }
export interface Component { id: string; name: string; kind: string; purpose: string; responsibilities: Responsibility[]; boundaryRationale: string | null; operationIds?: string[] }
export interface Relationship { id: string; from: string; to: string; capability: string; sourceRequirementIds: string[]; basis: Basis; rationale: string | null; operationIds?: string[]; workflowIds?: string[] }
export interface Mapping { id: string; target: Source; status: string; primaryResponsibilityIds: string[]; supportingResponsibilityIds: string[]; componentIds: string[]; uncovered: string | null }
export interface Coverage { targets: number; mapped: number; unmapped: number; covered: number; partial: number; notCovered: number; systemWide: number; unknown: number; criterionTargets: number; criterionCovered: number }
export interface MappingOutput { mappings: Mapping[]; unmapped: unknown[]; coverage: Coverage }
export interface Scenario { id: string; name: string; workflowId: string | null; kind: string; sources: Source[]; componentIds: string[]; relationshipIds: string[]; walkthrough: string; status: string; uncovered: string | null; assumptions: string[] }
export interface Concern { id: string; kind: string; componentIds: string[]; responsibilityIds: string[]; sourceRequirementIds: string[]; description: string }
export interface InteractionsOutput { relationships: Relationship[]; scenarios: Scenario[]; concerns: Concern[] }
export interface Characteristic { id: string; quality: string; name: string; sourceRequirementIds: string[]; operationIds: string[]; componentIds: string[]; priority: string | null; goal: string; conditions: string | null; architectural: boolean; effect: string; verification: string | null; question: string | null }
export interface Proposal { id: string; componentId: string; operationIds: string[]; targetComponentId: string | null; characteristicIds: string[]; reason: string; benefit: string; tradeoffs: string[]; assumptions: string[] }
export interface CharacteristicsOutput { characteristics: Characteristic[]; proposals: Proposal[] }
export interface IssueRecord { id: string; source: string; text: string }
export interface Change { id: string; kind: string; subjectIds: string[]; reason: string; issueIds: string[] }
export interface BaQuestion { issueId: string; issueText: string; question: string }
export interface RestructureOutput {
  model: { revision: number; components: Component[]; relationships: Relationship[] };
  mapping: MappingOutput;
  issues: IssueRecord[];
  changes: Change[];
  openIssueIds: string[];
  questions?: BaQuestion[];
}

export interface Model { revision: number; stopped: string; openIssueIds: string[]; components: Component[]; relationships: Relationship[] }
export interface Review { id: string; revision: number; decision: 'accept' | 'reject'; comment: string | null; reviewedAt: string; stopped: string; openIssueIds: string[] }

export interface RunDetail extends RunBrief {
  summary: { phase?: string; status?: string; useCache?: boolean; rows: Row[]; loop: { stopped: string; revision: number; openIssueIds: string[] } | null } | null;
  issues: Issue[];
  answers: Answer[] | null;
  model: Model | null;
  hasSvg: boolean;
  findings: { step: string; findings: Finding[] }[];
  package: { revision: number; rendered: boolean; stopped: string; openIssueIds: string[] } | null;
  reviews: Review[];
  log: string;
  job: Job | null;
}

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
  runs: (caseName: string) => request<{ runs: RunBrief[] }>(`/api/cases/${enc(caseName)}/runs`),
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
