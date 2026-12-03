import { describe, expect, it } from 'vitest';
import type { ReviewCard } from '../../api/types';
import { cardKey, emptyDraft, missing, prefill, sortCards, toAnswers } from './answers';

const card = (over: Partial<ReviewCard> = {}): ReviewCard => ({
  id: 'V-microservices-Q1', l1: 'microservices', quantumId: 'Q1', proposed: 'layered', characteristics: [], checks: [], conflicts: 0,
  sourceSupport: true, whatIf: [], alternatives: [], moreAlternatives: 0, required: false, answered: false, ...over,
});

describe('review card answers', () => {
  const required = card({ id: 'V-layered-Q2', l1: 'layered', quantumId: 'Q2', required: true });
  const cards = [card(), required];

  it('puts required cards first', () => {
    expect(sortCards(cards).map((c) => c.id)).toEqual(['V-layered-Q2', 'V-microservices-Q1']);
  });

  it('pre-fills from saved answers, keeping the style the answer was about and ignoring unreadable ones', () => {
    const saved = [
      { l1: 'microservices', quantumId: 'Q1', l2: 'pipeline', answer: 'risky', reasons: [{ code: 'RC2', text: 'ops' }, { code: 'X' }],
        confidence: 'very_sure', scope: 'shared', alternative: 'microkernel', explanation: 'why' },
      { l1: 'nope', quantumId: 'Q2' },
    ];
    const drafts = prefill(cards, saved);
    expect(drafts[cardKey(cards[0]!)]).toEqual({ answer: 'risky', reasons: { RC2: 'ops' }, confidence: 'very_sure', scope: 'shared',
      alternative: 'microkernel', explanation: 'why', l2: 'pipeline' });
    expect(drafts[cardKey(required)]).toEqual(emptyDraft(required));
  });

  it('a saved answer without a confidence leaves it to be picked', () => {
    const drafts = prefill(cards, [{ l1: 'microservices', quantumId: 'Q1', l2: 'layered', answer: 'fits_naturally', reasons: [{ code: 'AGREE' }] }]);
    expect(missing(drafts[cardKey(cards[0]!)]!)).toEqual(['a confidence']);
  });

  it('sends every complete draft in card order and leaves untouched or unfinished ones out', () => {
    const drafts = prefill(cards, []);
    drafts[cardKey(required)] = { ...emptyDraft(required), answer: 'extra_effort', reasons: { AGREE: '', RC4: ' team ' }, confidence: 'guess', explanation: ' e ' };
    drafts[cardKey(cards[0]!)] = { ...emptyDraft(cards[0]!), answer: 'risky' };
    expect(missing(drafts[cardKey(cards[0]!)]!)).toEqual(['a reason', 'a confidence']);
    expect(toAnswers(cards, drafts)).toEqual([{
      l1: 'layered', quantumId: 'Q2', l2: 'layered', answer: 'extra_effort', reasons: [{ code: 'AGREE', text: '' }, { code: 'RC4', text: 'team' }],
      confidence: 'guess', scope: 'project', alternative: null, explanation: 'e',
    }]);
  });
});
