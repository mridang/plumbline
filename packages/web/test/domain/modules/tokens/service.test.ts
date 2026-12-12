import { describe, expect, it } from '@jest/globals';
import { SCAN_LIFETIME_SECONDS } from '@/domain/modules/tokens/model';
import { TokensService } from '@/domain/modules/tokens/service';
import { FixedClock } from '@/utils/clock';
import { testServices } from '../../../helpers/graph';

/** Matches two url-safe segments joined by a dot. */
const SIGNED_TOKEN_PATTERN = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/u;

const SECRET = 'test-secret';
const NOW = new Date('2026-10-31T12:00:00Z');

/** The service, signing with `secret` at `at`. */
const serviceAt = (secret: string, at: Date) =>
  new TokensService(secret, new FixedClock(at.getTime()));

describe('issue', () => {
  it('ends the scan ten minutes from now', async () => {
    const { claim } = await serviceAt(SECRET, NOW).issue(
      'https://example.com/',
    );
    expect(SCAN_LIFETIME_SECONDS).toBe(600);
    expect(claim).toEqual({
      url: 'https://example.com/',
      expiresAt: new Date('2026-10-31T12:10:00Z'),
    });
  });

  it('makes an id that is safe in a URL path', async () => {
    const { id } = await serviceAt(SECRET, NOW).issue(
      'https://example.com/?a=b c',
    );
    expect(id).toMatch(SIGNED_TOKEN_PATTERN);
  });
});

describe('read', () => {
  it('reads back what the id was issued for', async () => {
    const { id, claim } = await serviceAt(SECRET, NOW).issue(
      'https://example.com/',
    );
    expect(await serviceAt(SECRET, NOW).read(id)).toEqual(claim);
  });

  it('refuses an id once the scan has ended', async () => {
    const { id } = await serviceAt(SECRET, NOW).issue('https://example.com/');
    const later = new Date(NOW.getTime() + SCAN_LIFETIME_SECONDS * 1000);
    expect(await serviceAt(SECRET, later).read(id)).toBeNull();
  });

  it('refuses an id signed with another secret', async () => {
    const { id } = await serviceAt('other', NOW).issue('https://example.com/');
    expect(await serviceAt(SECRET, NOW).read(id)).toBeNull();
  });

  it('refuses an id whose payload was changed', async () => {
    const { id } = await serviceAt(SECRET, NOW).issue('https://example.com/');
    const [, signature] = id.split('.');
    const forged = Buffer.from(
      JSON.stringify({ u: 'https://evil.example/', e: 9_999_999_999 }),
    ).toString('base64url');
    expect(
      await serviceAt(SECRET, NOW).read(`${forged}.${signature}`),
    ).toBeNull();
  });

  it.each([
    ['nothing', ''],
    ['no signature', 'abc'],
    ['too many parts', 'a.b.c'],
    ['not base64', '!!!.???'],
  ])('refuses %s', async (_label, id) => {
    expect(await serviceAt(SECRET, NOW).read(id)).toBeNull();
  });

  it('refuses a signed payload that is not a scan', async () => {
    const key = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(SECRET),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign'],
    );
    for (const payload of ['"text"', '{"u":1,"e":"x"}', 'not json']) {
      const bytes = new TextEncoder().encode(payload);
      const signature = new Uint8Array(
        await crypto.subtle.sign('HMAC', key, bytes),
      );
      const id = `${Buffer.from(bytes).toString('base64url')}.${Buffer.from(signature).toString('base64url')}`;
      expect(await serviceAt(SECRET, NOW).read(id)).toBeNull();
    }
  });
});

describe('resource', () => {
  it('shows a scan as the API does', async () => {
    const issued = await serviceAt(SECRET, NOW).issue('https://example.com/');
    expect(serviceAt(SECRET, NOW).resource(issued)).toEqual({
      id: issued.id,
      url: 'https://example.com/',
      expires_at: '2026-10-31T12:10:00.000Z',
    });
  });
});

describe('TokensService', () => {
  it('cannot sign a scan without the scan secret, and signs and reads one with it', async () => {
    expect(testServices().tokens.configured).toBe(false);
    const { tokens } = testServices({ SCAN_SECRET: 'secret' });
    expect(tokens.configured).toBe(true);
    const issued = await tokens.issue('https://example.com/');
    expect(tokens.resource(issued).url).toBe('https://example.com/');
    expect(await tokens.read(issued.id)).toMatchObject({
      url: 'https://example.com/',
    });
    expect(await tokens.read(`${issued.id}x`)).toBeNull();
  });
});
