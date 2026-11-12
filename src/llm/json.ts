import type { Finding } from '../contracts/finding.js';
import { llmFinding, RULES } from './rules.js';

// Tolerant about wrapping (whitespace, a Markdown fence), strict about JSON:
// broken JSON is never repaired.

export interface ParsedContent {
  /** Present only when the content is a JSON object. */
  data?: Record<string, unknown>;
  findings: Finding[];
}

const FENCE = /^```[a-zA-Z]*\s*([\s\S]*?)\s*```$/;

export function parseContent(content: string): ParsedContent {
  const findings: Finding[] = [];
  let text = content.trim();
  const fenced = FENCE.exec(text);
  if (fenced) {
    text = fenced[1]!;
    findings.push(llmFinding(RULES.FENCED_JSON, 'Content was wrapped in a Markdown code fence, which was stripped before parsing.'));
  }

  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    const reason = text === '' ? 'content is empty' : (error as Error).message;
    findings.push(llmFinding(RULES.NOT_JSON, `Content is not valid JSON (${reason}).`));
    return { findings };
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    const kind = value === null ? 'null' : Array.isArray(value) ? 'an array' : `a ${typeof value}`;
    findings.push(llmFinding(RULES.NOT_OBJECT, `Content root must be a JSON object, got ${kind}.`));
    return { findings };
  }
  for (const path of findDuplicateKeys(text)) {
    findings.push(
      llmFinding(RULES.DUPLICATE_KEY, `Key at '${path}' appears more than once in the same object; the last value was kept.`, path),
    );
  }
  return { data: value as Record<string, unknown>, findings };
}

/**
 * Scans JSON text that JSON.parse already accepted and returns the JSON
 * pointer of every key that repeats inside one object (once per key).
 */
export function findDuplicateKeys(text: string): string[] {
  const duplicates: string[] = [];
  let i = 0;

  const skipSpace = () => {
    while (i < text.length && /\s/.test(text[i]!)) i += 1;
  };
  const readString = (): string => {
    const start = i;
    i += 1;
    while (text[i] !== '"') i += text[i] === '\\' ? 2 : 1;
    i += 1;
    return JSON.parse(text.slice(start, i)) as string;
  };
  const escape = (key: string) => key.replaceAll('~', '~0').replaceAll('/', '~1');

  const readValue = (path: string): void => {
    skipSpace();
    const ch = text[i];
    if (ch === '{') {
      i += 1;
      const seen = new Set<string>();
      const reported = new Set<string>();
      skipSpace();
      while (text[i] !== '}') {
        const key = readString();
        const keyPath = `${path}/${escape(key)}`;
        if (seen.has(key) && !reported.has(key)) {
          reported.add(key);
          duplicates.push(keyPath);
        }
        seen.add(key);
        skipSpace();
        i += 1; // ':'
        readValue(keyPath);
        skipSpace();
        if (text[i] === ',') i += 1;
        skipSpace();
      }
      i += 1;
    } else if (ch === '[') {
      i += 1;
      skipSpace();
      for (let index = 0; text[i] !== ']'; index += 1) {
        readValue(`${path}/${index}`);
        skipSpace();
        if (text[i] === ',') i += 1;
        skipSpace();
      }
      i += 1;
    } else if (ch === '"') {
      readString();
    } else {
      while (i < text.length && !/[,\]}\s]/.test(text[i]!)) i += 1;
    }
  };

  readValue('');
  return duplicates;
}
