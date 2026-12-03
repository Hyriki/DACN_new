import type { GuardResult } from '../../api/types';
import { cx } from '../../ui';
import { axisRows } from './axes';

const TONE = { PASSED: 'border-accent', PASSED_WITH_WARNINGS: 'border-wait', BLOCKED: 'border-bad' } as const;
const TEXT = { PASSED: 'Guard passed', PASSED_WITH_WARNINGS: 'Guard passed with warnings', BLOCKED: 'Guard blocked' } as const;

/** One guard result: blocking rules, warnings, the score and what changed against the base option. */
export function GuardCheck({ guard, title }: { guard: GuardResult; title?: string }) {
  return (
    <div role="status" className={cx('grid gap-1 border-l-[3px] pl-2.5 text-meta', TONE[guard.status])}>
      <b className={guard.status === 'BLOCKED' ? 'text-bad' : guard.status === 'PASSED_WITH_WARNINGS' ? 'text-wait' : 'text-ink'}>
        {title ? `${title}: ` : ''}{TEXT[guard.status]} · k={guard.k}{guard.score !== undefined ? ` · score ${guard.score}` : ''}
        {guard.baseOption ? ` · from option ${guard.baseOption}${guard.modified ? ' (edited)' : ''}` : ''}
      </b>
      {guard.blocking.map((m) => <span key={m} className="text-bad">✕ {m}</span>)}
      {guard.warnings.map((m) => <span key={m} className="text-wait">⚠ {m}</span>)}
      {guard.vector && (
        <span className="font-mono text-tag text-ink-2">{axisRows(guard.vector).map((r) => `${r.label} ${r.value}`).join(' · ')}</span>
      )}
      {guard.deltaVsBase && guard.deltaVsBase.length > 0 && <span className="text-ink-2">Against option {guard.baseOption}: {guard.deltaVsBase.join('; ')}</span>}
    </div>
  );
}
