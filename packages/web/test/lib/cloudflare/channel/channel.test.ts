import { describe, expect, it } from '@jest/globals';

import { DurableObjectChannel } from '@/lib/cloudflare/channel';
import { recorder } from '../../../helpers/recorder';

/** A namespace of named objects, each one a stub that records what it was told. */
function namespaceOf() {
  const told: string[] = [];
  const stub = {
    notify: (who: string) => {
      told.push(who);
    },
  };
  const namespace = {
    idFromName: (name: string) => name,
    get: (_id: unknown) => stub,
  };
  return { namespace, told };
}

describe('DurableObjectChannel.publish', () => {
  it('tells the object the message names what it was sent to', async () => {
    const { namespace, told } = namespaceOf();
    const channel = new DurableObjectChannel(
      namespace,
      (userId: string) => userId,
      async (object, userId) => object.notify(userId),
    );
    await channel.publish('user-7');
    expect(told).toEqual(['user-7']);
  });

  it('routes each message by its name', async () => {
    const names = recorder((name: string) => name);
    const channel = new DurableObjectChannel(
      { idFromName: names, get: () => ({}) },
      (userId: string) => userId,
      async () => undefined,
    );
    await channel.publish('user-7');
    expect(names.calls).toEqual([['user-7']]);
  });

  it('throws to the caller when the object cannot be told', async () => {
    const channel = new DurableObjectChannel(
      { idFromName: (name: string) => name, get: () => ({}) },
      (userId: string) => userId,
      async () => {
        throw new Error('hub is down');
      },
    );
    await expect(channel.publish('user-7')).rejects.toThrow('hub is down');
  });
});
