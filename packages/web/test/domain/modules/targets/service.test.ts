import { describe, expect, it } from '@jest/globals';
import { TargetsService } from '@/domain/modules/targets/service';
import { HTTP_SCHEME, vector } from '../../../helpers/data.js';
import { testServices } from '../../../helpers/graph';

const targets = new TargetsService();

/** The URL a valid input becomes. */
const urlOf = (input: string): string | undefined => {
  const target = targets.read(input);
  return target.ok ? target.url.href : undefined;
};

/** Why an input is refused. */
const reasonOf = (input: string): string | undefined => {
  const target = targets.read(input);
  return target.ok ? undefined : target.reason;
};

describe('canonicalUrl', () => {
  it('gives the same address for the same page written two ways', () => {
    expect(
      targets.canonicalUrl(
        new URL('https://EXAMPLE.com.:443//a?z=1&utm_x=2&a=3#f'),
      ).href,
    ).toBe(targets.canonicalUrl(new URL('https://example.com/a?a=3&z=1')).href);
  });

  it('keeps a value it cannot decode as it was written', () => {
    expect(
      targets.canonicalUrl(new URL('https://example.com/?%E0=1')).href,
    ).toBe('https://example.com/?%E0=1');
  });
});

describe('read', () => {
  it.each([
    ['example.com', 'https://example.com/'],
    ['  Example.COM  ', 'https://example.com/'],
    ['example.com/blog', 'https://example.com/blog'],
    ['https://example.com/a?b=1', 'https://example.com/a?b=1'],
    [`${HTTP_SCHEME}example.com`, `${HTTP_SCHEME}example.com/`],
    ['https://example.com/#top', 'https://example.com/'],
    ['example.com.', 'https://example.com/'],
    ['https://example.com:443/', 'https://example.com/'],
    ['example.com//a///b', 'https://example.com/a/b'],
    ['example.com/a/../b', 'https://example.com/b'],
    [
      'example.com/?utm_source=x&b=2&gclid=y&a=1',
      'https://example.com/?a=1&b=2',
    ],
    ['example.com/?UTM_Medium=x&fbclid=1', 'https://example.com/'],
    ['example.com/?q=a+b&p=%20', 'https://example.com/?p=%20&q=a+b'],
    ['example.com/?b=2&b=1', 'https://example.com/?b=2&b=1'],
    ['example.com/?', 'https://example.com/'],
  ])('reads %s as %s', (input, expected) => {
    expect(urlOf(input)).toBe(expected);
  });

  it.each([
    ['', 'Enter a domain or a URL to scan.'],
    [' '.repeat(3), 'Enter a domain or a URL to scan.'],
    [`${'a'.repeat(2050)}.com`, 'That address is too long.'],
    ['https://exa mple.com', 'That is not a domain or a URL.'],
    ['ftp://example.com', 'Only http and https addresses can be scanned.'],
    ['https://user:pw@example.com', 'Leave the user name and password out.'],
    [vector('ip10_0_0_1'), 'Enter a domain name, not an IP address.'],
    ['http://[::1]/', 'Enter a domain name, not an IP address.'],
    ['localhost', 'Only public domains can be scanned.'],
    ['localhost.', 'Only public domains can be scanned.'],
    ['intranet', 'Only public domains can be scanned.'],
    ['printer.local', 'Only public domains can be scanned.'],
    ['app.localhost', 'Only public domains can be scanned.'],
    ['db.internal', 'Only public domains can be scanned.'],
    ['nas.home.arpa', 'Only public domains can be scanned.'],
  ])('refuses %j', (input, reason) => {
    expect(reasonOf(input)).toBe(reason);
  });
});

describe('parseRequest', () => {
  it('reads the address of a body, in its canonical form', () => {
    const parsed = targets.parseRequest({ url: 'Example.com/a#top' });
    expect(parsed.ok && parsed.value.href).toBe('https://example.com/a');
  });

  it('says which field is missing', () => {
    expect(targets.parseRequest({})).toEqual({
      ok: false,
      message: 'Say which site to scan.',
      errors: ['url: must be a string'],
    });
  });

  it('gives the reason an address is refused', () => {
    expect(targets.parseRequest({ url: 'localhost' })).toEqual({
      ok: false,
      message: 'Only public domains can be scanned.',
      errors: ['url: Only public domains can be scanned.'],
    });
  });
});

describe('TargetsService', () => {
  it('reads an address typed into the box and puts it in its canonical form', () => {
    const { targets: service } = testServices();
    const target = service.read('Example.com/a//b?utm=1&fbclid=x');
    expect(target.ok).toBe(true);
    if (target.ok) {
      expect(service.canonicalUrl(target.url).href).toBe(
        'https://example.com/a/b?utm=1',
      );
    }
    expect(service.read('localhost').ok).toBe(false);
  });
});
