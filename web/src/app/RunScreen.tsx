import { useMemo } from 'react';
import { RunBanner } from '../layout/RunBanner';
import { Track } from '../layout/Track';
import { buildTrack } from '../pipeline/track';
import { resolveView } from '../pipeline/views';
import { countRequirements } from '../records/input';
import { useRun } from '../run/context';
import { RunInputScreen } from '../screens/0-input/RunInputScreen';
import { ClarifyScreen } from '../screens/1-clarify/ClarifyScreen';
import { WorkflowsScreen } from '../screens/2-workflows/WorkflowsScreen';
import { ComponentsScreen } from '../screens/3-components/ComponentsScreen';
import { MappingScreen } from '../screens/4-mapping/MappingScreen';
import { InteractionsScreen } from '../screens/5-interactions/InteractionsScreen';
import { CharacteristicsScreen } from '../screens/6-characteristics/CharacteristicsScreen';
import { RestructureScreen } from '../screens/7-restructure/RestructureScreen';
import { ResultScreen } from '../screens/8-9-result/ResultScreen';
import { StageScreen } from '../screens/stage/StageScreen';
import { QuantumStageScreen } from '../screens/stage/QuantumStageScreen';
import { QUANTUM_SUBSTEPS, REFINEMENT_SUBSTEPS, type QuantumSubstepKey } from '../pipeline/stages';
import { RefinementStageScreen } from '../screens/stage/RefinementStageScreen';
import { StyleStageScreen } from '../screens/12-style/StyleStageScreen';

// One run on screen: its track, the band that says it is running or why it stopped, and the
// screen the address picks. This file is the list of screens: a view id on the left, the folder
// under screens/ that draws it on the right.

interface RunScreenProps {
  /** The view the address names, or 'overview'. */
  view: string;
  /** The revision the address names, for steps 5-7. */
  rev: number | undefined;
}

export function RunScreen({ view: asked, rev }: RunScreenProps) {
  const { detail, input, go } = useRun();
  const view = resolveView(asked, detail);
  const total = input ? countRequirements(input) : null;
  const track = useMemo(() => buildTrack(detail, view, total), [detail, view, total]);
  return (
    <>
      <Track model={track} onPick={(v) => go(v)} />
      <RunBanner />
      {view === '0-input' && <RunInputScreen />}
      {view === '1-clarify' && <ClarifyScreen />}
      {view === '2-workflows' && <WorkflowsScreen />}
      {view === '3-components' && <ComponentsScreen />}
      {view === '4-mapping' && <MappingScreen />}
      {view === '5-interactions' && <InteractionsScreen rev={rev} />}
      {view === '6-characteristics' && <CharacteristicsScreen rev={rev} />}
      {view === '7-restructure' && <RestructureScreen rev={rev} />}
      {view === 'result' && <ResultScreen />}
      {(view === 'stage-4.5' || QUANTUM_SUBSTEPS.some((step) => step.view === view))
        && <QuantumStageScreen step={QUANTUM_SUBSTEPS.find((step) => step.view === view)?.key as QuantumSubstepKey | undefined ?? 'handoff'} />}
      {REFINEMENT_SUBSTEPS.some((step) => step.view === view)
        && <RefinementStageScreen step={REFINEMENT_SUBSTEPS.find((step) => step.view === view)!.key} />}
      {view === 'stage-4.6' && <StyleStageScreen />}
      {view.startsWith('stage-') && view !== 'stage-4.5' && view !== 'stage-4.6' && !QUANTUM_SUBSTEPS.some((step) => step.view === view) && !REFINEMENT_SUBSTEPS.some((step) => step.view === view)
        && <StageScreen sec={view.slice('stage-'.length)} />}
    </>
  );
}
