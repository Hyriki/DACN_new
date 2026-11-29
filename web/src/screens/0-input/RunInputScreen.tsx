import { Loading } from '../../layout/Page';
import { StepPage } from '../../layout/StepPage';
import { fmtRun, plural } from '../../pipeline/format';
import { countRequirements } from '../../records/input';
import { InputPreview } from '../../records/InputPreview';
import { useRun } from '../../run/context';

/** Step 0 of a run: the input it took, as step 0 passed it on. */
export function RunInputScreen() {
  const { input, caseName, run } = useRun();
  return (
    <StepPage step="0-input" title={input ? `${plural(countRequirements(input), 'requirement')} in the pipeline` : 'Input'}>
      {input ? <InputPreview input={input} origin={`${caseName} · run ${fmtRun(run)} · 0-input/output.json`} /> : <Loading />}
    </StepPage>
  );
}
