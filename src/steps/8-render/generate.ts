import type { Finding } from '../../contracts/finding.js';
import type { Basis, ComponentModel, RelationshipMode } from '../../contracts/model.js';
import { PLANTUML_SKIN } from '../../core/plantuml.js';
import { checkModel, type Displayed } from './rules.js';

export type Layout = 'smetana' | 'dot';

export interface GenerateOptions {
  /** Shown as the package name around internal components. */
  title: string;
  /**
   * 'smetana' (default here) needs no Graphviz and draws curved arrows. 'dot' needs Graphviz and
   * draws the UML 2 style: orthogonal lines, a ball-and-socket (assembly connector) between two
   * internal components, a dashed arrow for a dependency with an external system.
   */
  layout?: Layout;
  /** How many questions the Solution Architect has not answered; said in the legend. Their text is in model.json, not drawn. */
  openQuestions?: number;
}

/**
 * With smetana, up to this many relationships every arrow carries its capability. Above it, and
 * always with dot (Graphviz places labels on orthogonal lines badly), the diagram is compact:
 * connections carry a number, the capabilities go into a table under the diagram, and the
 * connections into a shared component are folded into its «used by N» label.
 */
export const FULL_LABELS_MAX = 8;
/** A component is shared when at least this many, and at least this share, of the other internal components depend on it. */
const SHARED_MIN_CALLERS = 3;
/** Smaller models never fold: every dependency keeps its arrow. */
const SHARED_MIN_INTERNAL = 5;
const SHARED_MIN_SHARE = 2 / 3;
const TABLE_WIDTH = 60;

export interface Generated {
  /** '' when there is no valid component (STEP8-NO-COMPONENTS). */
  puml: string;
  /** What the diagram draws; folded relationships are listed in the table but have no arrow. */
  displayed: Displayed;
  findings: Finding[];
}

const NAME_WIDTH = 22;
const LABEL_WIDTH = 28;

/** Assembly connector, consumer first: `consumer -(0- provider` puts the socket on the consumer and the ball on the provider. */
const ASSEMBLY: Record<Basis, string> = {
  explicit: '-(0-',
  inferred: '-[#888888](0-',
  unknown: '-[#D9480F](0-',
};

const ARROW: Record<Basis, string> = {
  explicit: '..>',
  inferred: '.[#888888].>',
  unknown: '.[#D9480F].>',
};

const COLOR: Record<Basis, string> = { explicit: '#000000', inferred: '#888888', unknown: '#D9480F' };

const BASIS_LINE =
  'Colour = basis: <color:#000000>black</color> explicit (stated in a requirement), <color:#888888>grey</color> inferred (derived), <color:#D9480F>orange (?)</color> unknown (needs Solution Architect confirmation).';
/** Appended to a link label and a table capability; an unknown mode adds nothing. */
const MODE_MARK: Record<RelationshipMode, string> = { sync: ' «sync»', async: ' «async»', unknown: '' };
const MODE_LINE = '«sync»: the dependent component waits for the answer. «async»: it hands the work on and goes on without waiting. No mark: not known.';
const SHAPE_LINES: Record<Layout, string[]> = {
  dot: ['Ball-and-socket: the component with the ball provides the interface, the one with the socket requires it.', 'Dashed arrow: dependency on an external system.'],
  smetana: ['Dashed arrow: the component at the tail depends on the one at the head.'],
};

/**
 * Makes arbitrary text safe inside a quoted name or an arrow label. Letters,
 * digits, spaces, a few plain punctuation marks and the guillemets of a mode mark stay; every other character
 * (quotes, <, >, creole markers, backslash, !, $, %, braces, ...) becomes
 * `<U+XXXX>`, which PlantUML prints literally without interpreting it.
 */
function escapeText(text: string): string {
  let out = '';
  const chars = [...text];
  chars.forEach((ch, i) => {
    const plain =
      /[\p{L}\p{M}\p{N} .,()?'&:;+«»]/u.test(ch) ||
      // A lone hyphen or slash is plain text; `--` and `//` are creole markers.
      ((ch === '-' || ch === '/') && chars[i - 1] !== ch && chars[i + 1] !== ch);
    out += plain ? ch : `<U+${ch.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}>`;
  });
  return out;
}

/** Collapses whitespace (including newlines), wraps on words, escapes, joins with PlantUML's `\n`. */
function wrap(text: string, width: number): string {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    if (line !== '' && line.length + 1 + word.length > width) {
      lines.push(line);
      line = word;
    } else {
      line = line === '' ? word : `${line} ${word}`;
    }
  }
  if (line !== '') lines.push(line);
  return lines.map(escapeText).join('\\n');
}

/** Internal components most other internal components depend on, in model order. */
export function sharedComponentIds(model: ComponentModel): Set<string> {
  const internal = model.components.filter((c) => c.kind !== 'external_system').map((c) => c.id);
  const isInternal = new Set(internal);
  const out = new Set<string>();
  if (internal.length < SHARED_MIN_INTERNAL) return out;
  for (const id of internal) {
    const callers = new Set(model.relationships.filter((r) => r.to === id && isInternal.has(r.from)).map((r) => r.from));
    if (callers.size >= SHARED_MIN_CALLERS && callers.size / (internal.length - 1) >= SHARED_MIN_SHARE) out.add(id);
  }
  return out;
}

