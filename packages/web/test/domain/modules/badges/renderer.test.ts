import { describe, expect, it } from '@jest/globals';

import { BadgeRenderer } from '@/domain/modules/badges/renderer';

const renderer = new BadgeRenderer();

/** Matches width attribute. */
const WIDTH_ATTRIBUTE = /width="(\d+)"/u;

describe('draw', () => {
  it('is an SVG that names both parts for assistive technology', () => {
    const svg = renderer.draw('plumbline', '98%', '#2da44e');
    expect(svg.startsWith('<svg')).toBe(true);
    expect(svg).toContain('aria-label="plumbline: 98%"');
    expect(svg).toContain('fill="#2da44e"');
  });

  it('is wider for longer text', () => {
    const width = (svg: string) => Number(WIDTH_ATTRIBUTE.exec(svg)?.[1]);
    expect(
      width(renderer.draw('plumbline', 'not checked', '#999')),
    ).toBeGreaterThan(width(renderer.draw('plumbline', '9%', '#999')));
  });

  it('cannot be made to carry markup', () => {
    const svg = renderer.draw('<script>', '"x" & \'y\'', '"/><script>');
    expect(svg).not.toContain('<script>');
    expect(svg).toContain('&lt;script&gt;');
  });
});
