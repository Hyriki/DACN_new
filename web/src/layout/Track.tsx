import type { Station, TrackModel } from '../pipeline/track';
import type { ViewId } from '../pipeline/views';
import { cx, Lock } from '../ui';

// The journey from the input to the deployment diagram as one line of stations
// (pipeline/track.ts decides which). Round stations are steps of the stage in focus, square ones
// are whole stages, and a lock marks a stage that is not released: dashed and greyed when it cannot
// be opened, dashed with its own status when it is a preview whose screens already work.
// Ink line: done. Light line: released, not run yet. Dashed line: not released.

const MARK: Record<Station['status'], string> = {
  done: 'border-ink bg-ink text-white',
  running: 'border-accent bg-sheet text-accent animate-station',
  waiting: 'border-wait bg-sheet text-wait',
  failed: 'border-bad bg-bad text-white',
  idle: 'border-ink bg-sheet text-ink',
  locked: 'border-dashed border-lock bg-sheet text-lock',
  available: 'border-accent bg-accent-soft text-accent',
};
const SUB = { muted: 'text-muted', wait: 'text-wait', accent: 'text-accent', bad: 'text-bad' };
const STATUS_TEXT: Record<Station['status'], string> = {
  done: 'done', running: 'running', waiting: 'waiting', failed: 'failed', idle: 'not run', locked: 'not released', available: 'ready to open',
};
const HALO = 'shadow-[0_0_0_4px_var(--color-accent-halo)]';
const NO_HALO = 'shadow-[0_0_0_4px_var(--color-sheet)] group-hover:shadow-[0_0_0_4px_var(--color-line-2)]';
/** Height of the lines through the markers, from the top of the track. */
const LINE = 'absolute top-[47px]';

function markClass(s: Station): string {
  return cx(
    'grid size-7 place-items-center border-2 font-mono text-[11.5px] font-semibold leading-none',
    s.shape === 'stage' ? 'rounded-[7px]' : 'rounded-full',
    MARK[s.status],
    s.preview && 'border-dashed',
    s.selected && s.status === 'done' && '!border-accent !bg-accent',
    s.selected && (s.status === 'idle' || s.status === 'locked' || s.status === 'available') && '!border-accent !text-accent',
    s.selected ? HALO : s.status !== 'running' && NO_HALO,
  );
}

function StationButton({ station: s, onPick }: { station: Station; onPick: (view: ViewId) => void }) {
  const nameTone = s.selected ? 'text-accent' : s.status === 'locked' ? 'text-muted' : 'text-ink';
  return (
    <button type="button" onClick={() => onPick(s.view)} aria-current={s.selected ? 'step' : undefined}
      title={s.preview ? 'Preview: not released yet' : undefined}
      className="group flex w-full flex-col items-center gap-0.5 border-0 bg-transparent px-[3px] text-center">
      <span className={markClass(s)}>{s.mark}</span>
      <span className={cx('mt-[5px] inline-flex items-center gap-1 text-meta font-semibold leading-tight', nameTone)}>
        {(s.status === 'locked' || s.preview) && <Lock className="size-[11px]" />}
        {s.name}
      </span>
      <span className={cx('font-mono text-[11.5px] leading-snug', SUB[s.subTone])}>{s.sub}</span>
      <span className="sr-only">{STATUS_TEXT[s.status]}{s.preview ? ', preview, not released' : ''}</span>
    </button>
  );
}

export function Track({ model, onPick }: { model: TrackModel; onPick: (view: ViewId) => void }) {
  const { stations, bracket, loop, reached, released } = model;
  const n = stations.length;
  /** Horizontal centre of station `i`, and the width between two stations, as percentages. */
  const at = (i: number) => `${((i + 0.5) / n) * 100}%`;
  const span = (a: number, b: number) => `${(Math.max(0, b - a) / n) * 100}%`;
  const from = Math.max(reached, 0);
  // One folded stage on screen: its label ends over that station's right edge (it is wider than one station),
  // and the legend moves to the left so the two do not meet.
  const single = bracket !== null && bracket.from === bracket.to;
  const bracketBox = !bracket ? undefined : single
    ? { right: `${((n - 1 - bracket.to) / n) * 100}%` }
    : { left: `${(bracket.from / n) * 100}%`, width: `${((bracket.to - bracket.from + 1) / n) * 100}%` };

  return (
    <nav aria-label="Journey from input to deployment diagram" className="flex-none overflow-x-auto border-b border-line bg-sheet px-7 pb-3 pt-2.5">
      <div className="relative pt-[34px]" style={{ minWidth: n * 84 }}>
        {bracket && (
          <span className="absolute top-0 flex items-center gap-2.5 whitespace-nowrap px-3 font-mono text-tag tracking-[0.06em] text-muted" style={bracketBox}>
            {single && <span aria-hidden className="h-px w-4 bg-line" />}
            {bracket.label}
            {bracket.preview && <span className="inline-flex items-center gap-1 text-lock"><Lock className="size-[11px]" />PREVIEW · NOT RELEASED</span>}
            {!single && <span aria-hidden className="h-px min-w-4 flex-1 bg-line" />}
          </span>
        )}
        <span className={cx('absolute top-0 hidden font-mono text-tag text-muted lg:block', single ? 'left-0' : 'right-0')}>◆ output diagram · lock = not released (preview if it opens)</span>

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
          {stations.map((s) => <li key={s.id} className="min-w-0"><StationButton station={s} onPick={onPick} /></li>)}
        </ol>
      </div>
    </nav>
  );
}
