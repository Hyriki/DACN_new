import type { Finding } from '../../contracts/finding.js';
import type { ReasoningEffort } from '../../llm/config.js';
import type { CountRecord, LlmPartition, Preferences, QuantumProblem, Ranking } from './contract.js';

// STUB: the two LLM calls of stage 4.5 are written in a parallel task with exactly this API; this
// file only lets the pipeline compile and is replaced at merge. Both return empty results.

export interface QuantumRequirement { id: string; kind: 'FR' | 'NFR' | 'CONSTRAINT'; text: string; componentIds: string[] }

export interface QuantumContext {
  problem: QuantumProblem;
  requirements: QuantumRequirement[];
  preferences: Preferences;
  ranking: Ranking;
  previousRound: { round: number; feedback: string; leaderGroups: string[][] } | null;
}

export interface QuantumLlmOptions { artefactDir: string; sample?: number; reasoningEffort?: ReasoningEffort; useCache?: boolean }

export async function proposePartitions(
  _ctx: QuantumContext, _options: QuantumLlmOptions, _deps?: unknown,
): Promise<{ proposals: LlmPartition[]; findings: Finding[]; usage: unknown[] }> {
  return { proposals: [], findings: [], usage: [] };
}

export async function proposeCounts(
  _ctx: QuantumContext & { leaderCount: number }, _options: QuantumLlmOptions, _deps?: unknown,
): Promise<{ record: CountRecord | null; findings: Finding[]; usage: unknown[] }> {
  return { record: null, findings: [], usage: [] };
}
