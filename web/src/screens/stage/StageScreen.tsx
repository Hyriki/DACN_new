import { Scroll } from '../../layout/Page';
import { Empty, PageHead } from '../../ui';
import { RefinementStageScreen } from './RefinementStageScreen';

// A stage address without a step: 4.4 opens its current step; stages 4.5-4.8 have screens of their own
// (app/RunScreen.tsx), so any other stage address has no screen.

export function StageScreen({ sec }: { sec: string }) {
  if (sec === '4.4') return <RefinementStageScreen />;
  return <Scroll><PageHead tag={`Stage ${sec}`} title="No screen for this stage" /><Empty>Pick a station on the track above.</Empty></Scroll>;
}
