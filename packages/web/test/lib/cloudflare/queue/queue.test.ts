import { describe, expect, it } from '@jest/globals';

import { CloudflareQueue } from '@/lib/cloudflare/queue';
import { recorder } from '../../../helpers/recorder';

describe('CloudflareQueue.send', () => {
  it('hands the message to the binding', async () => {
    const binding = recorder(async (_message: string) => undefined);
    await new CloudflareQueue<string>({ send: binding }).send('job-1');
    expect(binding.calls).toEqual([['job-1']]);
  });

  it('resolves without the platform answer', async () => {
    const queue = new CloudflareQueue<string, { id: string }>({
      send: async () => ({ id: 'a1' }),
    });
    await expect(queue.send('job-1')).resolves.toBeUndefined();
  });

  it('rejects when the platform refuses the message', async () => {
    const queue = new CloudflareQueue<string>({
      send: async () => {
        throw new Error('queue is full');
      },
    });
    await expect(queue.send('job-1')).rejects.toThrow('queue is full');
  });
});
