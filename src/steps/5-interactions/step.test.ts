import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import type { AnsweredClarification } from '../../contracts/clarification.js';
import { ComponentsOutput } from '../../contracts/components.js';
import { Finding } from '../../contracts/finding.js';
import { SystemInput } from '../../contracts/input.js';
import { ConcernKind, ConcernRecord, InteractionRecord, InteractionsOutput, ScenarioKind, ScenarioRecord, ScenarioStatus } from '../../contracts/interactions.js';
import { ASSUMED_ANSWERS_RULE, ASSUMED_ANSWERS_TITLE } from '../../contracts/glossary.js';
import { MappingOutput } from '../../contracts/mapping.js';
import { WorkflowAnalysis } from '../../contracts/workflows.js';
import { toProviderSchema } from '../../llm/schema.js';
import type { StructuredCall, StructuredResult } from '../../llm/structured.js';
import { buildConcernsSchema, buildRelationshipsSchema, buildScenariosSchema, buildSourceTable, sourceKey } from './contract.js';
import { normalizeConcern, normalizeConcerns, normalizeRelationship, normalizeRelationships, normalizeScenario, normalizeScenarios } from './normalize.js';
import { buildConcernsMessages, buildRelationshipsMessages, buildScenariosMessages } from './prompt.js';
import { checkGraph, RULES } from './rules.js';
import { analyseInteractions } from './step.js';

const readJson = (path: string): any => JSON.parse(readFileSync(new URL(`../../../cases/${path}`, import.meta.url), 'utf8'));
const clinic = SystemInput.parse(readJson('clinic/input.json'));
const mamaCrm = SystemInput.parse(readJson('mama-crm/input.json'));
const answered: AnsweredClarification[] = readJson('clinic/answers.json').answers;
const analysis = WorkflowAnalysis.parse(readJson('clinic/gold/2-workflows.json').analysis);
const components = ComponentsOutput.parse(readJson('clinic/gold/3-components.json').output);
const mapping = MappingOutput.parse(readJson('clinic/gold/4-mapping.json').output);
const mamaAnalysis = WorkflowAnalysis.parse(readJson('mama-crm/gold/2-workflows.json').analysis);
const mamaComponents = ComponentsOutput.parse(readJson('mama-crm/gold/3-components.json').output);
const mamaMapping = MappingOutput.parse(readJson('mama-crm/gold/4-mapping.json').output);
const gold = InteractionsOutput.parse(readJson('clinic/gold/5-interactions.json').output);

const USAGE = { promptTokens: 100, completionTokens: 40, totalTokens: 140, reasoningTokens: 25, cachedTokens: null };
const CLINIC_KEYS = ['R1', 'R1#1', 'R1#2', 'R2', 'R2#1', 'R2#2', 'R3', 'R3#1', 'R3#2', 'R4', 'R4#1', 'R4#2', 'R5', 'R5#1', 'R5#2'];
const requirementsOf = (input: SystemInput) => [...input.functional_requirements, ...input.non_functional_requirements, ...input.constraints];
const REQ_IDS = requirementsOf(clinic).map((r) => r.id);
const COMP_IDS = components.components.map((c) => c.id);
const OP_IDS = analysis.operations.map((o) => o.id);
const WF_IDS = analysis.workflows.map((w) => w.id);
const RESP_IDS = components.components.flatMap((c) => c.responsibilities.map((r) => r.id));

function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null) {
    for (const v of Object.values(value)) deepFreeze(v);
    Object.freeze(value);
  }
  return value;
}
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value));
const keyOf = (ref: { requirementId: string; criterionIndex: number | null }) => sourceKey(ref.requirementId, ref.criterionIndex);

// The gold output as the LLM would answer it.
const goldAnswers = {
  relationships: {
    relationships: gold.relationships.map((r) => ({ from: r.from, to: r.to, capability: r.capability, operationIds: r.operationIds, requirementIds: r.sourceRequirementIds, basis: r.basis, mode: r.mode, rationale: r.rationale })),
  },
  scenarios: {
    scenarios: gold.scenarios.map((s) => ({
      name: s.name,
      workflowId: s.workflowId,
      kind: s.kind,
      sources: s.sources.map(keyOf),
      componentIds: s.componentIds,
      walkthrough: s.walkthrough,
      status: s.status,
      uncovered: s.uncovered,
      assumptions: s.assumptions,
    })),
  },
  concerns: { concerns: gold.concerns.map((c) => ({ kind: c.kind, componentIds: c.componentIds, responsibilityIds: c.responsibilityIds, requirementIds: c.sourceRequirementIds, description: c.description })) },
};

const relRec = (o: Record<string, unknown> = {}) => ({ from: 'C3', to: 'C2', capability: 'kiểm tra quyền', operationIds: ['OP3'], requirementIds: ['R4'], basis: 'inferred', mode: 'sync', rationale: 'Vì R4.', ...o });
const scRec = (o: Record<string, unknown> = {}) => ({
  name: 'Xem dữ liệu',
  workflowId: 'W3',
  kind: 'normal',
  sources: ['R4'],
  componentIds: ['C3', 'C2'],
  walkthrough: 'Tra cứu dữ liệu nhờ Kiểm soát truy cập.',
  status: 'covered',
  uncovered: null,
  assumptions: [],
  ...o,
});
const cnRec = (o: Record<string, unknown> = {}) => ({ kind: 'missing_responsibility', componentIds: ['C1'], responsibilityIds: [], requirementIds: ['R2'], description: 'Thiếu quyền hủy.', ...o });
const rels = (...records: unknown[]) => ({ relationships: records });
const scs = (...records: unknown[]) => ({ scenarios: records });
const cns = (...records: unknown[]) => ({ concerns: records });

type Entry = Record<string, unknown> | 'fail';
type Script = Partial<Record<'relationships' | 'scenarios' | 'concerns', Entry>>;
interface FakeOptions {
  findings?: Finding[];
  writeFiles?: boolean;
  track?: { inFlight: number; max: number };
}

/** Fake callStructured answering by call name; a missing name gets the gold answer, 'fail' is a timeout. */
function fakeLlm(script: Script = {}, options: FakeOptions = {}) {
  const calls: StructuredCall[] = [];
  const callStructured = async (call: StructuredCall): Promise<StructuredResult> => {
    calls.push(call);
    const name = call.name as keyof typeof goldAnswers;
    const entry = script[name] ?? goldAnswers[name];
    if (options.track) {
      options.track.inFlight++;
      options.track.max = Math.max(options.track.max, options.track.inFlight);
      await new Promise((resolve) => setTimeout(resolve, 1));
      options.track.inFlight--;
    }
    if (options.writeFiles) {
      mkdirSync(call.artefactDir, { recursive: true });
      writeFileSync(join(call.artefactDir, 'raw.json'), JSON.stringify(entry));
    }
    if (entry === 'fail') {
      return { ok: false, findings: [{ ruleId: 'LLM-TIMEOUT', severity: 'blocking', path: '', message: 'Timed out.' }], usage: USAGE, latencyMs: 5, attempts: 1, cached: false };
    }
    return { ok: true, data: entry, findings: options.findings ?? [], usage: USAGE, latencyMs: 5, attempts: 1, cached: false };
  };
  return { calls, deps: { callStructured } };
}

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'interactions-'));
});

