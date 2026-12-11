import { describe, expect, it } from '@jest/globals';

import { Skeleton, SkeletonFrame } from '@/lib/ui/base/skeleton';
import { cssClassesOf, html } from '../../../helpers/render';

describe('Skeleton', () => {
  it('is a bar-toned rounded shape by default, hidden from assistive technology', () => {
    const out = html(<Skeleton />);
    const classes = cssClassesOf(out, 'span');
    expect(classes).toContain('bg-ink/10');
    expect(classes).toContain('rounded-control');
    expect(out).toContain('aria-hidden="true"');
  });

  it('is a lighter block with card corners for a photo or card', () => {
    const out = html(<Skeleton tone="block" />);
    const classes = cssClassesOf(out, 'span');
    expect(classes).toContain('bg-ink/5');
    expect(classes).toContain('rounded-card');
  });

  it('is round for an avatar', () => {
    expect(cssClassesOf(html(<Skeleton corners="circle" />), 'span')).toContain(
      'rounded-full',
    );
  });

  it('has no corners when asked for square', () => {
    const classes = cssClassesOf(html(<Skeleton corners="square" />), 'span');
    expect(classes).not.toContain('rounded-control');
    expect(classes).not.toContain('rounded-full');
  });
});

describe('SkeletonFrame', () => {
  it('announces the loading as busy, with a label for screen readers', () => {
    const out = html(
      <SkeletonFrame label="Loading your recipes">
        <Skeleton />
      </SkeletonFrame>,
    );
    expect(out).toContain('aria-busy="true"');
    expect(out).toContain('Loading your recipes');
  });

  it('defaults the label to Loading', () => {
    expect(html(<SkeletonFrame>x</SkeletonFrame>)).toContain('Loading');
  });

  it('pulses, and stops pulsing for people who ask for less motion', () => {
    const classes = cssClassesOf(
      html(<SkeletonFrame>x</SkeletonFrame>),
      'output',
    );
    expect(classes).toContain('animate-pulse');
    expect(classes).toContain('motion-reduce:animate-none');
  });
});
