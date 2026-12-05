import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCsv } from '../../core/csv.js';
import { STYLES, type Style } from './contract.js';

// Reads the two files of knowledge/style-selection/04_compatibility/ that stage 4.7 needs (the same folder
// steps/12-style/knowledge.ts reads; steps do not import each other, so this is a small copy):
// style_features.csv, the conceptual features of Abd-Allah (1996, s.6.3 Table 6) per style, and
// compatibility_checks.json, the checks of each L1|L2 pair with their status.

export const COMPATIBILITY_DIR = fileURLToPath(new URL('../../../knowledge/style-selection/04_compatibility/', import.meta.url));

export interface StyleFeatures {
  style: Style;
  dynamism: string;
  /** '+'-joined: shared_data_variables, explicit_data_connectors, implicit_global_network. */
  dataTransfers: string[];
  /** yes, no, optional or N/A. */
  triggering: string;
  concurrency: string;
  distribution: 'single_node' | 'multiple_nodes' | 'unknown';
  layering: string;
  encapsulation: string;
}

export interface PairCheck { id: string; via: string; question: string; status: string; answer: string }

export interface IntegrationKnowledge {
  features: Map<Style, StyleFeatures>;
  /** `L1|L2` → checks. */
  checks: Map<string, PairCheck[]>;
}

const isStyle = (s: string): s is Style => (STYLES as readonly string[]).includes(s);

export function loadIntegrationKnowledge(dir: string = COMPATIBILITY_DIR): IntegrationKnowledge {
  const features = new Map<Style, StyleFeatures>();
  for (const r of parseCsv(readFileSync(join(dir, 'style_features.csv'), 'utf8'))) {
    const style = (r.style ?? '').trim();
    if (!isStyle(style)) continue;
    const distribution = r.distribution === 'single_node' || r.distribution === 'multiple_nodes' ? r.distribution : 'unknown';
    features.set(style, {
      style, dynamism: r.dynamism ?? '', dataTransfers: (r.supported_data_transfers ?? '').split('+').map((s) => s.trim()).filter(Boolean),
      triggering: r.triggering_capability ?? '', concurrency: r.concurrency ?? '', distribution, layering: r.layering ?? '', encapsulation: r.encapsulation ?? '',
    });
  }
  const raw = JSON.parse(readFileSync(join(dir, 'compatibility_checks.json'), 'utf8')) as Record<string, { checks?: PairCheck[] }>;
  const checks = new Map(Object.entries(raw).map(([pair, v]) => [pair, v.checks ?? []]));
  return { features, checks };
}
