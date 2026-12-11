import { describe, expect, it } from '@jest/globals';

import { InstallControl } from '@/domain/views/site/install-button';
import { html } from '../../../helpers/render';

/** What a browser that offers to install hands over. */
const INSTALL = async () => undefined;

describe('InstallControl', () => {
  it('shows nothing to press until the browser offers to install', () => {
    expect(html(<InstallControl />)).not.toContain('<button');
  });

  it('says what it does: Add to desktop, and Add to home screen on a phone', () => {
    const out = html(<InstallControl install={INSTALL} />);
    expect(out).toContain('>Add to desktop<');
    expect(out).toContain('>Add to home screen<');
    expect(out).not.toContain('Install app');
  });

  it('is a quiet text button, not an outlined one', () => {
    const out = html(<InstallControl install={INSTALL} />);
    expect(out).toContain('text-muted');
    expect(out).not.toContain('border-field');
  });
});
