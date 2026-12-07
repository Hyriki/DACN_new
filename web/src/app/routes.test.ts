import { describe, expect, it } from 'vitest';
import { RESERVED_NAMES } from '../screens/new-run/case-name';
import { HISTORY, isRunId, NEW_RUN, parseHash, RESERVED, screenFor, toHash, type Route } from './routes';

describe('routes', () => {
  const cases: [string, Route][] = [
    ['/clinic/2026-11-27T15-33-41-495Z', { caseName: 'clinic', run: '2026-11-27T15-33-41-495Z', view: 'overview' }],
    ['/clinic/r1/5-interactions/rev-1', { caseName: 'clinic', run: 'r1', view: '5-interactions', rev: 1 }],
    ['/clinic/r1/stage-4.8', { caseName: 'clinic', run: 'r1', view: 'stage-4.8' }],
    ['/clinic/new', { caseName: 'clinic', run: NEW_RUN, view: 'overview' }],
    ['/clinic/runs', { caseName: 'clinic', run: HISTORY, view: 'overview' }],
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

  it('tells a run id from the screens that are not one run', () => {
    expect(isRunId('2026-11-27T15-33-41-495Z')).toBe(true);
    expect(isRunId(NEW_RUN)).toBe(false);
    expect(isRunId(HISTORY)).toBe(false);
    expect(isRunId(null)).toBe(false);
  });

  it('keeps a segment that is not valid percent-encoding as written instead of throwing', () => {
    expect(parseHash('#/clinic/%E0%A4%A')).toEqual({ caseName: 'clinic', run: '%E0%A4%A', view: 'overview' });
    expect(parseHash('#/%E0%A4%A')).toEqual({ caseName: '%E0%A4%A', run: null, view: 'overview' });
  });

  it('drops a revision that is not a number', () => {
    expect(parseHash('#/clinic/r1/5-interactions/rev-x')).toEqual({ caseName: 'clinic', run: 'r1', view: '5-interactions' });
  });

  it('ignores the query of an address', () => {
    expect(parseHash('#/clinic/r1?x=1')).toEqual({ caseName: 'clinic', run: 'r1', view: 'overview' });
  });
});

describe('screenFor', () => {
  const pick = (hash: string, signedIn: boolean) => {
    const { shown, redirect, inPlace } = screenFor(hash, signedIn);
    return { shown, redirect, inPlace };
  };

  it('shows the landing page at the root when signed out', () => {
    for (const hash of ['', '#', '#/', '#/welcome']) expect(pick(hash, false)).toEqual({ shown: 'landing', redirect: null, inPlace: false });
  });

  it('shows the sign-in and sign-up pages when signed out, with the error of the address', () => {
    expect(screenFor('#/login?error=github', false)).toEqual({ shown: 'login', error: 'github', redirect: null, inPlace: false });
    expect(screenFor('#/login', false).error).toBeNull();
    expect(pick('#/signup', false)).toEqual({ shown: 'signup', redirect: null, inPlace: false });
  });

  it('asks to sign in, in place, for an address of the studio when signed out', () => {
    for (const hash of ['#/clinic', '#/clinic/r1/5-interactions/rev-1', '#/new', '#/clinic/runs'])
      expect(pick(hash, false)).toEqual({ shown: 'login', redirect: null, inPlace: true });
  });

  it('sends a signed-in user from the sign-in and sign-up pages into the studio', () => {
    expect(pick('#/login', true)).toEqual({ shown: 'studio', redirect: '/', inPlace: false });
    expect(pick('#/signup', true)).toEqual({ shown: 'studio', redirect: '/', inPlace: false });
    expect(pick('#/login?error=github', true).redirect).toBe('/');
  });

  it('keeps the studio for a signed-in user, and the landing page at #/welcome', () => {
    for (const hash of ['', '#/', '#/clinic', '#/clinic/r1', '#/new']) expect(pick(hash, true)).toEqual({ shown: 'studio', redirect: null, inPlace: false });
    expect(pick('#/welcome', true)).toEqual({ shown: 'landing', redirect: null, inPlace: false });
  });

  it('reserves the names of the pages, so no case can hide behind one', () => {
    expect(RESERVED).toEqual(expect.arrayContaining(['new', 'runs', 'welcome', 'login', 'signup']));
    expect([...RESERVED_NAMES].sort()).toEqual([...RESERVED].sort());
  });
});
