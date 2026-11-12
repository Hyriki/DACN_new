import { describe, expect, it } from 'vitest';
import { findDuplicateKeys, parseContent } from './json.js';

describe('llm parseContent', () => {
  it('parses a plain object with no findings', () => {
    expect(parseContent('  {"a": [1, {"b": "x"}]}\n')).toEqual({ data: { a: [1, { b: 'x' }] }, findings: [] });
  });

  it('strips a ```json fence and reports it', () => {
    for (const text of ['```json\n{"a":1}\n```', '```\n{"a":1}\n```\n', '```JSON {"a":1}```']) {
      const result = parseContent(text);
      expect(result.data, text).toEqual({ a: 1 });
      expect(result.findings).toEqual([expect.objectContaining({ ruleId: 'LLM-FENCED-JSON', severity: 'info' })]);
    }
  });

  it('does not repair broken JSON', () => {
    for (const text of ['{"a": 1', '{"a": 1}} trailing', 'Here you go: {"a":1}', '', '{a: 1}']) {
      const result = parseContent(text);
      expect(result.data, text).toBeUndefined();
      expect(result.findings.at(-1)).toMatchObject({ ruleId: 'LLM-NOT-JSON', severity: 'blocking' });
    }
  });

  it('rejects a root that is not an object', () => {
    for (const text of ['[{"a":1}]', '"x"', '42', 'null']) {
      const result = parseContent(text);
      expect(result.data, text).toBeUndefined();
      expect(result.findings).toEqual([expect.objectContaining({ ruleId: 'LLM-NOT-OBJECT', severity: 'blocking' })]);
    }
  });

  it('reports duplicate keys with their path and keeps the JSON.parse result', () => {
    const text = '{"items":[{"id":"a"},{"id":"b","meta":{"k":1,"k":2},"id":"c"}],"x":{"x":1}}';
    const result = parseContent(text);
    expect(result.data).toEqual(JSON.parse(text));
    expect(result.findings.map((f) => [f.ruleId, f.severity, f.path])).toEqual([
      ['LLM-DUPLICATE-KEY', 'warning', '/items/1/meta/k'],
      ['LLM-DUPLICATE-KEY', 'warning', '/items/1/id'],
    ]);
  });

  it('duplicate scan handles escapes, tricky strings and pointer escaping', () => {
    expect(findDuplicateKeys('{"a":"{\\"a\\":1,\\"a\\":2}","b":"}","c":[[],{}],"d":-1.5e3,"e":true,"f":null}')).toEqual([]);
    expect(findDuplicateKeys('{"a/b":1,"\\u0061/b":2}')).toEqual(['/a~1b']);
    expect(findDuplicateKeys('{"a":1,"a":2,"a":3}')).toEqual(['/a']);
  });
});