const byRule = (findings: Finding[], ruleId: string) => findings.filter((f) => f.ruleId === ruleId);
const readOut = (name: string, from = dir) => JSON.parse(readFileSync(join(from, name), 'utf8'));
const run = (script: Script = {}, extra: Record<string, unknown> = {}, fakeOptions: FakeOptions = {}) => {
  const fake = fakeLlm(script, fakeOptions);
  return analyseInteractions(clinic, analysis, components, mapping, { answered, artefactDir: dir, ...extra }, fake.deps).then((result) => ({ result, calls: fake.calls }));
};
const enumOf = (call: StructuredCall, list: string, field: string) => {
  const p = (toProviderSchema(call.schema) as any).properties[list].items.properties[field];
  return p.items?.enum ?? p.enum;
};

// ---------------------------------------------------------------------------
describe('contracts/interactions.ts', () => {
  it('parses the gold records and rejects an extra field', () => {
    expect(InteractionRecord.safeParse(gold.relationships[0]).success).toBe(true);
    expect(ScenarioRecord.safeParse(gold.scenarios[0]).success).toBe(true);
    expect(ConcernRecord.safeParse(gold.concerns[0]).success).toBe(true);
    expect(InteractionRecord.safeParse({ ...gold.relationships[0], extra: 1 }).success).toBe(false);
    expect(ScenarioRecord.safeParse({ ...gold.scenarios[0], extra: 1 }).success).toBe(false);
    expect(ConcernRecord.safeParse({ ...gold.concerns[0], extra: 1 }).success).toBe(false);
  });

  it.each(['', '  '])('rejects blank text %j', (blank) => {
    expect(ScenarioRecord.safeParse({ ...gold.scenarios[0], walkthrough: blank }).success).toBe(false);
    expect(ScenarioRecord.safeParse({ ...gold.scenarios[0], uncovered: blank }).success).toBe(false);
    expect(ScenarioRecord.safeParse({ ...gold.scenarios[0], assumptions: [blank] }).success).toBe(false);
    expect(ConcernRecord.safeParse({ ...gold.concerns[0], description: blank }).success).toBe(false);
  });

  it('every enum has unknown', () => {
    for (const e of [ScenarioKind, ScenarioStatus, ConcernKind]) expect(e.options).toContain('unknown');
  });

  it('InteractionsOutput parses empty lists', () => {
    expect(InteractionsOutput.safeParse({ relationships: [], scenarios: [], concerns: [] }).success).toBe(true);
  });

  it('imports only zod, ./model.js and ./workflows.js', () => {
    const text = readFileSync(new URL('../../contracts/interactions.ts', import.meta.url), 'utf8');
    expect([...text.matchAll(/(?:from|import)\s*['"]([^'"]+)['"]/g)].map((m) => m[1]).sort()).toEqual(['./model.js', './workflows.js', 'zod']);
  });
});

// ---------------------------------------------------------------------------
describe('contract.ts', () => {
  it('sourceKey and buildSourceTable', () => {
    expect(sourceKey('R1', null)).toBe('R1');
    expect(sourceKey('R1', 0)).toBe('R1#1');
    const table = buildSourceTable(clinic);
    expect(table.keys).toEqual(CLINIC_KEYS);
    expect(table.refs.get('R2#2')).toEqual({ requirementId: 'R2', criterionIndex: 1 });
    expect(buildSourceTable(mamaCrm).keys).toEqual(requirementsOf(mamaCrm).map((r) => r.id));
  });

  it('relationships provider schema', () => {
    const item = (toProviderSchema(buildRelationshipsSchema(COMP_IDS, OP_IDS, REQ_IDS)) as any).properties.relationships.items;
    expect([...item.required].sort()).toEqual(['basis', 'capability', 'from', 'mode', 'operationIds', 'rationale', 'requirementIds', 'to']);
    expect(item.properties.from.enum).toEqual(COMP_IDS);
    expect(item.properties.to.enum).toEqual(COMP_IDS);
    expect(item.properties.operationIds.items.enum).toEqual(OP_IDS);
    expect(item.properties.requirementIds.items.enum).toEqual(REQ_IDS);
    expect(item.properties.basis.enum).toEqual(['explicit', 'inferred', 'unknown']);
    expect(item.properties.mode).toEqual({ type: 'string', enum: ['sync', 'async', 'unknown'] });
  });

  it('scenarios provider schema: unknown not offered, workflowId offers none in place of null', () => {
    const item = (toProviderSchema(buildScenariosSchema(WF_IDS, CLINIC_KEYS, COMP_IDS)) as any).properties.scenarios.items;
    expect([...item.required].sort()).toEqual(['assumptions', 'componentIds', 'kind', 'name', 'sources', 'status', 'uncovered', 'walkthrough', 'workflowId']);
    // A nullable enum is rejected by Claude (HTTP 400, run 2026-11-18T16-30-51-202Z).
    expect(item.properties.workflowId).toEqual({ type: 'string', enum: [...WF_IDS, 'none'] });
    expect(item.properties.kind.enum).toEqual(['normal', 'exception']);
    expect(item.properties.status.enum).toEqual(['covered', 'partial', 'not_covered']);
    expect(item.properties.sources.items.enum).toEqual(CLINIC_KEYS);
    expect(item.properties.componentIds.items.enum).toEqual(COMP_IDS);
    expect(item.properties.uncovered).toEqual({ type: ['string', 'null'] });
  });

  it('scenarios provider schema without workflows: workflowId offers only none', () => {
    const item = (toProviderSchema(buildScenariosSchema([], CLINIC_KEYS, COMP_IDS)) as any).properties.scenarios.items;
    expect(item.properties.workflowId).toEqual({ type: 'string', enum: ['none'] });
  });

  it('concerns provider schema', () => {
    const item = (toProviderSchema(buildConcernsSchema(COMP_IDS, RESP_IDS, REQ_IDS)) as any).properties.concerns.items;
    expect([...item.required].sort()).toEqual(['componentIds', 'description', 'kind', 'requirementIds', 'responsibilityIds']);
    expect(item.properties.kind.enum).toEqual(['missing_responsibility', 'overlapping_responsibility', 'too_broad', 'too_narrow', 'missing_interaction']);
    expect(item.properties.responsibilityIds.items.enum).toEqual(RESP_IDS);
  });

  it('mama-crm schemas build', () => {
    const comps = mamaComponents.components.map((c) => c.id);
    expect(() => toProviderSchema(buildRelationshipsSchema(comps, mamaAnalysis.operations.map((o) => o.id), requirementsOf(mamaCrm).map((r) => r.id)))).not.toThrow();
    expect(() => toProviderSchema(buildScenariosSchema(mamaAnalysis.workflows.map((w) => w.id), buildSourceTable(mamaCrm).keys, comps))).not.toThrow();
  });

  it('zod schemas reject ids outside the lists', () => {
    expect(buildRelationshipsSchema(COMP_IDS, OP_IDS, REQ_IDS).safeParse(rels(relRec())).success).toBe(true);
    expect(buildRelationshipsSchema(COMP_IDS, OP_IDS, REQ_IDS).safeParse(rels(relRec({ to: 'C9' }))).success).toBe(false);
    expect(buildScenariosSchema(WF_IDS, CLINIC_KEYS, COMP_IDS).safeParse(scs(scRec())).success).toBe(true);
    expect(buildScenariosSchema(WF_IDS, CLINIC_KEYS, COMP_IDS).safeParse(scs(scRec({ workflowId: 'none' }))).success).toBe(true);
    expect(buildScenariosSchema(WF_IDS, CLINIC_KEYS, COMP_IDS).safeParse(scs(scRec({ workflowId: null }))).success).toBe(false);
    expect(buildScenariosSchema(WF_IDS, CLINIC_KEYS, COMP_IDS).safeParse(scs(scRec({ status: 'unknown' }))).success).toBe(false);
    expect(buildConcernsSchema(COMP_IDS, RESP_IDS, REQ_IDS).safeParse(cns(cnRec({ responsibilityIds: ['C9.R1'] }))).success).toBe(false);
  });
});

