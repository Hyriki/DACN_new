import { LinkButton } from '../ui';
import { HISTORY, NEW_RUN, toHash } from './routes';

// The address names a case or a run the server does not know (or that belongs to another user):
// say so, and offer the way back, instead of waiting forever.

interface NotFoundProps {
  caseName: string;
  /** The run the address names; null when the case itself is missing. */
  run: string | null;
}

export function NotFound({ caseName, run }: NotFoundProps) {
  const history = `#${toHash({ caseName, run: HISTORY, view: 'overview' })}`;
  return (
    <div role="status" className="grid flex-1 place-content-center gap-3 p-10 text-center text-ink">
      <p className="m-0 text-head font-semibold">{run ? 'Run not found' : 'Case not found'}</p>
      <p className="m-0 max-w-[60ch] break-words text-ink-2">
        {run
          ? <>Case <b className="font-mono">{caseName}</b> has no run <b className="font-mono">{run}</b> that you can open.</>
          : <>There is no case <b className="font-mono">{caseName}</b> that you can open.</>}
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        {run ? (
          <>
            <LinkButton variant="accent" href={history}>All runs of {caseName}</LinkButton>
            <LinkButton href={`#${toHash({ caseName, run: null, view: 'overview' })}`}>Latest run</LinkButton>
          </>
        ) : (
          <>
            <LinkButton variant="accent" href="#/">Go home</LinkButton>
            <LinkButton href={`#${toHash({ caseName: null, run: NEW_RUN, view: 'overview' })}`}>New run</LinkButton>
          </>
        )}
      </div>
    </div>
  );
}
