import { useState } from 'react';
import type { DecisionRecord, Style, StyleRecommendation } from '../../api/types';
import { fmtTime } from '../../pipeline/format';
import { Button, cx, FindingList, INPUT, Sheet, Spinner, TAG } from '../../ui';
import { styleName } from './names';
import type { useStyle } from './useStyle';

interface Props {
  rec: StyleRecommendation;
  decisions: DecisionRecord[];
  style: ReturnType<typeof useStyle>;
}

/** The architect's decision: approve one bundle by its system style, or reject with a comment. Decisions are append-only. */
export function DecisionPanel({ rec, decisions, style }: Props) {
  const [l1, setL1] = useState<Style | ''>(rec.bundles[0]?.l1 ?? '');
  const [comment, setComment] = useState('');
  const canApprove = rec.state === 'RECOMMENDED' && l1 !== '';
  const busy = style.busy === 'decision' || style.running;
  const error = style.error?.action === 'decision' ? style.error : null;
  const open = l1 ? rec.cards.filter((c) => c.l1 === l1 && c.required && !c.answered).length : 0;

  const send = async (decision: DecisionRecord['decision']) => {
    const ok = await style.decide({ decision, l1: decision === 'HUMAN_APPROVED' ? l1 || null : null, comment });
    if (ok) setComment('');
  };

  return (
    <Sheet strip={['Decision', decisions.length ? `${decisions.length} recorded` : 'none yet']}>
      <div className="grid gap-2.5 px-3.5 py-3">
        {rec.state === 'RECOMMENDED' ? (
          <label className="grid gap-0.5"><span className={TAG}>APPROVE THE BUNDLE OF</span>
            <select className={cx(INPUT, 'py-1')} value={l1} onChange={(e) => setL1(e.target.value as Style | '')}>
              {rec.bundles.map((b) => <option key={b.id} value={b.l1}>#{b.rank} {styleName(b.l1)}</option>)}
            </select>
          </label>
        ) : <p className="m-0 text-meta text-ink-2">The result is INCOMPATIBLE: there is no bundle to approve. You can reject it with a comment.</p>}
        {open > 0 && <p className="m-0 text-meta text-wait">{open} required review card(s) of this bundle are still unanswered.</p>}
        <textarea aria-label="Comment on the style decision" rows={2} className={INPUT} placeholder="Comment (required to reject: what must change)"
          value={comment} onChange={(e) => setComment(e.target.value)} />
        <div className="flex gap-2">
          <Button variant="accent" className="flex-1" disabled={busy || !canApprove} onClick={() => void send('HUMAN_APPROVED')}>
            {style.busy === 'decision' ? <Spinner /> : null}Approve {l1 ? styleName(l1) : ''}
          </Button>
          <Button className="flex-1" disabled={busy || comment.trim() === ''} onClick={() => void send('HUMAN_REJECTED')}>Reject</Button>
        </div>
        {error && <p role="alert" className="m-0 text-meta text-bad">{error.message}</p>}
        {style.decisionFindings.length > 0 && <FindingList findings={style.decisionFindings} />}
        {decisions.length > 0 && (
          <ol className="m-0 grid list-none gap-1.5 border-t border-line-2 p-0 pt-2">
            {[...decisions].reverse().map((d) => (
              <li key={d.id} className="text-meta">
                <span className="font-mono text-tag text-muted">{d.id} · {fmtTime(d.decidedAt) ?? d.decidedAt} · <span title={`Recommendation ${d.recommendationHash}`} className="underline decoration-dotted">recommendation</span></span>
                <span className={cx('block', d.decision === 'HUMAN_REJECTED' && 'text-bad')}>
                  {d.decision === 'HUMAN_APPROVED' ? `Approved ${styleName(d.l1)}` : 'Rejected'}{d.comment ? `: ${d.comment}` : ''}
                </span>
              </li>
            ))}
          </ol>
        )}
      </div>
    </Sheet>
  );
}