// ---------------------------------------------------------------------------
describe('prompt.ts', () => {
  const first = buildRelationshipsMessages(clinic, { answered }, analysis, components);
  const second = buildScenariosMessages(clinic, { answered }, analysis, components, gold.relationships);
  const third = buildConcernsMessages(clinic, { answered }, analysis, components, mapping, gold.relationships, gold.scenarios);
  const all = [first, second, third];
  const headingsOf = (text: string) => text.split('\n').filter((l) => l.startsWith('## '));
  const INPUT_HEADINGS = ['## Context', '## Actors', '## Functional requirements', '## Non-functional requirements', '## Constraints', '## Operating conditions', '## Questions already answered by the Solution Architect', '## Operations', '## Workflows', '## Components'];

  it('returns system then user', () => {
    for (const m of all) expect(m.map((x) => x.role)).toEqual(['system', 'user']);
  });

  it('shows the whole input with criterion keys, the answers, operations, workflows and components', () => {
    for (const [, user] of all.map((m) => [m[0]!.content, m[1]!.content])) {
      expect(user!.startsWith(`# ${clinic.title}`)).toBe(true);
      for (const r of requirementsOf(clinic)) {
        expect(user).toContain(`[${r.id}]`);
        expect(user).toContain(r.text);
        r.acceptance_criteria.forEach((c, i) => expect(user).toContain(`[${sourceKey(r.id, i)}] ${c}`));
      }
      for (const a of answered) expect(user).toContain(a.answer);
      for (const o of analysis.operations) expect(user).toContain(`[${o.id}] ${o.name}`);
      for (const w of analysis.workflows) expect(user).toContain(`[${w.id}] ${w.name}`);
      for (const rule of analysis.rules) expect(user).toContain(rule.text);
      for (const c of components.components) {
        expect(user).toContain(`[${c.id}] ${c.name}`);
        for (const r of c.responsibilities) expect(user).toContain(`[${r.id}] ${r.text}`);
      }
    }
  });

  it('headings come in order and Output language is last', () => {
    expect(headingsOf(first[1]!.content)).toEqual([...INPUT_HEADINGS, '## Output language']);
    expect(headingsOf(second[1]!.content)).toEqual([...INPUT_HEADINGS, '## Dependencies', '## Output language']);
    expect(headingsOf(third[1]!.content)).toEqual([...INPUT_HEADINGS, '## Dependencies', '## Scenario walkthrough', '## Uncovered obligations of the requirement mapping', '## Output language']);
    for (const m of all) expect(m[1]!.content.slice(m[1]!.content.lastIndexOf('## Output language'))).toContain(`"${clinic.functional_requirements[0]!.text}"`);
  });

  it('dependencies, scenarios and uncovered obligations are shown', () => {
    for (const user of [second[1]!.content, third[1]!.content]) {
      for (const r of gold.relationships) {
        expect(user).toContain(`[${r.id}]`);
        expect(user).toContain(r.capability);
      }
      expect(user).toContain('Tra cứu dữ liệu (C3) depends on Kiểm soát truy cập (C2)');
    }
    const user = third[1]!.content;
    for (const s of gold.scenarios) {
      expect(user).toContain(`[${s.id}] ${s.name}`);
      expect(user).toContain(s.walkthrough);
    }
    expect(user).toContain(`- [R2] partial: ${mapping.mappings.find((m) => m.target.requirementId === 'R2' && m.target.criterionIndex === null)!.uncovered}`);
    expect(user).not.toContain('- [R1] covered');
  });

  it('assumed answers get their own section right after the Solution Architect answers in all three calls', () => {
    const assumed: AnsweredClarification[] = [{ question: 'Ai tạo slot khám?', requirementIds: ['R1'], answer: 'Nhân viên phòng khám tạo slot.' }];
    const given = { answered, assumed };
    const withAssumed = [
      buildRelationshipsMessages(clinic, given, analysis, components),
      buildScenariosMessages(clinic, given, analysis, components, gold.relationships),
      buildConcernsMessages(clinic, given, analysis, components, mapping, gold.relationships, gold.scenarios),
    ];
    const heading = `## ${ASSUMED_ANSWERS_TITLE}`;
    for (const m of withAssumed) {
      const headings = headingsOf(m[1]!.content);
      expect(headings[headings.indexOf('## Questions already answered by the Solution Architect') + 1]).toBe(heading);
      expect(m[1]!.content).toContain(`${heading}\n1. [R1] Question: Ai tạo slot khám?\n   Answer: Nhân viên phòng khám tạo slot.`);
    }
    for (const m of all) expect(m[1]!.content).not.toContain(heading);
  });

  it('system prompts say how to read assumed answers: basis unknown for dependencies, not stated by the Solution Architect elsewhere', () => {
    expect(first[0]!.content).toContain(ASSUMED_ANSWERS_RULE.basis);
    for (const m of [second, third]) expect(m[0]!.content).toContain(ASSUMED_ANSWERS_RULE.plain);
    for (const m of all) expect(m[0]!.content).toContain("treat the Solution Architect's answers as part of the input");
  });

  it('the step passes assumed answers to every call and writes them into input.json', async () => {
    const assumed: AnsweredClarification[] = [{ question: 'Ai tạo slot khám?', requirementIds: ['R1'], answer: 'Nhân viên phòng khám tạo slot.' }];
    const { calls } = await run({}, { assumed });
    expect(calls.length).toBeGreaterThan(0);
    for (const c of calls) expect(c.messages[1]!.content).toContain(`## ${ASSUMED_ANSWERS_TITLE}`);
    expect(readOut('input.json').assumed).toEqual(assumed);
  });

  it('an empty dependency list shows (none); no answers, no answers section', () => {
    const user = buildScenariosMessages(clinic, { answered: [] }, analysis, components, [])[1]!.content;
    expect(user).toContain('## Dependencies\n(none)');
    expect(user).not.toContain('## Questions already answered by the Solution Architect');
  });

  it('settled issues appear for scenarios and concerns only on a recheck', () => {
    const settled = [{ issueId: 'CN7', source: 'concern' as const, issueText: 'Kết quả không đạt.', decision: 'decline' as const, reason: 'Solution Architect chưa nói.', question: null }];
    const plainScenarios = buildScenariosMessages(clinic, { answered }, analysis, components, gold.relationships);
    const recheck = buildScenariosMessages(clinic, { answered }, analysis, components, gold.relationships, settled);
    expect(plainScenarios[1]!.content).not.toContain('Settled in earlier passes');
    expect(recheck[1]!.content).toContain('## Settled in earlier passes\n- (declined) Kết quả không đạt.\n  reason: Solution Architect chưa nói.');
    const concerns = buildConcernsMessages(clinic, { answered }, analysis, components, mapping, gold.relationships, gold.scenarios, settled);
    expect(concerns[1]!.content).toContain('## Settled in earlier passes');
    expect(recheck[0]!.content).toContain('Do not add a scenario only to show one of them again');
    expect(concerns[0]!.content).toContain('do not raise a concern that restates one of them');
  });

  it('system prompts state each point', () => {
    const [a, b, c] = all.map((m) => m[0]!.content);
    for (const word of ['from', 'to', 'capability', 'basis', 'explicit', 'inferred', 'unknown', 'Shared data', 'At most one relationship']) expect(a).toContain(word);
    // 3 of 4 complete clinic runs on 18-19/11/2026 labelled every dependency explicit; gold has none.
    for (const word of ['names the exchange between the two parts itself', 'derived from a rule or an obligation']) expect(a).toContain(word);
    // ADR 0001: too_broad / too_narrow follow the shared boundary criteria.
    for (const word of ['Too narrow:', 'Too broad:', 'as stated in the component boundaries above']) expect(c).toContain(word);
    for (const word of ['normal', 'exception', 'sources', 'componentIds', 'covered', 'partial', 'not_covered', 'uncovered', 'assumptions', 'constrains the system as a whole']) expect(b).toContain(word);
    for (const word of ['missing_responsibility', 'overlapping_responsibility', 'too_broad', 'too_narrow', 'missing_interaction', 'An empty list']) expect(c).toContain(word);
    for (const s of [a, b, c]) expect(s).toContain('Do not invent');
  });

  it('mama-crm: every requirement, component and workflow is present', () => {
    const user = buildScenariosMessages(mamaCrm, { answered: [] }, mamaAnalysis, mamaComponents, [])[1]!.content;
    for (const r of requirementsOf(mamaCrm)) expect(user).toContain(`[${r.id}]`);
    for (const c of mamaComponents.components) expect(user).toContain(`[${c.id}] ${c.name}`);
    for (const w of mamaAnalysis.workflows) expect(user).toContain(`[${w.id}] ${w.name}`);
    expect(buildConcernsMessages(mamaCrm, { answered: [] }, mamaAnalysis, mamaComponents, mamaMapping, [], [])[1]!.content).toContain('## Uncovered obligations of the requirement mapping\n(none)');
  });
});

