import { describe, expect, it } from '@jest/globals';

import { DeploymentDetector } from '@/domain/modules/detector';
import { SiteAddressParser } from '@/domain/modules/addresses/service';
import { HTTP_SCHEME } from '../../../helpers/data.js';
import { testServices } from '../../../helpers/graph';

const DOMAIN_RESOURCES = testServices().domains;

const parser = new SiteAddressParser(
  DOMAIN_RESOURCES,
  new DeploymentDetector(DOMAIN_RESOURCES),
);
const siteAddress = parser.parse.bind(parser);

describe('siteAddress', () => {
  it('takes the host of an https address, and of a bare host name', () => {
    expect(siteAddress('https://Marshall.Apps.Mrida.ng/path?x=1')).toEqual({
      ok: true,
      host: 'marshall.apps.mrida.ng',
    });
    expect(siteAddress('mrida.ng')).toEqual({ ok: true, host: 'mrida.ng' });
  });

  it('refuses an address that is not https', () => {
    expect(siteAddress(`${HTTP_SCHEME}site.example.com`)).toEqual({
      ok: false,
      reason: 'is not an https address',
    });
    expect(siteAddress('ftp://site.example.com')).toMatchObject({ ok: false });
  });

  it('refuses a GitHub address: an Actions job page is not the site that was deployed', () => {
    expect(
      siteAddress('https://github.com/mridang/plumbline/actions/runs/1/job/2'),
    ).toEqual({ ok: false, reason: 'is not a site (GitHub or a registry)' });
    expect(siteAddress('https://mridang.github.io/x')).toMatchObject({
      ok: false,
    });
  });

  it('refuses a package registry or app store', () => {
    expect(siteAddress('https://www.npmjs.com/package/x')).toMatchObject({
      ok: false,
    });
  });

  it('refuses what is not a public domain name', () => {
    expect(siteAddress('https://localhost/')).toMatchObject({ ok: false });
    expect(siteAddress('https://10.0.0.1/')).toMatchObject({ ok: false });
    expect(siteAddress('https://user:pass@site.example.com/')).toMatchObject({
      ok: false,
    });
  });

  it('refuses a value that is not an address at all', () => {
    expect(siteAddress('')).toMatchObject({ ok: false });
    expect(siteAddress(' '.repeat(3))).toMatchObject({ ok: false });
    expect(siteAddress(42)).toMatchObject({ ok: false });
    expect(siteAddress()).toMatchObject({ ok: false });
  });
});

const HTTPS_PREFIX = /^https:\/\//u;

describe('SiteAddressParser over small ports', () => {
  it('reads a site through the host and registry ports it was given', () => {
    const reader = new SiteAddressParser(
      {
        parseHost: (raw) =>
          typeof raw === 'string' && raw.includes('.')
            ? { ok: true, value: raw.replace(HTTPS_PREFIX, '') }
            : { ok: false },
      },
      { isRegistryHost: (host) => host === 'npmjs.com' },
    );
    expect(reader.parse('https://a.test')).toEqual({
      ok: true,
      host: 'a.test',
    });
    expect(reader.parse('npmjs.com')).toMatchObject({ ok: false });
  });
});
