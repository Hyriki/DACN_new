import { useRun } from '../run/context';
import { Button } from '../ui';

// The way between stages 4.4–4.8, the same on every stage: back as an outline button, forward as the accent
// one, both in the page head (PageHead `right`). A stage shows forward only when its own rule opens it.

interface Hop { label: string; view: string }

export function StageNav({ back, forward }: { back?: Hop; forward?: Hop | null }) {
  const { go } = useRun();
  return (
    <nav aria-label="Stages" className="flex flex-wrap items-center gap-2">
      {back && <Button variant="outline" onClick={() => go(back.view)}>← {back.label}</Button>}
      {forward && <Button variant="accent" onClick={() => go(forward.view)}>{forward.label} →</Button>}
    </nav>
  );
}
