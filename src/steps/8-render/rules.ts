import type { z } from 'zod';
import type { Finding, Severity } from '../../contracts/finding.js';
import { Component, type ComponentModel, Relationship } from '../../contracts/model.js';

// Step 8 validates per record: a bad component or relationship is dropped with
// a finding and the rest is still drawn. Only "nothing to draw" and a failed
// PlantUML run block.

export const RULES = {
  /** A record (or the model root) does not match contracts/model.ts. Record dropped. */
  SCHEMA: 'STEP8-SCHEMA',
  /** Component or relationship id already used by an earlier record. Later one dropped. */
  DUPLICATE_ID: 'STEP8-DUPLICATE-ID',
  /** Relationship from/to is not a component that is drawn. Relationship dropped. */
  DANGLING_REF: 'STEP8-DANGLING-REF',
  /** Relationship from = to. Relationship dropped. */
  SELF_RELATION: 'STEP8-SELF-RELATION',
  /** Component with no drawn relationship. Still drawn. */
  ISOLATED_COMPONENT: 'STEP8-ISOLATED-COMPONENT',
  /** No valid component left. Blocks: nothing is rendered. */
  NO_COMPONENTS: 'STEP8-NO-COMPONENTS',
  /** PlantUML did not produce an SVG. Blocks. */
  RENDER_FAILED: 'STEP8-RENDER-FAILED',
  /** The SVG shows a different number of entities/links than `displayed`. */
  RENDER_MISMATCH: 'STEP8-RENDER-MISMATCH',
  /** Graphviz is not installed: drawn with smetana (curved arrows, no ball-and-socket). */
  LAYOUT_FALLBACK: 'STEP8-LAYOUT-FALLBACK',
} as const;

export interface Displayed {
  componentIds: string[];
  /** Relationships drawn as arrows. */
  relationshipIds: string[];
  /** Relationships into a shared component: listed in the table and counted in its «used by N», no arrow. */
  foldedRelationshipIds: string[];
}

type Path = readonly PropertyKey[];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** RFC 6901 JSON pointer; the root is ''. */
function pointer(path: Path): string {
  return path.map((k) => '/' + String(k).replaceAll('~', '~0').replaceAll('/', '~1')).join('');
}

function label(path: Path): string {
  return path.length === 0 ? 'Model root' : `Field '${pointer(path)}'`;
}

function finding(ruleId: string, severity: Severity, path: Path, message: string, record?: unknown): Finding {
  const id = isRecord(record) && typeof record.id === 'string' ? record.id : undefined;
  return { ruleId, severity, path: pointer(path), message, ...(id === undefined ? {} : { recordId: id }) };
}

function isPresent(root: unknown, path: Path): boolean {
  let current: unknown = root;
  for (const key of path) {
    if (current === null || typeof current !== 'object' || !Object.hasOwn(current, key)) return false;
    current = (current as Record<PropertyKey, unknown>)[key];
  }
  return true;
}

/** One finding per Zod issue, with the path pointing at the offending field of the record. */
function schemaFindings(issues: readonly z.core.$ZodIssue[], base: Path, record: unknown): Finding[] {
  const findings: Finding[] = [];
  for (const issue of issues) {
    if (issue.code === 'unrecognized_keys') {
      for (const key of issue.keys) {
        const path = [...base, ...issue.path, key];
        findings.push(
          finding(RULES.SCHEMA, 'warning', path, `${label(path)} is not part of the component model contract.`, record),
        );
      }
      continue;
    }
    const path = [...base, ...issue.path];
    const message =
      issue.code === 'invalid_type' && !isPresent(record, issue.path)
        ? `${label(path)} is required but missing.`
        : `${label(path)} is invalid: ${issue.message.replace(/\.$/, '')}.`;
    findings.push(finding(RULES.SCHEMA, 'warning', path, message, record));
  }
  return findings;
}

function recordList(raw: Record<string, unknown>, key: 'components' | 'relationships', findings: Finding[]): unknown[] {
  const value = raw[key];
  if (Array.isArray(value)) return value;
  const reason = Object.hasOwn(raw, key) ? 'must be an array' : 'is required but missing';
  findings.push(finding(RULES.SCHEMA, 'warning', [key], `${label([key])} ${reason}.`));
  return [];
}

/**
 * Checks a raw model record by record and returns the records that can be drawn,
 * in model order, as fresh parsed copies. Never mutates `raw`, never throws.
 */
