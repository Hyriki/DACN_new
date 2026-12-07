import { describe, expect, it } from 'vitest';
import { escapeText, wrapLabel } from './plantuml.js';

describe('wrapLabel', () => {
  it('leaves a short label alone and collapses whitespace', () => {
    expect(wrapLabel('Virtual  machine ·\nCON-010')).toBe('Virtual machine · CON-010');
  });

  it('puts each part of a joined name on its own line, wrapping a long part on words', () => {
    const name = 'Quản lý lịch hẹn + Hồ sơ bệnh nhân + Kiểm soát quyền theo chủ sở hữu và phòng khám';
    expect(wrapLabel(name)).toBe('Quản lý lịch hẹn +\\nHồ sơ bệnh nhân +\\nKiểm soát quyền theo chủ sở\\nhữu và phòng khám');
  });

  it('wraps plain long text on words', () => {
    expect(wrapLabel('Accepted revision and computed integration requirements')).toBe('Accepted revision and computed\\nintegration requirements');
  });

  it('keeps a word longer than the width on its own line', () => {
    expect(wrapLabel('a VeryLongIdentifierWithoutSpaces b', 10)).toBe('a\\nVeryLongIdentifierWithoutSpaces\\nb');
  });
});

describe('escapeText', () => {
  it('keeps letters, digits and plain punctuation, and writes every PlantUML or creole marker as <U+XXXX>', () => {
    expect(escapeText('Hồ sơ · CON-010 (v2)')).toBe('Hồ sơ · CON-010 (v2)');
    expect(escapeText('a\n<b>"c"')).toBe('a<U+000A><U+003C>b<U+003E><U+0022>c<U+0022>');
    expect(escapeText('x -- y // z')).toBe('x <U+002D><U+002D> y <U+002F><U+002F> z');
  });
});
