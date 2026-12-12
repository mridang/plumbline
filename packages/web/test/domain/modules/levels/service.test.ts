import { describe, expect, it } from '@jest/globals';

import { RuleEngine } from '@/domain/modules/levels/service';
import { RULE_SETS, configCatalogue } from '../../../helpers/config';
import type { CheckResult, Level } from '@/domain/modules/levels/model';

const engine = new RuleEngine(configCatalogue);
const applyLevels = engine.applyLevels.bind(engine);
const fingerprintOf = engine.fingerprintOf.bind(engine);

/** Matches a lowercase hexadecimal string of 16 characters. */
const HEX_16_PATTERN = /^[0-9a-f]{16}$/u;

describe('applyLevels on an experimental check', () => {
  const id = Object.keys(RULE_SETS['plumbline:experimental']!)[0]!;
  const checks: CheckResult[] = [
    {
      id,
      findings: [
        { severity: 'error', message: 'e' },
        { severity: 'hint', message: 'h' },
      ],
    },
  ];
  const severities = (level: Level) =>
    applyLevels(checks, new Map([[id, level]]))[0]?.findings.map(
      (f) => f.severity,
    );

  it('never reports more than a warning at the level on', () => {
    expect(severities('on')).toEqual(['warning', 'hint']);
  });

  it('reports an error when the level asks for one by name', () => {
    expect(severities('error')).toEqual(['error', 'error']);
  });
});

describe('applyLevels', () => {
  const checks: CheckResult[] = [
    {
      id: 'a',
      findings: [
        { severity: 'error', message: 'e' },
        { severity: 'hint', message: 'h' },
      ],
    },
    { id: 'b', findings: [{ severity: 'warning', message: 'w' }] },
    { id: 'c', findings: [{ severity: 'warning', message: 'x' }] },
  ];
  const apply = (...levels: [string, Level][]) =>
    applyLevels(checks, new Map(levels));

  it('keeps each finding as it is at the level on', () => {
    expect(apply(['a', 'on'])[0]?.findings.map((f) => f.severity)).toEqual([
      'error',
      'hint',
    ]);
  });

  it('makes everything an error at the level error', () => {
    expect(apply(['a', 'error'])[0]?.findings.map((f) => f.severity)).toEqual([
      'error',
      'error',
    ]);
  });

  it('makes everything a warning at the level warn', () => {
    expect(apply(['a', 'warn'])[0]?.findings.map((f) => f.severity)).toEqual([
      'warning',
      'warning',
    ]);
  });

  it('drops the findings of a rule that is off', () => {
    expect(apply(['a', 'off'])[0]?.findings).toEqual([]);
  });

  it('drops the findings of a rule that is not in the levels at all', () => {
    expect(apply(['a', 'on'])[1]?.findings).toEqual([]);
  });

  it('keeps every check in the result, found or not', () => {
    expect(apply().map((check) => check.id)).toEqual(['a', 'b', 'c']);
  });

  it('does not change what it was given', () => {
    apply(['a', 'error']);
    expect(checks[0]?.findings[1]?.severity).toBe('hint');
  });
});

describe('fingerprintOf', () => {
  it('is the same for the same levels in any order', async () => {
    const one = await fingerprintOf(
      new Map<string, Level>([
        ['a', 'on'],
        ['b', 'warn'],
      ]),
    );
    const other = await fingerprintOf(
      new Map<string, Level>([
        ['b', 'warn'],
        ['a', 'on'],
      ]),
    );
    expect(one).toBe(other);
    expect(one).toMatch(HEX_16_PATTERN);
  });

  it('differs when a level differs or a rule is added', async () => {
    const base = await fingerprintOf(new Map<string, Level>([['a', 'on']]));
    expect(
      await fingerprintOf(new Map<string, Level>([['a', 'warn']])),
    ).not.toBe(base);
    expect(
      await fingerprintOf(
        new Map<string, Level>([
          ['a', 'on'],
          ['b', 'on'],
        ]),
      ),
    ).not.toBe(base);
  });
});

describe('RuleEngine over the catalogue of the app', () => {
  it('keeps an experimental check from failing a build under the level on', () => {
    const id = configCatalogue.checks.find(
      (check) => check.tier === 'experimental',
    )!.id;
    const [result] = applyLevels(
      [{ id, findings: [{ severity: 'error', message: 'x' }] }],
      new Map([[id, 'on']]),
    );
    expect(result?.findings[0]?.severity).toBe('warning');
  });
});
