import { describe, expect, it } from '@jest/globals';

import { TextLink } from '@/lib/ui/base/text-link';
import { cssClassesOf, html } from '../../../helpers/render';

describe('TextLink', () => {
  it('is an underlined accent link inside running text by default', () => {
    const out = html(<TextLink href="/terms">terms</TextLink>);
    const classes = cssClassesOf(out, 'a');
    expect(classes).toContain('text-accent');
    expect(classes).toContain('underline');
    expect(out).toContain('href="/terms"');
  });

  it('is bolder when it stands alone', () => {
    expect(
      cssClassesOf(
        html(
          <TextLink href="/x" variant="strong">
            watch
          </TextLink>,
        ),
        'a',
      ),
    ).toContain('font-semibold');
  });

  it('opens an external address in a new tab without a window reference', () => {
    const out = html(
      <TextLink href="https://example.com" external>
        site
      </TextLink>,
    );
    expect(out).toContain('target="_blank"');
    expect(out).toContain('rel="noopener noreferrer"');
  });

  it('keeps an internal address in the same tab', () => {
    expect(html(<TextLink href="/x">x</TextLink>)).not.toContain('target=');
  });
});