/**
 * Pure: raw component model → PlantUML source. Invalid records are dropped with
 * findings (rules.ts); order follows the model, so the same model always gives
 * the same bytes. Small models label every arrow with its capability; larger
 * ones are compact (see FULL_LABELS_MAX).
 */
export function generate(rawModel: unknown, options: GenerateOptions): Generated {
  const { model, findings } = checkModel(rawModel);
  if (model.components.length === 0) return { puml: '', displayed: { componentIds: [], relationshipIds: [], foldedRelationshipIds: [] }, findings };

  const layout = options.layout ?? 'smetana';
  const compact = layout === 'dot' || model.relationships.length > FULL_LABELS_MAX;
  const shared = compact ? sharedComponentIds(model) : new Set<string>();
  const isExternal = new Set(model.components.filter((c) => c.kind === 'external_system').map((c) => c.id));
  const folded = (r: ComponentModel['relationships'][number]) => shared.has(r.to) && !shared.has(r.from) && !isExternal.has(r.from);
  const usedBy = (id: string) => new Set(model.relationships.filter((r) => r.to === id && folded(r)).map((r) => r.from)).size;

  const number = new Map(model.relationships.map((r, i) => [r.id, i + 1]));
  const drawn = model.relationships.filter((r) => !folded(r));
  const displayed: Displayed = {
    componentIds: model.components.map((c) => c.id),
    relationshipIds: drawn.map((r) => r.id),
    foldedRelationshipIds: model.relationships.filter(folded).map((r) => r.id),
  };

  const alias = new Map(model.components.map((c, i) => [c.id, `n${i + 1}`]));
  const internal: string[] = [];
  const external: string[] = [];
  for (const c of model.components) {
    const name = wrap(c.name, NAME_WIDTH);
    if (c.kind === 'external_system') external.push(`component "${name}" <<external>> as ${alias.get(c.id)}`);
    else if (shared.has(c.id)) internal.push(`  component "${name}" <<used by ${usedBy(c.id)}>> as ${alias.get(c.id)} #E7F0F5`);
    else internal.push(`  component "${name}" as ${alias.get(c.id)}`);
  }

  const modeLines = model.relationships.some((r) => r.mode !== 'unknown') ? [`  ${MODE_LINE}`] : [];
  const open = options.openQuestions ?? 0;
  const questionLines = open === 0 ? [] : [`  <b>Open questions for the Solution Architect: ${open}.</b> The diagram may change once they are answered.`];

  const lines = ['@startuml'];
  if (layout === 'smetana') lines.push('!pragma layout smetana');
  lines.push('skinparam componentStyle uml2', 'skinparam shadowing false', ...PLANTUML_SKIN);
  if (layout === 'dot') lines.push('skinparam linetype ortho', 'skinparam nodesep 70', 'skinparam ranksep 80');
  if (internal.length > 0) {
    lines.push(`package "${escapeText(options.title.split(/\s+/).filter(Boolean).join(' '))}" {`, ...internal, '}');
  }
  lines.push(...external);
  for (const r of drawn) {
    const text = compact ? String(number.get(r.id)) : r.capability;
    const label = wrap(`${text}${r.basis === 'unknown' ? ' (?)' : ''}${MODE_MARK[r.mode]}`, LABEL_WIDTH);
    const assembly = layout === 'dot' && !isExternal.has(r.from) && !isExternal.has(r.to);
    lines.push(`${alias.get(r.from)} ${assembly ? ASSEMBLY[r.basis] : ARROW[r.basis]} ${alias.get(r.to)} : ${label}`);
  }
  if (compact) {
    const name = new Map(model.components.map((c) => [c.id, c.name]));
    // Plain lines first: a table here would share its columns with the relationship table.
    lines.push('legend bottom', ...SHAPE_LINES[layout].map((l) => `  ${l}`), `  ${BASIS_LINE}`, ...modeLines);
    if (shared.size > 0) lines.push('  <back:#E7F0F5> «used by N» </back> shared component: N components depend on it; those connections are not drawn and are marked (folded) below.');
    lines.push(...questionLines);
    lines.push('  |= # |= From → To |= Capability |');
    for (const r of model.relationships) {
      const n = `<color:${COLOR[r.basis]}>${number.get(r.id)}${r.basis === 'unknown' ? ' (?)' : ''}</color>`;
      const ends = `${escapeText(name.get(r.from)!)} → ${escapeText(name.get(r.to)!)}`;
      const capability = wrap(`${r.capability}${MODE_MARK[r.mode]}`, TABLE_WIDTH) + (folded(r) ? ' (folded)' : '');
      lines.push(`  | ${n} | ${ends} | ${capability} |`);
    }
    lines.push('endlegend');
  } else {
    lines.push('legend right', ...SHAPE_LINES[layout].map((l) => `  ${l}`), `  ${BASIS_LINE}`, ...modeLines, ...questionLines, 'endlegend');
  }
  lines.push('@enduml');
  return { puml: lines.join('\n') + '\n', displayed, findings };
}
