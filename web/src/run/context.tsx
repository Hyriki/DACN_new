import { createContext, useContext, useEffect, useMemo, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react';
import { api } from '../api/client';
import { cachedLoader } from './artefact-cache';
import type { Requirement, RunDetail, SystemInput } from '../api/types';

// What every screen of one run needs: the run detail, the requirements it took (step 0), a cached
// loader for its artefacts, and what the user typed but has not sent. The cache is dropped
// whenever the run gains a row or changes state; a failed load leaves it at once (artefact-cache.ts).

export interface Drafts {
  /** Solution Architect answers by step 1 issue id. */
  answers: Record<string, string>;
  /** Step 9 review comment. */
  comment: string;
}

interface RunCtx {
  caseName: string;
  run: string;
  detail: RunDetail;
  input: SystemInput | null;
  requirement: (id: string) => Requirement | undefined;
  /** An artefact of the run by path; null when the step did not write it. */
  load: <T>(path: string) => Promise<T | null>;
  reload: () => Promise<void>;
  /** Goes to a screen of this run, e.g. go('5-interactions', 1). */
  go: (view: string, rev?: number) => void;
  /** Kept here, not in a screen, because only one screen is mounted at a time. */
  drafts: Drafts;
  setDrafts: Dispatch<SetStateAction<Drafts>>;
}

interface ProviderProps {
  caseName: string;
  run: string;
  detail: RunDetail;
  reload: () => Promise<void>;
  go: (view: string, rev?: number) => void;
  children: ReactNode;
}

const Ctx = createContext<RunCtx | null>(null);

export function useRun(): RunCtx {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useRun outside RunProvider');
  return ctx;
}

export function RunProvider({ caseName, run, detail, reload, go, children }: ProviderProps) {
  const version = `${detail.summary?.rows.length ?? 0}-${detail.state}`;
  const [input, setInput] = useState<SystemInput | null>(null);
  const [drafts, setDrafts] = useState<Drafts>({ answers: {}, comment: '' });

  // `version` is not read inside: a new one starts with an empty cache.
  const load = useMemo(() => {
    const cached = cachedLoader((path) => api.file<unknown>(caseName, run, path));
    return <T,>(path: string) => cached(path) as Promise<T | null>;
  }, [caseName, run, version]);

  useEffect(() => {
    void load<SystemInput>('0-input/output.json').then(setInput).catch(() => setInput(null));
  }, [load]);

  const byId = useMemo(() => {
    const all = [...(input?.functional_requirements ?? []), ...(input?.non_functional_requirements ?? []), ...(input?.constraints ?? [])];
    return new Map(all.map((r) => [r.id, r]));
  }, [input]);

  const value = useMemo<RunCtx>(
    () => ({ caseName, run, detail, input, requirement: (id) => byId.get(id), load, reload, go, drafts, setDrafts }),
    [caseName, run, detail, input, byId, load, reload, go, drafts],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
