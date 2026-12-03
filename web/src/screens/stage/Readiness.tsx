import type { ReactNode } from 'react';
import type { StageMeta } from '../../pipeline/stages';
import { STAGES } from '../../pipeline/stages';
import { useRun } from '../../run/context';
import { Check, Sheet } from '../../ui';
import { andList, plural } from '../../pipeline/format';

/** What this run already has of the things a later stage will need. */
export function Readiness({ stage }: { stage: StageMeta }) {
  const { detail, input } = useRun();
  const model = detail.model;
  const pkg = detail.package;
  const decision = pkg ? detail.reviews.filter((r) => r.revision === pkg.revision).at(-1)?.decision : undefined;
  const constraints = input?.constraints ?? [];
  const final = stage.sec === STAGES.at(-1)!.sec;
  const before = STAGES.filter((s) => !s.released && !s.integrated && s.sec < stage.sec).map((s) => s.sec);
  const connectedBefore = STAGES.filter((s) => s.integrated && s.sec < stage.sec).map((s) => s.sec);

  return (
    <Sheet strip={['What this run has', `stage ${stage.sec}`]}>
      <ul className="m-0 list-none p-0 [&>li+li]:border-t [&>li+li]:border-line-2">
        <Item on={model !== null} title="Component model">
          {!model ? 'Stage 4.3 has not produced a model.' : (
            <>
              Rev {model.revision}, {plural(model.components.length, 'component')}, {plural(model.relationships.length, 'dependency', 'dependencies')}.{' '}
              {decision === 'accept' ? 'Accepted.' : decision === 'reject' ? <span className="text-bad">Rejected.</span> : <span className="text-wait">Awaiting review.</span>}
            </>
          )}
        </Item>
        {final && (
          <Item on={constraints.length > 0} title="Constraints in the input">
            {constraints.length === 0 ? 'The input has no constraints.' : (
              <ul className="m-0 grid list-none gap-0.5 p-0">
                {constraints.slice(0, 4).map((c) => (
                  <li key={c.id}><b className="font-mono text-meta font-semibold text-ink">{c.id}</b> {c.title ? `${c.title}: ` : ''}{c.text}</li>
                ))}
                {constraints.length > 4 && <li>and {constraints.length - 4} more</li>}
              </ul>
            )}
          </Item>
        )}
        <Item on={false} title={final ? 'Architectural proposal' : 'Results of earlier stages'}>
          {final ? 'Produced in stage 4.7, after refinement, Quantum and style (4.4–4.6 run as previews). Not released.'
            : before.length ? `Needs stage ${before.join(', ')}. Not released.`
            : connectedBefore.length ? `Local demo integration is available through stages ${andList(connectedBefore)}; this downstream stage is not released.`
            : 'This stage comes right after the Initial Component Diagram. Not released.'}
        </Item>
      </ul>
    </Sheet>
  );
}

function Item({ on, title, children }: { on: boolean; title: string; children: ReactNode }) {
  return (
    <li className="grid grid-cols-[18px_minmax(0,1fr)] gap-[11px] px-3.5 py-2.5">
      <span className="pt-0.5"><Check on={on} label={on ? 'present' : 'missing'} /></span>
      <span>
        <b className="block font-semibold">{title}</b>
        <span className="block text-ink-2">{children}</span>
      </span>
    </li>
  );
}
