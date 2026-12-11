import { describe, expect, it } from '@jest/globals';

import { Breadcrumb } from '@/lib/ui/base/breadcrumb';
import { html } from '../../../helpers/render';

describe('Breadcrumb', () => {
  it('is a labelled navigation landmark holding an ordered list', () => {
    const out = html(<Breadcrumb crumbs={[{ label: 'Home', href: '/' }]} />);
    expect(out).toContain('<nav');
    expect(out).toContain('aria-label="Breadcrumb"');
    expect(out).toContain('<ol');
  });

  it('links each earlier step back up the trail', () => {
    const out = html(
      <Breadcrumb
        crumbs={[
          { label: 'Recipes', href: '/recipes' },
          { label: 'Indian', href: '/recipes/indian' },
          { label: 'Dal' },
        ]}
      />,
    );
    expect(out).toContain('href="/recipes"');
    expect(out).toContain('href="/recipes/indian"');
  });

  it('marks the last step, without a link, as the current page', () => {
    const out = html(
      <Breadcrumb
        crumbs={[{ label: 'Recipes', href: '/recipes' }, { label: 'Dal' }]}
      />,
    );
    expect(out).toContain('aria-current="page"');
    expect(out).toContain('Dal');
  });

  it('separates steps with a slash that assistive technology skips', () => {
    const out = html(
      <Breadcrumb crumbs={[{ label: 'A', href: '/a' }, { label: 'B' }]} />,
    );
    expect(out).toContain('aria-hidden="true"');
    expect(out).toContain('/');
  });
});
