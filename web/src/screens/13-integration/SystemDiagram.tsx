import { useState } from 'react';
import { api } from '../../api/client';
import { useRun } from '../../run/context';
import { LinkButton, Sheet, Spinner, ZoomFrame } from '../../ui';

/** The system architecture drawing of the last computation: one package per quantum, connectors labelled with kind and mode. */
export function SystemDiagram({ version }: { version: string }) {
  const { caseName, run } = useRun();
  const [failed, setFailed] = useState<string | null>(null);
  const [size, setSize] = useState<{ version: string; w: number; h: number } | null>(null);
  const src = api.systemSvgUrl(caseName, run, version);
  const loaded = size?.version === version ? size : null;
  return (
    <Sheet strip={['System architecture', <LinkButton key="puml" size="sm" variant="quiet" href={api.systemPumlUrl(caseName, run)} target="_blank" rel="noreferrer">PlantUML</LinkButton>]}>
      {failed === version ? (
        <p className="m-0 px-3.5 py-3 text-ink-2">No drawing for this computation (see STEP13-RENDER-FAILED in the findings).</p>
      ) : (
        <ZoomFrame size={loaded} resetKey={src} label="System architecture diagram" className="h-[420px] bg-white"
          overlay={!loaded && <span className="absolute inset-0 grid place-items-center text-ink-2"><span className="inline-flex items-center gap-2"><Spinner />Loading diagram…</span></span>}>
          <img alt="System architecture: quanta and connectors" src={src} draggable={false} className="block size-full max-w-none"
            onLoad={(e) => setSize({ version, w: e.currentTarget.naturalWidth || 1, h: e.currentTarget.naturalHeight || 1 })}
            onError={() => setFailed(version)} />
        </ZoomFrame>
      )}
    </Sheet>
  );
}
