import { describe, expect, it } from '@jest/globals';

import {
  ClientAddress,
  UNKNOWN_ADDRESS,
} from '@/lib/cloudflare/edge/address/client';
import { vector } from '../../../../helpers/data.js';

const resolver = new ClientAddress();

describe('ClientAddress.subjectOf', () => {
  it('leaves an IPv4 address as it is', () => {
    expect(resolver.subjectOf('203.0.113.7')).toBe('203.0.113.7');
  });

  it('reduces an IPv6 address to its /64', () => {
    expect(resolver.subjectOf('2001:db8:1:2:3:4:5:6')).toBe(
      '2001:db8:1:2::/64',
    );
  });

  it('gives every address in one /64 the same subject', () => {
    expect(resolver.subjectOf('2001:db8:1:2::1')).toBe(
      resolver.subjectOf('2001:db8:1:2:ffff:ffff:ffff:ffff'),
    );
  });

  it('tells two /64s apart', () => {
    expect(resolver.subjectOf('2001:db8:1:2::1')).not.toBe(
      resolver.subjectOf('2001:db8:1:3::1'),
    );
  });

  it.each([
    [vector('ip__1'), vector('ip0_0_0_0___64')],
    [vector('ip2001_DB8__'), vector('ip2001_db8_0_0___64')],
    [vector('ipfe80__1%eth0'), vector('ipfe80_0_0_0___64')],
    [vector('ip__ffff_192_0_2_1'), vector('ip0_0_0_0___64')],
    ['2001:db8::1:2', '2001:db8:0:0::/64'],
  ])('reads %s', (address, subject) => {
    expect(resolver.subjectOf(address)).toBe(subject);
  });

  it.each([
    'not-an-address',
    'a:b:c',
    '1:2:3:4:5:6:7:8:9',
    '::g',
    '1::2::3',
    '',
  ])('leaves %p alone, since it is no IPv6 address', (value) => {
    expect(resolver.subjectOf(value)).toBe(value);
  });
});

describe('ClientAddress.callerSubject', () => {
  const from = (headers: Record<string, string>) => new Headers(headers);

  it("prefers Cloudflare's connecting address", () => {
    expect(
      resolver.callerSubject(
        from({
          'cf-connecting-ip': '203.0.113.7',
          'x-forwarded-for': vector('ip1_1_1_1'),
        }),
      ),
    ).toBe('203.0.113.7');
  });

  it('falls back to the first X-Forwarded-For hop', () => {
    expect(
      resolver.callerSubject(
        from({ 'x-forwarded-for': '198.51.100.9, 10.0.0.1' }),
      ),
    ).toBe('198.51.100.9');
  });

  it('aggregates an IPv6 caller to the /64', () => {
    expect(
      resolver.callerSubject(from({ 'cf-connecting-ip': '2001:db8:1:2::9' })),
    ).toBe('2001:db8:1:2::/64');
  });

  it('shares one subject when no header names a caller', () => {
    expect(resolver.callerSubject(from({}))).toBe(UNKNOWN_ADDRESS);
  });
});
