import {
  CONFIDENCES, REASON_CODES, REVIEW_ANSWERS, SCOPES, STYLES,
  type AnswerScope, type Confidence, type ReasonCode, type ReviewAnswer, type ReviewAnswerValue, type ReviewCard, type Style,
} from '../../api/types';

// The review card form of stage 4.6 (L2-V): one draft per card, filled from the answers the server
// already has, and turned back into the whole answer list that "Save answers" sends.

export interface AnswerDraft {
  answer: ReviewAnswerValue | '';
  /** The reasons picked, each with its free text. */
  reasons: Partial<Record<ReasonCode, string>>;
  confidence: Confidence | '';
  scope: AnswerScope;
  alternative: Style | '';
  explanation: string;
  /**
   * The L2 style the answer is about: the saved answer's, else the card's proposal. An answer can change the
   * style a quantum gets, and the server checks the answer against the style first proposed, so it is kept.
   */
  l2: Style;
}

export const cardKey = (card: { l1: string; quantumId: string }) => `${card.l1}|${card.quantumId}`;

export const emptyDraft = (card: ReviewCard): AnswerDraft =>
  ({ answer: '', reasons: {}, confidence: '', scope: 'project', alternative: '', explanation: '', l2: card.proposed });

const isOne = <T extends string>(values: readonly T[], v: unknown): v is T => typeof v === 'string' && (values as readonly string[]).includes(v);

/** A saved answer read defensively, as a draft; null when it does not name a card and a style. */
function readSaved(raw: unknown): { key: string; draft: AnswerDraft } | null {
  if (!raw || typeof raw !== 'object') return null;
  const a = raw as Record<string, unknown>;
  if (!isOne(STYLES, a.l1) || typeof a.quantumId !== 'string' || !isOne(STYLES, a.l2)) return null;
  const reasons: AnswerDraft['reasons'] = {};
  for (const r of Array.isArray(a.reasons) ? a.reasons : []) {
    const reason = r as { code?: unknown; text?: unknown } | null;
    if (reason && isOne(REASON_CODES, reason.code)) reasons[reason.code] = typeof reason.text === 'string' ? reason.text : '';
  }
  return {
    key: cardKey({ l1: a.l1, quantumId: a.quantumId }),
    draft: {
      answer: isOne(REVIEW_ANSWERS, a.answer) ? a.answer : '', reasons,
      confidence: isOne(CONFIDENCES, a.confidence) ? a.confidence : '',
      scope: isOne(SCOPES, a.scope) ? a.scope : 'project',
      alternative: isOne(STYLES, a.alternative) ? a.alternative : '',
      explanation: typeof a.explanation === 'string' ? a.explanation : '', l2: a.l2,
    },
  };
}

/** One draft per card; a card the server already has an answer for starts from it (the last one counts). */
export function prefill(cards: ReviewCard[], saved: unknown[]): Record<string, AnswerDraft> {
  const byCard = new Map<string, AnswerDraft>();
  for (const raw of saved) {
    const read = readSaved(raw);
    if (read) byCard.set(read.key, read.draft);
  }
  return Object.fromEntries(cards.map((card) => [cardKey(card), byCard.get(cardKey(card)) ?? emptyDraft(card)]));
}

/** Started: an answer or a reason was picked. */
export const touched = (d: AnswerDraft) => d.answer !== '' || Object.keys(d.reasons).length > 0;

/** What a started draft still lacks before it can be sent. */
export function missing(d: AnswerDraft): string[] {
  return [d.answer === '' && 'an answer', Object.keys(d.reasons).length === 0 && 'a reason', d.confidence === '' && 'a confidence']
    .filter((m): m is string => typeof m === 'string');
}

/** The whole answer list, in card order: every started, complete draft. */
export function toAnswers(cards: ReviewCard[], drafts: Record<string, AnswerDraft>): ReviewAnswer[] {
  return cards.flatMap((card) => {
    const d = drafts[cardKey(card)];
    if (!d || !touched(d) || missing(d).length > 0 || d.answer === '' || d.confidence === '') return [];
    return [{
      l1: card.l1, quantumId: card.quantumId, l2: d.l2, answer: d.answer,
      reasons: REASON_CODES.filter((code) => d.reasons[code] !== undefined).map((code) => ({ code, text: (d.reasons[code] ?? '').trim() })),
      confidence: d.confidence, scope: d.scope, alternative: d.alternative || null, explanation: d.explanation.trim(),
    }];
  });
}

/** Required cards first, otherwise in the server's order. */
export const sortCards = (cards: ReviewCard[]) => [...cards].sort((a, b) => Number(b.required) - Number(a.required));
