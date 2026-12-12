import { describe, expect, it } from '@jest/globals';

import ChecksPage, { metadata } from '@/app/(site)/checks/page';
import { SECTIONS, CHECKS, RuleSets } from '@/domain/modules/checks';
import { intl } from '@/utils/intl';
import { htmlAt } from '../../../helpers/render';

const ruleSets = new RuleSets();

describe('the rules overview', () => {
  const out = htmlAt(<ChecksPage />, { pathname: '/checks' });

  it('may be indexed', () => {
    expect(metadata.title).toBe('Rules');
    expect(metadata.alternates?.canonical).toContain('/checks');
  });

  it('features the default set with its size and how to use it', () => {
    const size = ruleSets.findRuleSet('plumbline:recommended')!.members.length;
    expect(out).toContain('plumbline:recommended');
    expect(out).toContain(intl.formatCount(size));
    expect(out).toContain('extends: plumbline:recommended');
    expect(out).toContain(
      `See the ${intl.formatCount(size)} recommended rules`,
    );
  });

  it('lists the other sets, the add-ons and the three steps', () => {
    for (const id of ['advanced', 'experimental', 'all']) {
      expect(out).toContain(`href="/checks/sets/${id}"`);
    }
    for (const section of SECTIONS.filter((s) => !s.default_on)) {
      expect(out).toContain(`plumbline:${section.id}/recommended`);
    }
    expect(out).toContain('Pick a rule set');
    expect(out).toContain('Tune single rules');
  });

  it('links every area', () => {
    for (const section of SECTIONS) {
      expect(out).toContain(`href="/checks/areas/${section.id}"`);
    }
    expect(out).toContain(
      `>${CHECKS.filter((c) => c.section === 'seo').length}<`,
    );
  });

  it('puts the sidebar around the page, with the areas folded and no profile for a platform', () => {
    expect(out).toContain('Rules by area');
    expect(out).toContain('Add-ons and audiences');
    expect(out).toContain('aria-current="page"');
    const lower = out.toLowerCase();
    expect(lower).not.toContain('profile/vercel');
    expect(lower).not.toContain('profile/cloudflare');
  });
});
