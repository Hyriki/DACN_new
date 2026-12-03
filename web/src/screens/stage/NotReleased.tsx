import { Lock } from '../../ui';

/** The header mark of a stage that is not released; `preview` when its screens already work. */
export const NotReleased = ({ preview = false }: { preview?: boolean }) => (
  <span className="inline-flex h-[30px] items-center gap-2 rounded-[2px] border-[1.5px] border-dashed border-ink bg-sheet px-3 font-mono text-meta font-medium">
    <Lock />{preview ? 'preview · not released' : 'not released'}
  </span>
);
