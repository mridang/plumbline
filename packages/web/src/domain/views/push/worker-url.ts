/**
 * @packageDocumentation
 *
 * Where the service worker is registered from. The push client and the site's
 * own registration both use it, so it lives with the push views and the site
 * imports it from there.
 */

import {
  BACKGROUND_COLOR,
  BRAND_NAME,
  THEME_COLOR,
} from '@/domain/shell/brand';

/**
 * The address the worker is registered at. The one worker file serves every
 * app, so what makes it this app's (its name and colours, for the offline
 * page) travels in the query string.
 */
export const WORKER_URL = `/sw.js?${new URLSearchParams({
  name: BRAND_NAME,
  theme: THEME_COLOR,
  background: BACKGROUND_COLOR,
}).toString()}`;
