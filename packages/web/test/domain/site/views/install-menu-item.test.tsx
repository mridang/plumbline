import { describe, expect, it } from '@jest/globals';

import { InstallMenuEntry } from '@/domain/site/views/install-menu-item';
import { html } from '../../../helpers/render';

/** What a browser that offers to install hands over. */
const INSTALL = async () => undefined;

describe('InstallMenuEntry', () => {
  it('draws nothing until the browser offers to install', () => {
    expect(html(<InstallMenuEntry />)).toBe('');
  });

  it('then offers Add to home screen', () => {
    expect(html(<InstallMenuEntry install={INSTALL} />)).toContain(
      '>Add to home screen<',
    );
  });
});
