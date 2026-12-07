import { describe, expect, it } from 'vitest';
import { cleanSvg, type SvgNode } from './svg';

// The web tests run in node without a DOM, so the cleaner is tried on a small element tree of the
// same shape (localName, attributes, children, removeAttribute, remove).

class FakeElement implements SvgNode {
  attributes: { name: string; value: string }[];
  children: FakeElement[] = [];
  parent: FakeElement | null = null;
  constructor(readonly localName: string, attributes: Record<string, string> = {}, children: FakeElement[] = []) {
    this.attributes = Object.entries(attributes).map(([name, value]) => ({ name, value }));
    for (const child of children) {
      child.parent = this;
      this.children.push(child);
    }
  }
  removeAttribute(name: string) {
    this.attributes = this.attributes.filter((a) => a.name !== name);
  }
  remove() {
    if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this);
  }
  /** The tree as `name[attr,...](children)`, for compact expectations. */
  toString(): string {
    const attrs = this.attributes.map((a) => a.name).join(',');
    return `${this.localName}${attrs ? `[${attrs}]` : ''}${this.children.length ? `(${this.children.join(' ')})` : ''}`;
  }
}
const el = (name: string, attributes?: Record<string, string>, ...children: FakeElement[]) => new FakeElement(name, attributes, children);

describe('cleanSvg', () => {
  it('removes event handlers on every element, the root svg included', () => {
    const svg = el('svg', { onload: 'alert(1)', ONCLICK: 'x', viewBox: '0 0 10 10' }, el('g', { onmouseover: 'x', class: 'entity' }, el('rect', { onfocus: 'x', width: '1' })));
    cleanSvg(svg);
    expect(String(svg)).toBe('svg[viewBox](g[class](rect[width]))');
  });

  it('removes script, style, foreignObject, animate, set, image and any element it does not know, with their content', () => {
    const svg = el('svg', {},
      el('script', {}, el('g')),
      el('style'),
      el('foreignObject', {}, el('iframe')),
      el('rect', {}, el('animate', { attributeName: 'href', to: 'javascript:alert(1)' }), el('set', { attributeName: 'onclick' }), el('animateTransform')),
      el('image', { href: 'https://example.org/x.png' }),
      el('parsererror'),
      el('text', {}, el('tspan')),
    );
    cleanSvg(svg);
    expect(String(svg)).toBe('svg(rect text(tspan))');
  });

  it('keeps links inside the drawing and to http(s), drops javascript:, data: and other schemes', () => {
    const svg = el('svg', {},
      el('a', { href: 'javascript:alert(1)' }),
      el('a', { 'xlink:href': ' JavaScript:alert(1)' }),
      el('a', { href: 'data:text/html,<script>alert(1)</script>' }),
      el('a', { href: 'vbscript:x' }),
      el('a', { href: '//evil.example' }),
      el('a', { href: 'https://example.org/docs' }),
      el('use', { 'xlink:href': '#marker1' }),
      el('rect', { fill: 'javascript:alert(1)', filter: 'url(#f1)' }),
    );
    cleanSvg(svg);
    expect(String(svg)).toBe('svg(a a a a a a[href] use[xlink:href] rect[filter])');
  });

  it('leaves a PlantUML drawing as it is', () => {
    const drawing = () => el('svg', { xmlns: 'http://www.w3.org/2000/svg', 'xmlns:xlink': 'http://www.w3.org/1999/xlink', viewBox: '0 0 100 50', style: 'width:100px' },
      el('defs', {}, el('filter', { id: 'f1' }, el('feFlood', { 'flood-color': '#fff', result: 'b' }), el('feComposite', { in: 'SourceGraphic', operator: 'over' }))),
      el('g', { class: 'entity', 'data-qualified-name': 'n1', id: 'ent0002' },
        el('rect', { x: '1', y: '2', width: '3', height: '4', rx: '2.5', ry: '2.5', fill: '#F1F1F1', style: 'stroke:#181818;' }),
        el('text', { x: '1', y: '2', 'font-size': '14', textLength: '30', lengthAdjust: 'spacing' }),
        el('path', { d: 'M0,0 L1,1' }), el('polygon', { points: '0,0 1,1' }), el('ellipse', { cx: '1', cy: '1' }), el('line', { x1: '0' }),
      ),
    );
    const svg = drawing();
    cleanSvg(svg);
    expect(String(svg)).toBe(String(drawing()));
  });
});
