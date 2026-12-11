import { describe, expect, it } from '@jest/globals';
import { SiteShell } from '@/domain/views/site/shell';
import { htmlAt } from '../../../helpers/render';

/** The shell around a page for nobody signed in, rendered as the server would. */
function shell(): string {
  return htmlAt(
    <SiteShell user={null}>
      <p>page</p>
    </SiteShell>,
    { pathname: '/dashboard' },
  );
}

describe('SiteShell', () => {
  it('puts the skip link first, then the header, the page in main, and the footer', () => {
    const out = shell();
    const order = [
      'href="#main"',
      '<header',
      '<main id="main"',
      '<p>page</p>',
      '<footer',
    ].map((marker) => out.indexOf(marker));
    expect(order.every((at) => at >= 0)).toBe(true);
    expect([...order].toSorted((a, b) => a - b)).toEqual(order);
  });
});
