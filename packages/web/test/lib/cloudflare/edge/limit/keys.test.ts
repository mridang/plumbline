import { describe, expect, it } from '@jest/globals';

import { CounterKeys } from '@/lib/cloudflare/edge/limit/keys';
import { vector } from '../../../../helpers/data.js';

/** Matches a person key with a 32 character hash. */
const PERSON_KEY = /^p:[0-9a-f]{32}$/u;

/** Matches a token key with a 32 character hash. */
const TOKEN_KEY = /^t:[0-9a-f]{32}$/u;

const keys = new CounterKeys();

describe('CounterKeys.keyFor', () => {
  it('counts a signed-in person by a hash of their session cookie, never the cookie itself', async () => {
    const key = await keys.keyFor(
      'person',
      new Headers({ cookie: 'a=1; app_session=SECRET.value; b=2' }),
      'app_session',
    );
    expect(key).toMatch(PERSON_KEY);
    expect(key).not.toContain('SECRET');
  });

  it('gives different cookies different keys and the same cookie the same key', async () => {
    const of = async (value: string) =>
      keys.keyFor(
        'person',
        new Headers({ cookie: `app_session=${value}` }),
        'app_session',
      );
    const one = await of('one');
    expect(one).toBe(await of('one'));
    expect(one).not.toBe(await of('two'));
  });

  it('falls back to the address for a caller with no cookie', async () => {
    expect(
      await keys.keyFor(
        'person',
        new Headers({ 'cf-connecting-ip': '203.0.113.7' }),
        'app_session',
      ),
    ).toBe('a:203.0.113.7');
  });

  it('falls back to the address when the app has no session cookie at all', async () => {
    expect(
      await keys.keyFor(
        'person',
        new Headers({ 'cf-connecting-ip': '203.0.113.7', cookie: 'x=1' }),
      ),
    ).toBe('a:203.0.113.7');
  });

  it('counts a bearer token by hash, and an anonymous caller by address', async () => {
    expect(
      await keys.keyFor(
        'token',
        new Headers({ authorization: 'Bearer abc123' }),
      ),
    ).toMatch(TOKEN_KEY);
    expect(
      await keys.keyFor(
        'token',
        new Headers({ 'cf-connecting-ip': '2001:db8:1:2::9' }),
      ),
    ).toBe(vector('ipa_2001_db8_1_2___64'));
  });

  it('counts an address caller by its network', async () => {
    expect(
      await keys.keyFor(
        'address',
        new Headers({ 'cf-connecting-ip': '203.0.113.7' }),
      ),
    ).toBe('a:203.0.113.7');
  });
});
