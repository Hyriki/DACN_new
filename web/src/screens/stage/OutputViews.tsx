import { api } from '../../api/client';
import { STAGES } from '../../pipeline/stages';
import { useRun } from '../../run/context';
import { Lock, Sheet, TAG } from '../../ui';

const TILE = 'grid gap-1.5 border-0 bg-transparent p-0 text-left';

/** The two views a finished journey hands over: the component diagram and the deployment diagram. */
export function OutputViews() {
  const { detail, caseName, run, go } = useRun();
  const model = detail.model;
  const svg = detail.hasSvg ? api.svgUrl(caseName, run, `${model?.revision ?? 0}`) : null;
  const last = STAGES.at(-1)!.sec;
  return (
    <Sheet className="grid gap-2.5 px-3.5 pb-3.5 pt-3">
      <h2 className="m-0 text-lead font-semibold">The two output views of a run</h2>
      <div className="grid grid-cols-2 gap-2.5">
        <button type="button" onClick={() => go('result')} className={TILE}>
          <span className="grid h-[86px] place-items-center overflow-hidden rounded-[2px] border border-ink bg-sheet">
            {svg ? <img src={svg} alt="" className="max-h-full max-w-[92%]" /> : <span className={TAG}>not drawn</span>}
          </span>
          <span className="font-semibold">Component diagram</span>
          <span className="-mt-1.5 font-mono text-tag text-muted">{model ? `initial · rev ${model.revision}` : 'none yet'}</span>
        </button>
        <button type="button" onClick={() => go(`stage-${last}`)} className={TILE}>
          <span className="grid h-[86px] place-items-center rounded-[2px] border-[1.5px] border-dashed border-accent bg-accent-soft text-accent">
            <Lock className="size-5" />
          </span>
          <span className="font-semibold text-accent">Deployment diagram</span>
          <span className="-mt-1.5 font-mono text-tag text-muted">stage {last} · not released</span>
        </button>
      </div>
    </Sheet>
  );
}
