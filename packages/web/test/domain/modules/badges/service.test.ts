import { describe, expect, it } from '@jest/globals';
import {
  BadgeRenderer,
  BadgeScorer,
  BadgeSigner,
} from '@/domain/modules/badges/service';
import { ERROR_COST, WARNING_COST } from '@/domain/modules/badges/model';
import { testServices } from '../../../helpers/graph';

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

const scorer = new BadgeScorer();

const site = (
  state: Parameters<BadgeScorer['siteScore']>[0]['state'],
  errors = 0,
  warnings = 0,
) => ({
  state,
  errors,
  warnings,
});

describe('siteScore', () => {
  it('starts at 100 and loses points for errors and warnings', () => {
    expect(scorer.siteScore(site('ok'))).toBe(100);
    expect(scorer.siteScore(site('failing', 2, 3))).toBe(
      100 - 2 * ERROR_COST - 3 * WARNING_COST,
    );
  });

  it('never goes below 0', () => {
    expect(scorer.siteScore(site('failing', 50))).toBe(0);
  });

  it('is 0 for a site that did not answer and none for one never checked', () => {
    expect(scorer.siteScore(site('unreachable'))).toBe(0);
    expect(scorer.siteScore(site('unchecked'))).toBeNull();
  });
});

describe('repoScore', () => {
  it('averages the sites that have been checked', () => {
    expect(
      scorer.repoScore([site('ok'), site('failing', 2), site('unchecked')]),
    ).toBe(Math.round((100 + 70) / 2));
  });

  it('is none when no site has been checked', () => {
    expect(scorer.repoScore([])).toBeNull();
    expect(scorer.repoScore([site('unchecked')])).toBeNull();
  });
});

describe('colourOf', () => {
  it('is green from 90, yellow from 70, red below, and grey for none', () => {
    expect(scorer.colourOf(100)).toBe('#2da44e');
    expect(scorer.colourOf(90)).toBe('#2da44e');
    expect(scorer.colourOf(89)).toBe('#dbab09');
    expect(scorer.colourOf(70)).toBe('#dbab09');
    expect(scorer.colourOf(69)).toBe('#cf222e');
    expect(scorer.colourOf(null)).toBe('#9f9f9f');
  });
});

/** Matches a lowercase hexadecimal string of 20 characters. */
const HEX_20_PATTERN = /^[0-9a-f]{20}$/u;

describe('sign and verify', () => {
  it('gives the same signature for the same repository whatever the case', async () => {
    expect(await new BadgeSigner('s').sign('Acme/Site')).toBe(
      await new BadgeSigner('s').sign('acme/site'),
    );
  });

  it('gives each repository and each secret its own signature', async () => {
    const one = await new BadgeSigner('s').sign('acme/site');
    expect(await new BadgeSigner('s').sign('acme/other')).not.toBe(one);
    expect(await new BadgeSigner('t').sign('acme/site')).not.toBe(one);
    expect(one).toMatch(HEX_20_PATTERN);
  });

  it('accepts its own signature and nothing else', async () => {
    const signature = await new BadgeSigner('s').sign('acme/site');
    expect(await new BadgeSigner('s').verify('acme/site', signature)).toBe(
      true,
    );
    expect(
      await new BadgeSigner('s').verify('acme/site', signature.slice(1)),
    ).toBe(false);
    expect(await new BadgeSigner('s').verify('acme/site', '0'.repeat(20))).toBe(
      false,
    );
    expect(await new BadgeSigner('s').verify('acme/other', signature)).toBe(
      false,
    );
  });
});

describe('path', () => {
  it('names the repository and ends in the signature and .svg', async () => {
    expect(await new BadgeSigner('s').path('acme/site')).toBe(
      `/badge/acme/site/${await new BadgeSigner('s').sign('acme/site')}.svg`,
    );
  });
});

describe('BadgeService', () => {
  const { badges } = testServices({ SESSION_SECRET: 'secret' });

  it('signs the path of a badge and verifies only its own signature', async () => {
    const signature = await badges.sign('acme/site');
    expect(await badges.path('acme/site')).toContain(signature);
    expect(await badges.verify('acme/site', signature)).toBe(true);
    expect(await badges.verify('acme/other', signature)).toBe(false);
  });

  it('draws a badge that says a repository has not been checked when it has no sites', () => {
    expect(badges.image([])).toContain('not checked');
  });
});
