// The drawing on the hero sheet: the real initial component model of the biking2 case (four
// components, two external systems, three dependencies), each component with the requirements it
// carries and the basis of its responsibilities. Components rise in, then dependencies draw.
// Decorative: the sheet's text says what it is.

type Basis = 'explicit' | 'inferred' | 'unknown';
interface Part { name: string; reqs: string; lines: Basis[]; external?: boolean }
interface Box extends Part { x: number; y: number }

const W = 300;
const H = 150;
const PARTS: Part[] = [
  { name: 'Bicycle & mileage', reqs: 'FR-001 · FR-002', lines: ['explicit', 'explicit', 'inferred'] },
  { name: 'Track library', reqs: 'FR-003 · FR-004 · FR-005', lines: ['explicit', 'unknown', 'explicit'] },
  { name: 'Activity gallery', reqs: 'FR-006 · FR-007 · FR-008', lines: ['explicit', 'inferred', 'unknown'] },
  { name: 'Location tracking', reqs: 'FR-009', lines: ['explicit', 'unknown'] },
  { name: 'Embedding websites', reqs: 'FR-005', lines: ['explicit'], external: true },
  { name: 'Daily Fratze', reqs: 'FR-007', lines: ['explicit'], external: true },
];

/**
 * Two arrangements of the same model: three columns across a wide sheet, two columns down a
 * narrow one. `at` places PARTS in order; `deps` are the three dependencies (gallery → track
 * library, embedding websites → track library, gallery → Daily Fratze) as paths.
 */
const LAYOUTS = {
  wide: {
    viewBox: '0 0 1600 700',
    at: [[60, 40], [650, 40], [1240, 40], [60, 510], [650, 510], [1240, 510]],
    deps: ['M1240,115 L955,115', 'M800,510 L800,195', 'M1390,190 L1390,505'],
  },
  tall: {
    viewBox: '0 0 720 1010',
    at: [[40, 820], [40, 40], [380, 40], [380, 820], [40, 430], [380, 430]],
    deps: ['M380,115 L345,115', 'M190,430 L190,195', 'M530,190 L530,425'],
  },
} as const;

const halo = '#cdd8f8';
const DOT = { explicit: { fill: '#ffffff', stroke: '#ffffff' }, inferred: { fill: 'none', stroke: '#c9d3e6' }, unknown: { fill: 'var(--color-wait)', stroke: 'var(--color-wait)' } };

function Component({ box, delay }: { box: Box; delay: number }) {
  const { x, y } = box;
  return (
    <g className="rise-in" style={{ animationDelay: `${delay}ms` }}>
      <rect x={x} y={y} width={W} height={H} rx={2} fill="#14234d" stroke="#ffffff" strokeWidth={1.6} strokeDasharray={box.external ? '6 5' : undefined} />
      {!box.external && (
        <g fill="#14234d" stroke="#ffffff" strokeWidth={1.3}>
          <rect x={x + W - 36} y={y + 14} width={22} height={17} />
          <rect x={x + W - 41} y={y + 17} width={9} height={4.5} />
          <rect x={x + W - 41} y={y + 24} width={9} height={4.5} />
        </g>
      )}
      {box.external && <text x={x + 20} y={y + 26} fill={halo} fontSize={13} className="font-mono">«external»</text>}
      <text x={x + 20} y={y + (box.external ? 50 : 38)} fill="#ffffff" fontSize={21} fontWeight={600}>{box.name}</text>
      {box.lines.map((basis, j) => {
        const ly = y + (box.external ? 76 : 66) + j * 22;
        return (
          <g key={j}>
            <circle cx={x + 26} cy={ly} r={5} style={{ fill: DOT[basis].fill, stroke: DOT[basis].stroke }} strokeWidth={1.8} />
            <rect x={x + 40} y={ly - 3} width={170 - j * 34} height={6} rx={1} fill="rgba(255,255,255,0.28)" />
          </g>
        );
      })}
      <text x={x + 20} y={y + H - 14} fill={halo} fontSize={12.5} className="font-mono" opacity={0.85}>{box.reqs}</text>
    </g>
  );
}

export function HeroDiagram({ layout }: { layout: keyof typeof LAYOUTS }) {
  const { viewBox, at, deps } = LAYOUTS[layout];
  const boxes: Box[] = PARTS.map((p, i) => ({ ...p, x: at[i]![0], y: at[i]![1] }));
  return (
    <svg viewBox={viewBox} preserveAspectRatio="xMidYMid meet" aria-hidden className="block h-full w-full overflow-visible">
      <defs>
        <marker id={`sheet-arrow-${layout}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse">
          <path d="M0,0 L10,5 L0,10 z" fill={halo} />
        </marker>
      </defs>
      {boxes.map((box, i) => <Component key={box.name} box={box} delay={700 + i * 140} />)}
      {deps.map((d, i) => (
        <path key={d} d={d} pathLength={1} fill="none" stroke={halo} strokeWidth={1.8} markerEnd={`url(#sheet-arrow-${layout})`}
          className="draw-in" style={{ animationDelay: `${1700 + i * 220}ms` }} />
      ))}
    </svg>
  );
}
