import { describe, expect, it } from 'vitest';
import { fmt3, quantumMembers, reasonLabel, styleName } from './names';

describe('stage 4.6 names', () => {
  it('writes style ids as readable names', () => {
    expect(styleName('event_driven')).toBe('Event-driven');
    expect(styleName('orchestration_soa')).toBe('Orchestration-driven SOA');
    expect(styleName('modular_monolith')).toBe('Modular monolith');
    expect(styleName('cell_based')).toBe('Cell-based');
    expect(styleName(null)).toBe('–');
  });
  it('keeps scores to 3 decimals and words AGREE only', () => {
    expect(fmt3(0.12345)).toBe('0.123');
    expect(fmt3(1)).toBe('1.000');
    expect(fmt3(null)).toBe('–');
    expect(reasonLabel('AGREE')).toBe('Agree with the card');
    expect(reasonLabel('RC3')).toBe('RC3');
  });
  it('names the components of a quantum from the profile groups', () => {
    const names = new Map([['C1', 'Booking'], ['C2', 'Billing']]);
    expect(quantumMembers('Q2', [['C3'], ['C1', 'C2']], names)).toBe('Booking, Billing');
    expect(quantumMembers('Q1', [['C3']], names)).toBe('C3');
    expect(quantumMembers('Q9', [['C3']], names)).toBe('');
    expect(quantumMembers('X', [['C3']], names)).toBe('');
  });
});