// ---------------------------------------------------------------------------
describe('normalize.ts', () => {
  const relIds = { componentIds: COMP_IDS, operationIds: OP_IDS, requirementIds: REQ_IDS };
  const scIds = { workflowIds: WF_IDS, sourceKeys: CLINIC_KEYS, componentIds: COMP_IDS };
  const cnIds = { componentIds: COMP_IDS, responsibilityIds: RESP_IDS, requirementIds: REQ_IDS };

  it('relationship: trims, known spelling, lists, empty rationale -> null', () => {
    expect(normalizeRelationship(relRec({ from: ' c3 ', to: 'C2', capability: ' x ', operationIds: 'op3', requirementIds: null, rationale: '' }), relIds)).toEqual(
      relRec({ from: 'C3', capability: 'x', operationIds: ['OP3'], requirementIds: [], rationale: null }),
    );
  });

  it('relationship: a basis outside the three becomes unknown with a mark; case is folded', () => {
    expect(normalizeRelationship(relRec({ basis: 'Assumed' }), relIds)).toEqual({ ...relRec({ basis: 'unknown' }), replaced: { basis: 'Assumed' } });
    expect(normalizeRelationship(relRec({ basis: ' Explicit ' }), relIds)).toEqual(relRec({ basis: 'explicit' }));
  });

  it('relationship mode: case and spacing folded; odd value -> unknown with a mark; missing or null -> unknown without one', () => {
    expect(normalizeRelationship(relRec({ mode: ' Async ' }), relIds)).toEqual(relRec({ mode: 'async' }));
    expect(normalizeRelationship(relRec({ mode: 'SYNC' }), relIds)).toEqual(relRec({ mode: 'sync' }));
    expect(normalizeRelationship(relRec({ mode: 'fire-and-forget' }), relIds)).toEqual({ ...relRec({ mode: 'unknown' }), replaced: { mode: 'fire-and-forget' } });
    const { mode: _mode, ...missing } = relRec();
    expect(normalizeRelationship(missing, relIds)).toEqual(relRec({ mode: 'unknown' }));
    expect(normalizeRelationship(relRec({ mode: null }), relIds)).toEqual(relRec({ mode: 'unknown' }));
  });

  it("scenario: 'null', '' and missing workflowId -> null; known spelling otherwise", () => {
    for (const w of ['null', '', undefined, 'NULL', 'none', ' None ']) expect((normalizeScenario(scRec({ workflowId: w }), scIds) as any).workflowId).toBeNull();
    expect((normalizeScenario(scRec({ workflowId: 'w3' }), scIds) as any).workflowId).toBe('W3');
  });

  it('scenario: componentIds keep the first occurrence and order; assumptions trimmed and deduplicated', () => {
    const out: any = normalizeScenario(scRec({ componentIds: ['C3', 'c2', 'C3', ' '], assumptions: [' a ', 'a', ''], sources: 'r4#1' }), scIds);
    expect(out.componentIds).toEqual(['C3', 'C2']);
    expect(out.assumptions).toEqual(['a']);
    expect(out.sources).toEqual(['R4#1']);
  });

  it('scenario: kind and status folded; outside values marked', () => {
    expect(normalizeScenario(scRec({ kind: 'Exception', status: 'Not-Covered', uncovered: 'x' }), scIds)).toMatchObject({ kind: 'exception', status: 'not_covered' });
    expect(normalizeScenario(scRec({ kind: 'happy', status: 'maybe' }), scIds)).toMatchObject({ kind: 'unknown', status: 'unknown', replaced: { kind: 'happy', status: 'maybe' } });
  });

  it('concern: lists and kind', () => {
    expect(normalizeConcern(cnRec({ kind: 'Too Broad', responsibilityIds: 'c1.r1' }), cnIds)).toEqual(cnRec({ kind: 'too_broad', responsibilityIds: ['C1.R1'] }));
    expect(normalizeConcern(cnRec({ kind: 'odd' }), cnIds)).toEqual({ ...cnRec({ kind: 'unknown' }), replaced: { kind: 'odd' } });
  });

  it('drops a raw replaced key; non-records pass on; no mutation', () => {
    const raw = deepFreeze(relRec({ replaced: { basis: 'x' } }));
    expect(normalizeRelationship(raw, relIds)).toEqual(relRec());
    for (const v of [null, 1, 'x', []]) expect(normalizeScenario(v, scIds)).toBe(v);
    const frozen = deepFreeze(scRec({ componentIds: 'c3' }));
    expect(normalizeScenario(frozen, scIds)).not.toBe(frozen);
  });

  it('list functions: null for missing data and a non-list', () => {
    expect(normalizeRelationships(undefined, relIds)).toBeNull();
    expect(normalizeScenarios({ scenarios: 1 }, scIds)).toBeNull();
    expect(normalizeConcerns({ concerns: [cnRec()] }, cnIds)).toEqual([cnRec()]);
  });
});

