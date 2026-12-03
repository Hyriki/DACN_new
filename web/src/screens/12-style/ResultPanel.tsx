import type { Finding, StyleRecommendation } from '../../api/types';
import { cx, FindingList, Sheet, TAG } from '../../ui';
import { BundleList } from './BundleList';
import { L1Table } from './L1Table';
import { styleName } from './names';

interface Props {
  rec: StyleRecommendation;
  findings: Finding[];
  groups: string[][];
  names: Map<string, string>;
}

/** The recommendation: its state, why when INCOMPATIBLE, the L1 ranking and the top bundles. */
export function ResultPanel({ rec, findings, groups, names }: Props) {
  const ok = rec.state === 'RECOMMENDED';
  const blocking = findings.filter((f) => f.severity === 'blocking');
  const lead = rec.bundles[0];

  return (
    <Sheet strip={['Result', rec.system.name || rec.system.id]}>
      <div className="grid gap-2 px-3.5 py-3">
        <div className="flex flex-wrap items-center gap-3">
          <span className={cx('rounded-[2px] border-[1.5px] px-2.5 py-1 font-mono text-lead font-semibold tracking-[0.04em]',
            ok ? 'border-accent bg-accent text-white' : 'border-bad bg-bad text-white')}>{rec.state}</span>
          <span className="text-ink-2">
            {ok ? lead ? <>Leading bundle: <b className="text-ink">{styleName(lead.l1)}</b> as the system style; top 3: {rec.top3.map(styleName).join(', ')}.</> : 'No bundle was built.'
              : 'No style can be recommended on this profile. The blocking findings say why.'}
          </span>
        </div>
        {!ok && blocking.length > 0 && <FindingList findings={blocking} />}
        {rec.assumptions.length > 0 && (
          <details>
            <summary className="cursor-pointer text-meta font-semibold">Assumptions ({rec.assumptions.length})</summary>
            <ul className="m-0 mt-1 grid list-disc gap-0.5 pl-4 text-meta text-ink-2">{rec.assumptions.map((a, i) => <li key={i}>{a}</li>)}</ul>
          </details>
        )}
      </div>
      {ok && (
        <>
          <h2 className={cx('m-0 border-t-[1.5px] border-ink px-3.5 pb-1 pt-2.5', TAG)}>SYSTEM STYLE (L1) · RANKING</h2>
          <L1Table rows={rec.l1} top3={rec.top3} />
          <h2 className={cx('m-0 border-t-[1.5px] border-ink px-3.5 pb-1 pt-2.5', TAG)}>TOP BUNDLES · STYLE PER QUANTUM (L2)</h2>
          <BundleList bundles={rec.bundles} groups={groups} names={names} />
        </>
      )}
    </Sheet>
  );
}
