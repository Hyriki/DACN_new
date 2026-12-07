import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../../api/client';
import type { RunBrief, RunHistory } from '../../api/types';
import { BottomBar, Scroll } from '../../layout/Page';
import { Empty, LinkButton, PageHead, Segments, Sheet, Spinner } from '../../ui';
import { useScrollFade } from '../../ui/useScrollFade';
import { counts, FILTERS, matches, newestFirst, type Filter } from './history';
import { RunTable } from './RunTable';

// Every run of a case (#/<case>/runs), newest first, with a filter on the state. A line opens
// its run. The list is loaded again whenever the frame's own list of runs changes (a run starts,
// moves on or ends), so a running run moves on here too.

interface HistoryScreenProps {
  caseName: string;
  /** The frame's list of runs of the case; only used to know when to load again. */
  runs: RunBrief[];
  /** The run viewed last, marked in the list. */
  current: string | null;
  /** The address that opens a run, and the one that starts a new run. */
  href: (run: string) => string;
  newRunHref: string;
}

export function HistoryScreen({ caseName, runs, current, href, newRunHref }: HistoryScreenProps) {
  const [history, setHistory] = useState<{ caseName: string; list: RunHistory[] } | null>(null);
  /** A failed load, for the case it was asked for. */
  const [failed, setFailed] = useState<{ caseName: string; message: string } | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const changed = runs.map((r) => `${r.run}:${r.state}:${r.revision}:${r.decision}`).join('|');

  useEffect(() => {
    let live = true;
    api.history(caseName)
      .then((res) => live && (setHistory({ caseName, list: newestFirst(res.runs) }), setFailed(null)))
      .catch((e: Error) => live && setFailed({ caseName, message: e.message }));
    return () => {
      live = false;
    };
  }, [caseName, changed]);

  const list = history?.caseName === caseName ? history.list : null;
  const error = failed?.caseName === caseName ? failed.message : null;
  const n = useMemo(() => counts(list ?? []), [list]);
  const shown = (list ?? []).filter((r) => matches(r, filter));
  const options = FILTERS.map((f) => ({ id: f.id, text: `${f.text} ${n[f.id]}` }));
  const filterBox = useRef<HTMLDivElement>(null);
  const filterFade = useScrollFade(filterBox);

  return (
    <>
      <Scroll className="grid-cols-[minmax(0,1fr)]">
        <PageHead tag={`Run history · case ${caseName}`} title="All runs of this case"
          lead="Newest first. Click a row to open that run; old runs are never overwritten, so every step and revision stays viewable."
          right={list && list.length > 0 ? (
            <div ref={filterBox} style={filterFade} className="no-scrollbar max-w-full overflow-x-auto"><Segments label="Filter by state" value={filter} options={options} onPick={setFilter} /></div>
          ) : null} />
        {error ? (
          <Empty><span role="alert" className="text-bad">Could not load history: {error}</span></Empty>
        ) : list === null ? (
          <Empty><Spinner /> Loading history…</Empty>
        ) : list.length === 0 ? (
          <Empty>This case has no runs yet.</Empty>
        ) : (
          <Sheet strip={[`Run · ${caseName}`, `${shown.length}/${list.length}`]} className="min-w-0">
            {shown.length > 0 ? <RunTable caseName={caseName} runs={shown} current={current} href={href} />
              : <p className="m-0 px-[18px] py-3 text-ink-2">No runs in this state.</p>}
          </Sheet>
        )}
      </Scroll>
      <BottomBar>
        <LinkButton variant="accent" href={newRunHref}>+ New run</LinkButton>
        <span className="font-mono text-meta text-muted">A run with reused LLM replies gives the same result as the earlier run with the same input and answers.</span>
      </BottomBar>
    </>
  );
}
