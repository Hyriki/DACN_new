import type { CSSProperties, ReactNode } from 'react';

// The pieces every step visual is drawn with, in the studio's light Blueprint colours. All
// visuals share one 640 × 360 drawing space. Motion comes from the landing classes in styles.css
// (rise-in, draw-in, fly-in, grow-x, pop-in); every resting state is the finished drawing.

export const C = {
  ink: '#0e1a3a', ink2: '#3d4a6b', muted: '#5c6887', line: '#c9d3e6', line2: '#e3e9f3', wash: '#f7f9fc', sheet: '#ffffff',
  accent: '#1f4fe0', soft: '#ebeffc', halo: '#cdd8f8', wait: '#c2410c', waitSoft: '#fbeade',
} as const;

const at = (delay: number, extra?: CSSProperties): CSSProperties => ({ animationDelay: `${delay}ms`, ...extra });

export function Frame({ label, children }: { label: string; children: ReactNode }) {
  return (
    <svg viewBox="0 0 640 360" role="img" aria-label={label} className="block h-full w-full overflow-visible">
      <defs>
        <marker id="vis-ink" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill={C.ink} /></marker>
        <marker id="vis-accent" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill={C.accent} /></marker>
      </defs>
      {children}
    </svg>
  );
}

export const Rise = ({ delay = 0, children }: { delay?: number; children: ReactNode }) => <g className="rise-in" style={at(delay)}>{children}</g>;

/** Rises from `from` (an offset in drawing units) into its place. */
export const Fly = ({ delay = 0, from, children }: { delay?: number; from: [number, number]; children: ReactNode }) => (
  <g className="fly-in" style={at(delay, { '--fx': `${from[0]}px`, '--fy': `${from[1]}px` } as CSSProperties)}>{children}</g>
);

export const Pop = ({ delay = 0, children }: { delay?: number; children: ReactNode }) => <g className="pop-in" style={at(delay)}>{children}</g>;

export function Line({ d, delay = 0, tone = 'ink', dashed, arrow = true, width = 1.6 }: { d: string; delay?: number; tone?: 'ink' | 'accent' | 'line'; dashed?: boolean; arrow?: boolean; width?: number }) {
  const color = tone === 'accent' ? C.accent : tone === 'line' ? C.line : C.ink;
  const marker = arrow ? `url(#vis-${tone === 'accent' ? 'accent' : 'ink'})` : undefined;
  // A dashed line cannot draw itself with a dash offset, so it fades in instead.
  if (dashed) return <path d={d} fill="none" stroke={color} strokeWidth={width} strokeDasharray="5 4" markerEnd={marker} className="rise-in" style={at(delay)} />;
  return <path d={d} pathLength={1} fill="none" stroke={color} strokeWidth={width} markerEnd={marker} className="draw-in" style={at(delay)} />;
}

interface BoxProps { x: number; y: number; w: number; h: number; title?: string; kind?: 'component' | 'external' | 'card'; tone?: 'ink' | 'accent' | 'wait'; fill?: string }

/** A UML component (with its icon), an external system (dashed), or a plain card. */
export function Box({ x, y, w, h, title, kind = 'component', tone = 'ink', fill = C.sheet }: BoxProps) {
  const stroke = tone === 'accent' ? C.accent : tone === 'wait' ? C.wait : C.ink;
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} rx={2} fill={fill} stroke={stroke} strokeWidth={1.6} strokeDasharray={kind === 'external' ? '5 4' : undefined} />
      {kind === 'component' && (
        <g fill={fill} stroke={stroke} strokeWidth={1.2}>
          <rect x={x + w - 24} y={y + 8} width={15} height={12} />
          <rect x={x + w - 28} y={y + 10.5} width={7} height={3} />
          <rect x={x + w - 28} y={y + 15} width={7} height={3} />
        </g>
      )}
      {kind === 'external' && <text x={x + 10} y={y + 15} fontSize={9.5} fill={C.muted} className="font-mono">«external»</text>}
      {title && <text x={x + 10} y={y + (kind === 'external' ? 30 : 20)} fontSize={13} fontWeight={600} fill={C.ink}>{title}</text>}
    </g>
  );
}

/** A small labelled tag: a requirement id, an operation, a quality. */
export function Chip({ x, y, text, w, tone = 'ink', mono = true }: { x: number; y: number; text: string; w?: number; tone?: 'ink' | 'accent' | 'wait' | 'soft'; mono?: boolean }) {
  const width = w ?? text.length * 7.2 + 18;
  const look = { ink: [C.sheet, C.ink, C.ink], accent: [C.accent, C.accent, C.sheet], wait: [C.waitSoft, C.wait, C.wait], soft: [C.soft, C.halo, C.ink] }[tone];
  return (
    <g>
      <rect x={x} y={y} width={width} height={22} rx={2} fill={look[0]} stroke={look[1]} strokeWidth={1.2} />
      <text x={x + 9} y={y + 15} fontSize={11} fill={look[2]} className={mono ? 'font-mono' : undefined} fontWeight={mono ? 500 : 600}>{text}</text>
    </g>
  );
}

/** A check mark in a circle, drawn. */
export function Tick({ x, y, delay = 0 }: { x: number; y: number; delay?: number }) {
  return (
    <Pop delay={delay}>
      <circle cx={x} cy={y} r={9} fill={C.accent} />
      <path d={`M${x - 4},${y} L${x - 1},${y + 3.5} L${x + 4.5},${y - 3.5}`} fill="none" stroke={C.sheet} strokeWidth={2} strokeLinecap="round" />
    </Pop>
  );
}

/** A grey text placeholder bar. */
export const Bar = ({ x, y, w, tone = C.line }: { x: number; y: number; w: number; tone?: string }) => <rect x={x} y={y} width={w} height={6} rx={1} fill={tone} />;

export const Label = ({ x, y, children, tone = C.muted, size = 10, anchor }: { x: number; y: number; children: ReactNode; tone?: string; size?: number; anchor?: 'start' | 'middle' | 'end' }) => (
  <text x={x} y={y} fontSize={size} fill={tone} textAnchor={anchor} className="font-mono" letterSpacing="0.06em">{children}</text>
);
