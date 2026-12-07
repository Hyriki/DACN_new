// How numbers, durations, enum values and run ids are written on screen.

/** A duration: `5m 28s` from a minute on (seconds rounded first, so never `6m 60s`), else `23.8s`; 0 is `–`. */
export function fmtMs(ms: number): string {
  if (!ms) return '–';
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`;
  const seconds = Math.round(ms / 1000);
  return `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
}
export const fmtNum = (n: number) => (n >= 10_000 ? `${(n / 1000).toFixed(n >= 100_000 ? 0 : 1)}k` : n.toLocaleString('en-US'));
export const label = (s: string) => s.replace(/_/g, ' ');
/** A count with its noun: `1 question`, `3 questions`, `2 dependencies` (irregular plural given). */
export const plural = (n: number, word: string, many = `${word}s`) => `${n} ${n === 1 ? word : many}`;
/** `a`, `a and b`, `a, b and c`. */
export const andList = (items: string[]) => (items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`);
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** A local time as `5 Dec 22:44`: the month by name, so day and month cannot be swapped. */
const fmtDate = (d: Date) => `${d.getDate()} ${MONTHS[d.getMonth()]} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
/** A run id is its start time in UTC (2026-11-27T15-33-41-495Z); shown in local time as `27 Nov 22:33`. */
export function fmtRun(run: string): string {
  const m = /^(\d{4}-\d\d-\d\d)T(\d\d)-(\d\d)-(\d\d)-(\d+)Z$/.exec(run);
  const d = m ? new Date(`${m[1]}T${m[2]}:${m[3]}:${m[4]}.${m[5]}Z`) : null;
  if (!d || Number.isNaN(d.getTime())) return run;
  return fmtDate(d);
}
/** An ISO time in local time as `29 Nov 18:52`; null or unreadable gives null. */
export function fmtTime(iso: string | null): string | null {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return null;
  return fmtDate(d);
}
