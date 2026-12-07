// SVG from PlantUML, through our own renderer, is still cleaned before it is put into the page as
// real SVG (the component diagram, the deployment diagram). The cleaner keeps only the elements a
// drawing needs; anything else (script, style, foreignObject, animate, set, image, ...) is removed
// with its content. On what is kept, event handler attributes go, and a link may only point inside
// the drawing (#...) or to an http(s) address.

/** Elements a drawing may keep, lower case. Everything else is removed with its content. */
const ALLOWED = new Set([
  'svg', 'g', 'defs', 'title', 'desc', 'metadata', 'symbol', 'use', 'a', 'switch',
  'rect', 'line', 'path', 'polygon', 'polyline', 'ellipse', 'circle', 'text', 'tspan', 'textpath',
  'marker', 'clippath', 'mask', 'pattern', 'lineargradient', 'radialgradient', 'stop',
  'filter', 'feblend', 'fecolormatrix', 'fecomponenttransfer', 'fecomposite', 'feflood', 'fefunca', 'fefuncb',
  'fefuncg', 'fefuncr', 'fegaussianblur', 'femerge', 'femergenode', 'femorphology', 'feoffset', 'fedropshadow',
]);
const LINK = /^(?:href|xlink:href)$/i;
const SAFE_LINK = /^\s*(?:#|https?:\/\/)/i;

/** What the cleaner needs of an element; a DOM Element has it. */
export interface SvgNode {
  readonly localName: string;
  readonly attributes: ArrayLike<{ readonly name: string; readonly value: string }>;
  readonly children: ArrayLike<SvgNode>;
  removeAttribute(name: string): void;
  remove(): void;
}

/** Cleans `node` and everything in it, in place; `node` itself is kept (the caller has checked it is an svg). */
export function cleanSvg(node: SvgNode): void {
  for (const { name, value } of Array.from(node.attributes)) {
    const unsafe = /^on/i.test(name) || (LINK.test(name) && !SAFE_LINK.test(value)) || /^\s*(?:javascript|data|vbscript):/i.test(value);
    if (unsafe) node.removeAttribute(name);
  }
  for (const child of Array.from(node.children)) {
    if (ALLOWED.has(child.localName.toLowerCase())) cleanSvg(child);
    else child.remove();
  }
}

/**
 * Parses `text` as SVG, cleans it and makes it ready to mount: its own size and style are removed
 * so it fills its host, keeping its aspect ratio. Not mounted yet. Throws when `text` is not an SVG.
 */
export function svgElement(text: string, label: string): SVGSVGElement {
  const parsed = new DOMParser().parseFromString(text, 'image/svg+xml').documentElement;
  if (parsed.nodeName.toLowerCase() !== 'svg') throw new Error('not an svg');
  cleanSvg(parsed);
  const svg = document.importNode(parsed, true) as unknown as SVGSVGElement;
  for (const attribute of ['width', 'height', 'style']) svg.removeAttribute(attribute);
  svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
  svg.setAttribute('class', 'block size-full');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', label);
  return svg;
}