// ---------------------------------------------------------------------------
describe('step.ts: calls', () => {
  it('clinic: three calls in order with the generated enums', async () => {
    const { calls } = await run();
    expect(calls.map((c) => c.name)).toEqual(['relationships', 'scenarios', 'concerns']);
    expect(calls.map((c) => c.step)).toEqual(['5-interactions', '5-interactions', '5-interactions']);
    expect(enumOf(calls[0]!, 'relationships', 'from')).toEqual(COMP_IDS);
    expect(enumOf(calls[1]!, 'scenarios', 'sources')).toEqual(CLINIC_KEYS);
    expect(enumOf(calls[2]!, 'concerns', 'responsibilityIds')).toEqual(RESP_IDS);
  });

  it('later calls see the kept records of earlier calls', async () => {
    const { calls } = await run();
    expect(calls[1]!.messages[1]!.content).toContain('[REL1] Tra cứu dữ liệu (C3) depends on Kiểm soát truy cập (C2)');
    expect(calls[2]!.messages[1]!.content).toContain(`[S1] ${gold.scenarios[0]!.name}`);
  });

  it('passes sample, reasoningEffort and useCache only when given', async () => {
    const plain = await run();
    for (const c of plain.calls) expect(Object.keys(c)).not.toEqual(expect.arrayContaining(['sample']));
    for (const c of plain.calls) expect('reasoningEffort' in c || 'useCache' in c || 'sample' in c).toBe(false);
    const given = await run({}, { sample: 2, reasoningEffort: 'low', useCache: false });
    for (const c of given.calls) expect(c).toMatchObject({ sample: 2, reasoningEffort: 'low', useCache: false });
  });

  it('calls never overlap', async () => {
    const track = { inFlight: 0, max: 0 };
    await run({}, {}, { track });
    expect(track.max).toBe(1);
  });

  it('mutates none of its arguments', async () => {
    const args = [clone(clinic), clone(analysis), clone(components), clone(mapping)] as const;
    for (const a of args) deepFreeze(a);
    const fake = fakeLlm();
    await expect(analyseInteractions(args[0], args[1], args[2], args[3], { answered, artefactDir: dir }, fake.deps)).resolves.toMatchObject({ ok: true });
  });
});

describe('step.ts: recheck with the relationships of the current model', () => {
  // As step 7 leaves them: ids no longer in call order, one relationship no scenario uses.
  const current: InteractionRecord[] = [
    ...gold.relationships.map((r) => ({ ...r, id: `${r.id}x` })),
    { id: 'REL9', from: 'C1', to: 'C3', capability: 'thêm sau bước 7', sourceRequirementIds: [], basis: 'unknown', mode: 'unknown', rationale: null, operationIds: [], workflowIds: [] },
  ];

  it('skips the relationships call and keeps the given relationships and their ids', async () => {
    const { result, calls } = await run({}, { relationships: current });
    expect(calls.map((c) => c.name)).toEqual(['scenarios', 'concerns']);
    expect(result.calls).toBe(2);
    expect(result.output.relationships).toEqual(current);
    expect(calls[0]!.messages[1]!.content).toContain(`[${current[0]!.id}]`);
  });

  it('derives scenario relationshipIds and unused relationships from the given ids', async () => {
    const { result } = await run({}, { relationships: current });
    const used = new Set(result.output.scenarios.flatMap((s) => s.relationshipIds));
    for (const id of used) expect(current.map((r) => r.id)).toContain(id);
    const unused = byRule(result.findings, RULES.UNUSED_RELATIONSHIP);
    expect(unused.map((f) => f.recordId)).toEqual(current.filter((r) => !used.has(r.id)).map((r) => r.id));
    expect(unused.map((f) => f.recordId)).toContain('REL9');
  });

  it('an empty list is a recheck too: no relationships call, no relationship in the output', async () => {
    const { result, calls } = await run({}, { relationships: [] });
    expect(calls.map((c) => c.name)).toEqual(['scenarios', 'concerns']);
    expect(result.output.relationships).toEqual([]);
  });

  it('does not mutate the given relationships', async () => {
    const frozen = deepFreeze(clone(current));
    const { result } = await run({}, { relationships: frozen });
    expect(result.output.relationships).not.toBe(frozen);
    expect(result.ok).toBe(true);
  });
});

