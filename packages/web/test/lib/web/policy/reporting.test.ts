import { describe, expect, it } from '@jest/globals';

import {
  ReportingEndpoints,
  DEFAULT_REPORT_GROUP,
} from '@/lib/web/policy/reporting';

describe('ReportingEndpoints', () => {
  const reporting = new ReportingEndpoints('/csp/reports');

  it('names one group and the address its reports go to', () => {
    expect(reporting.header()).toBe('csp-endpoint="/csp/reports"');
    expect(reporting.reportPath).toBe('/csp/reports');
  });

  it('gives the policy both directives, so every browser finds the address', () => {
    expect(reporting.directives()).toEqual([
      'report-to csp-endpoint',
      'report-uri /csp/reports',
    ]);
  });

  it('uses the group it is given in the header and the directive alike', () => {
    const named = new ReportingEndpoints('/r', 'my-group');
    expect(named.header()).toBe('my-group="/r"');
    expect(named.directives()[0]).toBe('report-to my-group');
    expect(DEFAULT_REPORT_GROUP).toBe('csp-endpoint');
  });
});
