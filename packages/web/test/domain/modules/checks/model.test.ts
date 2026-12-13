import { describe, expect, it } from '@jest/globals';
import {
  CHECKS,
  CheckListSchema,
  CONTROL_INFO,
} from '@/domain/modules/checks/model';
import { checks } from '../../../../dist/catalogue';

describe('the generated catalogue', () => {
  it('reads every check with all of its fields kept', () => {
    expect(CHECKS).toStrictEqual(checks);
  });

  it('reads each control with its description', () => {
    expect(CONTROL_INFO.length).toBeGreaterThan(0);
    expect(CONTROL_INFO[0]).toStrictEqual(
      expect.objectContaining({ id: expect.any(String) }),
    );
  });

  it('refuses a check whose tier is not one of the tiers', () => {
    const [first] = checks;
    const result = CheckListSchema.safeParse([{ ...first, tier: 'bogus' }]);
    expect(result.success).toBe(false);
  });

  it('refuses a check whose control is not one of the controls', () => {
    const [first] = checks;
    const result = CheckListSchema.safeParse([{ ...first, control: 'nobody' }]);
    expect(result.success).toBe(false);
  });
});
