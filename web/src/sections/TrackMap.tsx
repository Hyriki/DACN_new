import { useRun } from '../context';
import { revisionsOf, rowOf, statusOf, STOP_LABEL, type StepKey, type StepStatus } from '../meta';
import { cx, Lamp } from '../ui';

// The whole run as one signalled line, after the reference's track diagram: stations 0-4 on the main
// line, the 7 -> 5-6 loop as a passing loop with one lane per revision (like its BUILD block with
// S1-S3), then 8 and 9 to the buffer stop. Each station carries a signal: green done, yellow running
// or waiting, red failed, dark not run. The red block is where the run stands. Click to scroll.

const W = 1120;
const Y = 188;
const MAIN: { key: StepKey; x: number; name: string }[] = [
  { key: '0-input', x: 70, name: 'Input' },
  { key: '1-clarify', x: 175, name: 'Clarify' },
  { key: '2-workflows', x: 285, name: 'Workflows' },
  { key: '3-components', x: 400, name: 'Components' },
  { key: '4-mapping', x: 505, name: 'Mapping' },
  { key: '8-render', x: 950, name: 'Diagram' },
  { key: '9-review', x: 1040, name: 'Review' },
];
const LOOP = { x0: 560, x1: 890, cols: [{ key: '5-interactions' as StepKey, x: 680, name: '5 interactions' }, { key: '6-characteristics' as StepKey, x: 755, name: '6 characteristics' }, { key: '7-restructure' as StepKey, x: 830, name: '7 restructure' }] };

const LAMP_FILL: Record<StepStatus, string> = { done: '#1f9a55', running: '#e5a31b', waiting: '#e5a31b', failed: '#d23a2e', idle: '#2b3530' };

function Signal({ x, y, status, label, n }: { x: number; y: number; status: StepStatus; label: string; n?: number }) {
  return (
    <g>
      <title>{label}</title>
      <line x1={x} y1={y - 4} x2={x} y2={y - 22} stroke="#16201a" strokeWidth={3} />
      <circle cx={x} cy={y - 31} r={n === undefined ? 9 : 11} fill={LAMP_FILL[status]} stroke="#16201a" strokeWidth={2.5} className={status === 'running' ? 'animate-blink' : undefined} />
      {n !== undefined && <text x={x} y={y - 27} textAnchor="middle" fontSize={12} fontWeight={700} fill={status === 'idle' ? '#aebbb1' : '#ffffff'} className="font-mono">{n}</text>}
    </g>
  );
}

function Board({ x, y, text, on, onClick }: { x: number; y: number; text: string; on?: boolean; onClick?: () => void }) {
  const w = text.length * 9.2 + 26;
  return (
    <g onClick={onClick} className={onClick ? 'cursor-pointer' : undefined} role={onClick ? 'button' : undefined}>
      <rect x={x - w / 2} y={y} width={w} height={26} rx={2} fill={on ? '#16201a' : '#eef1ea'} stroke="#16201a" strokeWidth={2} />
      <text x={x} y={y + 18} textAnchor="middle" fill={on ? '#eef1ea' : '#16201a'} className="font-display" fontSize={15} fontWeight={700} letterSpacing="0.1em">{text.toUpperCase()}</text>
    </g>
  );
}

