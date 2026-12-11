import { describe, expect, it } from '@jest/globals';

import { base64 } from '@/utils/base64';
import { buffers } from '@/utils/buffers';

describe('base64', () => {
  it('encodes and decodes every byte value', () => {
    const bytes = Uint8Array.from({ length: 256 }, (_, index) => index);
    expect(base64.decode(base64.encode(bytes))).toEqual(bytes);
  });

  it('matches the standard encoding', () => {
    expect(base64.encode(new TextEncoder().encode('hello'))).toBe('aGVsbG8=');
  });

  it('refuses text that is not base64', () => {
    expect(() => base64.decode('not base64!')).toThrow();
  });
});

describe('base64 URL-safe', () => {
  it('uses - and _ and leaves off the padding', () => {
    const bytes = Uint8Array.from([0xfb, 0xff, 0xfe, 0x01]);
    expect(base64.encode(bytes)).toBe('+//+AQ==');
    expect(base64.encodeUrl(bytes)).toBe('-__-AQ');
  });

  it('round-trips at every padding length', () => {
    for (const length of [0, 1, 2, 3, 4, 5]) {
      const bytes = Uint8Array.from({ length }, (_, index) => 250 - index);
      expect(base64.decodeUrl(base64.encodeUrl(bytes))).toEqual(bytes);
    }
  });

  it('refuses text that is not base64', () => {
    expect(() => base64.decodeUrl('a')).toThrow();
  });
});

describe('bufferSource', () => {
  it('copies the bytes into a fresh array', () => {
    const bytes = Uint8Array.from([1, 2, 3]);
    const copy = buffers.source(bytes);
    expect(copy).not.toBe(bytes);
    expect(copy).toEqual(bytes);
  });
});
