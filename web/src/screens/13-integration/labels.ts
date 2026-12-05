import type { AtamKind, CheckFamily, Connector } from '../../api/types';

// Words the 4.7 screen shows for the records' enums.

export const FAMILY: Record<CheckFamily, { title: string; source: string }> = {
  reflexion: { title: 'Reflexion', source: 'Murphy, Notkin & Sullivan 1995: 4.3 relationships vs reviewed 4.5 edges, scenarios vs connectors' },
  mismatch: { title: 'Mismatch & coupling', source: 'Garlan et al. 1995; Abd-Allah 1996 style features; Richards & Ford' },
  quality: { title: 'Quality scenarios & obligations', source: 'ATAM vocabulary (CMU/SEI-2000-TR-004)' },
  readiness: { title: 'Readiness', source: 'What the proposal still lacks' },
};

export const FAMILY_ORDER: CheckFamily[] = ['readiness', 'reflexion', 'mismatch', 'quality'];

export const ATAM: Record<AtamKind, string> = {
  risk: 'risk',
  non_risk: 'non-risk',
  sensitivity_point: 'sensitivity point',
  tradeoff_point: 'trade-off point',
};

export const KIND: Record<Connector['kind'], string> = { call: 'call', message: 'message', shared_data: 'shared data', unknown: 'unknown' };

/**
 * Ratings of the eight sagas (Hard Parts ch. 12) as a secondary source reproduces them; the screen marks them so.
 * Order: coupling, complexity, scalability.
 */
export const SAGA_RATINGS: Record<string, [string, string, string]> = {
  Epic: ['very high', 'low', 'very low'],
  'Phone Tag': ['high', 'high', 'low'],
  'Fairy Tale': ['high', 'very low', 'high'],
  'Time Travel': ['medium', 'low', 'high'],
  'Fantasy Fiction': ['high', 'high', 'low'],
  'Horror Story': ['medium', 'very high', 'medium'],
  Parallel: ['low', 'low', 'high'],
  Anthology: ['very low', 'high', 'very high'],
};

export const styleText = (style: string) => (style === 'unknown' ? 'style unknown' : style.replaceAll('_', ' '));
