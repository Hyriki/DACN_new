import { useState, type ReactNode } from 'react';
import { fmtMs, fmtNum, plural } from '../pipeline/format';
import { nextStep, rowOf } from '../pipeline/status';
import { stepMeta, type StepKey } from '../pipeline/steps';
import { useRun } from '../run/context';
import { useFile } from '../run/files';
import { Button, FindingList, JsonView, PageHead, Sheet, Spinner } from '../ui';
import { Loading, Scroll } from './Page';

// One step of the pipeline as a screen, the same for steps 0 and 2-7: the tag and statement, the
// step's cost and findings, a switch to its raw output.json, then whatever the step screen passes.

interface StepPageProps {
  step: StepKey;
  /** For steps 5-7: the revision on screen. */
  rev?: number;
  title: ReactNode;
  /** Replaces the step's standard one-line description. */
  lead?: ReactNode;
  right?: ReactNode;
  /** The artefact the JSON switch shows; default `<step>/output.json`, null for no switch. */
  rawPath?: string | null;
  children: ReactNode;
}

export function StepPage({ step, rev, title, lead, right, rawPath, children }: StepPageProps) {
  const { detail } = useRun();
  const [raw, setRaw] = useState(false);
  const meta = stepMeta(step)!;
  const onRevision = meta.loop && rev !== undefined;
  const dir = onRevision ? `${step}/rev-${rev}` : step;
  const path = rawPath === undefined ? `${dir}/output.json` : rawPath;
  const findings = detail.findings.filter((g) => g.step === dir || g.step.startsWith(`${dir}/`)).flatMap((g) => g.findings);

  return (
    <Scroll>
      <PageHead tag={`Step ${meta.n} · ${meta.title}${onRevision ? ` · rev ${rev}` : ''} · report ${meta.report}`}
        title={title} lead={lead ?? meta.what} right={right} />
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 border-y border-line py-1.5 font-mono text-meta text-muted">
        <Cost step={step} rev={onRevision ? rev : undefined} findingCount={findings.length} worst={worstTone(findings)} />
        {path && (
          <Button size="sm" variant={raw ? 'ink' : 'quiet'} aria-pressed={raw} onClick={() => setRaw(!raw)} className="ml-auto font-mono">
            {raw ? 'Close JSON' : 'JSON'}
          </Button>
        )}
      </div>
      {raw && path ? <RawFile path={path} /> : children}
      {findings.length > 0 && <Sheet strip={[`${plural(findings.length, 'finding')} in this step`]}><FindingList findings={findings} /></Sheet>}
    </Scroll>
  );
}

const worstTone = (findings: { severity: string }[]) =>
  findings.some((f) => f.severity === 'blocking') ? 'text-bad' : findings.some((f) => f.severity === 'warning') ? 'text-wait' : '';

/** What the step cost in this run, or that it is running or has not run. */
function Cost({ step, rev, findingCount, worst }: { step: StepKey; rev: number | undefined; findingCount: number; worst: string }) {
  const { detail } = useRun();
  const meta = stepMeta(step)!;
  const row = rowOf(detail, step, rev);
  if (row) {
    return (
      <>
        <span>{meta.llm ? plural(row.calls, 'LLM call') : 'code only'}</span>
        {meta.llm && <span>{fmtNum(row.prompt + row.completion)} tokens</span>}
        {meta.llm && <span>{fmtMs(row.ms)}</span>}
        <span className={worst}>{plural(findingCount, 'finding')}</span>
      </>
    );
  }
  if (detail.state === 'running' && nextStep(detail) === step) {
    return <span className="inline-flex items-center gap-2 text-accent"><Spinner /> running…</span>;
  }
  return <span>{meta.llm ? 'LLM + code' : 'code only'} · not run</span>;
}

function RawFile({ path }: { path: string }) {
  const value = useFile<unknown>(path);
  if (value === undefined) return <Loading />;
  if (value === null) return <p className="text-ink-2">This step has not written <code className="font-mono">{path}</code>.</p>;
  return <JsonView value={value} path={path} />;
}
