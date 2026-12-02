import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCsv } from '../../core/csv.js';
import { STYLES, type Style } from './contract.js';

// Reads the style-selection datasets and expert parameters (knowledge/style-selection/, copied from
// the stage's deliverables). Values stay on the star scale in expert_parameters.csv; `lambda`
// converts them to the Beta scale (report 3.5).

export const KNOWLEDGE_DIR = fileURLToPath(new URL('../../../knowledge/style-selection/', import.meta.url));

export const BOOK_ROWS = [
  'deployability', 'elasticity', 'evolutionary', 'fault_tolerance', 'modularity', 'overall_cost',
  'performance', 'reliability', 'scalability', 'simplicity', 'testability',
] as const;

const BOOK_NAME: Record<string, Style> = {
  Layered: 'layered', Pipeline: 'pipeline', Microkernel: 'microkernel', 'Service-based': 'service_based',
  'Event-driven': 'event_driven', 'Space-based': 'space_based',
  'Orchestration-driven service-oriented': 'orchestration_soa', Microservices: 'microservices',
};

export interface Params {
  /** E2 Beta prior strength. */
  alpha: number;
  /** E1 strengths. */
  mBook: number;
  mCaseMax: number;
  mGuideline: number;
  /** E6. */
  nMin: number;
  tossUpRaw: number;
  /** E7 share of structural fit in U_L1. */
  eta: number;
  /** E11 characteristics a quantum inherits from L1. */
  inherited: Set<string>;
  /** E12 compatibility penalty, star scale. */
  piRaw: number;
  /** E13 L2 flags, star scale (WEAK_COMPAT is not rescaled). */
  l2TossUpRaw: number;
  weakCompat: number;
  lowFitRaw: number;
  /** E14 bundle mix. */
  mu: number;
  /** E17 level cut-offs (natural, conditional) and exclusion threshold. */
  cNatural: number;
  cConditional: number;
  cMin: number;
  /** E3, E4, E5 S2 filter. */
  delta: number;
  kMin: number;
  covMin: number;
  /** E19 value of each review answer. */
  answerValues: Record<'fits_naturally' | 'extra_effort' | 'risky' | 'should_not', number>;
  /** E21 alternatives shown per card. */
  alternativesShown: number;
}

/** λ = m_book / (m_book + 2α): a book-only cell scores 0.5 + λ·(v − 0.5). */
export const lambda = (p: Pick<Params, 'mBook' | 'alpha'>): number => p.mBook / (p.mBook + 2 * p.alpha);

/** One piece of evidence about how well `style` delivers `char`: value x ∈ [0,1] with strength m. */
export interface Item {
  source: 'book' | 'model_A' | 'case' | 'guideline';
  ref: string;
  style: Style;
  char: string;
  x: number;
  m: number;
}

export interface CardCheckData { id: string; via: string; question: string; status: string; answer: string }

export interface Knowledge {
  params: Params;
  /** Book stars (1..5) per style and book row; modular_monolith is the D2 placeholder. */
  book: Record<Style, Record<string, number>>;
  /** Book and Model A items: they do not depend on the scope. */
  staticItems: Item[];
  cases: Record<string, string>[];
  guidelines: Record<string, string>[];
  /** C(L1, L2) from the compatibility v3 table. */
  compat: Map<string, number>;
  /** E8: direction (+1/0/−1) of each distributed style per structural signal. */
  directions: Record<string, Partial<Record<Style, number>>>;
  /** E10: characteristic → book rows with a strength. */
  charMap: Map<string, { row: string; strength: number }[]>;
  /** D5: L1|L2 pairs with a published source. */
  sourceSupport: Set<string>;
  /** L2-V card checks per L1|L2 pair. */
  checks: Record<string, CardCheckData[]>;
  /** Styles whose quanta share state through an implicit global network (style_features.csv): eventual consistency. */
  eventualStyles: Set<Style>;
  notes: string[];
}

export const pairKey = (l1: string, l2: string): string => `${l1}|${l2}`;

const firstNumber = (text: string): number => {
  const m = /[-0-9.]+/.exec(text);
  if (!m) throw new Error(`expert parameter has no number: ${text}`);
  return Number(m[0]);
};

const capture = (text: string, re: RegExp): number => {
  const m = re.exec(text);
  if (!m?.[1]) throw new Error(`expert parameter does not match ${re}: ${text}`);
  return Number(m[1]);
};

export function loadParams(dir: string = KNOWLEDGE_DIR): Params {
  const p = Object.fromEntries(readCsv(dir, 'expert_parameters.csv').map((r) => [r.id!, r.default ?? '']));
  const get = (id: string): string => {
    const v = p[id];
    if (v === undefined) throw new Error(`expert parameter ${id} is missing`);
    return v;
  };
  const e1 = get('E1');
  const e19 = get('E19');
  return {
    alpha: firstNumber(get('E2')),
    mBook: capture(e1, /book ([0-9.]+)/),
    mCaseMax: capture(e1, /case <= ([0-9.]+)/),
    mGuideline: capture(e1, /guideline ([0-9.]+)/),
    nMin: capture(get('E6'), /N < ([0-9.]+)/),
    tossUpRaw: capture(get('E6'), /U3 - U4 < ([0-9.]+)/),
    eta: firstNumber(get('E7')),
    inherited: new Set(get('E11').split(',').map((c) => c.trim())),
    piRaw: firstNumber(get('E12')),
    l2TossUpRaw: capture(get('E13'), /L2_TOSS_UP ([0-9.]+)/),
    weakCompat: capture(get('E13'), /WEAK_COMPAT ([0-9.]+)/),
    lowFitRaw: capture(get('E13'), /LOW_FIT ([0-9.]+)/),
    mu: firstNumber(get('E14')),
    cNatural: capture(get('E17'), /natural >= ([0-9.]+)/),
    cConditional: capture(get('E17'), /conditional >= ([0-9.]+)/),
    cMin: capture(get('E17'), /excluded < ([0-9.]+)/),
    delta: firstNumber(get('E3')),
    kMin: firstNumber(get('E4')),
    covMin: firstNumber(get('E5')),
    answerValues: {
      fits_naturally: capture(e19, /Fits naturally ([0-9.]+)/),
      extra_effort: capture(e19, /extra effort ([0-9.]+)/),
      risky: capture(e19, /Risky ([0-9.]+)/),
      should_not: capture(e19, /Should not be done ([0-9.]+)/),
    },
    alternativesShown: firstNumber(get('E21')),
  };
}

