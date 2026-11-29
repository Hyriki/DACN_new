import { describe, expect, it } from 'vitest';
import { NEW_RUN, parseHash, toHash, type Route } from './routes';

describe('routes', () => {
  const cases: [string, Route][] = [
    ['/clinic/2026-11-27T15-33-41-495Z', { caseName: 'clinic', run: '2026-11-27T15-33-41-495Z', view: 'overview' }],
    ['/clinic/r1/5-interactions/rev-1', { caseName: 'clinic', run: 'r1', view: '5-interactions', rev: 1 }],
    ['/clinic/r1/stage-4.8', { caseName: 'clinic', run: 'r1', view: 'stage-4.8' }],
    ['/clinic/new', { caseName: 'clinic', run: NEW_RUN, view: 'overview' }],
    ['/new', { caseName: null, run: NEW_RUN, view: 'overview' }],
    ['/clinic', { caseName: 'clinic', run: null, view: 'overview' }],
    ['/', { caseName: null, run: null, view: 'overview' }],
  ];

  it.each(cases)('%s reads as a route and writes back the same', (hash, route) => {
    expect(parseHash(`#${hash}`)).toEqual(route);
    expect(toHash(route)).toBe(hash);
  });

  it('reads an empty address as nothing chosen', () => {
    expect(parseHash('')).toEqual({ caseName: null, run: null, view: 'overview' });
  });
});