// ---------------------------------------------------------------------------
describe('rules.ts', () => {
  it('RULES has exactly the 19 ids, all STEP5-', () => {
    const ids = Object.values(RULES);
    expect(ids).toHaveLength(19);
    expect(new Set(ids).size).toBe(19);
    for (const id of ids) expect(id).toMatch(/^STEP5-[A-Z-]+$/);
  });

  it('SCHEMA: a bad record is dropped with a warning in each list, a good neighbour stays', async () => {
    const { result } = await run({
      relationships: rels({ from: 'C3' }, relRec()),
      scenarios: scs(scRec({ walkthrough: '' }), scRec()),
      concerns: cns(cnRec({ description: 7 }), cnRec()),
    });
    const f = byRule(result.findings, RULES.SCHEMA);
    expect(f.map((x) => x.path)).toEqual(['/relationships/0', '/scenarios/0', '/concerns/0']);
    expect(f.every((x) => x.severity === 'warning' && x.recordId === undefined)).toBe(true);
    expect([result.output.relationships.length, result.output.scenarios.length, result.output.concerns.length]).toEqual([1, 1, 1]);
  });

  it.each(['relationships', 'scenarios', 'concerns'] as const)('SCHEMA: %s not a list is blocking and stops', async (name) => {
    const { result, calls } = await run({ [name]: { [name]: 'x' } });
    expect(byRule(result.findings, RULES.SCHEMA)).toEqual([{ ruleId: RULES.SCHEMA, severity: 'blocking', path: `/${name}`, message: expect.any(String) }]);
    expect(calls.map((c) => c.name)).toEqual(['relationships', 'scenarios', 'concerns'].slice(0, ['relationships', 'scenarios', 'concerns'].indexOf(name) + 1));
    expect(result.ok).toBe(false);
  });

  it('UNKNOWN-VALUE: replaced basis, mode, kind, status and concern kind keep the record', async () => {
    const { result } = await run({
      relationships: rels(relRec({ basis: 'assumed', mode: 'queued' })),
      scenarios: scs(scRec({ kind: 'happy', status: 'maybe' })),
      concerns: cns(cnRec({ kind: 'odd' })),
    });
    expect(byRule(result.findings, RULES.UNKNOWN_VALUE).map((f) => [f.path, f.recordId])).toEqual([
      ['/relationships/0/basis', 'REL1'],
      ['/relationships/0/mode', 'REL1'],
      ['/scenarios/0/kind', 'S1'],
      ['/scenarios/0/status', 'S1'],
      ['/concerns/0/kind', 'CN1'],
    ]);
    expect(result.output.relationships[0]).toMatchObject({ basis: 'unknown', mode: 'unknown' });
    expect(result.output.scenarios[0]).toMatchObject({ kind: 'unknown', status: 'unknown' });
  });

  it('UNKNOWN-COMPONENT: a relationship is dropped; in a scenario or concern list the id is removed', async () => {
    const { result } = await run({
      relationships: rels(relRec({ to: 'C9' }), relRec()),
      scenarios: scs(scRec({ componentIds: ['C9', 'C3'] })),
      concerns: cns(cnRec({ componentIds: ['C9', 'C1'] })),
    });
    const f = byRule(result.findings, RULES.UNKNOWN_COMPONENT);
    expect(f.map((x) => [x.path, x.recordId])).toEqual([
      ['/relationships/0/to', undefined],
      ['/scenarios/0/componentIds/0', 'S1'],
      ['/concerns/0/componentIds/0', 'CN1'],
    ]);
    expect(result.output.relationships).toHaveLength(1);
    expect(result.output.scenarios[0]!.componentIds).toEqual(['C3']);
    expect(result.output.concerns[0]!.componentIds).toEqual(['C1']);
  });

  it('SELF-DEPENDENCY and DUPLICATE-PAIR: dropped; the reverse pair is kept', async () => {
    const { result } = await run({ relationships: rels(relRec({ to: 'C3' }), relRec(), relRec({ capability: 'khác' }), relRec({ from: 'C2', to: 'C3' })) });
    expect(byRule(result.findings, RULES.SELF_DEPENDENCY).map((f) => f.severity)).toEqual(['warning']);
    expect(byRule(result.findings, RULES.DUPLICATE_PAIR).map((f) => [f.path, f.severity])).toEqual([['/relationships/2/to', 'info']]);
    expect(result.output.relationships.map((r) => [r.id, r.from, r.to])).toEqual([
      ['REL1', 'C3', 'C2'],
      ['REL2', 'C2', 'C3'],
    ]);
  });

  it('UNKNOWN-OPERATION and UNKNOWN-REQUIREMENT: ids removed, record stays', async () => {
    const { result } = await run({ relationships: rels(relRec({ operationIds: ['OP9', 'OP3'], requirementIds: ['R9', 'R4'] })), concerns: cns(cnRec({ requirementIds: ['R9'] })) });
    expect(byRule(result.findings, RULES.UNKNOWN_OPERATION).map((f) => f.path)).toEqual(['/relationships/0/operationIds/0']);
    expect(byRule(result.findings, RULES.UNKNOWN_REQUIREMENT).map((f) => f.path)).toEqual(['/relationships/0/requirementIds/0', '/concerns/0/requirementIds/0']);
    expect(result.output.relationships[0]).toMatchObject({ operationIds: ['OP3'], sourceRequirementIds: ['R4'] });
  });

  it('NO-SOURCE: explicit with no requirement left; not for inferred or unknown', async () => {
    const { result } = await run({
      relationships: rels(relRec({ basis: 'explicit', requirementIds: ['R9'] }), relRec({ from: 'C1', basis: 'inferred', requirementIds: [] }), relRec({ from: 'C1', to: 'C3', basis: 'unknown', requirementIds: [] })),
    });
    expect(byRule(result.findings, RULES.NO_SOURCE).map((f) => f.recordId)).toEqual(['REL1']);
  });

  it('UNKNOWN-WORKFLOW: set to null; UNKNOWN-SOURCE: key removed', async () => {
    const { result } = await run({ scenarios: scs(scRec({ workflowId: 'W9', sources: ['R9#1', 'R4#2'] })) });
    expect(byRule(result.findings, RULES.UNKNOWN_WORKFLOW).map((f) => f.path)).toEqual(['/scenarios/0/workflowId']);
    expect(byRule(result.findings, RULES.UNKNOWN_SOURCE).map((f) => f.path)).toEqual(['/scenarios/0/sources/0']);
    expect(result.output.scenarios[0]).toMatchObject({ workflowId: null, sources: [{ requirementId: 'R4', criterionIndex: 1 }] });
  });

  it('NO-COMPONENT, NO-GAP-TEXT and GAP-ON-COVERED', async () => {
    const { result } = await run({
      scenarios: scs(scRec({ componentIds: [] }), scRec({ status: 'partial', uncovered: null }), scRec({ status: 'not_covered', uncovered: null }), scRec({ uncovered: 'thừa' })),
    });
    expect(byRule(result.findings, RULES.NO_COMPONENT).map((f) => f.recordId)).toEqual(['S1']);
    expect(byRule(result.findings, RULES.NO_GAP_TEXT).map((f) => f.recordId)).toEqual(['S2', 'S3']);
    expect(byRule(result.findings, RULES.GAP_ON_COVERED).map((f) => [f.recordId, f.severity])).toEqual([['S4', 'info']]);
    expect(result.output.scenarios[3]!.uncovered).toBeNull();
  });

  it('UNKNOWN-RESPONSIBILITY: id removed', async () => {
    const { result } = await run({ concerns: cns(cnRec({ responsibilityIds: ['C9.R1', 'C2.R3'] })) });
    expect(byRule(result.findings, RULES.UNKNOWN_RESPONSIBILITY).map((f) => f.path)).toEqual(['/concerns/0/responsibilityIds/0']);
    expect(result.output.concerns[0]!.responsibilityIds).toEqual(['C2.R3']);
  });

  it('WORKFLOW-NOT-WALKED: one warning per workflow without a kept scenario', async () => {
    const { result } = await run({ scenarios: scs(scRec({ workflowId: 'W3' }), scRec({ workflowId: null })) });
    const f = byRule(result.findings, RULES.WORKFLOW_NOT_WALKED);
    expect(f.map((x) => x.severity)).toEqual(['warning', 'warning']);
    expect(f.map((x) => x.message)).toEqual([expect.stringContaining('W1'), expect.stringContaining('W2')]);
  });

  it('UNUSED-RELATIONSHIP: info with the record id for a relationship no scenario holds', async () => {
    const { result } = await run({ relationships: rels(relRec(), relRec({ from: 'C1', to: 'C2' })), scenarios: scs(scRec({ componentIds: ['C3', 'C2'] })) });
    expect(byRule(result.findings, RULES.UNUSED_RELATIONSHIP).map((f) => [f.recordId, f.path, f.severity])).toEqual([['REL2', '/relationships/1', 'info']]);
  });

  it('EMPTY-INPUT: no component or no operation, no call', async () => {
    const cases: [ComponentsOutput, WorkflowAnalysis][] = [
      [{ components: [] }, analysis],
      [components, { ...analysis, operations: [] }],
    ];
    for (const [comps, ops] of cases) {
      const fake = fakeLlm();
      const result = await analyseInteractions(clinic, ops, comps, mapping, { artefactDir: dir }, fake.deps);
      expect(fake.calls).toHaveLength(0);
      expect(result.findings).toEqual([{ ruleId: RULES.EMPTY_INPUT, severity: 'blocking', path: '', message: expect.any(String) }]);
      expect(result).toMatchObject({ ok: false, calls: 0, output: { relationships: [], scenarios: [], concerns: [] } });
    }
  });

  it('every finding parses and names a field', async () => {
    const { result } = await run({ relationships: rels(relRec({ basis: 'odd', operationIds: ['OP9'] })), scenarios: scs(scRec({ workflowId: 'W9', status: 'partial', uncovered: null })) });
    expect(result.findings.length).toBeGreaterThan(3);
    for (const f of result.findings) {
      expect(Finding.safeParse(f).success).toBe(true);
      expect(f.message).toMatch(/Field|Fields|record/);
    }
  });
});

