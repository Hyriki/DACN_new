import { TAG } from '../ui';

// A record table is a grid of rows under a heading row; each table adds its own grid-cols-[...].
// Tables are wrapped in an overflow-x-auto box with a min width, so a narrow window scrolls the
// table instead of squeezing it.

export const HEAD = `grid gap-3.5 border-b border-ink px-[18px] py-[7px] ${TAG}`;
export const ROW = 'grid items-baseline gap-3.5 border-b border-line-2 px-[18px] py-2';
/** What a table says when it has nothing to list. */
export const NONE = 'm-0 px-[18px] py-3 text-ink-2';

// The same look for a real <table> (table-fixed, widths on a <colgroup>), where columns must line
// up whatever the content of a row.
const CELL = 'px-[7px] first:pl-[18px] last:pr-[18px]';
export const TH = `${CELL} py-[7px] text-left align-bottom font-normal ${TAG}`;
export const TD = `${CELL} py-2 align-baseline`;
