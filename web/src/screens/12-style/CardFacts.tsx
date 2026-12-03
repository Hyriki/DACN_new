import type { ReviewCard } from '../../api/types';
import { cx, TAG } from '../../ui';
import { ANSWER_LABEL, charName, fmt3, styleName } from './names';

const CHECK_TONE: Record<string, string> = { fail: 'text-bad', pass: 'text-ink', note: 'text-ink-2' };

/** What a review card shows: the quantum's characteristics, the checks, what each answer would change, the alternatives. */
export function CardFacts({ card }: { card: ReviewCard }) {
  return (
    <div className="grid content-start gap-2.5 text-meta">
      {!card.sourceSupport && <p className="m-0 text-wait">No source supports {styleName(card.l1)} × {styleName(card.proposed)}; this card needs your judgement.</p>}
      <div>
        <div className={TAG}>CHARACTERISTICS OF THE QUANTUM</div>
        <p className="m-0 flex flex-wrap gap-1.5">
          {card.characteristics.length === 0 ? <span className="text-muted">none</span> : card.characteristics.map((c) => (
            <span key={c.name} className="border border-line px-1.5 font-mono text-tag">{charName(c.name)} {fmt3(c.weight)}</span>
          ))}
        </p>
      </div>
      {card.checks.length > 0 && (
        <details open={card.conflicts > 0}>
          <summary className={cx('cursor-pointer', TAG, card.conflicts > 0 && 'text-bad')}>
            CHECKS ({card.checks.length}{card.conflicts > 0 ? ` · ${card.conflicts} failed` : ''})
          </summary>
          <ul className="m-0 mt-1 grid list-none gap-1 p-0">
            {card.checks.map((c) => (
              <li key={c.id} className="grid grid-cols-[64px_minmax(0,1fr)] gap-2">
                <span className={cx('font-mono text-tag uppercase', CHECK_TONE[c.status] ?? 'text-ink-2')}>{c.status}</span>
                <span><span className="text-ink">{c.question}</span>{c.answer && <span className="block text-ink-2">{c.answer}</span>}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
      <div>
        <div className={TAG}>WHAT EACH ANSWER WOULD CHANGE</div>
        <ul className="m-0 grid list-none gap-0.5 p-0">
          {card.whatIf.map((w) => (
            <li key={w.answer} className="grid grid-cols-[160px_minmax(0,1fr)] gap-2">
              <span className="text-ink-2">{ANSWER_LABEL[w.answer]}</span>
              <span>
                → {w.chosen === card.proposed ? <span className="text-ink-2">keeps {styleName(w.chosen)}</span> : <b>{styleName(w.chosen)}</b>}
                {w.tie && <span className="ml-1.5 font-mono text-tag text-wait">tie</span>}
              </span>
            </li>
          ))}
        </ul>
      </div>
      {card.alternatives.length > 0 && (
        <div>
          <div className={TAG}>ALTERNATIVES</div>
          <ul className="m-0 grid list-none gap-0.5 p-0 font-mono text-tag">
            {card.alternatives.map((a) => (
              <li key={a.style}><span className="font-sans text-meta font-semibold">{styleName(a.style)}</span> Final {fmt3(a.final)} · Fit {fmt3(a.fit)} · C {fmt3(a.c)}</li>
            ))}
            {card.moreAlternatives > 0 && <li className="text-muted">and {card.moreAlternatives} more</li>}
          </ul>
        </div>
      )}
    </div>
  );
}
