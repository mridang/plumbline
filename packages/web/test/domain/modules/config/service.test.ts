import { describe, expect, it } from '@jest/globals';

import { ConfigService } from '@/domain/modules/config';

import { configCatalogue } from '../../../helpers/config';

const HTTPS_PREFIX = /^https:\/\//u;

/** A config service over a catalogue of the app and two small real ports. */
const config = new ConfigService({
  hosts: {
    parseHost: (raw) =>
      typeof raw === 'string' && raw.includes('.')
        ? { ok: true, value: raw.replace(HTTPS_PREFIX, '') }
        : { ok: false },
  },
  registries: { isRegistryHost: (host) => host === 'npmjs.com' },
  catalogue: configCatalogue,
});

describe('ConfigService', () => {
  it('reads a site through the host and registry ports it was given', () => {
    expect(config.addresses.parse('https://a.test')).toEqual({
      ok: true,
      host: 'a.test',
    });
    expect(config.addresses.parse('npmjs.com')).toMatchObject({ ok: false });
  });

  it('resolves the rules of a file against the catalogue it was given', () => {
    const loaded = config.parser.parseConfig(
      'extends: plumbline:recommended\n',
      'plumbline.yaml',
    );
    expect(config.parser.resolveRules(loaded, 'production').levels.size).toBe(
      configCatalogue.ruleSets.find((set) => set.id === 'plumbline:recommended')
        ?.members.length,
    );
  });

  it('keeps an experimental check from failing a build under the level on', () => {
    const id = configCatalogue.checks.find(
      (check) => check.tier === 'experimental',
    )!.id;
    const [result] = config.rules.applyLevels(
      [{ id, findings: [{ severity: 'error', message: 'x' }] }],
      new Map([[id, 'on']]),
    );
    expect(result?.findings[0]?.severity).toBe('warning');
  });
});
