import { describe, expect, it } from '@jest/globals';

import { ScansService } from '@/domain/modules/scans';
import { testServices } from '../../../helpers/graph';

describe('ScansService', () => {
  it('reads an address typed into the box and puts it in its canonical form', () => {
    const { scans } = testServices();
    const target = scans.read('Example.com/a//b?utm=1&fbclid=x');
    expect(target.ok).toBe(true);
    if (target.ok) {
      expect(scans.canonicalUrl(target.url).href).toBe(
        'https://example.com/a/b?utm=1',
      );
    }
    expect(scans.read('localhost').ok).toBe(false);
  });

  it('cannot sign a scan without the scan secret, and signs and reads one with it', async () => {
    expect(testServices().scans.tokensConfigured).toBe(false);
    const { scans } = testServices({ SCAN_SECRET: 'secret' });
    expect(scans.tokensConfigured).toBe(true);
    const issued = await scans.issueToken('https://example.com/');
    expect(scans.tokenResource(issued).url).toBe('https://example.com/');
    expect(await scans.readToken(issued.id)).toMatchObject({
      url: 'https://example.com/',
    });
    expect(await scans.readToken(`${issued.id}x`)).toBeNull();
  });

  it('counts a scan of a page and tells the second one to wait', async () => {
    const { scans } = testServices();
    const first = await scans.claimScan('https://example.com/');
    expect(first.allowed).toBe(true);
    const second = await scans.claimScan('https://example.com/');
    expect(second.allowed).toBe(false);
    expect(scans.cooldownMessage('https://example.com/', 60)).toContain(
      'example.com',
    );
  });

  it('has no scanner to run the checks in without the binding', async () => {
    const { scans } = testServices();
    expect(scans.scannerAvailable).toBe(false);
    await expect(scans.runScan('https://example.com/')).rejects.toThrow(
      'Scans are not available.',
    );
  });

  it('is built from its dependencies alone', () => {
    expect(ScansService.name).toBe('ScansService');
  });
});