export function checkModel(raw: unknown): { model: ComponentModel; findings: Finding[] } {
  const findings: Finding[] = [];
  const model: ComponentModel = { components: [], relationships: [] };

  if (!isRecord(raw)) {
    findings.push(finding(RULES.SCHEMA, 'warning', [], 'Model root must be an object with components and relationships.'));
    findings.push(noComponents());
    return { model, findings };
  }
  for (const key of Object.keys(raw)) {
    if (key !== 'components' && key !== 'relationships') {
      findings.push(finding(RULES.SCHEMA, 'warning', [key], `${label([key])} is not part of the component model contract.`));
    }
  }

  const componentIndex = new Map<string, number>();
  recordList(raw, 'components', findings).forEach((record, index) => {
    const base = ['components', index];
    const parsed = Component.safeParse(record);
    if (!parsed.success) {
      findings.push(...schemaFindings(parsed.error.issues, base, record));
      return;
    }
    if (componentIndex.has(parsed.data.id)) {
      const first = pointer(['components', componentIndex.get(parsed.data.id)!]);
      findings.push(
        finding(RULES.DUPLICATE_ID, 'warning', [...base, 'id'], `${label([...base, 'id'])} repeats component id ${JSON.stringify(parsed.data.id)} already used at ${first}; the later component is not drawn.`, record),
      );
      return;
    }
    componentIndex.set(parsed.data.id, index);
    model.components.push(parsed.data);
  });

  const relationshipIndex = new Map<string, number>();
  recordList(raw, 'relationships', findings).forEach((record, index) => {
    const base = ['relationships', index];
    const parsed = Relationship.safeParse(record);
    if (!parsed.success) {
      findings.push(...schemaFindings(parsed.error.issues, base, record));
      return;
    }
    const rel = parsed.data;
    if (relationshipIndex.has(rel.id)) {
      const first = pointer(['relationships', relationshipIndex.get(rel.id)!]);
      findings.push(
        finding(RULES.DUPLICATE_ID, 'warning', [...base, 'id'], `${label([...base, 'id'])} repeats relationship id ${JSON.stringify(rel.id)} already used at ${first}; the later relationship is not drawn.`, record),
      );
      return;
    }
    relationshipIndex.set(rel.id, index);
    if (rel.from === rel.to) {
      findings.push(
        finding(RULES.SELF_RELATION, 'warning', base, `${label(base)} has from and to both set to ${JSON.stringify(rel.from)}; the relationship is not drawn.`, record),
      );
      return;
    }
    const dangling = (['from', 'to'] as const).filter((end) => !componentIndex.has(rel[end]));
    for (const end of dangling) {
      findings.push(
        finding(RULES.DANGLING_REF, 'warning', [...base, end], `${label([...base, end])} refers to ${JSON.stringify(rel[end])}, which is not a drawn component; the relationship is not drawn.`, record),
      );
    }
    if (dangling.length === 0) model.relationships.push(rel);
  });

  if (model.components.length === 0) {
    findings.push(noComponents());
    return { model, findings };
  }

  const connected = new Set(model.relationships.flatMap((rel) => [rel.from, rel.to]));
  for (const component of model.components) {
    if (connected.has(component.id)) continue;
    const base = ['components', componentIndex.get(component.id)!];
    findings.push(
      finding(RULES.ISOLATED_COMPONENT, 'info', base, `${label(base)} (${JSON.stringify(component.name)}) has no drawn relationship.`, component),
    );
  }
  return { model, findings };
}

function noComponents(): Finding {
  return finding(RULES.NO_COMPONENTS, 'blocking', ['components'], `Field '/components' has no valid component, so there is nothing to render.`);
}

export function renderFailed(message: string): Finding {
  return finding(RULES.RENDER_FAILED, 'blocking', [], message);
}

/**
 * Compares what the SVG shows with what generate() declared. Counts
 * `class="entity"` groups whose data-qualified-name ends with one of our
 * aliases (n1..nN) and `class="link"` groups. Tied to PlantUML 1.2026.10.
 */
export function checkRendered(svg: string, displayed: Displayed): Finding[] {
  const expectedEntities = displayed.componentIds.length;
  const expectedLinks = displayed.relationshipIds.length;
  const seen = new Set<number>();
  for (const tag of svg.match(/<g\b[^>]*\bclass="entity"[^>]*>/g) ?? []) {
    const alias = /\bdata-qualified-name="(?:[^"]*\.)?n(\d+)"/.exec(tag);
    const n = alias ? Number(alias[1]) : 0;
    if (n >= 1 && n <= expectedEntities) seen.add(n);
  }
  const links = (svg.match(/<g\b[^>]*\bclass="link"[^>]*>/g) ?? []).length;
  if (seen.size === expectedEntities && links === expectedLinks) return [];
  return [
    finding(
      RULES.RENDER_MISMATCH,
      'warning',
      [],
      `The SVG shows ${seen.size} of ${expectedEntities} components and ${links} of ${expectedLinks} relationships declared in the PlantUML source.`,
    ),
  ];
}

export function layoutFallback(): Finding {
  return finding(
    RULES.LAYOUT_FALLBACK,
    'info',
    [],
    'Graphviz (dot) was not found, so the diagram uses the smetana layout: curved arrows instead of orthogonal lines and ball-and-socket connectors. Install Graphviz (README) for the UML 2 style.',
  );
}
