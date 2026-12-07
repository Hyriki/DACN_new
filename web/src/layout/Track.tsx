import { useEffect, useRef } from 'react';
import type { Station, TrackModel } from '../pipeline/track';
import type { ViewId } from '../pipeline/views';
import { cx } from '../ui';
import { useScrollFade } from '../ui/useScrollFade';

// The journey from the input to the deployment diagram as one line of stations
// (pipeline/track.ts decides which). Round stations are steps of the stage in focus, square ones
// are whole stages. One colour per state: ink for done, orange for what needs the user, red for
// failed, an outline for not started; the first station that needs the user says "next" (a tag on
// the line beside its marker, so the track does not change height with it).
// Ink line: done. Light line: not run yet.

const MARK: Record<Station['status'], string> = {
  done: 'border-ink bg-ink text-white',
  running: 'border-accent bg-sheet text-accent animate-station',
  waiting: 'border-wait bg-wait-soft text-wait',
  available: 'border-wait bg-wait-soft text-wait',
  failed: 'border-bad bg-bad text-white',
  idle: 'border-rule bg-sheet text-ink-2',
  locked: 'border-line bg-sheet text-muted',
};
const SUB = { muted: 'text-muted', wait: 'text-wait', accent: 'text-accent', bad: 'text-bad' };
const STATUS_TEXT: Record<Station['status'], string> = {
  done: 'done', running: 'running', waiting: 'needs your decision', available: 'needs you', failed: 'failed', idle: 'not started', locked: 'not started',
};
const HALO = 'shadow-[0_0_0_4px_var(--color-accent-halo)]';
const NO_HALO = 'shadow-[0_0_0_4px_var(--color-sheet)] group-hover:shadow-[0_0_0_4px_var(--color-line-2)]';
/** Height of the lines through the markers, from the top of the track. */
const LINE = 'absolute top-[47px]';
const LEGEND: [string, string][] = [['bg-ink', 'done'], ['bg-wait', 'needs you'], ['bg-bad', 'failed'], ['border border-rule bg-sheet', 'not started']];

function markClass(s: Station): string {
  return cx(
    'grid size-7 place-items-center border-2 font-mono text-[11.5px] font-semibold leading-none',
    s.shape === 'stage' ? 'rounded-[7px]' : 'rounded-full',
    MARK[s.status],
    s.selected && s.status === 'done' && '!border-accent !bg-accent',
    s.selected && (s.status === 'idle' || s.status === 'locked') && '!border-accent !text-accent',
    s.selected ? HALO : s.status !== 'running' && NO_HALO,
  );
}

/** Narrowest a station gets: wide enough for its longest name, so a narrow screen scrolls the track instead of crowding it. */
const STATION_MIN = 92;

function StationButton({ station: s, onPick }: { station: Station; onPick: (view: ViewId) => void }) {
  const nameTone = s.selected ? 'text-accent' : s.status === 'locked' ? 'text-muted' : 'text-ink';
  // A note keeps "·" with the words after it. Name and note share the room of three lines, so every track
  // is one height: a note gets two lines, or one under a name of several words that wraps ("Component model").
  const sub = s.sub.replace(/ · /g, ' ·\u00a0');
  const longName = s.name.includes(' ') && s.name.length > 12;
  return (
    <button type="button" onClick={() => onPick(s.view)} aria-current={s.selected ? 'step' : undefined}
      className="group relative flex w-full flex-col items-center gap-0.5 border-0 bg-transparent px-[3px] text-center">
      <span className={markClass(s)}>{s.mark}</span>
      {s.next && <span className="absolute left-[calc(50%+18px)] top-1.5 rounded-[2px] border border-wait bg-sheet px-1 font-mono text-[10.5px] font-semibold leading-[14px] tracking-[0.06em] text-wait">NEXT</span>}
      <span className={cx('mt-[5px] flex min-h-[50px] flex-col items-center gap-0.5', nameTone)}>
        <span className="text-balance text-meta font-semibold leading-tight">{s.name}</span>
        <span title={s.sub || undefined} className={cx(longName ? 'line-clamp-1' : 'line-clamp-2', 'text-balance font-mono text-[11.5px] leading-snug', SUB[s.subTone])}>{sub}</span>
      </span>
      <span className="sr-only">, {STATUS_TEXT[s.status]}{s.next ? ', next for you' : ''}</span>
    </button>
  );
}

