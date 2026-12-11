import { createHash } from 'node:crypto';

import { describe, expect, it } from '@jest/globals';

import {
  APP_RESOURCES,
  DOMAIN_LIST_RESOURCE_URI,
  LEGACY_RESOURCE_URI_META_KEY,
  REPORT_RESOURCE_URI,
  OPENAI_WIDGET_DOMAIN,
  RESOURCE_MIME_TYPE,
  VIEW_RESOURCE_META,
  buildCsp,
  buildResourceMeta,
  findAppResource,
  hashedResourceUri,
  viewToolMeta,
} from '@/domain/mcp/ui-resources';
import { SITE_URL } from '@/domain/shell/site';

const report = await import('../../../dist/views/get-report');
const domainList = await import('../../../dist/views/list-domains');

/** Matches module script block. */
const MODULE_SCRIPT_BLOCK = /<script type="module">[\s\S]*<\/script>/u;

/** Matches report resource uri. */
const REPORT_RESOURCE_URI_PATTERN =
  /^ui:\/\/plumbline\/report-[0-9a-f]{12}\.html$/u;

/** Matches domain list resource uri. */
const DOMAIN_LIST_RESOURCE_URI_PATTERN =
  /^ui:\/\/plumbline\/domain-list-[0-9a-f]{12}\.html$/u;

/** Matches doctype prefix. */
const DOCTYPE_PREFIX = /^<!doctype html>/u;

/** Matches title element. */
const TITLE_ELEMENT = /<title>[^<]+<\/title>/u;

/** Matches link tag. */
const LINK_TAG = /<link\b/u;

/** Matches img tag. */
const IMG_TAG = /<img\b/u;

/** Matches iframe tag. */
const IFRAME_TAG = /<iframe\b/u;

/** Matches src or href attribute. */
const SRC_OR_HREF_ATTRIBUTE = /\b(src|href)=/u;

