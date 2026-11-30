import { describe, expect, it } from 'vitest';
import { initials } from './initials';

describe('initials', () => {
  it('takes the first and last word of the name', () => {
    expect(initials({ name: 'Truong Xuan Sang', email: null })).toBe('TS');
    expect(initials({ name: 'ana', email: null })).toBe('AN');
  });
  it('falls back to the part of the email before the @', () => {
    expect(initials({ name: '', email: 'john.doe@example.com' })).toBe('JD');
    expect(initials({ name: '', email: 'x@example.com' })).toBe('X');
  });
  it('shows a question mark when there is nothing to go on', () => {
    expect(initials({ name: '', email: null })).toBe('?');
  });
});
