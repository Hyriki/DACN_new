import { useState, type FocusEvent, type MouseEvent } from 'react';
import type { Requirement, Source } from '../api/types';
import { cx } from './cx';

// Requirement ids as chips. Hovering or focusing one shows the requirement's text.

type Lookup = (id: string) => Requirement | undefined;

const CHIP = 'group relative inline-flex cursor-help items-center whitespace-nowrap rounded-[2px] border border-line bg-wash px-1.5 font-mono text-tag font-medium leading-5 text-ink';
const TIP = cx(
  'pointer-events-none absolute top-[calc(100%+6px)] z-40 hidden w-max max-w-[min(380px,calc(100vw-32px))] whitespace-normal',
  'rounded-[2px] border-[1.5px] border-ink bg-sheet px-3 py-2 font-sans text-meta font-normal text-ink shadow-sheet',
  'group-hover:block group-focus:block',
);

interface ReqProps {
  id: string;
  /** An acceptance criterion of the requirement, 0-based; left out for the requirement itself. */
  index?: number | null;
  requirement: Lookup;
}

export function Req({ id, index, requirement }: ReqProps) {
  // The tooltip opens towards the side of the window with more room.
  const [right, setRight] = useState(false);
  const place = (e: MouseEvent<HTMLElement> | FocusEvent<HTMLElement>) => setRight(e.currentTarget.getBoundingClientRect().left > window.innerWidth / 2);
  const r = requirement(id);
  const criterion = index !== undefined && index !== null ? index : null;
  const text = !r ? 'Không có trong input' : criterion === null ? r.text : `AC${criterion + 1}: ${r.acceptance_criteria[criterion] ?? ''}`;
  return (
    <span tabIndex={0} onMouseEnter={place} onFocus={place} className={CHIP}>
      {id}{criterion === null ? '' : `·AC${criterion + 1}`}
      <span role="tooltip" className={cx(TIP, right ? 'right-0' : 'left-0')}>
        <b className="font-mono">{id}</b>{r?.title ? ` · ${r.title}` : ''}
        <br />
        <span className="text-ink-2">{text}</span>
      </span>
    </span>
  );
}

interface ReqsProps {
  /** Requirement ids, or sources that may name an acceptance criterion. One of the two. */
  ids?: string[];
  sources?: Source[];
  /** How many chips before the rest folds into "+n". */
  max?: number;
  requirement: Lookup;
}

export function Reqs({ ids, sources, max = 6, requirement }: ReqsProps) {
  const [all, setAll] = useState(false);
  const items = sources ? sources.map((s) => ({ id: s.requirementId, index: s.criterionIndex })) : (ids ?? []).map((id) => ({ id, index: null }));
  if (items.length === 0) return <span className="font-mono text-tag text-muted">không có nguồn</span>;
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      {(all ? items : items.slice(0, max)).map((s, i) => <Req key={`${s.id}-${s.index}-${i}`} id={s.id} index={s.index} requirement={requirement} />)}
      {items.length > max && (
        <button type="button" onClick={() => setAll(!all)} className="px-1 font-mono text-tag text-accent underline">
          {all ? 'thu gọn' : `+${items.length - max}`}
        </button>
      )}
    </span>
  );
}
