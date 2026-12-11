/**
 * @packageDocumentation
 *
 * The security headers every response carries unless the app sets its own,
 * kept apart from the class so each protection can be read on its own.
 */

/**
 * The security headers for every response.
 *
 * @public
 */
export const SECURITY_HEADERS = {
  // Never let a browser guess a different content type for a response.
  'X-Content-Type-Options': 'nosniff',
  // Send other sites only our origin, and nothing at all on a downgrade.
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  // Talk to HTTPS only, for two years, on this host and its subdomains.
  'Strict-Transport-Security': 'max-age=63072000; includeSubDomains; preload',
  // Nothing here needs the camera, microphone, location, payments or any other
  // powerful feature in OWASP's list, so every one is switched off. Only
  // `clipboard-write` is limited to this origin and not switched off, because
  // the copy buttons write to the clipboard; third parties still cannot.
  'Permissions-Policy':
    'accelerometer=(), autoplay=(), camera=(), clipboard-read=(), clipboard-write=(self), cross-origin-isolated=(), display-capture=(), encrypted-media=(), fullscreen=(), gamepad=(), geolocation=(), gyroscope=(), hid=(), idle-detection=(), interest-cohort=(), keyboard-map=(), magnetometer=(), microphone=(), midi=(), payment=(), picture-in-picture=(), publickey-credentials-get=(), screen-wake-lock=(), serial=(), sync-xhr=(), unload=(), usb=(), web-share=(), xr-spatial-tracking=()',
  // Do not resolve the hosts of links ahead of time.
  'X-DNS-Prefetch-Control': 'off',
  // Keep Flash and PDF plugins from loading policy files from this host.
  'X-Permitted-Cross-Domain-Policies': 'none',
  // Nobody may frame it, this site included, and keep forms, <base> and
  // plugins on a short leash.
  'Content-Security-Policy':
    "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'",
  'X-Frame-Options': 'DENY',
  // Give this origin its own agent cluster, so it shares no memory or event
  // loop with other origins on the same site.
  'Origin-Agent-Cluster': '?1',
  // Keep other windows from reaching into this one.
  'Cross-Origin-Opener-Policy': 'same-origin',
} satisfies Readonly<Record<string, string>>;
