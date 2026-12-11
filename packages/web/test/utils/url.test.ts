import { describe, expect, it } from '@jest/globals';

import { isPublicWebUrl, parseUrl } from '@/utils/url';
import { FTP_SCHEME, HTTP_SCHEME } from '../helpers/data.js';

describe('parseUrl', () => {
  it('parses an absolute URL', () => {
    expect(parseUrl('https://example.com/a?b=1')?.pathname).toBe('/a');
  });

  it('resolves a relative URL against a base', () => {
    expect(parseUrl('/a', 'https://example.com')?.href).toBe(
      'https://example.com/a',
    );
  });

  it('is undefined for text that is not a URL', () => {
    expect(parseUrl('not a url')).toBeUndefined();
    expect(parseUrl('/relative', 'also not a url')).toBeUndefined();
  });
});

describe('isPublicWebUrl', () => {
  it.each([
    'https://thewoksoflife.com/wp-content/uploads/a.jpg',
    `${HTTP_SCHEME}www.site.co.uk/a.png`,
    'https://cdn.example-food.com:443/a.webp',
    'https://a.com:80/x',
    'https://a.com/x?y=1#z',
  ])('accepts %s', (url) => {
    expect(isPublicWebUrl(url)).toBe(true);
  });

  it.each([
    'file:///etc/passwd',
    `${FTP_SCHEME}a.com/x.jpg`,

    // eslint-disable-next-line no-script-url -- a script URL is the unsafe returnTo the route must refuse
    'javascript:alert(1)',
    'data:text/html,<p>x</p>',
    'https://localhost/x.jpg',
    'https://localhost./x.jpg',
    'http://127.0.0.1/x.jpg',
    `${HTTP_SCHEME}10.0.0.5/x.jpg`,
    `${HTTP_SCHEME}192.168.1.1/x.jpg`,
    `${HTTP_SCHEME}172.20.0.1/x.jpg`,
    'http://169.254.169.254/latest/meta-data',
    'http://[::1]/x.jpg',
    `${HTTP_SCHEME}[fe80::1]/x.jpg`,
    'http://2130706433/x.jpg',
    'http://0x7f.1/x.jpg',
    'http://017700000001/x.jpg',
    'https://intranet/x.jpg',
    'https://printer.local/x.jpg',
    'https://printer.local./x.jpg',
    'https://db.internal/x.jpg',
    'https://host.localdomain/x.jpg',
    'https://1.0.0.127.in-addr.arpa/x.jpg',
    'https://a.test/x',
    'https://a.com:8080/x.jpg',
    'https://a.com:22/x',
    'https://user:pw@a.com/x.jpg',
    'https://user@a.com/x.jpg',
    'not a url',
    '',
  ])('refuses %s', (url) => {
    expect(isPublicWebUrl(url)).toBe(false);
  });

  it('refuses an address longer than 2,048 characters', () => {
    expect(isPublicWebUrl(`https://a.com/${'x'.repeat(2040)}`)).toBe(false);
    expect(isPublicWebUrl(`https://a.com/${'x'.repeat(2000)}`)).toBe(true);
  });
});
