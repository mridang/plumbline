import { describe, expect, it } from '@jest/globals';

import {
  BRAND_URL,
  COLOR_SCHEME,
  INDEX_BY_DEFAULT,
} from '@/domain/shell/brand';
import RootLayout, { metadata, viewport } from '@/app/layout';
import { APP_FILES } from '@/domain/shell/http/protections';
import { html } from '../helpers/render';

/** Matches title template format. */
const TITLE_TEMPLATE_FORMAT = /^%s · .+/u;

/** Matches html element opening. */
const HTML_ELEMENT_OPENING =
  /<html lang="en" class="fonts-on-html" data-test="yes"/u;

describe('RootLayout', () => {
  it('follows the app’s choice of whether pages may be indexed', () => {
    expect(metadata.robots).toEqual({
      index: INDEX_BY_DEFAULT,
      follow: INDEX_BY_DEFAULT,
    });
  });

  it('resolves relative addresses against the site', () => {
    expect(new URL(String(metadata.metadataBase)).origin).toBe(BRAND_URL);
  });

  it('says the page language for Open Graph', () => {
    expect(metadata.openGraph).toMatchObject({ locale: 'en_US' });
  });

  it('puts the app’s name after a page’s own title', () => {
    expect(metadata.title).toMatchObject({
      template: expect.stringMatching(TITLE_TEMPLATE_FORMAT),
    });
  });

  it('asks for the colour scheme the app is drawn in', () => {
    expect(viewport.colorScheme).toBe(COLOR_SCHEME);
  });

  it('colours the browser bar like the installed app', () => {
    expect(viewport.themeColor).toBe(APP_FILES.manifest.data().theme_color);
  });

  it('does not zoom-lock the page', () => {
    expect(viewport).toMatchObject({ width: 'device-width', initialScale: 1 });
    expect(viewport).not.toHaveProperty('maximumScale');
    expect(viewport).not.toHaveProperty('userScalable');
  });

  it('is the document: its language, the app’s classes and attributes, and the page', () => {
    const out = html(
      <RootLayout>
        <main>hello</main>
      </RootLayout>,
    );
    expect(out).toMatch(HTML_ELEMENT_OPENING);
    expect(out).toContain('<body class="classes-on-body">');
    expect(out).toContain('<main>hello</main>');
  });

  it('lets an overflowing child show, rather than hiding it on the body', () => {
    expect(html(<RootLayout>{null}</RootLayout>)).not.toContain(
      'overflow-x-hidden',
    );
  });
});
