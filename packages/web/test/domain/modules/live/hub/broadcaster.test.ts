import { describe, expect, test } from '@jest/globals';
import { Broadcaster } from '@/domain/modules/live/hub/broadcaster';
import { DurableObjectChannel } from '@/lib/cloudflare';
import { double } from '../../../../helpers/double';
import type { HubNamespace } from '@/domain/modules/live/hub/broadcaster';

/** A broadcaster whose channel reaches the hubs of the namespace. */
function broadcasterOf(hubs: HubNamespace): Broadcaster {
  return new Broadcaster(
    new DurableObjectChannel(
      hubs,
      (userId: string) => userId,
      async (hub, userId) => {
        await hub.notify(userId);
      },
    ),
  );
}

describe('Broadcaster', () => {
  test('wakes the hub named after the repository', async () => {
    const woken: string[] = [];
    const names: string[] = [];
    const hubs = double<HubNamespace>({
      idFromName: (name: string) => {
        names.push(name);
        return name;
      },
      get: () => ({
        notify: async (id: string) => {
          woken.push(id);
        },
        fetch: async () => new Response(),
      }),
    });
    await broadcasterOf(hubs).notify('7');
    expect(names).toEqual(['7']);
    expect(woken).toEqual(['7']);
  });

  test.each([
    [
      'cannot be found',
      {
        idFromName: () => {
          throw new Error('hub down');
        },
        get: () => ({}),
      },
    ],
    [
      'rejects the call',
      {
        idFromName: (name: string) => name,
        get: () => ({
          notify: async () => {
            throw new Error('overloaded');
          },
        }),
      },
    ],
  ])('never fails the caller when the hub %s', async (_label, hubs) => {
    await expect(
      broadcasterOf(double<HubNamespace>(hubs)).notify('7'),
    ).resolves.toBeUndefined();
  });
});