export function TrackMap({ onPick }: { onPick: (key: StepKey, rev?: number) => void }) {
  const { detail } = useRun();
  const revs = revisionsOf(detail, '5-interactions');
  const lanes = (revs.length ? revs : [0]).slice(0, 3);
  const laneY = (i: number) => (lanes.length === 1 ? Y : lanes.length === 2 ? Y + (i === 0 ? -42 : 42) : Y + (i - 1) * 62);
  const top = Math.min(...lanes.map((_, i) => laneY(i)));
  const bottom = Math.max(...lanes.map((_, i) => laneY(i)));
  const rows = detail.summary?.rows ?? [];
  const sub = (key: StepKey) => rowOf(detail, key)?.summary.split(',')[0] ?? '';

  // Where the run stands: the running or waiting station, else the end of what has run.
  const frontier = (() => {
    if (detail.state === 'awaiting_answers') return 175;
    const order: StepKey[] = ['0-input', '1-clarify', '2-workflows', '3-components', '4-mapping', '5-interactions', '6-characteristics', '7-restructure', '8-render', '9-review'];
    const active = order.find((k) => ['running', 'waiting', 'failed'].includes(statusOf(detail, k)));
    if (active) {
      const m = MAIN.find((s) => s.key === active);
      return m ? m.x : LOOP.x0 + 40;
    }
    return rows.length ? 1068 : 70;
  })();
  const stopped = detail.model ? STOP_LABEL[detail.model.stopped] ?? detail.model.stopped : null;

  return (
    <figure className="m-0 overflow-hidden rounded-[10px] border-[10px] border-enamel bg-enamel shadow-[0_24px_50px_rgba(22,32,26,0.3)]">
      <div className="overflow-x-auto rounded-[3px] bg-[#c5cdbf] bg-[linear-gradient(#bac3b3_1px,transparent_1px),linear-gradient(90deg,#bac3b3_1px,transparent_1px)] bg-[length:44px_44px]">
        <svg viewBox={`0 0 ${W} 372`} className="block w-full min-w-[900px]" role="img" aria-label="Tiến độ của run trên tuyến 10 bước">
          {/* main line, split around the passing loop */}
          <line x1={34} y1={Y} x2={LOOP.x0} y2={Y} stroke="#16201a" strokeWidth={7} />
          <line x1={LOOP.x1} y1={Y} x2={1080} y2={Y} stroke="#16201a" strokeWidth={7} />
          <line x1={1080} y1={Y - 18} x2={1080} y2={Y + 18} stroke="#16201a" strokeWidth={8} />

          {/* passing loop: one lane per revision */}
          {lanes.map((rev, i) => {
            const y = laneY(i);
            return (
              <g key={rev}>
                <polyline points={`${LOOP.x0},${Y} ${LOOP.x0 + 40},${y} ${LOOP.x1 - 40},${y} ${LOOP.x1},${Y}`} fill="none" stroke="#16201a" strokeWidth={6} strokeLinejoin="round" />
                <text x={LOOP.x0 + 48} y={y - 9} className="font-display" fontSize={14} fontWeight={700} fill="#16201a">REV {rev}</text>
                {LOOP.cols.map((c) => {
                  const r = rowOf(detail, c.key, rev);
                  const s: StepStatus = r ? (r.ok ? 'done' : 'failed') : detail.state === 'running' && rev === lanes.at(-1) ? 'idle' : 'idle';
                  return (
                    <g key={c.key} onClick={() => onPick(c.key, rev)} className="cursor-pointer">
                      <Signal x={c.x} y={y} status={s} n={Number(c.name[0])} label={`${c.name} · rev ${rev}: ${r?.summary ?? 'không chạy'}`} />
                    </g>
                  );
                })}
              </g>
            );
          })}
          <g>
            <rect x={LOOP.x0 + 90} y={top - 98} width={LOOP.x1 - LOOP.x0 - 180} height={26} rx={2} fill="#eef1ea" stroke="#16201a" strokeWidth={2} />
            <text x={(LOOP.x0 + LOOP.x1) / 2} y={top - 80} textAnchor="middle" className="font-display" fontSize={15} fontWeight={700} letterSpacing="0.1em" fill="#16201a">VÒNG LẶP 7 → 5–6</text>
            <text x={(LOOP.x0 + LOOP.x1) / 2} y={top - 56} textAnchor="middle" fontSize={12} fill="#364239">5 interactions · 6 characteristics · 7 restructure</text>
          </g>
          {/* back to 5-6: the return track under the loop */}
          <polyline points={`${LOOP.x1 - 20},${bottom + 8} ${LOOP.x1 - 6},${bottom + 62} ${LOOP.x0 + 30},${bottom + 62} ${LOOP.x0 + 10},${Y + 14}`} fill="none" stroke="#16201a" strokeWidth={4} />
          <text x={(LOOP.x0 + LOOP.x1) / 2} y={bottom + 84} textAnchor="middle" className="font-display" fontSize={14} fontWeight={700} fill="#16201a">7 → 5–6 · TỐI ĐA 2 LƯỢT</text>

          {/* main stations */}
          {MAIN.map((s) => {
            const status = statusOf(detail, s.key);
            return (
              <g key={s.key} onClick={() => onPick(s.key)} className="cursor-pointer">
                <Signal x={s.x} y={Y} status={status} label={`${s.name}: ${status}`} />
                <Board x={s.x} y={Y + 20} text={s.name} />
                <text x={s.x} y={Y + 66} textAnchor="middle" fontSize={12.5} fill="#364239">{sub(s.key)}</text>
              </g>
            );
          })}

          {/* the run */}
          <g>
            <rect x={frontier - 24} y={Y - 9} width={48} height={18} rx={3} fill="#d23a2e" stroke="#16201a" strokeWidth={2} />
            <text x={frontier} y={Y + 5} textAnchor="middle" fontSize={11} fontWeight={700} fill="#fff" className="font-mono">RUN</text>
          </g>
        </svg>
      </div>
      <figcaption className="flex flex-wrap items-center gap-x-6 gap-y-2 px-3 pb-1 pt-3 text-meta text-relay-ink-2">
        <Legend color="green" text="xong: kết quả đã ghi" />
        <Legend color="yellow" text="đang chạy hoặc chờ BA" />
        <Legend color="red" text="lỗi: finding blocking" />
        <Legend color="off" text="chưa chạy" />
        {stopped && <span className={cx('lg:ml-auto')}>Vòng lặp dừng: {stopped}{detail.model?.openIssueIds.length ? ` · ${detail.model.openIssueIds.length} issue mở` : ''}</span>}
      </figcaption>
    </figure>
  );
}

const Legend = ({ color, text }: { color: 'green' | 'yellow' | 'red' | 'off'; text: string }) => (
  <span className="inline-flex items-center gap-2"><Lamp color={color} className="size-3" />{text}</span>
);
