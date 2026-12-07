import { useMemo, useState } from 'react';
import { api } from '../../api/client';
import type { Finding, InteractionsOutput, MappingOutput, RestructureOutput } from '../../api/types';
import { Scroll } from '../../layout/Page';
import { fmtMs, fmtNum, plural } from '../../pipeline/format';
import { STOP_LABEL, totals } from '../../pipeline/status';
import { useRun } from '../../run/context';
import { useFile } from '../../run/files';
import { Cells, Empty, PageHead, Spinner } from '../../ui';
import { Canvas } from './Canvas';
import { OpenQuestions } from './OpenQuestions';
import { RecordsDrawer, type RecordTab } from './RecordsDrawer';
import { ReviewCard } from './ReviewCard';

// Steps 8-9 on one screen: the drawn diagram of the last revision, beside it the review decision
// and the open questions, and under it a drawer with the model's records.

const TAG = 'Step 8 · Initial component diagram · report 4.3.6';

export function ResultScreen() {
  const { detail, caseName, run, go } = useRun();
  const model = detail.model;
  const [focus, setFocus] = useState<string | null>(null);
  const [tab, setTab] = useState<RecordTab | null>(null);
  const rev = model?.revision ?? 0;
  // The mapping of the drawn revision: step 4's at revision 0, the last restructure pass's after that.
  const mapping4 = useFile<MappingOutput>(model && rev === 0 ? '4-mapping/output.json' : null);
  const step7 = useFile<RestructureOutput>(model && rev > 0 ? `7-restructure/rev-${rev - 1}/output.json` : null);
  const interactions = useFile<InteractionsOutput>(model ? `5-interactions/rev-${rev}/output.json` : null);
  const mapping = rev === 0 ? mapping4 : step7 === undefined ? undefined : step7?.mapping ?? null;

  const counts = useMemo(() => {
    const map = new Map<string, number>();
    for (const q of model?.openQuestions ?? []) for (const id of q.componentIds) map.set(id, (map.get(id) ?? 0) + 1);
    return map;
  }, [model]);

  if (!model) {
    const why = detail.state === 'running' ? <><Spinner /> The pipeline has not reached step 8.</> : 'This run has no model yet. Pick a step on the track to see how far it got.';
    return <Scroll><PageHead tag={TAG} title="No diagram yet" /><Empty>{why}</Empty></Scroll>;
  }

  const names = new Map(model.components.map((c) => [c.id, c.name]));
  const findings: Finding[] = detail.findings.flatMap((g) => g.findings.map((f) => ({ ...f, message: `${g.step}: ${f.message}` })));
  const svg = api.svgUrl(caseName, run, `${rev}-${detail.summary?.rows.length ?? 0}`);
  const cost = totals(detail);
  const c = mapping?.coverage;
  const coverage = !c ? '…' : `${c.mapped}/${c.targets} targets${c.criterionTargets ? ` · AC ${c.criterionCovered}/${c.criterionTargets}` : ''}`;

  return (
    <>
      <Scroll fill className="lg:h-full lg:grid-cols-[minmax(0,1fr)_348px] lg:grid-rows-[minmax(0,1fr)] lg:gap-x-6">
        <div className="flex min-h-0 min-w-0 flex-col gap-3">
          <PageHead tag={TAG} title={`${plural(model.components.length, 'component')}, ${plural(model.relationships.length, 'dependency', 'dependencies')}`}
            right={<Exports rev={rev} svg={svg} puml={api.pumlUrl(caseName, run)} model={`/api/cases/${caseName}/runs/${run}/files/model.json`}
              onQuantum={() => go('stage-4.4')} />} />
          {detail.hasSvg
            ? <Canvas src={svg} components={model.components} relationships={model.relationships} counts={counts} focus={focus} onFocus={setFocus} />
            : <Empty>Step 8 could not draw a diagram.</Empty>}
          <Cells items={[
            { label: 'REVISION', value: `${rev} · stopped: ${STOP_LABEL[model.stopped] ?? model.stopped}` },
            { label: 'COVERAGE', value: coverage },
            { label: 'COST', value: `${plural(cost.calls, 'call')} · ${fmtNum(cost.tokens)} tokens${cost.ms > 1000 ? ` · ${fmtMs(cost.ms)}` : ''}` },
            { label: 'NEXT', tone: 'muted', value: <NextStage onOpen={() => go('stage-4.4')} /> },
          ]} />
        </div>
        <aside aria-label="Review and open questions" className="flex min-h-0 min-w-0 flex-col gap-3.5">
          <ReviewCard />
          <OpenQuestions names={names} focus={focus} onFocus={setFocus} />
        </aside>
      </Scroll>
      <RecordsDrawer model={model} mapping={mapping} interactions={interactions} findings={findings} counts={counts}
        tab={tab} onTab={setTab} focus={focus} onFocus={setFocus} />
    </>
  );
}

/** The drawn revision and the files of the result. */
const Exports = ({ rev, svg, puml, model, onQuantum }: {
  rev: number; svg: string; puml: string; model: string; onQuantum: () => void;
}) => (
  <span className="flex flex-wrap items-center gap-3 font-mono text-meta">
    <span className="border border-ink bg-ink px-2.5 py-1 font-semibold text-white">rev {rev}</span>
    <a href={svg} target="_blank" rel="noreferrer">SVG</a>
    <a href={puml} target="_blank" rel="noreferrer">PlantUML</a>
    <a href={model} target="_blank" rel="noreferrer">model.json</a>
    <button type="button" onClick={onQuantum} className="border border-ink bg-ink px-3 py-1.5 font-semibold text-white">
      4.4 Review → 4.5 Quantum
    </button>
  </span>
);

/** What comes after the initial component diagram: the first stage that is not released. */
const NextStage = ({ onOpen }: { onOpen: () => void }) => (
  <button type="button" onClick={onOpen} className="border-0 bg-transparent p-0 font-semibold text-ink-2 underline decoration-dotted underline-offset-2">
    4.4 Refinement & Human Review
  </button>
);
