// Short labels for names that join many others ("A + B + C + …", as 4.8 names a node or an
// artifact after the components it carries). The full name goes in a title beside it.

const JOIN = ' + ';

const clip = (text: string, max: number) => (text.length <= max ? text : `${text.slice(0, Math.max(1, max - 1)).trimEnd()}…`);

/** The first joined name and how many more ("A +2 more"), clipped to about `max` characters. */
export function shortName(name: string, max = 56): string {
  const parts = name.split(JOIN).map((p) => p.trim()).filter(Boolean);
  if (parts.length <= 1) return clip(parts[0] ?? name.trim(), max);
  const rest = ` +${parts.length - 1} more`;
  return `${clip(parts[0]!, Math.max(12, max - rest.length))}${rest}`;
}
