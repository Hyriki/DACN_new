// How numbers, durations, enum values and run ids are written on screen.

export const fmtMs = (ms: number) => (ms >= 60_000 ? `${Math.floor(ms / 60_000)}m ${Math.round((ms % 60_000) / 1000)}s` : ms ? `${(ms / 1000).toFixed(1)}s` : '–');
export const fmtNum = (n: number) => (n >= 10_000 ? `${(n / 1000).toFixed(n >= 100_000 ? 0 : 1)}k` : n.toLocaleString('en-US'));
export const label = (s: string) => s.replace(/_/g, ' ');
/** A run id is its start time in UTC (2026-11-27T15-33-41-495Z); shown in local time as `27-11 22:33`. */
export function fmtRun(run: string): string {
  const m = /^(\d{4}-\d\d-\d\d)T(\d\d)-(\d\d)-(\d\d)-(\d+)Z$/.exec(run);
  const d = m ? new Date(`${m[1]}T${m[2]}:${m[3]}:${m[4]}.${m[5]}Z`) : null;
  if (!d || Number.isNaN(d.getTime())) return run;
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())}-${p(d.getMonth() + 1)} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
