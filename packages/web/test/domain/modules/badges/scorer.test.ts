import { describe, expect, it } from '@jest/globals';

import {
  BadgeScorer,
  ERROR_COST,
  WARNING_COST,
} from '@/domain/modules/badges/scorer';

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
