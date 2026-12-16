import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from '@jest/globals';

/** The directory of `src/app`, which holds the font module. */
const APP_DIR = fileURLToPath(new URL('../../src/app/', import.meta.url));

/** The source of the font module, read as text because only Next can load it. */
const SOURCE = readFileSync(path.join(APP_DIR, '_fonts.ts'), 'utf8');

/** Every relative font file the module loads with `src`. */
const SOURCES = Array.from(
  SOURCE.matchAll(/src:\s*'([^']+)'/gu),
  (match) => match[1] ?? '',
);

describe('_fonts', () => {
  it('loads the typefaces from files, not from Google at build time', () => {
    expect(SOURCE).toContain("from 'next/font/local'");
    expect(SOURCE).not.toContain('next/font/google');
  });

  it('names a font file for each typeface that exists in the repository', () => {
    expect(SOURCES).toHaveLength(2);
    for (const source of SOURCES) {
      expect(existsSync(path.join(APP_DIR, source))).toBe(true);
    }
  });
});
