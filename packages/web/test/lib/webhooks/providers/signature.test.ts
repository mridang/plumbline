import { describe, expect, it } from '@jest/globals';

import { isGenuine } from '@/lib/webhooks/providers/signature';
import { githubSignature } from '../../../helpers/github-signature';

const SECRET = 'whsec-test';
const BODY = '{"ref":"main"}';

describe('isGenuine', () => {
  it('accepts the signature of the body under the secret', async () => {
    const header = await githubSignature(SECRET, BODY);
    expect(await isGenuine(SECRET, BODY, header)).toBe(true);
  });

  it('refuses a missing header', async () => {
    expect(await isGenuine(SECRET, BODY, null)).toBe(false);
  });

  it('refuses a header without the sha256= prefix', async () => {
    const header = await githubSignature(SECRET, BODY);
    expect(await isGenuine(SECRET, BODY, header.slice('sha256='.length))).toBe(
      false,
    );
  });

  it('refuses a signature that is not 32 bytes of hex', async () => {
    expect(await isGenuine(SECRET, BODY, 'sha256=abcd')).toBe(false);
  });

  it('refuses the signature of a different body', async () => {
    const header = await githubSignature(SECRET, '{}');
    expect(await isGenuine(SECRET, BODY, header)).toBe(false);
  });

  it('refuses the signature under a different secret', async () => {
    const header = await githubSignature('other', BODY);
    expect(await isGenuine(SECRET, BODY, header)).toBe(false);
  });
});
