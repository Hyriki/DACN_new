// SVG from PlantUML, through our own renderer, is still cleaned before it is mounted in the page.

/** Removes scripts, foreignObject and event handler attributes. */
export function cleanSvg(svg: Element): void {
  svg.querySelectorAll('script, foreignObject').forEach((node) => node.remove());
  for (const node of svg.querySelectorAll('*')) {
    for (const attribute of [...node.attributes]) if (/^on/i.test(attribute.name)) node.removeAttribute(attribute.name);
  }
}
