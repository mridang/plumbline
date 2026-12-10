import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from '@jest/globals';

import { packageDirectorySync } from 'package-directory';

const PACKAGE = packageDirectorySync({ cwd: import.meta.dirname })!;

const HEADERS = await readFile(
  path.join(PACKAGE, 'public', '_headers'),
  'utf8',
);

describe('public/_headers', () => {
  it('holds no rule for the files the Worker serves itself', () => {
    for (const route of ['/icons/*', '/screenshots/*', '/sw.js']) {
      expect(HEADERS).not.toContain(`\n${route}\n`);
    }
  });

  it('keeps caching the hashed build output for good and the svg files for a day', () => {
    expect(HEADERS.split('\n/_next/static/*\n', 2)[1] ?? '').toContain(
      'max-age=31536000, immutable',
    );
    expect(HEADERS.split('\n/*.svg\n', 2)[1] ?? '').toContain(
      'Cache-Control: public, max-age=86400',
    );
  });
});
