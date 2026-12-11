/**
 * @packageDocumentation
 *
 * The views of the site: the shell every page is wrapped in (header, footer,
 * navigation, install prompts, the service worker) and the landing page's
 * sections in `landing/`. Pages import them from here. The site's services
 * never import a view.
 */
export { BarePage } from './bare-page';
export { MessagePage } from './bare-page';
export { CenteredCard } from './centered-card';
export { ConfirmDialog } from './confirm-dialog';
export { InstallIosHint } from './install-ios-hint';
export { isIosSafari } from './ios-install';
export { Coverage } from './landing/coverage';
export { FinalCta } from './landing/final-cta';
export { Hero } from './landing/hero';
export { HowItWorks } from './landing/how-it-works';
export { MCP_ADDRESS } from './landing/ways-in';
export { SKILL_INSTALL } from './landing/ways-in';
export { WAYS_IN } from './landing/ways-in';
export { WaysIn } from './landing/ways-in';
export { ServiceWorker } from './service-worker';
export { WORKER_URL } from './service-worker';
export { SiteShell } from './shell';
export { ThemeScript } from './theme-script';
