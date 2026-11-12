import type { Finding } from '../../contracts/finding.js';
import { generate, type Layout } from './generate.js';
import { renderSvg } from './render.js';
import { checkRendered, type Displayed } from './rules.js';

export interface RenderModelOptions {
  title: string;
  layout?: Layout;
}

export interface RenderModelResult {
  /** False when a blocking finding exists (no components, or PlantUML failed). */
  ok: boolean;
  /** Present whenever there was something to draw, even if PlantUML then failed. */
  puml?: string;
  svg?: string;
  /** Ids actually declared in the puml, in model order. */
  displayed: Displayed;
  findings: Finding[];
}

/**
 * Step 8: component model → PlantUML → SVG. No LLM. Does not mutate `rawModel`.
 * Invalid records are dropped with findings; the rest is drawn.
 */
export async function renderModel(rawModel: unknown, options: RenderModelOptions): Promise<RenderModelResult> {
  const { puml, displayed, findings } = generate(rawModel, options);
  if (findings.some((f) => f.severity === 'blocking')) return { ok: false, displayed, findings };

  const rendered = await renderSvg(puml);
  findings.push(...rendered.findings);
  if (rendered.svg === undefined) return { ok: false, puml, displayed, findings };

  findings.push(...checkRendered(rendered.svg, displayed));
  return { ok: true, puml, svg: rendered.svg, displayed, findings };
}
