import { describe, expect, it } from '@jest/globals';

import { Toggle } from '@/lib/ui/base/toggle';
import { html } from '../../../helpers/render';

describe('Toggle', () => {
  it('is a checkbox that a screen reader announces as a switch', () => {
    const out = html(<Toggle label="Notify me" />);
    expect(out).toContain('type="checkbox"');
    expect(out).toContain('role="switch"');
  });

  it('names the switch with its label, and adds the description beneath', () => {
    const out = html(<Toggle label="Notify me" description="By push" />);
    expect(out).toContain('Notify me');
    expect(out).toContain('By push');
  });

  it('passes its state through, so a checked switch is marked checked', () => {
    expect(html(<Toggle label="On" defaultChecked />)).toContain('checked');
  });

  it('is marked disabled when asked, and looks dimmed', () => {
    const out = html(<Toggle label="Locked" disabled />);
    expect(out).toContain('disabled');
    expect(out).toContain('disabled:opacity-50');
  });
});