/** Model A strength per row status (E1); UNKNOWN rows are skipped. */
const MODEL_A_M: Record<string, number> = { EXTRACTED: 2, DERIVED: 1, MEASURED: 3 };

/**
 * Vocabulary of the evidence files → canonical characteristic(s) with a share (same as the engine):
 * maintainability and modifiability are split over modularity and evolutionary.
 */
const ALIASES: Record<string, [string, number][]> = {
  evolvability: [['evolutionary', 1]],
  modifiability: [['evolutionary', 0.5], ['modularity', 0.5]],
  cost: [['overall_cost', 1]],
  maintainability: [['modularity', 0.5], ['evolutionary', 0.5]],
};

export const normName = (name: string): string => name.trim().toLowerCase().replace(/[\s-]+/g, '_');

export function canon(name: string): [string, number][] {
  const n = normName(name);
  return ALIASES[n] ?? [[n, 1]];
}

const isStyle = (s: string): s is Style => (STYLES as readonly string[]).includes(s);

function readCsv(dir: string, file: string): Record<string, string>[] {
  return parseCsv(readFileSync(join(dir, file), 'utf8'));
}

export function loadKnowledge(dir: string = KNOWLEDGE_DIR): Knowledge {
  const params = loadParams(dir);
  const notes: string[] = [];

  const book = {} as Record<Style, Record<string, number>>;
  for (const r of readCsv(dir, '01_book/architecture_style_ratings.csv')) {
    const style = BOOK_NAME[r.architecture_style ?? ''];
    if (!style) continue;
    // Stored as stars/5.
    book[style] = Object.fromEntries(BOOK_ROWS.map((c) => [c, Math.round(Number(r[c]) * 5)]));
  }
  // D2: modular_monolith is not in the 1st edition, so its row is a visible placeholder.
  book.modular_monolith = { ...book.layered, modularity: 3, evolutionary: 2 };
  notes.push('modular_monolith book row is the D2 placeholder (layered, modularity 3, evolutionary 2)');

  const staticItems: Item[] = [];
  for (const style of STYLES) {
    const tag = style === 'modular_monolith' ? ' (D2 placeholder)' : '';
    for (const [c, stars] of Object.entries(book[style])) {
      staticItems.push({ source: 'book', ref: `${c}=${stars}★${tag}`, style, char: c, x: (stars - 1) / 4, m: params.mBook });
    }
  }
  for (const r of readCsv(dir, '02_model_A/model_A_style_quality.csv')) {
    const m = MODEL_A_M[r.status ?? ''];
    const style = r.style ?? '';
    if (m === undefined || !isStyle(style)) continue;
    for (const [c, share] of canon(r.quality_attribute ?? '')) {
      staticItems.push({ source: 'model_A', ref: `${r.source_id}:${r.quality_attribute}=${r.rating}`, style, char: c, x: Number(r.x_norm), m: m * share });
    }
  }

  const compat = new Map<string, number>();
  for (const r of readCsv(dir, '04_compatibility/style_compatibility.csv')) {
    compat.set(pairKey(r.system_style_L1 ?? '', r.quantum_style_L2 ?? ''), Number(r.value));
  }

  const directions: Knowledge['directions'] = {};
  for (const r of readCsv(dir, '04_compatibility/structural_fit_directions.csv')) {
    directions[r.signal ?? ''] = Object.fromEntries(
      STYLES.filter((s) => r[s] !== undefined && r[s] !== '').map((s) => [s, Number(r[s])]),
    );
  }

  const charMap = new Map<string, { row: string; strength: number }[]>();
  for (const r of readCsv(dir, 'char_map.csv')) {
    const key = normName(r.characteristic ?? '');
    charMap.set(key, [...(charMap.get(key) ?? []), { row: r.book_row ?? '', strength: Number(r.strength) }]);
  }

  const sourceSupport = new Set(readCsv(dir, '04_compatibility/source_support.csv').map((r) => pairKey(r.system_style_L1 ?? '', r.quantum_style_L2 ?? '')));

  const rawChecks = JSON.parse(readFileSync(join(dir, '04_compatibility/compatibility_checks.json'), 'utf8')) as Record<string, { checks: CardCheckData[] }>;
  const checks = Object.fromEntries(Object.entries(rawChecks).map(([k, v]) => [k, v.checks]));

  const eventualStyles = new Set<Style>(
    readCsv(dir, '04_compatibility/style_features.csv')
      .filter((r) => (r.supported_data_transfers ?? '').includes('implicit_global_network') && isStyle(r.style ?? ''))
      .map((r) => r.style as Style),
  );

  return {
    params, book, staticItems, compat, directions, charMap, sourceSupport, checks, eventualStyles, notes,
    cases: readCsv(dir, '03_practices/practice_cases.csv'),
    guidelines: readCsv(dir, '03_practices/practice_guidelines.csv'),
  };
}
