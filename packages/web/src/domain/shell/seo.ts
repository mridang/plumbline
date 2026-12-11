/**
 * @packageDocumentation
 *
 * The structured data of this app's pages, written from what the site says
 * about itself.
 */

import { SiteStructuredData } from '@/lib/web';
import {
  SITE_APPLICATION_CATEGORY,
  SITE_DESCRIPTION,
  SITE_FEATURES,
  SITE_NAME,
  SITE_REQUIREMENTS,
  SITE_URL,
} from '@/domain/shell/site';

/** The structured data this app's pages use. */
export const structuredData = new SiteStructuredData({
  name: SITE_NAME,
  url: SITE_URL,
  description: SITE_DESCRIPTION,
  applicationCategory: SITE_APPLICATION_CATEGORY,
  requirements: SITE_REQUIREMENTS,
  features: SITE_FEATURES,
});
