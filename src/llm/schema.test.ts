import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { toProviderSchema } from './schema.js';

describe('llm toProviderSchema', () => {
  it('15a. accepts a dynamic enum, nullable fields and nested arrays of objects', () => {
    const ids = ['FR-001', 'FR-002', 'NFR-001'] as const;
    const schema = z.strictObject({
      items: z.array(
        z.strictObject({
          id: z.enum(ids),
          label: z.string().describe('Short label.'),
          score: z.number().nullable(),
          flag: z.boolean(),
          kind: z.enum(['a', 'b']).nullable(),
          parts: z.array(z.strictObject({ text: z.string(), note: z.string().nullable() })),
          extra: z.strictObject({ k: z.string() }).nullable(),
        }),
      ),
    });
    const json = toProviderSchema(schema) as any;
    expect(json.$schema).toBeUndefined();
    expect(json.type).toBe('object');
    expect(json.additionalProperties).toBe(false);
    const item = json.properties.items.items;
    expect(item.required).toEqual(['id', 'label', 'score', 'flag', 'kind', 'parts', 'extra']);
    expect(item.properties.id).toEqual({ type: 'string', enum: [...ids] });
    expect(item.properties.label).toEqual({ type: 'string', description: 'Short label.' });
    expect(item.properties.score).toEqual({ type: ['number', 'null'] });
    // Nullable is always a type union, never anyOf.
    expect(item.properties.kind).toEqual({ type: ['string', 'null'], enum: ['a', 'b', null] });
    expect(item.properties.extra.type).toEqual(['object', 'null']);
    expect(item.properties.extra.additionalProperties).toBe(false);
    expect(JSON.stringify(json)).not.toContain('anyOf');
  });

  it('15b. rejects what the provider subset does not allow, naming the path', () => {
    const bad: [string, z.ZodType, RegExp][] = [
      ['root array', z.array(z.string()), /root/i],
      ['root string', z.string(), /root/i],
      ['union', z.strictObject({ u: z.union([z.string(), z.number()]) }), /\/properties\/u/],
      ['object union', z.strictObject({ u: z.union([z.strictObject({ a: z.string() }), z.strictObject({ b: z.string() })]) }), /anyOf|oneOf/],
      ['const', z.strictObject({ c: z.literal('x') }), /const/],
      ['pattern', z.strictObject({ p: z.string().regex(/a/) }), /pattern/],
      ['format', z.strictObject({ f: z.email() }), /format|pattern/],
      ['optional', z.strictObject({ a: z.string(), o: z.string().optional() }), /"o".*required|required.*"o"/],
      ['nested optional', z.strictObject({ l: z.array(z.strictObject({ o: z.string().optional() })) }), /\/properties\/l\/items/],
      ['minLength', z.strictObject({ m: z.string().min(1) }), /minLength/],
      ['loose object', z.strictObject({ o: z.looseObject({ a: z.string() }) }), /additionalProperties/],
    ];
    for (const [name, schema, message] of bad) {
      expect(() => toProviderSchema(schema), name).toThrow(message);
    }
  });
});
