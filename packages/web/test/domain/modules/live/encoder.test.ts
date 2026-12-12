import { describe, expect, test } from '@jest/globals';
import { SSE_HEADERS, SseEncoder } from '@/domain/modules/live/encoder';

const sse = new SseEncoder();

describe('SseEncoder', () => {
  test('encodes a frame with id, event and single-line data', () => {
    expect(sse.frame({ id: 7, event: 'fact', data: { a: 'x\ny' } })).toBe(
      'id: 7\nevent: fact\ndata: {"a":"x\\ny"}\n\n',
    );
  });

  test('omits the parts a frame does not have', () => {
    expect(sse.frame({ event: 'reset' })).toBe('event: reset\n\n');
  });

  test('encodes a heartbeat as a comment', () => {
    expect(sse.heartbeat()).toBe(': heartbeat\n\n');
  });

  test('declares the event stream headers', () => {
    expect(SSE_HEADERS['Content-Type']).toBe('text/event-stream');
    expect(SSE_HEADERS['Cache-Control']).toBe('no-cache');
  });
});
