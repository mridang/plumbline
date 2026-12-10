import { describe, expect, test } from '@jest/globals';
import { Broadcaster } from '@/domain/live/hub/broadcaster';
import { double } from '../../../helpers/double';
import type { HubNamespace } from '@/domain/live/hub/broadcaster';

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
    await new Broadcaster(hubs).notify('7');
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
      new Broadcaster(double<HubNamespace>(hubs)).notify('7'),
    ).resolves.toBeUndefined();
  });
});
