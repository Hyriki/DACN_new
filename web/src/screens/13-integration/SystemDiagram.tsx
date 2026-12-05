import { useState } from 'react';
import { api } from '../../api/client';
import { useRun } from '../../run/context';
import { LinkButton, Sheet } from '../../ui';

/** The system architecture drawing of the last computation: one package per quantum, connectors labelled with kind and mode. */
export function SystemDiagram({ version }: { version: string }) {
  const { caseName, run } = useRun();
  const [failed, setFailed] = useState<string | null>(null);
  return (
    <Sheet strip={['System architecture', <LinkButton key="puml" size="sm" variant="quiet" href={api.systemPumlUrl(caseName, run)} target="_blank" rel="noreferrer">PlantUML</LinkButton>]}>
      {failed === version ? (
        <p className="m-0 px-3.5 py-3 text-ink-2">No drawing for this computation (see STEP13-RENDER-FAILED in the findings).</p>
      ) : (
        <div className="overflow-x-auto bg-white p-3">
          <img alt="System architecture: quanta and connectors" src={api.systemSvgUrl(caseName, run, version)} className="max-w-none" onError={() => setFailed(version)} />
        </div>
      )}
    </Sheet>
  );
}
