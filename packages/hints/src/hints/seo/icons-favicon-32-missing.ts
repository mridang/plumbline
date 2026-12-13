import { Category, defineHint } from '../../core/define-hint.js';
import { onPage, onSite } from '../../core/page.js';
import {
  favicon32Missing,
  ICONS_FAVICON_32_MISSING_REF,
} from '../../lib/seo/checks.js';
import { toSeverity } from './to-severity.js';
import type { Page } from '../../core/page.js';

const REF = ICONS_FAVICON_32_MISSING_REF;

/**
 * Reports sites without a 32x32 PNG favicon link.
 *
 * A dedicated 32x32 PNG gives crisp tab icons; a plain .ico does not satisfy it. Source: opengraph.to "Missing 32x32 Favicon" (info).
 *
 * The predicate, message and severity live in `src/lib/seo/checks.ts` and are
 * shared with the Lighthouse check; this hint only adds the `<head>` element
 * and the snippet to add.
 */

export default defineHint({
  id: 'icons-favicon-32-missing',
  name: 'Site has a 32x32 png favicon',
  description: 'Reports sites without a 32x32 PNG favicon link.',
  category: Category.development,
  groups: ['opengraph', 'seo'],
  reference: REF,
  setup(context) {
    // The page whose parsed document and <head> the later onSite check reads,
    // captured once the DOM is available.
    // eslint-disable-next-line functional/no-let -- captured by the page handler for the later site check
    let captured: Page | null = null;
    onPage(context, (page) => {
      captured = page;
    });
    onSite(context, (site) => {
      const found = (captured ? favicon32Missing(captured.document) : []).at(0);
      if (!found) {
        return;
      }
      site.report(site.url.href, found.message, {
        severity: toSeverity(found.severity),
        element: captured?.document.querySelector('head') ?? null,
        codeSnippet:
          '<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png">',
        codeLanguage: 'html',
      });
    });
  },
});
