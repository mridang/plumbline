/**
 * Finds the links a page gives to its privacy policy and its terms of
 * service. Google's OAuth policy asks that a production app's home page link
 * its privacy policy, and its Branding page requires both links for every
 * external production app; visitors look for the same two links in a footer.
 *
 * A link counts when any of these holds, so a site in another language or
 * with an unusual address still passes:
 *  - it carries the registered link relation (`rel="privacy-policy"` or
 *    `rel="terms-of-service"`, IANA link relations), on `<a>` or `<link>`;
 *  - its text names the page ("Privacy policy", "Datenschutz", "Terms of
 *    use", "AGB", …);
 *  - its address does (`/privacy`, `/datenschutz`, `/terms`, `/tos`, …).
 */
import { finding } from '../headers/finding.js';
import type { Finding } from '../headers/finding.js';

/** Matches a non-navigable URL scheme. */
const NON_NAVIGABLE_SCHEME = /^(javascript|mailto|tel|data):/iu;

/** Matches a run of whitespace. */
const WHITESPACE_RUN = /\s+/u;

/** The two legal pages a site is expected to link. */
export type LegalPage = 'privacy-policy' | 'terms-of-service';

/** The slice of a DOM element this reader uses. */
interface ElementLike {
  textContent: string | null;
  getAttribute(name: string): string | null;
}

/** The slice of a DOM document this reader uses. */
export interface DocumentLike {
  querySelectorAll(selector: string): Iterable<ElementLike>;
}

/** Google's App Homepage requirements: the home page links the privacy policy. */
export const PRIVACY_POLICY_LINK_REF =
  'https://support.google.com/cloud/answer/13807376';

/** Google's OAuth App Branding: home page, privacy and terms links are required. */
export const TERMS_OF_SERVICE_LINK_REF =
  'https://support.google.com/cloud/answer/15549049';

/** Words a link's text uses for each page, in the languages most sites use. */
export const TEXT: Readonly<Record<LegalPage, RegExp>> = {
  'privacy-policy':
    /\b(privacy|data protection|datenschutz|privacidad|privacidade|confidentialit[eé]|vie priv[eé]e|privacybeleid|riservatezza|integritet|personvern|tietosuoja|prywatno)/iu,
  'terms-of-service': new RegExp(
    String.raw`\b(${[
      'terms',
      'conditions',
      String.raw`t\s*&\s*cs?\b`,
      String.raw`tos\b`,
      String.raw`agb\b`,
      'nutzungsbedingungen',
      'condiciones',
      'termos',
      'gebruiksvoorwaarden',
      'voorwaarden',
      'termini',
      'villkor',
      'vilk[aå]r',
      'k[aä]ytt[oö]ehdot',
      'regulamin',
    ].join('|')})`,
    'iu',
  ),
};

/**
 * Path words that name each page in a link's address. A word must start at a
 * separator, so an article slug such as `/2026-midterms/` is not the terms.
 */
export const PATH: Readonly<Record<LegalPage, RegExp>> = {
  'privacy-policy':
    /(privacy|datenschutz|privacidad|privacidade|confidentialite|privacybeleid|riservatezza|integritet|personvern|tietosuoja)/iu,
  'terms-of-service': new RegExp(
    `(${[
      '(^|[_.-])(terms|termos|termini|conditions)',
      '^tos([_.-]|$)',
      '(^|[_.-])agb([_.-]|$)',
      'nutzungsbedingungen',
      'condiciones',
      'voorwaarden',
      'villkor',
      'vilkar',
    ].join('|')})`,
    'iu',
  ),
};

/**
 * The longest link text read as naming a legal page. Footer links are a few
 * words; a headline that happens to mention "terms" is not one of them.
 */
const MAX_TEXT_LENGTH = 50;

/** The relation tokens of an element, lower-cased. */
function relsOf(element: ElementLike): string[] {
  return (element.getAttribute('rel') ?? '')
    .toLowerCase()
    .split(WHITESPACE_RUN)
    .filter(Boolean);
}

/**
 * The longest path segment read as naming a legal page: `terms-of-service` or
 * `zalando-privacy-policy` are, an article slug that mentions terms is not.
 */
const MAX_SEGMENT_LENGTH = 40;

/** The path of an address, or null when it will not parse. */
function pathnameOf(href: string): string | null {
  try {
    return new URL(href, 'https://page.invalid/').pathname;
  } catch {
    return null;
  }
}

/** The short segments of an address's path, without its host, query or fragment. */
function shortSegmentsOf(href: string): string[] {
  const path = pathnameOf(href);
  if (path === null) {
    return [];
  }
  return path
    .split('/')
    .filter((segment) => segment && segment.length <= MAX_SEGMENT_LENGTH);
}

/** Whether an address is something other than a page (a script, mail, phone). */
function isNotAPage(href: string): boolean {
  return NON_NAVIGABLE_SCHEME.test(href);
}

/**
 * The address of the page's link to `page`, or undefined when there is none.
 * A link with the registered relation wins; otherwise the first `<a>` with
 * short text that, or whose address, names the page.
 */
export function findLegalLink(
  parsedDocument: DocumentLike,
  page: LegalPage,
): string | undefined {
  const relatedLink = Array.from(
    parsedDocument.querySelectorAll('a[href], link[href]'),
    (element) => ({
      element,
      href: (element.getAttribute('href') ?? '').trim(),
    }),
  ).find(({ element, href }) => href && relsOf(element).includes(page));
  if (relatedLink) {
    return relatedLink.href;
  }
  return Array.from(parsedDocument.querySelectorAll('a[href]'), (element) => ({
    href: (element.getAttribute('href') ?? '').trim(),
    text: (element.textContent ?? '').replaceAll(/\s+/gu, ' ').trim(),
  })).find(({ href, text }) => namesPage(href, text, page))?.href;
}

/** Whether a link with this address and text reads as the named page. */
function namesPage(href: string, text: string, page: LegalPage): boolean {
  if (!href || href === '#' || isNotAPage(href)) {
    return false;
  }
  if (text.length > MAX_TEXT_LENGTH) {
    return false;
  }
  return (
    TEXT[page].test(text) ||
    shortSegmentsOf(href).some((segment) => PATH[page].test(segment))
  );
}

/** Warning when the page links to no privacy policy. */
export function privacyPolicyLinkMissing(
  parsedDocument: DocumentLike,
): Finding[] {
  return findLegalLink(parsedDocument, 'privacy-policy') === undefined
    ? [
        finding(
          'warning',
          `The page links to no privacy policy. Link it from the home page, for example in the footer, so visitors and app reviewers can find it. Read more: ${PRIVACY_POLICY_LINK_REF}`,
        ),
      ]
    : [];
}

/** Warning when the page links to no terms of service. */
export function termsOfServiceLinkMissing(
  parsedDocument: DocumentLike,
): Finding[] {
  return findLegalLink(parsedDocument, 'terms-of-service') === undefined
    ? [
        finding(
          'warning',
          `The page links to no terms of service. Link them from the home page, for example in the footer, next to the privacy policy. Read more: ${TERMS_OF_SERVICE_LINK_REF}`,
        ),
      ]
    : [];
}
