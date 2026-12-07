import { escapeText, PLANTUML_SKIN, wrapLabel } from '../../core/plantuml.js';
import type { Connector, IntegrationOutput } from './contract.js';

// The system architecture drawing of stage 4.7 (PlantUML, pure): one package per quantum with «style» or
// «style unknown», its components inside, external systems outside, and one arrow per connector labelled with
// its id, kind and the three dimensions. The pipeline renders it with core/plantuml.ts.

const ARROW: Record<Connector['kind'], string> = {
  call: '-->',
  message: '..>',
  shared_data: '--',
  unknown: '.[#D9480F].>',
};

/** Text from the input or the LLM on one line, escaped so PlantUML prints it literally (no new lines, no creole). */
const plain = (text: string) => escapeText(text.replace(/\s+/g, ' ').trim());

export function systemPuml(output: IntegrationOutput, names: ReadonlyMap<string, string>, title: string, layout: 'smetana' | 'dot' = 'smetana'): string {
  const lines = ['@startuml'];
  if (layout === 'smetana') lines.push('!pragma layout smetana');
  lines.push('skinparam componentStyle uml2', 'skinparam shadowing false', ...PLANTUML_SKIN, 'skinparam packageStyle rectangle', `title ${plain(title)} — system architecture (stage 4.7${output.provisional ? ', provisional' : ''})`);
  for (const q of output.quanta) {
    const style = q.style === 'unknown' ? 'style unknown' : q.style;
    lines.push(`package "${wrapLabel(`${q.id} ${plain(q.name)}`, 40)}" <<${style}>> as ${q.id} {`);
    for (const c of q.componentIds) lines.push(`  component "${plain(names.get(c) ?? c)}" as ${c}`);
    lines.push('}');
  }
  for (const e of output.externalSystems) {
    lines.push(`component "${plain(e.name)}" <<external>> as ${e.componentId}`);
    for (const q of e.quantumIds) lines.push(`${q} -- ${e.componentId} : ${e.relationshipIds.join(', ')}`);
  }
  for (const c of output.connectors) {
    const what = c.kind === 'shared_data' ? `shared data ${c.storeIds.join(', ')}` : `${c.kind} · ${c.communication}/${c.consistency}/${c.coordination}`;
    lines.push(`${c.fromQuantum} ${ARROW[c.kind]} ${c.toQuantum} : ${c.id} ${what}${c.saga ? `\\n${plain(c.saga)}` : ''}`);
  }
  lines.push(
    'legend bottom left',
    'Package: a quantum with the style of the approved 4.6 bundle, or «style unknown».',
    'Solid arrow: sync call. Dashed: async message. Line: shared store. Orange dashed: mode unknown.',
    'Labels: connector id, kind, communication/consistency/coordination.',
    'endlegend',
    '@enduml',
  );
  return `${lines.join('\n')}\n`;
}
