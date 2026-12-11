import { describe, expect, it } from '@jest/globals';

const {
  default: extraHandlers,
  WorkerExtras,
  ProbeScanner,
  UserHub,
} = await import('@/domain/worker-extras');

describe('extraHandlers', () => {
  it('adds the cron handler and the scan queue consumer to the Worker, and nothing else', () => {
    expect(Object.keys(extraHandlers)).toEqual(['scheduled', 'queue']);
    expect(typeof extraHandlers.scheduled).toBe('function');
    expect(typeof extraHandlers.queue).toBe('function');
    expect(typeof WorkerExtras).toBe('function');
  });

  it('exports the Durable Object classes the Worker must name', () => {
    expect(typeof ProbeScanner).toBe('function');
    expect(typeof UserHub).toBe('function');
  });
});
