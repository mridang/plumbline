import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from '@jest/globals';

import { packageDirectorySync } from 'package-directory';
import { BRAND_NAME } from '@/domain/shell/brand';
import { pngIsOpaque, pngSize } from '../helpers/png';

/** Matches an svg element that declares a viewBox. */
const SVG_WITH_VIEWBOX_PATTERN = /^<svg [^>]*viewBox=/u;

const PACKAGE = packageDirectorySync({ cwd: import.meta.dirname })!;

const app = (name: string) => path.join(PACKAGE, 'src/app', name);

// The icon and social-image files under src/app are binaries, so one group
// checks them all.
describe('the icon and social images in src/app', () => {
  it('has a favicon.ico holding 16, 32 and 48 pixel images', async () => {
    const ico = await readFile(app('favicon.ico'));
    expect(ico.subarray(0, 6).toString('hex')).toBe('000001000300');
    const entries = [0, 1, 2].map((index) => {
      const at = 6 + index * 16;
      const offset = ico.readUInt32LE(at + 12);
      return {
        width: ico.readUInt8(at),
        height: ico.readUInt8(at + 1),
        length: ico.readUInt32LE(at + 8),
        isPng: ico.subarray(offset, offset + 8).toString('hex'),
        end: offset + ico.readUInt32LE(at + 8),
      };
    });
    expect(entries.map((entry) => [entry.width, entry.height])).toEqual([
      [16, 16],
      [32, 32],
      [48, 48],
    ]);
    expect(entries.map((entry) => entry.isPng)).toEqual(
      Array.from({ length: 3 }, () => '89504e470d0a1a0a'),
    );
    expect(entries.at(-1)?.end).toBe(ico.length);
  });

  it('has an apple-icon of 180 pixels with no transparent pixel', async () => {
    expect(await pngSize(app('apple-icon.png'))).toEqual({
      width: 180,
      height: 180,
    });
    expect(await pngIsOpaque(app('apple-icon.png'))).toBe(true);
  });

  it.each(['opengraph-image.png', 'twitter-image.png'])(
    'has a %s of 1200 by 630',
    async (name) => {
      expect(await pngSize(app(name))).toEqual({ width: 1200, height: 630 });
    },
  );

  it('describes the card in the alt text of both social images, which name the app', async () => {
    for (const name of ['opengraph-image.alt.txt', 'twitter-image.alt.txt']) {
      expect(await readFile(app(name), 'utf8')).toContain(BRAND_NAME);
    }
  });

  it('has the same alt text for both social images, as they are the same card', async () => {
    expect(await readFile(app('twitter-image.alt.txt'), 'utf8')).toBe(
      await readFile(app('opengraph-image.alt.txt'), 'utf8'),
    );
  });

  it('has a scalable icon', async () => {
    expect(await readFile(app('icon.svg'), 'utf8')).toMatch(
      SVG_WITH_VIEWBOX_PATTERN,
    );
  });
});
