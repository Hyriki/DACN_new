// The address of a screen: #/<case>/<run>/<view>/<rev-n>.
// #/<case>/new (or #/new before any case exists) takes a new input. Without a view, the screen
// follows the run (pipeline/views.ts). `rev-n` picks the revision of a loop step (5-7).

export interface Route {
  caseName: string | null;
  /** A run id, NEW_RUN for the screen that takes a new input, or null before one is chosen. */
  run: string | null;
  /** A view id, or 'overview' when the address names none. */
  view: string;
  rev?: number;
}

export const NEW_RUN = 'new';

export function parseHash(hash: string = window.location.hash): Route {
  const [caseName, run, view, rev] = hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
  if (caseName === NEW_RUN) return { caseName: null, run: NEW_RUN, view: 'overview' };
  return {
    caseName: caseName || null,
    run: run || null,
    view: view || 'overview',
    ...(rev ? { rev: Number(rev.replace('rev-', '')) } : {}),
  };
}

export function toHash(route: Route): string {
  const segments = [
    route.caseName ?? (route.run === NEW_RUN ? NEW_RUN : null),
    route.caseName ? route.run : null,
    route.view === 'overview' ? null : route.view,
    route.rev === undefined ? null : `rev-${route.rev}`,
  ];
  return '/' + segments.filter((s): s is string => s !== null).map(encodeURIComponent).join('/');
}

export const navigate = (route: Route) => {
  window.location.hash = toHash(route);
};
