import { IntegrationInput } from './contract.js';
import { type Draft, RULES } from './rules.js';

// Parses the assembled input and checks its references (tier 0 and 1): a reference to a component that does not
// exist is dropped with a finding, the record stays. The confirmed groups become Q1..Qk; a group that no longer
// fits the model (unknown, external or repeated component, an internal component in no group) makes the
// selection stale: STEP13-STALE-QUANTA, the one blocking rule.

export interface Context {
  input: IntegrationInput;
  names: Map<string, string>;
  internal: Set<string>;
  external: Set<string>;
  /** Q1..Qk in the order of the confirmed groups, with the members that fit the model. */
  groups: { id: string; componentIds: string[] }[];
  quantumOf: Map<string, string>;
  /** Index of a quantum id, for ordering. */
  order: Map<string, number>;
  notes: string[];
}

export function normalizeInput(raw: unknown): { ctx: Context | null; drafts: Draft[] } {
  const parsed = IntegrationInput.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return {
      ctx: null,
      drafts: [{
        ruleId: RULES.SCHEMA, severity: 'blocking', path: `/${issue?.path.join('/') ?? ''}`, family: 'readiness', atamKind: 'risk',
        message: `The integration input does not parse at ${issue?.path.join('.') || 'the root'}: ${issue?.message ?? 'bad input'}.`,
      }],
    };
  }
  const input = parsed.data;
  const drafts: Draft[] = [];
  const notes: string[] = [];
  const names = new Map<string, string>();
  const internal = new Set<string>();
  const external = new Set<string>();
  for (const c of input.components) {
    if (names.has(c.id)) continue;
    names.set(c.id, c.name || c.id);
    (c.kind === 'external_system' ? external : internal).add(c.id);
  }

  const stale = (message: string, recordId: string) =>
    drafts.push({ ruleId: RULES.STALE_QUANTA, severity: 'blocking', path: '/selection/groups', message, recordId, family: 'readiness', atamKind: 'risk', relatedIds: [recordId] });
  const quantumOf = new Map<string, string>();
  const groups = input.selection.groups.map((group, i) => {
    const id = `Q${i + 1}`;
    const kept: string[] = [];
    for (const c of group) {
      if (!names.has(c)) stale(`${id} names ${c}, which is not a component of revision ${input.revision}; confirm the quanta again in stage 4.5.`, id);
      else if (external.has(c)) stale(`${id} names ${c}, an external system; stage 4.5 groups only the system's own components.`, id);
      else if (quantumOf.has(c)) stale(`${c} is in ${quantumOf.get(c)} and again in ${id}.`, id);
      else { quantumOf.set(c, id); kept.push(c); }
    }
    if (!kept.length) stale(`${id} has no component of revision ${input.revision} left.`, id);
    return { id, componentIds: kept };
  });
  for (const c of internal) {
    if (!quantumOf.has(c)) stale(`${c} ${names.get(c)} is in no quantum of selection ${input.selection.id}; confirm the quanta again in stage 4.5.`, c);
  }
  const order = new Map(groups.map((g, i) => [g.id, i]));

  const dropped = (path: string, recordId: string, ids: string[], what: string) => {
    if (!ids.length) return;
    drafts.push({
      ruleId: RULES.UNKNOWN_REFERENCE, severity: 'warning', path, recordId, family: 'readiness', atamKind: 'risk', relatedIds: [recordId],
      message: `${what} ${recordId} names ${ids.join(', ')}, which ${ids.length === 1 ? 'is' : 'are'} not ${ids.length === 1 ? 'a component' : 'components'} of revision ${input.revision}; the reference is dropped.`,
    });
  };
  const known = (ids: string[]) => ids.filter((id) => names.has(id));
  const unknown = (ids: string[]) => ids.filter((id) => !names.has(id));

  input.relationships = input.relationships.filter((r, i) => {
    const bad = unknown([r.from, r.to]);
    dropped(`/relationships/${i}`, r.id, bad, 'Relationship');
    return bad.length === 0;
  });
  const relationshipIds = new Set(input.relationships.map((r) => r.id));
  input.stores = input.stores.map((s, i) => {
    dropped(`/stores/${i}/members`, s.id, unknown(s.members), 'Store');
    return { ...s, members: known(s.members) };
  });
  input.scenarios = input.scenarios.map((s, i) => {
    dropped(`/scenarios/${i}/componentIds`, s.id, unknown(s.componentIds), 'Scenario');
    return { ...s, componentIds: known(s.componentIds), relationshipIds: s.relationshipIds.filter((id) => relationshipIds.has(id)) };
  });
  input.characteristics = input.characteristics.map((c) => ({ ...c, componentIds: known(c.componentIds) }));
  input.mapping = input.mapping.map((m) => ({ ...m, componentIds: known(m.componentIds) }));
  input.openQuestions = input.openQuestions.map((q) => ({ ...q, componentIds: known(q.componentIds), relationshipIds: q.relationshipIds.filter((id) => relationshipIds.has(id)) }));

  return { ctx: { input, names, internal, external, groups, quantumOf, order, notes }, drafts };
}