/** Keeps the selected station in view when the track is wider than the screen. */
function useSelectedInView(selected: string | undefined) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const nav = ref.current;
    const el = nav?.querySelector<HTMLElement>('[aria-current="step"]');
    if (!nav || !el || nav.scrollWidth <= nav.clientWidth) return;
    const box = nav.getBoundingClientRect();
    const at = el.getBoundingClientRect();
    if (at.left >= box.left && at.right <= box.right) return;
    nav.scrollLeft += at.left - box.left - (box.width - at.width) / 2;
  }, [selected]);
  return ref;
}

export function Track({ model, onPick }: { model: TrackModel; onPick: (view: ViewId) => void }) {
  const { stations, bracket, loop, reached, released } = model;
  const n = stations.length;
  const ref = useSelectedInView(stations.find((s) => s.selected)?.id);
  const fade = useScrollFade(ref);
  /** Horizontal centre of station `i`, and the width between two stations, as percentages. */
  const at = (i: number) => `${((i + 0.5) / n) * 100}%`;
  const span = (a: number, b: number) => `${(Math.max(0, b - a) / n) * 100}%`;
  const from = Math.max(reached, 0);
  // One folded stage on screen: its label ends over that station's right edge (it is wider than one station).
  const single = bracket !== null && bracket.from === bracket.to;
  // The legend takes the top corner the bracket leaves free, and is left out when the bracket spans most of the line.
  const centre = bracket ? (bracket.from + bracket.to + 1) / 2 / n : 0.5;
  const legendLeft = single || centre > 0.5;
  const showLegend = !bracket || single || (bracket.to - bracket.from + 1) / n <= 0.6;
  const apart = !bracket || (!single && legendLeft);
  const legend = showLegend && <Legend className={cx(apart && 'absolute top-0', apart && (legendLeft ? 'left-0' : 'right-0'))} />;
  // The bracket label and its rule run on one line up to the legend (or the end of the track), the same in every view.
  const bracketBox = !bracket ? undefined : single
    ? { left: 0, right: `${((n - 1 - bracket.to) / n) * 100}%` }
    : { left: `${(bracket.from / n) * 100}%`, right: 0 };
  const rule = <span aria-hidden className="h-px min-w-4 flex-1 bg-line" />;

  return (
    <nav aria-label="Journey from input to deployment diagram" className="flex-none border-b border-line bg-sheet">
      <div ref={ref} style={fade} className="snap-x snap-proximity scroll-px-7 overflow-x-auto px-7 pb-3 pt-2.5">
        <div className="relative pt-[34px]" style={{ minWidth: n * STATION_MIN }}>
          {bracket && (
            <span className="absolute top-0 flex items-center gap-2.5 whitespace-nowrap px-3 font-mono text-tag tracking-[0.06em] text-muted" style={bracketBox}>
              {single ? <>{legend}{rule}{bracket.label}</> : <>{bracket.label}{rule}{!legendLeft && legend}</>}
            </span>
          )}
          {apart && legend}

          <span aria-hidden className={cx(LINE, 'h-0.5 bg-ink')} style={{ left: at(0), width: span(0, reached) }} />
          <span aria-hidden className={cx(LINE, 'h-0.5 bg-line')} style={{ left: at(from), width: span(from, released) }} />
          <span aria-hidden className={cx(LINE, 'border-t-2 border-dashed border-rule')} style={{ left: at(released), width: span(released, n - 1) }} />
          {loop && (
            <>
              <span aria-hidden className="absolute top-6 h-6 rounded-t-[14px] border-2 border-b-0 border-dashed border-accent"
                style={{ left: at(loop.from), width: span(loop.from, loop.to) }} />
              <span className="absolute top-6 -translate-x-1/2 -translate-y-1/2 whitespace-nowrap bg-sheet px-2 font-mono text-tag font-medium text-accent"
                style={{ left: at((loop.from + loop.to) / 2) }}>
                {loop.label}
              </span>
            </>
          )}

          <ol className="relative m-0 grid list-none auto-cols-fr grid-flow-col p-0">
            {stations.map((s) => <li key={s.id} className="min-w-0 snap-start"><StationButton station={s} onPick={onPick} /></li>)}
          </ol>
        </div>
      </div>
    </nav>
  );
}

/** What the colours of the markers mean; shown from xl, where the track has room for it. */
const Legend = ({ className }: { className?: string }) => (
  <span aria-hidden className={cx('hidden flex-none items-center gap-3 font-mono text-tag tracking-normal text-muted xl:flex', className)}>
    {LEGEND.map(([dot, text]) => <span key={text} className="inline-flex items-center gap-1"><span className={cx('size-2 rounded-[2px]', dot)} />{text}</span>)}
    <span>◆ output diagram</span>
  </span>
);
