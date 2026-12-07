import type { Component, Relationship } from '../../api/types';
import { cleanSvg as clean } from '../../ui';
import { linkEnds, matchLinks } from './edges';

// The run's diagram.svg, put into the page as real SVG so the components in it can be measured.
// The SVG comes from PlantUML through our own renderer, but it is still cleaned before it is
// mounted: scripts, foreignObject and event handlers are removed.

/** Where a component of the model is drawn, in percent of the drawing. */
export interface Box { id: string; name: string; x: number; y: number; w: number; h: number }

/** A drawn dependency: its id and where its label is, in percent of the drawing (null when it has none). */
export interface Edge { id: string; label: Omit<Box, 'id' | 'name'> | null }

export interface MountedDiagram {
  /** Size of the drawing in SVG units (CSS pixels at scale 1). */
  size: { w: number; h: number };
  boxes: Box[];
  edges: Edge[];
}

/** The selected link in the accent; a wide transparent copy of each line makes it easy to hit. */
const LINK_CSS = [
  'g.link[data-rel] { cursor: pointer; }',
  'g.link[data-rel]:hover path:not([data-hit]) { stroke-width: 2 !important; }',
  'g.link[data-selected] path:not([data-hit]), g.link[data-selected] ellipse { stroke: #1f4fe0 !important; stroke-width: 2.5 !important; }',
  'g.link[data-selected] text { fill: #1f4fe0; font-weight: 600; }',
].join('\n');

/** Space left around the drawing once its legend is gone, in SVG units. */
const MARGIN = 6;

/**
 * Parses `text`, mounts it in `host` and measures it. The SVG's own legend is removed (the UI
 * shows the same content in its panels), and the viewBox is fitted to what is left.
 * Throws when `text` is not an SVG.
 */
export function mountDiagram(host: HTMLElement, text: string, components: Component[], relationships: Relationship[]): MountedDiagram {
  const parsed = new DOMParser().parseFromString(text, 'image/svg+xml').documentElement;
  if (parsed.nodeName.toLowerCase() !== 'svg') throw new Error('not an svg');
  clean(parsed);
  parsed.querySelector('g.legend')?.remove();

  const svg = document.importNode(parsed, true) as unknown as SVGSVGElement;
  for (const attribute of ['width', 'height', 'style']) svg.removeAttribute(attribute);
  svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
  svg.setAttribute('class', 'block size-full');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'Component diagram');
  const style = document.createElementNS('http://www.w3.org/2000/svg', 'style');
  style.textContent = LINK_CSS;
  svg.prepend(style);
  host.replaceChildren(svg);

  const content = svg.querySelector<SVGGraphicsElement>(':scope > g') ?? svg;
  const drawn = content.getBBox();
  const frame = drawn.width > 0 && drawn.height > 0
    ? { x: drawn.x - MARGIN, y: drawn.y - MARGIN, w: drawn.width + 2 * MARGIN, h: drawn.height + 2 * MARGIN }
    : { x: 0, y: 0, w: svg.viewBox.baseVal.width || 1, h: svg.viewBox.baseVal.height || 1 };
  svg.setAttribute('viewBox', `${frame.x} ${frame.y} ${frame.w} ${frame.h}`);

  const percent = (e: DOMRect) => ({
    x: ((e.x - frame.x) / frame.w) * 100,
    y: ((e.y - frame.y) / frame.h) * 100,
    w: (e.width / frame.w) * 100,
    h: (e.height / frame.h) * 100,
  });
  const boxes = [...svg.querySelectorAll<SVGGraphicsElement>('g.entity')].flatMap((entity) => {
    const component = componentOf(entity, components);
    return component ? [{ id: component.id, name: component.name, ...percent(entity.getBBox()) }] : [];
  });
  return { size: { w: frame.w, h: frame.h }, boxes, edges: markLinks(svg, components, relationships, percent) };
}

/** Tags each link with the dependency it draws (data-rel) and widens its hit line; returns where the labels are. */
function markLinks(svg: SVGSVGElement, components: Component[], relationships: Relationship[], percent: (e: DOMRect) => Edge['label']): Edge[] {
  const links = [...svg.querySelectorAll<SVGGElement>('g.link')].flatMap((g) => {
    const line = g.querySelector<SVGPathElement>('path');
    const ends = linkEnds(line?.id ?? '');
    return line && ends ? [{ g, line, ...ends, label: g.querySelector('text')?.textContent ?? '' }] : [];
  });
  const ids = matchLinks(links, components.map((c) => c.id), relationships);
  return links.flatMap(({ g, line }, i) => {
    const id = ids[i];
    if (!id) return [];
    g.setAttribute('data-rel', id);
    const hit = line.cloneNode() as SVGPathElement;
    hit.removeAttribute('id');
    hit.setAttribute('data-hit', '');
    hit.setAttribute('style', 'stroke:transparent;stroke-width:12;');
    hit.setAttribute('pointer-events', 'stroke');
    g.append(hit);
    const texts = [...g.querySelectorAll<SVGTextElement>('text')];
    return [{ id, label: texts.length ? percent(union(texts.map((t) => t.getBBox()))) : null }];
  });
}

const union = (boxes: DOMRect[]) => {
  const x = Math.min(...boxes.map((b) => b.x));
  const y = Math.min(...boxes.map((b) => b.y));
  return new DOMRect(x, y, Math.max(...boxes.map((b) => b.x + b.width)) - x, Math.max(...boxes.map((b) => b.y + b.height)) - y);
};

/** src/steps/8-render/generate.ts names the i-th component of the model `n<i+1>`. */
function componentOf(entity: Element, components: Component[]): Component | undefined {
  const alias = /(?:^|\.)n(\d+)$/.exec(entity.getAttribute('data-qualified-name') ?? '');
  return alias ? components[Number(alias[1]) - 1] : undefined;
}