/** Matches fetch call. */
const FETCH_CALL = /\bfetch\(/u;

/** Matches websocket constructor. */
const WEBSOCKET_CONSTRUCTOR = /new WebSocket\b/u;

/** Matches event source constructor. */
const EVENT_SOURCE_CONSTRUCTOR = /new EventSource\b/u;

/** Matches eval call. */
const EVAL_CALL = /\beval\(/u;

/** The document with its inline script removed: what the host's CSP actually has to police. */
function shellOf(html: string): string {
  return html.replace(MODULE_SCRIPT_BLOCK, '<script></script>');
}

describe('ui resource addresses', () => {
  it('puts a hash of the HTML in each address, so a changed view gets a new one', () => {
    expect(REPORT_RESOURCE_URI).toMatch(REPORT_RESOURCE_URI_PATTERN);
    expect(DOMAIN_LIST_RESOURCE_URI).toMatch(DOMAIN_LIST_RESOURCE_URI_PATTERN);
    expect(REPORT_RESOURCE_URI).toContain(report.contentHash.slice(0, 12));
    expect(DOMAIN_LIST_RESOURCE_URI).toContain(
      domainList.contentHash.slice(0, 12),
    );
  });

  it('derives the hash from the generated HTML itself', () => {
    expect(report.contentHash).toBe(
      createHash('sha256').update(report.html).digest('hex'),
    );
    expect(domainList.contentHash).toBe(
      createHash('sha256').update(domainList.html).digest('hex'),
    );
  });

  it('hashedResourceUri is stable for one hash and differs for another', () => {
    const a = 'a'.repeat(64);
    const b = `b${'a'.repeat(63)}`;
    const uriOfA = hashedResourceUri('report', a);
    expect(uriOfA).toBe(hashedResourceUri('report', a));
    expect(uriOfA).not.toBe(hashedResourceUri('report', b));
    expect(uriOfA).toBe('ui://plumbline/report-aaaaaaaaaaaa.html');
  });
});

describe('ui resources served', () => {
  it('serves each view at its hashed address', () => {
    expect(APP_RESOURCES.map((r) => r.uri)).toEqual([
      REPORT_RESOURCE_URI,
      DOMAIN_LIST_RESOURCE_URI,
    ]);
  });

  it('lists no address as legacy', () => {
    expect(APP_RESOURCES.filter((r) => r.legacy)).toEqual([]);
  });

  it('serves a different page for each view', () => {
    expect(findAppResource(REPORT_RESOURCE_URI)?.html).not.toBe(
      findAppResource(DOMAIN_LIST_RESOURCE_URI)?.html,
    );
  });

  it('finds nothing at any other address', () => {
    expect(findAppResource('ui://nope')).toBeUndefined();
  });

  it('serves the current report to an older hashed address, under the address asked for', () => {
    const stale = 'ui://plumbline/report-000000000000.html';
    const resource = findAppResource(stale);
    expect(resource?.uri).toBe(stale);
    expect(resource?.html).toBe(report.html);
    expect(resource?.meta).toBe(VIEW_RESOURCE_META);
  });

  it('serves the current list to an older hashed address of the list', () => {
    const stale = 'ui://plumbline/domain-list-abcdef012345.html';
    const resource = findAppResource(stale);
    expect(resource?.uri).toBe(stale);
    expect(resource?.html).toBe(domainList.html);
  });

  it('refuses addresses that only look like a hashed view address', () => {
    for (const uri of [
      'ui://plumbline/other-aaaaaaaaaaaa.html',
      'ui://plumbline/report-aaaaaaaaaaa.html',
      'ui://plumbline/report-aaaaaaaaaaaaa.html',
      'ui://plumbline/report-AAAAAAAAAAAA.html',
      'ui://plumbline/report-000000000000.htmlx',
      'ui://other/report-000000000000.html',
      'ui://plumbline/report-000000000000.html/../x',
    ]) {
      expect(findAppResource(uri)).toBeUndefined();
    }
  });

  it('marks only the current hashed addresses as immutable, so only they are cached for long', () => {
    expect(findAppResource(REPORT_RESOURCE_URI)?.immutable).toBe(true);
    expect(findAppResource(DOMAIN_LIST_RESOURCE_URI)?.immutable).toBe(true);
    expect(
      findAppResource('ui://plumbline/report-000000000000.html')?.immutable,
    ).toBe(false);
  });

  it('does not list a stale address among the resources', () => {
    const stale = findAppResource('ui://plumbline/report-000000000000.html');
    expect(stale?.legacy).toBe(true);
    expect(APP_RESOURCES.map((r) => r.uri)).not.toContain(stale?.uri);
  });

  it('ships a real HTML5 document for each view', () => {
    for (const resource of APP_RESOURCES) {
      expect(resource.html).toMatch(DOCTYPE_PREFIX);
      expect(resource.html).toContain('<meta charset="utf-8">');
      expect(resource.html).toContain(
        '<meta name="color-scheme" content="light dark">',
      );
      expect(resource.html).toMatch(TITLE_ELEMENT);
      expect(resource.html).toContain('<div id="root">');
    }
  });

  it('uses the media type the MCP Apps spec requires', async () => {
    const official = await import('@modelcontextprotocol/ext-apps/server');
    expect(RESOURCE_MIME_TYPE).toBe(official.RESOURCE_MIME_TYPE);
  });

  it('uses the same legacy metadata key as the official SDK', async () => {
    const official = await import('@modelcontextprotocol/ext-apps/server');
    expect(LEGACY_RESOURCE_URI_META_KEY).toBe(official.RESOURCE_URI_META_KEY);
  });

  it('keeps the bundle small enough to fetch on a phone', () => {
    for (const resource of APP_RESOURCES) {
      expect(resource.html.length).toBeLessThan(700 * 1024);
    }
  });
});

describe('viewToolMeta', () => {
  it('links a tool to its view in the standard, legacy and ChatGPT forms', () => {
    expect(viewToolMeta(REPORT_RESOURCE_URI)).toEqual({
      ui: { resourceUri: REPORT_RESOURCE_URI },
      'ui/resourceUri': REPORT_RESOURCE_URI,
      'openai/outputTemplate': REPORT_RESOURCE_URI,
    });
  });
});

describe('Content-Security-Policy', () => {
  it('declares nothing by default, with the lists hosts expect', () => {
    expect(buildCsp()).toEqual({
      ui: { connectDomains: [], resourceDomains: [] },
      openai: { connect_domains: [], resource_domains: [] },
    });
  });

  it('carries the origins it is given in both forms', () => {
    const csp = buildCsp({
      connect: ['https://api.example.com'],
      resource: ['https://cdn.example.com'],
      frame: ['https://player.example.com'],
      baseUri: ['https://cdn.example.com'],
    });
    expect(csp.ui).toEqual({
      connectDomains: ['https://api.example.com'],
      resourceDomains: ['https://cdn.example.com'],
      frameDomains: ['https://player.example.com'],
      baseUriDomains: ['https://cdn.example.com'],
    });
    expect(csp.openai).toEqual({
      connect_domains: ['https://api.example.com'],
      resource_domains: ['https://cdn.example.com'],
      frame_domains: ['https://player.example.com'],
    });
  });

  it('omits empty frame and base-URI lists rather than declaring them empty', () => {
    const { ui, openai } = buildCsp({ connect: ['https://a.example'] });
    expect(ui).not.toHaveProperty('frameDomains');
    expect(ui).not.toHaveProperty('baseUriDomains');
    expect(openai).not.toHaveProperty('frame_domains');
  });

  it('is true: the views load nothing from the network', () => {
    for (const { html } of [{ html: report.html }, { html: domainList.html }]) {
      const shell = shellOf(html);
      expect(shell).not.toMatch(LINK_TAG);
      expect(shell).not.toMatch(IMG_TAG);
      expect(shell).not.toMatch(IFRAME_TAG);
      expect(shell).not.toMatch(SRC_OR_HREF_ATTRIBUTE);
      expect(shell).not.toContain('@import');
      expect(html).not.toMatch(FETCH_CALL);
      expect(html).not.toContain('XMLHttpRequest');
      expect(html).not.toMatch(WEBSOCKET_CONSTRUCTOR);
      expect(html).not.toMatch(EVENT_SOURCE_CONSTRUCTOR);
    }
  });

  it('works under the default policy, which forbids eval', () => {
    for (const html of [report.html, domainList.html]) {
      expect(html).not.toMatch(EVAL_CALL);
      expect(html).not.toContain('new Function(');
    }
  });
});

describe('view resource metadata', () => {
  it('has no standard ui.domain: Claude rejects the view for any value but its own hash form', () => {
    expect(VIEW_RESOURCE_META.ui).not.toHaveProperty('domain');
    expect(buildResourceMeta().ui).not.toHaveProperty('domain');
  });

  it('uses the site’s own address as the widget domain, not a copy of it', () => {
    expect(OPENAI_WIDGET_DOMAIN).toBe(SITE_URL);
  });

  it('keeps ChatGPT’s own widget domain, as an https origin', () => {
    expect(VIEW_RESOURCE_META['openai/widgetDomain']).toBe(
      OPENAI_WIDGET_DOMAIN,
    );
    expect(new URL(OPENAI_WIDGET_DOMAIN).origin).toBe(OPENAI_WIDGET_DOMAIN);
  });

  it('declares an empty policy in the standard and the ChatGPT form', () => {
    expect(VIEW_RESOURCE_META.ui.csp).toEqual({
      connectDomains: [],
      resourceDomains: [],
    });
    expect(VIEW_RESOURCE_META['openai/widgetCSP']).toEqual({
      connect_domains: [],
      resource_domains: [],
    });
  });

  it('tells ChatGPT which display modes the views support', () => {
    expect(VIEW_RESOURCE_META['openai/ui'].availableDisplayModes).toEqual([
      'inline',
      'fullscreen',
    ]);
  });

  it('asks the host for no border, because the views draw their own card', () => {
    expect(VIEW_RESOURCE_META.ui.prefersBorder).toBe(false);
    expect(VIEW_RESOURCE_META['openai/widgetPrefersBorder']).toBe(false);
  });

  it('gives ChatGPT a description so the model does not repeat the view', () => {
    expect(VIEW_RESOURCE_META['openai/widgetDescription']).not.toBe('');
  });

  it('puts the same metadata on every served resource', () => {
    for (const resource of APP_RESOURCES) {
      expect(resource.meta).toBe(VIEW_RESOURCE_META);
    }
  });
});
