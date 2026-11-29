import type { Component } from '../../api/types';

// The run's diagram.svg, put into the page as real SVG so the components in it can be measured.
// The SVG comes from PlantUML through our own renderer, but it is still cleaned before it is
// mounted: scripts, foreignObject and event handlers are removed.

/** Where a component of the model is drawn, in percent of the drawing. */
export interface Box { id: string; name: string; x: number; y: number; w: number; h: number }

export interface MountedDiagram {
  /** Size of the drawing in SVG units; its aspect ratio is what the canvas keeps. */
  size: { w: number; h: number };
  boxes: Box[];
}

/** Space left around the drawing once its legend is gone, in SVG units. */
const MARGIN = 6;

/**
 * Parses `text`, mounts it in `host` and measures it. The SVG's own legend is removed (the UI
 * shows the same content in its panels), and the viewBox is fitted to what is left.
 * Throws when `text` is not an SVG.
 */
export function mountDiagram(host: HTMLElement, text: string, components: Component[]): MountedDiagram {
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
  host.replaceChildren(svg);

  const content = svg.querySelector<SVGGraphicsElement>(':scope > g') ?? svg;
  const drawn = content.getBBox();
  const frame = drawn.width > 0 && drawn.height > 0
    ? { x: drawn.x - MARGIN, y: drawn.y - MARGIN, w: drawn.width + 2 * MARGIN, h: drawn.height + 2 * MARGIN }
    : { x: 0, y: 0, w: svg.viewBox.baseVal.width || 1, h: svg.viewBox.baseVal.height || 1 };
  svg.setAttribute('viewBox', `${frame.x} ${frame.y} ${frame.w} ${frame.h}`);

  const boxes = [...svg.querySelectorAll<SVGGraphicsElement>('g.entity')].flatMap((entity) => {
    const component = componentOf(entity, components);
    if (!component) return [];
    const e = entity.getBBox();
    return [{
      id: component.id,
      name: component.name,
      x: ((e.x - frame.x) / frame.w) * 100,
      y: ((e.y - frame.y) / frame.h) * 100,
      w: (e.width / frame.w) * 100,
      h: (e.height / frame.h) * 100,
    }];
  });
  return { size: { w: frame.w, h: frame.h }, boxes };
}

function clean(svg: Element): void {
  svg.querySelectorAll('script, foreignObject').forEach((node) => node.remove());
  for (const node of svg.querySelectorAll('*')) {
    for (const attribute of [...node.attributes]) if (/^on/i.test(attribute.name)) node.removeAttribute(attribute.name);
  }
}

/** src/steps/8-render/generate.ts names the i-th component of the model `n<i+1>`. */
function componentOf(entity: Element, components: Component[]): Component | undefined {
  const alias = /(?:^|\.)n(\d+)$/.exec(entity.getAttribute('data-qualified-name') ?? '');
  return alias ? components[Number(alias[1]) - 1] : undefined;
}
