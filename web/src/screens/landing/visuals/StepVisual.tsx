import type { ComponentType } from 'react';
import { ClarifyVisual, ComponentsVisual, OperationsVisual, RequirementsVisual } from './early';
import { DiagramVisual, ReviewVisual, RestructureVisual } from './late';
import { CharacteristicsVisual, InteractionsVisual, MappingVisual } from './middle';

// The drawing for each of the ten steps, in step order. It is keyed by the step, so it draws
// itself again every time the scroll reaches that step.

const VISUALS: ComponentType[] = [
  RequirementsVisual, ClarifyVisual, OperationsVisual, ComponentsVisual, MappingVisual,
  InteractionsVisual, CharacteristicsVisual, RestructureVisual, DiagramVisual, ReviewVisual,
];

export function StepVisual({ step }: { step: number }) {
  const Visual = VISUALS[step] ?? RequirementsVisual;
  return <Visual key={step} />;
}
