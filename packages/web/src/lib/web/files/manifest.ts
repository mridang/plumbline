/**
 * @packageDocumentation
 *
 * The web app manifest: what makes the app installable from Chrome and Safari
 * and what the installed app looks like. The theme colour is the browser's own
 * top bar and the installed app's title bar; the background is the page colour,
 * shown while the app starts.
 */

/** One icon of the installed app. */
export interface ManifestIcon {
  /** Where the picture is. */
  readonly src: string;
  /** Its size, such as `192x192`. */
  readonly sizes: string;
  /** Its media type. */
  readonly type: string;
  /** How it is used. */
  readonly purpose: 'any' | 'maskable' | 'monochrome';
}

/** What the manifest says about the app. */
export interface ManifestOptions {
  /** The installed app's name. */
  readonly name: string;
  /** The name under the icon on a home screen. */
  readonly shortName: string;
  /** What the installed app does. */
  readonly description: string;
  /** The colour of the browser's top bar and the installed app's title bar. */
  readonly themeColor: string;
  /** The page colour, shown while the app starts. */
  readonly backgroundColor: string;
  /** The store categories the app is listed under. */
  readonly categories: readonly string[];
  /** Whatever only this app offers: screenshots, a share target, shortcuts. */
  readonly extras?: Readonly<Record<string, unknown>>;
}

/** The manifest as a browser reads it. */
export interface ManifestData {
  /** The app's identity. */
  readonly id: string;
  /** The installed app's name. */
  readonly name: string;
  /** The name under the icon on a home screen. */
  readonly short_name: string;
  /** What the installed app does. */
  readonly description: string;
  /** The app's language. */
  readonly lang: string;
  /** The text direction. */
  readonly dir: string;
  /** Where the installed app opens. */
  readonly start_url: string;
  /** The paths the installed app covers. */
  readonly scope: string;
  /** How the installed app is shown. */
  readonly display: string;
  /** The orientations the app may use. */
  readonly orientation: string;
  /** The page colour, shown while the app starts. */
  readonly background_color: string;
  /** The colour of the browser's top bar. */
  readonly theme_color: string;
  /** The store categories. */
  readonly categories: readonly string[];
  /** What a second launch does. */
  readonly launch_handler: {
    /** How a second launch finds a window. */
    readonly client_mode: string;
  };
  /** The app's icons. */
  readonly icons: readonly ManifestIcon[];
  /** Whatever only this app offers. */
  readonly [extra: string]: unknown;
}

/** The icons every app ships under `/icons`. */
const ICONS: readonly ManifestIcon[] = [
  {
    src: '/icons/icon-192.png',
    sizes: '192x192',
    type: 'image/png',
    purpose: 'any',
  },
  {
    src: '/icons/icon-512.png',
    sizes: '512x512',
    type: 'image/png',
    purpose: 'any',
  },
  {
    src: '/icons/icon-maskable-512.png',
    sizes: '512x512',
    type: 'image/png',
    purpose: 'maskable',
  },
  // Android 13+ themed icons colour this one themselves: only its shape (the
  // alpha channel) is used.
  {
    src: '/icons/icon-monochrome-512.png',
    sizes: '512x512',
    type: 'image/png',
    purpose: 'monochrome',
  },
];

/**
 * The web app manifest of a site.
 *
 * @public
 */
export class WebManifest {
  /**
   * Make the manifest.
   *
   * @param options - what the manifest says about the app
   */
  public constructor(private readonly options: ManifestOptions) {}

  /**
   * The manifest.
   *
   * @returns the manifest as a browser reads it
   */
  public data(): ManifestData {
    const { options } = this;
    return {
      id: '/',
      name: options.name,
      short_name: options.shortName,
      description: options.description,
      lang: 'en',
      dir: 'ltr',
      start_url: '/?source=pwa',
      scope: '/',
      display: 'standalone',
      orientation: 'any',
      background_color: options.backgroundColor,
      theme_color: options.themeColor,
      categories: [...options.categories],
      // Chromium on desktop: a second launch (a shortcut, a link) reuses the
      // open window instead of stacking another.
      launch_handler: { client_mode: 'navigate-existing' },
      icons: ICONS,
      ...options.extras,
    };
  }
}
