import { CONFIDENCES, REASON_CODES, REVIEW_ANSWERS, SCOPES, type ReasonCode, type ReviewCard, type Style } from '../../api/types';
import { cx, INPUT, TAG } from '../../ui';
import { type AnswerDraft, missing, touched } from './answers';
import { ANSWER_LABEL, CONFIDENCE_LABEL, reasonLabel, SCOPE_LABEL, styleName } from './names';

interface Props {
  card: ReviewCard;
  draft: AnswerDraft;
  onChange: (draft: AnswerDraft) => void;
}

const CHOICE = 'flex cursor-pointer items-center gap-1.5 text-meta';

/** The architect's answer on one card: answer, reasons, confidence, scope, an optional alternative and an explanation. */
export function AnswerForm({ card, draft, onChange }: Props) {
  const set = (patch: Partial<AnswerDraft>) => onChange({ ...draft, ...patch });
  const toggle = (code: ReasonCode, on: boolean) => {
    const reasons = { ...draft.reasons };
    if (on) reasons[code] = reasons[code] ?? '';
    else delete reasons[code];
    set({ reasons });
  };
  const lacking = touched(draft) ? missing(draft) : [];
  const name = `answer-${card.id}`;

  return (
    <fieldset className="m-0 grid content-start gap-2.5 border-0 p-0">
      <legend className="sr-only">Your answer on {card.id}</legend>
      {draft.l2 !== card.proposed && <p className="m-0 text-meta text-ink-2">Answered for {styleName(draft.l2)}, the style first proposed; your answer changed the choice.</p>}
      <div role="radiogroup" aria-label="Answer" className="grid grid-cols-2 gap-1">
        {REVIEW_ANSWERS.map((a) => (
          <label key={a} className={cx('cursor-pointer border px-2 py-1 text-meta has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent-halo', draft.answer === a ? 'border-accent bg-accent-soft font-semibold text-accent' : 'border-line')}>
            <input type="radio" name={name} className="sr-only" checked={draft.answer === a} onChange={() => set({ answer: a })} />{ANSWER_LABEL[a]}
          </label>
        ))}
      </div>
      <div>
        <div className={TAG}>REASONS</div>
        <ul className="m-0 grid list-none gap-1 p-0">
          {REASON_CODES.map((code) => (
            <li key={code} className="grid grid-cols-[150px_minmax(0,1fr)] items-center gap-2">
              <label className={CHOICE}><input type="checkbox" checked={draft.reasons[code] !== undefined} onChange={(e) => toggle(code, e.target.checked)} />{reasonLabel(code)}</label>
              {code !== 'AGREE' && draft.reasons[code] !== undefined && (
                <input type="text" aria-label={`${code} note`} placeholder="Short note" className={cx(INPUT, 'py-1')} value={draft.reasons[code]}
                  onChange={(e) => set({ reasons: { ...draft.reasons, [code]: e.target.value } })} />
              )}
            </li>
          ))}
        </ul>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className="grid gap-0.5"><span className={TAG}>CONFIDENCE</span>
          <select className={cx(INPUT, 'py-1')} value={draft.confidence} onChange={(e) => set({ confidence: e.target.value as AnswerDraft['confidence'] })}>
            <option value="">Pick one…</option>
            {CONFIDENCES.map((c) => <option key={c} value={c}>{CONFIDENCE_LABEL[c]}</option>)}
          </select>
        </label>
        <label className="grid gap-0.5"><span className={TAG}>ALTERNATIVE (OPTIONAL)</span>
          <select className={cx(INPUT, 'py-1')} value={draft.alternative} onChange={(e) => set({ alternative: e.target.value as Style | '' })}>
            <option value="">None</option>
            {card.alternatives.filter((a) => a.style !== draft.l2).map((a) => <option key={a.style} value={a.style}>{styleName(a.style)}</option>)}
          </select>
        </label>
      </div>
      <div role="radiogroup" aria-label="Scope" className="flex flex-wrap gap-x-4 gap-y-1">
        {SCOPES.map((s) => (
          <label key={s} className={CHOICE}><input type="radio" name={`${name}-scope`} checked={draft.scope === s} onChange={() => set({ scope: s })} />{SCOPE_LABEL[s]}</label>
        ))}
      </div>
      <textarea aria-label="Explanation" rows={2} placeholder="Explanation (needed when you disagree with the computed compatibility)" className={INPUT}
        value={draft.explanation} onChange={(e) => set({ explanation: e.target.value })} />
      {lacking.length > 0 && <p className="m-0 text-meta text-wait">Still needs {lacking.join(', ')}; it is not sent until complete.</p>}
    </fieldset>
  );
}
