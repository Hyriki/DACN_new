import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, type Component, type Requirement, type RestructureOutput, type RunDetail, type SystemInput } from './api';

// What every view of one run needs: the run detail, the requirement snapshot (step 0), and a
// cached loader for the step artefacts. The cache is dropped whenever the run gains a row.

interface RunCtx {
  caseName: string;
  run: string;
  detail: RunDetail;
  input: SystemInput | null;
  requirement: (id: string) => Requirement | undefined;
  load: <T>(path: string) => Promise<T | null>;
  reload: () => Promise<void>;
  go: (step: string, rev?: number) => void;
}

const Ctx = createContext<RunCtx | null>(null);

export function useRun(): RunCtx {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useRun outside RunProvider');
  return ctx;
}

export function RunProvider({ caseName, run, detail, reload, go, children }: { caseName: string; run: string; detail: RunDetail; reload: () => Promise<void>; go: (step: string, rev?: number) => void; children: ReactNode }) {
  const version = `${detail.summary?.rows.length ?? 0}-${detail.state}`;
  const cache = useMemo(() => new Map<string, Promise<unknown>>(), [caseName, run, version]);
  const [input, setInput] = useState<SystemInput | null>(null);

  const load = useMemo(() => <T,>(path: string): Promise<T | null> => {
    let hit = cache.get(path);
    if (!hit) {
      hit = api.file<T>(caseName, run, path);
      cache.set(path, hit);
    }
    return hit as Promise<T | null>;
  }, [cache, caseName, run]);

  useEffect(() => {
    void load<SystemInput>('0-input/output.json').then(setInput).catch(() => setInput(null));
  }, [load]);

  const byId = useMemo(() => {
    const map = new Map<string, Requirement>();
    for (const r of [...(input?.functional_requirements ?? []), ...(input?.non_functional_requirements ?? []), ...(input?.constraints ?? [])]) map.set(r.id, r);
    return map;
  }, [input]);

  const value = useMemo<RunCtx>(() => ({ caseName, run, detail, input, requirement: (id) => byId.get(id), load, reload, go }), [caseName, run, detail, input, byId, load, reload, go]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** Loads one artefact; `undefined` while loading, `null` when the step did not write it. */
export function useFile<T>(path: string | null): T | null | undefined {
  const { load } = useRun();
  const [state, setState] = useState<{ path: string | null; value: T | null | undefined }>({ path, value: undefined });
  useEffect(() => {
    let live = true;
    if (path === null) {
      setState({ path, value: null });
      return;
    }
    setState((s) => (s.path === path ? s : { path, value: undefined }));
    load<T>(path).then((value) => live && setState({ path, value })).catch(() => live && setState({ path, value: null }));
    return () => {
      live = false;
    };
  }, [path, load]);
  return state.path === path ? state.value : undefined;
}

/** Components as they were at a revision: step 3's at revision 0, step 7's output after that. */
export function useComponentsAt(rev: number): Component[] | undefined {
  const step3 = useFile<{ components: Component[] }>(rev === 0 ? '3-components/output.json' : null);
  const step7 = useFile<RestructureOutput>(rev > 0 ? `7-restructure/rev-${rev - 1}/output.json` : null);
  if (rev === 0) return step3 === undefined ? undefined : step3?.components ?? [];
  return step7 === undefined ? undefined : step7?.model.components ?? [];
}
