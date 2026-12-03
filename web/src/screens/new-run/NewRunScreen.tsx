import { useEffect, useState } from 'react';
import { api } from '../../api/client';
import type { CaseBrief } from '../../api/types';
import { BottomBar, Scroll } from '../../layout/Page';
import { asInput, countRequirements } from '../../records/input';
import { InputPreview } from '../../records/InputPreview';
import { Button, cx, Empty, PageHead } from '../../ui';
import { CASE_NAME, RESERVED_NAMES, slug } from './case-name';
import { InputCheck } from './InputCheck';
import { SourcePicker } from './SourcePicker';
import { useCandidate } from './useCandidate';

// Where a run starts (#/<case>/new): structured Solution Architect requirements come in, step 0 checks them in
// code, and the clarify phase is started. An input the user gives is saved once as
// cases/<name>/input.json before its first run.

interface NewRunScreenProps {
  cases: CaseBrief[];
  /** The case in the address; the input shown until the user gives another. */
  caseName: string | null;
  /** Why a run cannot start now (another one is running); null when it can. */
  busy: string | null;
  onStarted: (caseName: string, run: string) => void;
  /** Reports how many requirements the candidate has, for the track. */
  onTotal: (total: number | null) => void;
  /** Reloads the case list after a case was added. */
  refresh: () => Promise<void>;
}

export function NewRunScreen({ cases, caseName, busy, onStarted, onTotal, refresh }: NewRunScreenProps) {
  const { source, setSource, input, check, setCheck, error, setError } = useCandidate(caseName);
  const [name, setName] = useState('');
  const [starting, setStarting] = useState(false);
  // Off: same case and same answers replay the cached LLM responses, so the model does not change.
  const [fresh, setFresh] = useState(false);

  useEffect(() => {
    onTotal(input ? countRequirements(input) : null);
    return () => onTotal(null);
  }, [input, onTotal]);

  const give = (text: string, origin: string) => {
    try {
      const value: unknown = JSON.parse(text);
      setSource({ kind: 'given', raw: value, origin });
      setName(slug(asInput(value)?.title ?? '') || 'new-case');
    } catch (e) {
      setError(`${origin}: not valid JSON (${(e as Error).message}).`);
    }
  };

  const given = source?.kind === 'given';
  const taken = given && cases.some((c) => c.name === name);
  const nameError = !given ? null
    : taken ? `Case ${name} already exists; its input.json is never overwritten. Choose another name.`
    : RESERVED_NAMES.includes(name) ? `${name} is the address of a page of the studio. Choose another name.`
    : CASE_NAME.test(name) ? null : 'Invalid name.';

  const start = async () => {
    if (!source) return;
    setStarting(true);
    setError(null);
    try {
      const target = source.kind === 'case' ? source.name : name;
      if (source.kind === 'given') {
        const added = await api.addCase(name, source.raw);
        if (added.error) {
          setCheck({ ok: false, findings: added.findings });
          setError(added.error);
          return;
        }
        await refresh();
      }
      const { run } = await api.startRun(target, !fresh);
      onStarted(target, run);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setStarting(false);
    }
  };

  const origin = source?.kind === 'case' ? `cases/${source.name}/input.json` : source?.origin ?? '';
  const cannotStart = !source || !check?.ok || nameError !== null || starting || busy !== null;

  return (
    <>
      <Scroll className="lg:grid-cols-[minmax(0,5fr)_minmax(0,8fr)] lg:items-start lg:gap-x-6">
        <div className="grid min-w-0 gap-3.5">
          <PageHead tag="Step 0 · Input · report 3.2" title="New run: bring in the requirements" />
          <SourcePicker cases={cases} source={source} name={name} onName={setName} nameError={nameError}
            onCase={(picked) => setSource({ kind: 'case', name: picked })} onGive={give}
            onDiscard={() => setSource(caseName ? { kind: 'case', name: caseName } : null)} />
          <InputCheck chosen={source !== null} check={check} />
        </div>
        {input ? <InputPreview input={input} origin={origin} /> : <Empty>{error ?? 'The input preview appears here.'}</Empty>}
      </Scroll>

      <BottomBar>
        <Button variant="accent" size="lg" disabled={cannotStart} title={busy ?? undefined} onClick={start}>
          {starting ? 'Starting…' : 'Run analysis & clarification'} <span aria-hidden>→</span>
        </Button>
        <label className="flex items-center gap-1.5 text-ink-2">
          <input type="checkbox" checked={fresh} onChange={(e) => setFresh(e.target.checked)} className="accent-accent" />Call the LLM fresh (no cache)
        </label>
        <span className="font-mono text-meta text-muted">steps 0–1 · {fresh ? 'real LLM calls' : 'replays cached responses when present'}, then waits for the Solution Architect</span>
        {(error || busy) && <span role="alert" className={cx('ml-auto', error ? 'text-bad' : 'text-wait')}>{error ?? busy}</span>}
      </BottomBar>
    </>
  );
}
