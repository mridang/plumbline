import { describe, expect, it } from '@jest/globals';

import { HowItWorks, STEPS } from '@/domain/views/site/landing/how-it-works';
import { html } from '../../../../helpers/render';

describe('HowItWorks', () => {
  const out = html(<HowItWorks />);

  it('tells the three steps in order, numbered', () => {
    expect(STEPS).toHaveLength(3);
    for (const [index, step] of STEPS.entries()) {
      expect(out).toContain(`>${step.title}</h3>`);
      expect(out).toContain(`0${index + 1}`);
    }
  });

  it('lists the steps as an ordered list', () => {
    expect(out).toContain('<ol');
  });
});
