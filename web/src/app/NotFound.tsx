import { LinkButton, Sheet } from '../ui';
import { HISTORY, NEW_RUN, toHash } from './routes';

// The address names a case or a run the server does not know (or that belongs to another user):
// say so on a sheet of its own, and offer the way back, instead of waiting forever.

interface NotFoundProps {
  caseName: string;
  /** The run the address names; null when the case itself is missing. */
  run: string | null;
}

export function NotFound({ caseName, run }: NotFoundProps) {
  const history = `#${toHash({ caseName, run: HISTORY, view: 'overview' })}`;
  return (
    <main className="min-h-0 flex-1 overflow-auto px-4 py-10 sm:px-7 sm:py-16">
      <div role="status" className="mx-auto w-full max-w-[560px]">
        <Sheet strip={['404 · Not found', run ? 'run' : 'case']}>
          <div className="grid gap-3 p-5 sm:p-7">
            <h1 className="m-0 text-head font-semibold">{run ? 'Run not found' : 'Case not found'}</h1>
            <p className="m-0 break-words text-ink-2">
              {run
                ? <>Case <b className="font-mono">{caseName}</b> has no run <b className="font-mono">{run}</b> that you can open.</>
                : <>There is no case <b className="font-mono">{caseName}</b> that you can open.</>}
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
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
        </Sheet>
      </div>
    </main>
  );
}
