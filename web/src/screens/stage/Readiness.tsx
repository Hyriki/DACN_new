import type { ReactNode } from 'react';
import type { StageMeta } from '../../pipeline/stages';
import { STAGES } from '../../pipeline/stages';
import { useRun } from '../../run/context';
import { Check, Sheet } from '../../ui';

/** What this run already has of the things a stage that is not released will need. */
export function Readiness({ stage }: { stage: StageMeta }) {
  const { detail, input } = useRun();
  const model = detail.model;
  const pkg = detail.package;
  const decision = pkg ? detail.reviews.filter((r) => r.revision === pkg.revision).at(-1)?.decision : undefined;
  const constraints = input?.constraints ?? [];
  const final = stage.sec === STAGES.at(-1)!.sec;
  const before = STAGES.filter((s) => !s.released && s.sec < stage.sec).map((s) => s.sec);

  return (
    <Sheet strip={['Run này đã có gì', `stage ${stage.sec}`]}>
      <ul className="m-0 list-none p-0 [&>li+li]:border-t [&>li+li]:border-line-2">
        <Item on={model !== null} title="Component model">
          {!model ? 'Stage 4.3 chưa ra model.' : (
            <>
              Rev {model.revision}, {model.components.length} component, {model.relationships.length} dependency.{' '}
              {decision === 'accept' ? 'Đã accept.' : decision === 'reject' ? <span className="text-bad">Đã reject.</span> : <span className="text-wait">Chờ duyệt.</span>}
            </>
          )}
        </Item>
        {final && (
          <Item on={constraints.length > 0} title="Constraint trong input">
            {constraints.length === 0 ? 'Input không có constraint nào.' : (
              <ul className="m-0 grid list-none gap-0.5 p-0">
                {constraints.slice(0, 4).map((c) => (
                  <li key={c.id}><b className="font-mono text-meta font-semibold text-ink">{c.id}</b> {c.title ? `${c.title}: ` : ''}{c.text}</li>
                ))}
                {constraints.length > 4 && <li>và {constraints.length - 4} constraint khác</li>}
              </ul>
            )}
          </Item>
        )}
        <Item on={false} title={final ? 'Architectural proposal' : 'Kết quả của các stage trước'}>
          {final ? 'Sinh ra ở stage 4.7, sau refinement, quantum và style. Chưa release.'
            : before.length ? `Cần stage ${before.join(', ')} chạy trước. Chưa release.`
            : 'Stage này là stage kế tiếp sau Initial Component Diagram. Chưa release.'}
        </Item>
      </ul>
    </Sheet>
  );
}

function Item({ on, title, children }: { on: boolean; title: string; children: ReactNode }) {
  return (
    <li className="grid grid-cols-[18px_minmax(0,1fr)] gap-[11px] px-3.5 py-2.5">
      <span className="pt-0.5"><Check on={on} label={on ? 'đã có' : 'chưa có'} /></span>
      <span>
        <b className="block font-semibold">{title}</b>
        <span className="block text-ink-2">{children}</span>
      </span>
    </li>
  );
}
