import { describe, expect, it } from 'vitest';
import { ApiError } from '../api/client';
import { isNotFound, pageKey, runKey, shownError, shownFor, type Keyed } from './route-data';

describe('route data', () => {
  const runA: Keyed<string> = { key: 'clinic/A', value: 'detail of A', missing: false };

  it('keys a run by case and run, and nothing for the screens that are not one run', () => {
    expect(runKey('clinic', 'A')).toBe('clinic/A');
    expect(runKey('clinic', 'new')).toBeNull();
    expect(runKey('clinic', 'runs')).toBeNull();
    expect(runKey(null, 'A')).toBeNull();
  });

  it('shows what was loaded only for the address it was loaded for', () => {
    expect(shownFor(runA, 'clinic/A')).toBe(runA);
    expect(shownFor(runA, 'clinic/B')).toBeNull();
    expect(shownFor(runA, 'mama-crm/A')).toBeNull();
    expect(shownFor(runA, null)).toBeNull();
    expect(shownFor(null, 'clinic/A')).toBeNull();
  });

  it('reads 404 and 400 as an address that names nothing, other failures as errors', () => {
    expect(isNotFound(new ApiError('run not found', 404))).toBe(true);
    expect(isNotFound(new ApiError('bad name', 400))).toBe(true);
    expect(isNotFound(new ApiError('down', 500))).toBe(false);
    expect(isNotFound(new Error('Failed to fetch'))).toBe(false);
  });

  it('shows an error on its own page only, and not again once closed', () => {
    const page = pageKey('clinic', 'A');
    const error = { key: page, message: 'HTTP 500' };
    expect(shownError(error, null, page)).toBe('HTTP 500');
    expect(shownError(error, null, pageKey('clinic', 'B'))).toBeNull();
    expect(shownError(error, error, page)).toBeNull();
    expect(shownError({ key: page, message: 'HTTP 502' }, error, page)).toBe('HTTP 502');
  });
});
