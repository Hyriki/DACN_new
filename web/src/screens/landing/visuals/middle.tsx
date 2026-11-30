import { useEffect, useState } from 'react';
import { reducedMotion } from '../motion';
import { Box, C, Chip, Frame, Label, Line, Rise } from './kit';

// Steps 4–6 on the biking2 case: every requirement is placed on a component, dependencies and a
// scenario walk through them, quality needs are compared per operation.

const COMPS = ['Bicycle & mileage', 'Track library', 'Activity gallery', 'Location tracking'];
const TARGET = [0, 0, 1, 1, 1, 2, 2, 2, 3];
const compY = (c: number) => 20 + c * 88;

export function MappingVisual() {
  return (
    <Frame label="Every requirement is mapped to the component that carries it">
      {COMPS.map((name, c) => <Rise key={name} delay={80 + c * 90}><Box x={380} y={compY(c)} w={230} h={64} title={name} /></Rise>)}
      {TARGET.map((c, i) => (
        <g key={i}>
          <Rise delay={200 + i * 60}><Chip x={30} y={20 + i * 36} text={`FR-00${i + 1}`} w={78} /></Rise>
          <Line d={`M110,${31 + i * 36} C250,${31 + i * 36} 240,${compY(c) + 40} 376,${compY(c) + 40}`} tone="accent" delay={800 + i * 110} width={1.4} />
        </g>
      ))}
      <Rise delay={1900}><Label x={150} y={350} tone={C.accent} size={11}>9 / 9 MAPPED</Label></Rise>
    </Frame>
  );
}

const TRAVEL = 'M130,150 L130,75 L246,75';

/** A dot that walks a scenario along a dependency; still at its start with reduced motion. */
function Walker() {
  const [move, setMove] = useState(false);
  useEffect(() => setMove(!reducedMotion()), []);
  return (
    <circle r={7} fill={C.accent} stroke={C.sheet} strokeWidth={2} cx={move ? 0 : 130} cy={move ? 0 : 150}>
      {move && <animateMotion dur="2.6s" begin="1.6s" repeatCount="indefinite" path={TRAVEL} keyPoints="0;1;1" keyTimes="0;0.7;1" calcMode="linear" />}
    </circle>
  );
}

export function InteractionsVisual() {
  return (
    <Frame label="Dependencies between components, with a scenario walking from the gallery to the track library">
      <Rise delay={80}><Box x={250} y={40} w={180} h={70} title="Track library" /></Rise>
      <Rise delay={180}><Box x={40} y={150} w={180} h={70} title="Activity gallery" /></Rise>
      <Rise delay={280}><Box x={460} y={150} w={160} h={70} title="Embedding sites" kind="external" /></Rise>
      <Rise delay={380}><Box x={250} y={262} w={180} h={70} title="Daily Fratze" kind="external" /></Rise>
      <Line d={TRAVEL} delay={700} />
      <Line d="M540,150 L540,75 L434,75" delay={950} />
      <Line d="M130,220 L130,297 L246,297" delay={1200} />
      <Rise delay={900}><Label x={140} y={66}>NEEDS TRACKS</Label></Rise>
      <Rise delay={1150}><Label x={444} y={66}>NEEDS TRACK DATA</Label></Rise>
      <Rise delay={1400}><Label x={140} y={318}>NEEDS IMAGES</Label></Rise>
      <Walker />
      <Rise delay={1600}><Chip x={452} y={300} text="scenario · a ride with its images" tone="soft" w={170} mono={false} /></Rise>
    </Frame>
  );
}

const NEEDS = [
  { op: 'Convert track', quality: 'PERFORMANCE', level: 150, tone: C.accent },
  { op: 'Share link', quality: 'SECURITY', level: 96, tone: C.wait },
  { op: 'View map', quality: 'PERFORMANCE', level: 128, tone: C.accent },
];

export function CharacteristicsVisual() {
  return (
    <Frame label="Quality needs compared per operation inside a component; a split is proposed only when needs differ and a requirement says so">
      <Rise><Box x={40} y={24} w={560} h={300} title="Track library" /></Rise>
      {NEEDS.map((n, i) => (
        <Rise key={n.op} delay={250 + i * 160}>
          <text x={66} y={92 + i * 72} fontSize={15} fontWeight={600} fill={C.ink}>{n.op}</text>
          <Chip x={222} y={76 + i * 72} text={n.quality} w={116} />
          <rect x={362} y={83 + i * 72} width={200} height={9} rx={1} fill={C.line2} />
          <rect x={362} y={83 + i * 72} width={n.level} height={9} rx={1} fill={n.tone} className="grow-x" style={{ animationDelay: `${700 + i * 180}ms` }} />
        </Rise>
      ))}
      <Rise delay={1500}><Chip x={66} y={282} text="needs differ, no source asks for a split → keep together" tone="soft" w={336} mono={false} /></Rise>
    </Frame>
  );
}
