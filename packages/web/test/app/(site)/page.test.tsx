import { describe, expect, it } from '@jest/globals';

import Home from '@/app/(site)/page';
import { SKILL_INSTALL } from '@/domain/site/views';
import { CHECKS, SECTIONS } from '@/domain/modules/checks';
import { html } from '../../helpers/render';

describe('Home', () => {
  const out = html(<Home />);

  it('offers the scanner', () => {
    expect(out).toContain('role="search"');
  });

  it('counts every check', () => {
    expect(out).toContain(`${CHECKS.length} checks`);
  });

  it('shows every section that has checks', () => {
    for (const section of SECTIONS.filter((s) =>
      CHECKS.some((check) => check.section === s.id),
    )) {
      expect(out).toContain(section.title.replace('&', '&amp;'));
    }
  });

  it('shows how to install the agent skill', () => {
    expect(out).toContain(SKILL_INSTALL);
  });

  it('ends with the call to open the dashboard', () => {
    expect(out).toContain('Open your dashboard');
  });
});
