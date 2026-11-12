import type { Finding } from '../../contracts/finding.js';
import type { Basis } from '../../contracts/model.js';
import { checkModel, type Displayed } from './rules.js';

export type Layout = 'smetana' | 'dot';

export interface GenerateOptions {
  /** Shown as the package name around internal components. */
  title: string;
  /** 'smetana' (default) needs no Graphviz; 'dot' uses PlantUML's default engine. */
  layout?: Layout;
}

export interface Generated {
  /** '' when there is no valid component (STEP8-NO-COMPONENTS). */
  puml: string;
  displayed: Displayed;
  findings: Finding[];
}

const NAME_WIDTH = 22;
const LABEL_WIDTH = 28;

const ARROW: Record<Basis, string> = {
  explicit: '..>',
  inferred: '.[#888888].>',
  unknown: '.[#D9480F].>',
};

const LEGEND = [
  'legend right',
  '  |= Arrow |= Basis |',
  '  | <color:#000000>..></color> | explicit: stated in a requirement |',
  '  | <color:#888888>..></color> | inferred: derived, not stated in a requirement |',
  '  | <color:#D9480F>..> (?)</color> | unknown: no source, needs BA confirmation |',
  'endlegend',
];

/**
 * Makes arbitrary text safe inside a quoted name or an arrow label. Letters,
 * digits, spaces and a few plain punctuation marks stay; every other character
 * (quotes, <, >, creole markers, backslash, !, $, %, braces, ...) becomes
 * `<U+XXXX>`, which PlantUML prints literally without interpreting it.
 */
function escapeText(text: string): string {
  let out = '';
  const chars = [...text];
  chars.forEach((ch, i) => {
    const plain =
      /[\p{L}\p{M}\p{N} .,()?'&:;+]/u.test(ch) ||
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

/**
 * Pure: raw component model → PlantUML source. Invalid records are dropped with
 * findings (rules.ts); order follows the model, so the same model always gives
 * the same bytes.
 */
export function generate(rawModel: unknown, options: GenerateOptions): Generated {
  const { model, findings } = checkModel(rawModel);
  const displayed: Displayed = {
    componentIds: model.components.map((c) => c.id),
    relationshipIds: model.relationships.map((r) => r.id),
  };
  if (model.components.length === 0) return { puml: '', displayed, findings };

  const alias = new Map(model.components.map((c, i) => [c.id, `n${i + 1}`]));
  const internal: string[] = [];
  const external: string[] = [];
  for (const c of model.components) {
    const name = wrap(c.name, NAME_WIDTH);
    if (c.kind === 'external_system') external.push(`component "${name}" <<external>> as ${alias.get(c.id)}`);
    else internal.push(`  component "${name}" as ${alias.get(c.id)}`);
  }

  const lines = ['@startuml'];
  if ((options.layout ?? 'smetana') === 'smetana') lines.push('!pragma layout smetana');
  lines.push('skinparam componentStyle uml2', 'skinparam shadowing false');
  if (internal.length > 0) {
    lines.push(`package "${escapeText(options.title.split(/\s+/).filter(Boolean).join(' '))}" {`, ...internal, '}');
  }
  lines.push(...external);
  for (const r of model.relationships) {
    const label = wrap(r.basis === 'unknown' ? `${r.capability} (?)` : r.capability, LABEL_WIDTH);
    lines.push(`${alias.get(r.from)} ${ARROW[r.basis]} ${alias.get(r.to)} : ${label}`);
  }
  lines.push(...LEGEND, '@enduml');
  return { puml: lines.join('\n') + '\n', displayed, findings };
}
