import type { Workflow } from '../../api/types';
import { useRun } from '../../run/context';
import { Reqs, TAG, useMore } from '../../ui';
import { plural } from '../../pipeline/format';

/** Workflows of step 2: name and sources on the left, the steps and what can go differently on the right. */
export function WorkflowRows({ workflows }: { workflows: Workflow[] }) {
  const { requirement } = useRun();
  const { shown, more } = useMore(workflows, 6);
  return (
    <>
      {shown.map((w) => (
        <div key={w.id} className="grid gap-x-8 gap-y-2 border-b border-line-2 px-[18px] py-3 md:grid-cols-[minmax(0,4fr)_minmax(0,8fr)]">
          <div className="min-w-0">
            <div className={TAG}>{w.id} · {plural(w.operationIds.length, 'operation').toUpperCase()}</div>
            <h3 className="m-0 text-lead font-semibold">{w.name}</h3>
            <div className="mt-1.5"><Reqs sources={w.sources} max={4} requirement={requirement} /></div>
          </div>
          <div className="min-w-0">
            <ol className="m-0 grid list-decimal gap-0.5 pl-5 marker:font-mono marker:text-meta marker:text-muted">
              {w.steps.map((s, i) => <li key={i}>{s}</li>)}
            </ol>
            {(w.conditions.length > 0 || w.exceptions.length > 0) && (
              <details className="mt-2">
                <summary className="cursor-pointer text-meta font-semibold">{plural(w.conditions.length, 'condition')} · {plural(w.exceptions.length, 'exception')}</summary>
                <ul className="m-0 mt-1 grid list-disc gap-0.5 pl-5 text-ink-2">
                  {w.conditions.map((c, i) => <li key={`c${i}`}>{c}</li>)}
                  {w.exceptions.map((c, i) => <li key={`e${i}`} className="text-wait">{c}</li>)}
                </ul>
              </details>
            )}
          </div>
        </div>
      ))}
      {more}
    </>
  );
}