// ---------------------------------------------------------------------------
describe('step.ts: ids, derived fields and failure paths', () => {
  it('ids follow kept order; workflowIds and relationshipIds are derived', async () => {
    const { result } = await run({
      relationships: rels(relRec({ to: 'C9' }), relRec({ operationIds: ['OP4', 'OP2'] }), relRec({ from: 'C1', to: 'C2', operationIds: [] })),
      scenarios: scs(scRec({ componentIds: ['C1', 'C3', 'C2'] }), scRec({ componentIds: ['C3'] })),
    });
    expect(result.output.relationships.map((r) => [r.id, r.workflowIds])).toEqual([
      ['REL1', ['W2', 'W3']],
      ['REL2', []],
    ]);
    expect(result.output.scenarios.map((s) => [s.id, s.relationshipIds])).toEqual([
      ['S1', ['REL1', 'REL2']],
      ['S2', []],
    ]);
  });

  it('a concern gets the owners of its responsibilities after its own components', async () => {
    const { result } = await run({ concerns: cns(cnRec({ componentIds: ['C3'], responsibilityIds: ['C1.R3', 'C2.R1', 'C1.R4'] })) });
    expect(result.output.concerns[0]).toMatchObject({ id: 'CN1', componentIds: ['C3', 'C1', 'C2'], sourceRequirementIds: ['R2'] });
  });

  it('empty lists are valid answers', async () => {
    const { result, calls } = await run({ relationships: rels(), scenarios: scs(), concerns: cns() });
    expect(calls).toHaveLength(3);
    expect(result.ok).toBe(true);
    expect(byRule(result.findings, RULES.WORKFLOW_NOT_WALKED)).toHaveLength(3);
  });

  it('first call fails: one call, only the wrapper finding', async () => {
    const { result, calls } = await run({ relationships: 'fail' });
    expect(calls).toHaveLength(1);
    expect(result.findings.map((f) => f.ruleId)).toEqual(['LLM-TIMEOUT']);
    expect(result.ok).toBe(false);
  });

  it('scenarios call fails: relationships kept, no set-level finding, no concerns call', async () => {
    const { result, calls } = await run({ scenarios: 'fail' });
    expect(calls.map((c) => c.name)).toEqual(['relationships', 'scenarios']);
    expect(result.output.relationships).toHaveLength(3);
    expect(byRule(result.findings, RULES.UNUSED_RELATIONSHIP)).toHaveLength(0);
    expect(byRule(result.findings, RULES.WORKFLOW_NOT_WALKED)).toHaveLength(0);
  });

  it('concerns call fails: relationships and scenarios kept', async () => {
    const { result } = await run({ concerns: 'fail' });
    expect([result.output.relationships.length, result.output.scenarios.length, result.output.concerns.length]).toEqual([3, 6, 0]);
    expect(result.ok).toBe(false);
  });

  it('no responsibility at all: the concerns call is skipped', async () => {
    const bare = ComponentsOutput.parse({ components: components.components.map((c) => ({ ...c, responsibilities: [] })) });
    const fake = fakeLlm();
    const result = await analyseInteractions(clinic, analysis, bare, mapping, { artefactDir: dir }, fake.deps);
    expect(fake.calls.map((c) => c.name)).toEqual(['relationships', 'scenarios']);
    expect(result.ok).toBe(true);
  });

  it('usage and latency are summed; a wrapper info finding comes first', async () => {
    const info: Finding = { ruleId: 'LLM-FENCED-JSON', severity: 'info', path: '', message: 'Fenced.' };
    const { result } = await run({}, {}, { findings: [info] });
    expect(result).toMatchObject({ ok: true, calls: 3, latencyMs: 15 });
    expect(result.usage).toEqual({ promptTokens: 300, completionTokens: 120, totalTokens: 420, reasoningTokens: 75, cachedTokens: null });
    expect(result.findings[0]).toEqual(info);
  });
});

// ---------------------------------------------------------------------------
describe('rules.ts: dependency graph', () => {
  const nodes = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `C${i + 1}`, kind: 'component' as const }));
  const link = (from: number, to: number) => ({ id: `REL${from}-${to}`, from: `C${from}`, to: `C${to}` });

  it('finds nothing on the clinic gold model', () => {
    expect(checkGraph(components.components, gold.relationships)).toEqual([]);
  });

  it('reports one warning per dependency cycle, naming its components and relationships', () => {
    const found = checkGraph(nodes(3), [link(1, 2), link(2, 3), link(3, 1)]);
    expect(found).toEqual([{ ruleId: RULES.DEPENDENCY_CYCLE, severity: 'warning', path: '/relationships', record: null, message: expect.stringContaining('C1, C2, C3') }]);
    expect(found[0]!.message).toContain('REL3-1');
  });

  it('does not count external systems in a cycle', () => {
    const external = [{ id: 'C1', kind: 'component' as const }, { id: 'C2', kind: 'external_system' as const }];
    expect(checkGraph(external, [link(1, 2), link(2, 1)])).toEqual([]);
  });

  it('reports a hub from four distinct neighbours that are at least half of the other components', () => {
    const fanIn = checkGraph(nodes(9), [2, 3, 4, 5].map((n) => link(n, 1)));
    expect(fanIn).toMatchObject([{ ruleId: RULES.HUB, severity: 'info', recordId: 'C1', message: expect.stringContaining('4 other components depend on C1') }]);
    const fanOut = checkGraph(nodes(5), [2, 3, 4, 5].map((n) => link(1, n)));
    expect(fanOut).toMatchObject([{ ruleId: RULES.HUB, recordId: 'C1', message: expect.stringContaining('C1 depends on 4') }]);
    expect(checkGraph(nodes(10), [2, 3, 4, 5].map((n) => link(n, 1)))).toEqual([]);
    expect(checkGraph(nodes(4), [2, 3, 4].map((n) => link(n, 1)))).toEqual([]);
  });

  it('is part of the step findings and never blocks', async () => {
    const [a, b] = COMP_IDS;
    const { result } = await run({ relationships: rels(relRec({ from: a, to: b }), relRec({ from: b, to: a })) });
    expect(byRule(result.findings, RULES.DEPENDENCY_CYCLE)).toHaveLength(1);
    expect(result.ok).toBe(true);
  });
});

