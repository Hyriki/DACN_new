import { Box, C, Chip, Fly, Frame, Label, Line, Pop, Rise, Tick } from './kit';

// Steps 0–3, drawn on the biking2 case: the input is checked, the Solution Architect is asked, a requirement
// becomes an operation, operations gather into components.

const REQS = [['FR-001', '2–10 bicycles'], ['FR-002', 'monthly odometer'], ['FR-003', 'TCX → GPX library'], ['FR-005', 'share a track link'], ['FR-009', 'near-real-time tracking']];

export function RequirementsVisual() {
  return (
    <Frame label="Requirements are read from the Solution Architect's JSON and checked line by line in code">
      <Rise>
        <Box x={40} y={24} w={400} h={312} kind="card" />
        <rect x={40} y={24} width={400} height={28} fill={C.ink} />
        <Label x={56} y={42} tone={C.sheet}>INPUT.JSON · BIKING2</Label>
      </Rise>
      {REQS.map(([id, text], i) => (
        <Rise key={id} delay={150 + i * 120}>
          <Chip x={60} y={72 + i * 50} text={id!} />
          <text x={150} y={88 + i * 50} fontSize={13} fill={C.ink2}>{text}</text>
          <Tick x={412} y={83 + i * 50} delay={700 + i * 160} />
        </Rise>
      ))}
      <Rise delay={1500}>
        <text x={478} y={150} fontSize={58} fontWeight={600} fill={C.ink} letterSpacing="-2">34</text>
        <Label x={480} y={174}>REQUIREMENTS</Label>
        <text x={478} y={244} fontSize={58} fontWeight={600} fill={C.accent} letterSpacing="-2">0</text>
        <Label x={480} y={268} tone={C.accent}>FINDINGS</Label>
      </Rise>
    </Frame>
  );
}

const OPTIONS = ['Only the biker', 'Anyone, read-only', 'Signed-in users only'];

export function ClarifyVisual() {
  return (
    <Frame label="A question for the Solution Architect with three answers; the recommended one is used as a flagged assumption until the Solution Architect answers">
      <Rise>
        <Box x={60} y={20} w={520} h={320} kind="card" />
        <rect x={60} y={20} width={520} height={28} fill={C.ink} />
        <circle cx={78} cy={34} r={4} fill={C.wait} />
        <Label x={90} y={38} tone={C.sheet}>I3 · QUESTION FOR THE Solution Architect · FR-009</Label>
        <text x={84} y={84} fontSize={17} fontWeight={600} fill={C.ink}>Who may view the biker's recent location?</text>
      </Rise>
      {OPTIONS.map((o, i) => (
        <Rise key={o} delay={250 + i * 140}>
          <rect x={84} y={104 + i * 50} width={472} height={38} rx={2} fill={C.sheet} stroke={C.line} strokeWidth={1.2} />
          <circle cx={104} cy={123 + i * 50} r={7} fill="none" stroke={C.muted} strokeWidth={1.5} />
          <text x={122} y={128 + i * 50} fontSize={13} fill={C.ink}>{o}</text>
        </Rise>
      ))}
      <Pop delay={1100}>
        <rect x={84} y={154} width={472} height={38} rx={2} fill={C.soft} stroke={C.accent} strokeWidth={1.8} />
        <circle cx={104} cy={173} r={7} fill="none" stroke={C.accent} strokeWidth={1.5} />
        <circle cx={104} cy={173} r={3.5} fill={C.accent} />
        <text x={122} y={178} fontSize={13} fontWeight={600} fill={C.ink}>Anyone, read-only</text>
        <Chip x={438} y={162} text="RECOMMENDED" tone="accent" />
      </Pop>
      <Pop delay={1700}>
        <g transform="rotate(-3 320 290)">
          <Chip x={170} y={276} text="ASSUMED · STAYS OPEN UNTIL THE Solution Architect ANSWERS" tone="wait" />
        </g>
      </Pop>
    </Frame>
  );
}

export function OperationsVisual() {
  return (
    <Frame label="One requirement becomes an operation: who performs it, the data it reads and writes, and its rule">
      <Rise>
        <Box x={40} y={20} w={560} h={50} kind="card" fill={C.wash} />
        <Chip x={54} y={34} text="FR-003" />
        <text x={130} y={50} fontSize={12.5} fill={C.ink2}>The system shall convert TCX track files to GPX and store them…</text>
      </Rise>
      <Line d="M320,72 L320,126" delay={400} />
      <Rise delay={700}><Chip x={50} y={170} text="actor · System" w={130} /></Rise>
      <Line d="M182,181 L218,181" delay={900} />
      <Rise delay={800}>
        <Box x={222} y={140} w={196} h={84} kind="card" tone="accent" fill={C.soft} />
        <Label x={236} y={162} tone={C.accent}>OP-3 · OPERATION</Label>
        <text x={236} y={190} fontSize={17} fontWeight={600} fill={C.ink}>Convert track</text>
        <text x={236} y={210} fontSize={11} fill={C.muted} className="font-mono">explicit · FR-003</text>
      </Rise>
      <Line d="M420,160 C450,160 450,120 476,120" delay={1200} />
      <Line d="M420,204 C450,204 450,242 476,242" delay={1400} />
      <Rise delay={1300}><Label x={436} y={112}>READS</Label><Chip x={480} y={109} text="TCX file" /></Rise>
      <Rise delay={1500}><Label x={436} y={266}>WRITES</Label><Chip x={480} y={231} text="Track library" /></Rise>
      <Rise delay={1700}><Chip x={222} y={252} text="rule · keep the GPX result" tone="soft" w={196} /></Rise>
    </Frame>
  );
}

const OPS = ['store bicycle', 'enter odometer', 'convert track', 'share link', 'collect images', 'add picture'];
const START: [number, number][] = [[40, 24], [270, 58], [460, 20], [140, 80], [470, 74], [250, 18]];
const COMPS = ['Bicycle & mileage', 'Track library', 'Activity gallery'];

export function ComponentsVisual() {
  return (
    <Frame label="Operations gather into the first components, grouped by capability and shared data">
      {COMPS.map((name, b) => (
        <Rise key={name} delay={100 + b * 120}><Box x={30 + b * 200} y={128} w={180} h={150} title={name} /></Rise>
      ))}
      <Rise><Label x={30} y={10}>FROM STEP 2</Label></Rise>
      {START.map(([sx, sy], i) => (
        <rect key={i} x={sx} y={sy} width={156} height={22} rx={2} fill="none" stroke={C.line} strokeDasharray="4 4" className="rise-in" style={{ animationDelay: `${300 + i * 60}ms` }} />
      ))}
      {OPS.map((op, i) => {
        const b = Math.floor(i / 2);
        const x = 42 + b * 200;
        const y = 166 + (i % 2) * 34;
        const [sx, sy] = START[i]!;
        return (
          <Fly key={op} delay={500 + i * 130} from={[sx - x, sy - y]}>
            <Chip x={x} y={y} text={op} w={156} tone="soft" />
          </Fly>
        );
      })}
      <Rise delay={1500}><Label x={30} y={312}>6 OPERATIONS → 3 COMPONENTS · NONE LEFT UNASSIGNED</Label></Rise>
    </Frame>
  );
}
