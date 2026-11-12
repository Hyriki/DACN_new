import { z } from 'zod';

// Zod schema → the small JSON Schema subset we send to the provider.
// Anything outside the subset is a mistake in a step's contract.ts, so this
// throws (a programming error) instead of producing a finding: it must fail
// in a unit test, not at the first LLM call.

export type JsonSchema = Record<string, unknown>;

const TYPES = ['object', 'array', 'string', 'number', 'integer', 'boolean'];
const ALLOWED_KEYWORDS = new Set(['type', 'properties', 'required', 'additionalProperties', 'items', 'enum', 'description']);

function fail(path: string, reason: string): never {
  throw new Error(`Schema not allowed for the LLM provider at ${path || 'root'}: ${reason}`);
}

function isObject(value: unknown): value is JsonSchema {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** `anyOf: [X, {type: null}]` (Zod's nullable for enums and objects) → X with a type union. */
function flattenNullable(node: JsonSchema, path: string): JsonSchema {
  const { anyOf, ...rest } = node;
  if (!Array.isArray(anyOf)) return node;
  const isNull = (s: unknown) => isObject(s) && s.type === 'null' && Object.keys(s).length === 1;
  const others = anyOf.filter((s) => !isNull(s));
  const inner = others[0];
  if (anyOf.length !== 2 || others.length !== 1 || !isObject(inner) || typeof inner.type !== 'string') {
    fail(path, 'anyOf is only allowed as "X or null"; use one type per field.');
  }
  return {
    ...inner,
    ...rest,
    type: [inner.type, 'null'],
    ...(Array.isArray(inner.enum) ? { enum: [...inner.enum, null] } : {}),
  };
}

function check(raw: unknown, path: string): JsonSchema {
  if (!isObject(raw)) fail(path, 'expected a schema object.');
  for (const keyword of ['oneOf', 'allOf', 'not', '$ref', '$defs'] as const) {
    if (keyword in raw) fail(path, `"${keyword}" is not allowed.`);
  }
  const node = flattenNullable(raw, path);
  for (const keyword of Object.keys(node)) {
    if (!ALLOWED_KEYWORDS.has(keyword)) {
      fail(path, `keyword "${keyword}" is not allowed (allowed: ${[...ALLOWED_KEYWORDS].join(', ')}).`);
    }
  }

  const types = Array.isArray(node.type) ? node.type : [node.type];
  const base = types.filter((t) => t !== 'null');
  if (base.length !== 1 || types.length > 2 || !TYPES.includes(base[0] as string)) {
    fail(path, `"type" must be one of ${TYPES.join(', ')}, optionally with null; got ${JSON.stringify(node.type)}.`);
  }
  const type = base[0] as string;
  if ('enum' in node && !(Array.isArray(node.enum) && node.enum.length > 0)) fail(path, '"enum" must be a non-empty array.');

  const out: JsonSchema = { ...node };
  if (type === 'object') {
    if (!isObject(node.properties)) fail(path, 'an object needs "properties".');
    if (node.additionalProperties !== false) fail(path, 'an object needs "additionalProperties": false (use z.strictObject).');
    const required = Array.isArray(node.required) ? node.required : [];
    const properties: JsonSchema = {};
    for (const [key, value] of Object.entries(node.properties)) {
      if (!required.includes(key)) {
        fail(path, `field "${key}" is optional; every field must be required. Use .nullable() for "no value".`);
      }
      properties[key] = check(value, `${path}/properties/${key}`);
    }
    out.properties = properties;
  } else if ('properties' in node || 'required' in node || 'additionalProperties' in node) {
    fail(path, `object keywords on a ${type}.`);
  }
  if (type === 'array') {
    out.items = check(node.items, `${path}/items`);
  } else if ('items' in node) {
    fail(path, `"items" on a ${type}.`);
  }
  return out;
}

/**
 * Converts with z.toJSONSchema and enforces the subset: root object; object,
 * array, string, number, integer, boolean, enum with a type, nullable. Every
 * field required, no extra properties. Throws on anything else.
 */
export function toProviderSchema(schema: z.ZodType): JsonSchema {
  const { $schema: _dialect, ...json } = z.toJSONSchema(schema) as JsonSchema;
  if (json.type !== 'object') fail('', `the root must be an object, got ${JSON.stringify(json.type ?? Object.keys(json))}. Wrap lists in a field.`);
  return check(json, '');
}