describe('artefacts', () => {
  it('a clean run writes the four files and a sub-directory per call', async () => {
    const { result, calls } = await run({}, {}, { writeFiles: true });
    expect(calls.map((c) => c.artefactDir)).toEqual(['relationships', 'scenarios', 'concerns'].map((n) => join(dir, n)));
    for (const n of ['relationships', 'scenarios', 'concerns']) expect(existsSync(join(dir, n, 'raw.json'))).toBe(true);
    expect(readOut('input.json')).toEqual({ input: clinic, answered, assumed: [], analysis, components, mapping });
    expect(readOut('output.json')).toEqual({ ...result.output, calls: 3 });
    expect(readOut('findings.json')).toEqual(result.findings);
    expect(Object.keys(readOut('normalized.json'))).toEqual(['relationships', 'scenarios', 'concerns']);
  });

  it('normalized.json keeps the replaced mark', async () => {
    await run({ scenarios: scs(scRec({ kind: 'happy' })) });
    expect(readOut('normalized.json').scenarios[0].replaced).toEqual({ kind: 'happy' });
  });

  it.each([
    ['empty input', () => analyseInteractions(clinic, analysis, { components: [] }, mapping, { artefactDir: dir }, fakeLlm().deps)],
    ['first call fails', () => run({ relationships: 'fail' }).then((r) => r.result)],
    ['not a list', () => run({ scenarios: { scenarios: 1 } }).then((r) => r.result)],
  ])('failure path %s writes all four files', async (_name, go) => {
    const result = await go();
    expect(readOut('output.json')).toEqual({ ...result.output, calls: result.calls });
    expect(readOut('findings.json')).toEqual(result.findings);
    expect(existsSync(join(dir, 'normalized.json'))).toBe(true);
    expect(readOut('input.json').input.title).toBe(clinic.title);
  });
});

// ---------------------------------------------------------------------------
describe('clinic gold fixture', () => {
  const raw = readJson('clinic/gold/5-interactions.json');
  const model = readJson('clinic/gold/model.json');
  const owners = new Map(components.components.flatMap((c) => c.responsibilities.map((r) => [r.id, c.id] as const)));

  it('has a Vietnamese note', () => {
    expect(raw.note).toContain('viết tay');
    expect(raw.note).toContain('chủ đồ án review');
  });

  it('relationships are those of gold/model.json plus the operations they serve', () => {
    expect(gold.relationships.map(({ operationIds: _o, workflowIds: _w, ...rest }) => rest)).toEqual(model.relationships);
  });

  it('references exist and derived fields agree', () => {
    for (const r of gold.relationships) {
      for (const id of [r.from, r.to]) expect(COMP_IDS).toContain(id);
      for (const id of r.operationIds) expect(OP_IDS).toContain(id);
      expect(r.workflowIds).toEqual(analysis.workflows.filter((w) => w.operationIds.some((id) => r.operationIds.includes(id))).map((w) => w.id));
    }
    for (const s of gold.scenarios) {
      expect(WF_IDS).toContain(s.workflowId);
      for (const ref of s.sources) expect(CLINIC_KEYS).toContain(keyOf(ref));
      const inside = new Set(s.componentIds);
      expect(s.relationshipIds).toEqual(gold.relationships.filter((r) => inside.has(r.from) && inside.has(r.to)).map((r) => r.id));
      expect(s.uncovered !== null).toBe(s.status === 'partial' || s.status === 'not_covered');
    }
    for (const c of gold.concerns) for (const id of c.responsibilityIds) expect(c.componentIds).toContain(owners.get(id));
    expect(gold.scenarios.map((s) => s.id)).toEqual(gold.scenarios.map((_, i) => `S${i + 1}`));
  });

  it('every workflow has a normal and an exception scenario; the R2 gap is recorded', () => {
    for (const w of WF_IDS) expect(gold.scenarios.filter((s) => s.workflowId === w).map((s) => s.kind)).toEqual(['normal', 'exception']);
    expect(gold.scenarios.filter((s) => s.status !== 'covered').every((s) => s.sources.some((ref) => ref.requirementId === 'R2'))).toBe(true);
    expect(gold.concerns.map((c) => [c.kind, c.sourceRequirementIds])).toEqual([['missing_responsibility', ['R2']]]);
  });

  it('round trip through the step gives the same output; only info findings (REL3 is in no scenario)', async () => {
    const fake = fakeLlm();
    const result = await analyseInteractions(clinic, analysis, components, mapping, { answered, artefactDir: dir }, fake.deps);
    expect(result.output).toEqual(gold);
    expect(result.ok).toBe(true);
    expect(result.findings.map((f) => [f.ruleId, f.severity, f.recordId])).toEqual([[RULES.UNUSED_RELATIONSHIP, 'info', 'REL3']]);
  });

  it('expectation files', () => {
    const clinicExpect = readJson('clinic/gold/5-interactions.expect.json');
    expect(Object.keys(clinicExpect).sort()).toEqual(['gapRequirementId', 'minRelationships', 'minScenarios', 'note', 'samples']);
    expect(clinicExpect.note).toContain('Đo lần đầu');
    expect(gold.relationships.length).toBeGreaterThanOrEqual(clinicExpect.minRelationships);
    expect(gold.scenarios.length).toBeGreaterThanOrEqual(clinicExpect.minScenarios);
    const mamaExpect = readJson('mama-crm/gold/5-interactions.expect.json');
    expect(Object.keys(mamaExpect).sort()).toEqual(['minRelationships', 'minScenarios', 'note']);
    expect(mamaExpect.note).toContain('provisional');
  });

  it('mama-crm step 4 fixture is a recorded run, not gold', () => {
    const recorded = readJson('mama-crm/gold/4-mapping.json');
    expect(recorded.note).toContain('KHÔNG phải gold viết tay');
    expect(mamaMapping.mappings).toHaveLength(51);
  });
});

// ---------------------------------------------------------------------------
describe('directory structure', () => {
  const stepDir = new URL('./', import.meta.url);
  const files = readdirSync(stepDir);
  const ALLOWED = ['contract.ts', 'prompt.ts', 'normalize.ts', 'rules.ts', 'step.ts', 'step.test.ts', 'step.live.test.ts'];
  // Only import and export statements: a quoted 'from' in a message or a field list is not an import.
  const specifiers = (text: string) => [...text.matchAll(/^\s*(?:import|export)\s[^;]*?from\s*['"]([^'"]+)['"]/gm)].map((m) => m[1]!);

  it('holds exactly the step files', () => {
    expect([...files].sort()).toEqual([...ALLOWED].sort());
  });

  it('imports only what the directory rule allows', () => {
    for (const f of files.filter((n) => n.endsWith('.ts'))) {
      for (const s of specifiers(readFileSync(new URL(f, stepDir), 'utf8'))) {
        const ok = s === 'zod' || s.startsWith('node:') || (s === 'vitest' && f.endsWith('.test.ts')) || /^\.\.\/\.\.\/(contracts|core|llm)\//.test(s) || /^\.\/(contract|prompt|normalize|rules|step)\.js$/.test(s);
        expect(ok, `${f} imports ${s}`).toBe(true);
      }
    }
  });

  it('nothing outside the directory but pipeline/ imports it', () => {
    const walk = (url: URL): URL[] =>
      readdirSync(url, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(new URL(`${e.name}/`, url)) : e.name.endsWith('.ts') ? [new URL(e.name, url)] : []));
    const roots = [new URL('../../', import.meta.url), new URL('../../../eval/', import.meta.url)];
    for (const file of roots.flatMap(walk)) {
      if (file.pathname.includes('/steps/5-interactions/')) continue;
      // pipeline/ is the one place that knows the order of the steps (CLAUDE.md).
      if (file.pathname.includes('/src/pipeline/')) continue;
      for (const s of specifiers(readFileSync(file, 'utf8'))) expect(s, file.pathname).not.toContain('5-interactions');
    }
  });
});
