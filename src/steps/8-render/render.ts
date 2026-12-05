import type { Finding } from '../../contracts/finding.js';
import { type RenderOptions, runPlantUml } from '../../core/plantuml.js';
import { renderFailed } from './rules.js';

export { graphvizAvailable, type RenderOptions } from '../../core/plantuml.js';

// puml → svg via the shared PlantUML runner; a failure becomes STEP8-RENDER-FAILED.

export interface Rendered {
  /** Present only when PlantUML exited with code 0. */
  svg?: string;
  findings: Finding[];
}

/** Never throws: every failure becomes one STEP8-RENDER-FAILED finding. */
export async function renderSvg(puml: string, options: RenderOptions = {}): Promise<Rendered> {
  const result = await runPlantUml(puml, options);
  return result.svg !== undefined ? { svg: result.svg, findings: [] } : { findings: [renderFailed(result.error ?? 'PlantUML failed.')] };
}
