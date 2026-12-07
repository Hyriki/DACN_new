import type { Finding } from '../../contracts/finding.js';
import { escapeText, PLANTUML_SKIN, wrapLabel } from '../../core/plantuml.js';
import type { DeploymentArtifact, DeploymentModel, DeploymentNode } from './contract.js';
import { finding, RULES } from './rules.js';

// Deployment model → PlantUML, in a subset of the Architecture KB profile ARCH_KB_PUML_PROFILE_V1_1 (§5): one
// environment frame `<<environment.*>>`, nodes `<<node.*>>`, artifacts nested in their node (UML §19.2.4 prefers
// nesting to «deploy» arrows), data stores as `database`, external nodes outside the frame, and paths as
// `[P1] NETWORK(protocols=…,logical=…)`. Aliases are the record ids, so the SVG check can find every element.

export interface GenerateOptions {
  title?: string;
  /** Graphviz missing: PlantUML's built-in smetana layout. */
  smetana?: boolean;
}

const factNote = (ids: readonly string[]) => (ids.length ? `\\n{${ids.join(', ')}}` : '');
/** A quoted label: the name wrapped on words (a joined quantum name is long), the fact IDs on their own line. */
/** Text from the input or the LLM on one line, escaped so PlantUML prints it literally (no new lines, no creole). */
const plain = (text: string) => escapeText(text.replace(/\s+/g, ' ').trim());
const label = (name: string, factIds: readonly string[] = []) => `"${wrapLabel(plain(name))}${factNote(factIds)}"`;

function artifactLine(a: DeploymentArtifact, indent: string): string {
  const text = label(a.name, a.factIds);
  if (a.kind === 'data_store') return `${indent}database ${text} as ${a.id} <<data_store>>`;
  const stereotype = a.kind === 'deployable_unit' ? `instance-of:${a.quantumId}` : a.kind;
  return `${indent}artifact ${text} as ${a.id} <<${stereotype}>>`;
}

/** PlantUML of one deployment model. */
export function generateDeployment(model: DeploymentModel, options: GenerateOptions = {}): string {
  const artifacts = new Map(model.artifacts.map((a) => [a.id, a]));
  const onNode = (id: string) => model.deployments.filter((d) => d.nodeId === id).map((d) => artifacts.get(d.artifactId)).filter((a): a is DeploymentArtifact => !!a);
  const children = (id: string | null) => model.nodes.filter((n) => n.parentId === id);
  const nodeIds = new Set(model.nodes.map((n) => n.id));
  const roots = model.nodes.filter((n) => n.parentId === null || !nodeIds.has(n.parentId));

  const nodeBlock = (n: DeploymentNode, indent: string, seen: Set<string>): string[] => {
    if (seen.has(n.id)) return [];
    seen.add(n.id);
    const head = `${indent}node ${label(n.name, n.factIds)} as ${n.id} <<node.${n.kind}>>`;
    // Graphviz lays out nested elements best when the nested nodes come first, then the simple elements.
    const inner = [...children(n.id).flatMap((c) => nodeBlock(c, `${indent}  `, seen)), ...onNode(n.id).map((a) => artifactLine(a, `${indent}  `))];
    return inner.length ? [`${head} {`, ...inner, `${indent}}`] : [head];
  };

  const seen = new Set<string>();
  const env = model.environment;
  const lines = [
    '@startuml deployment',
    ...(options.smetana ? ['!pragma layout smetana'] : []),
    ...(options.title ? [`title ${plain(options.title)}`] : []),
    'skinparam shadowing false',
    ...PLANTUML_SKIN,
    'left to right direction',
    '',
    `frame ${label(env.name, env.factIds)} as ${env.id} <<environment.${env.kind}>> {`,
    ...roots.filter((n) => n.kind !== 'external_node').flatMap((n) => nodeBlock(n, '  ', seen)),
    '}',
    ...roots.filter((n) => n.kind === 'external_node').flatMap((n) => nodeBlock(n, '', seen)),
    '',
    ...model.paths.map((p) => {
      const logical = [...p.connectorIds, ...p.storeIds, ...p.relationshipIds, ...p.factIds].join('|') || 'unknown';
      return `${p.fromNodeId} -- ${p.toNodeId} : [${p.id}] NETWORK(protocols=${plain(p.protocol)},logical=${logical})`;
    }),
    '@enduml',
    '',
  ];
  return lines.join('\n');
}

/**
 * The SVG of PlantUML 1.2026 draws a node that contains something as `<g class="cluster">` and a leaf as
 * `<g class="entity">`, both with `data-qualified-name` = the dotted path of aliases (spiked 2026-12-05), and every
 * path as `<g class="link">`. Each node, artifact and the frame must appear once; links must match the paths.
 */
export function checkRendered(svg: string, model: DeploymentModel): Finding[] {
  const drawn = new Set<string>();
  for (const tag of svg.match(/<g\b[^>]*\bclass="(?:cluster|entity)"[^>]*>/g) ?? []) {
    const name = /data-qualified-name="([^"]*)"/.exec(tag)?.[1];
    if (name) drawn.add(name.split('.').at(-1)!);
  }
  const expected = [model.environment.id, ...model.nodes.map((n) => n.id), ...model.artifacts.filter((a) => model.deployments.some((d) => d.artifactId === a.id)).map((a) => a.id)];
  const missing = expected.filter((id) => !drawn.has(id));
  const links = (svg.match(/<g\b[^>]*\bclass="link"[^>]*>/g) ?? []).length;
  const out: Finding[] = [];
  if (missing.length) out.push(finding(RULES.RENDER_MISMATCH, 'warning', '/svg', `The SVG does not show ${missing.join(', ')}.`));
  if (links !== model.paths.length) out.push(finding(RULES.RENDER_MISMATCH, 'warning', '/svg', `The SVG shows ${links} links for ${model.paths.length} communication paths.`));
  return out;
}
