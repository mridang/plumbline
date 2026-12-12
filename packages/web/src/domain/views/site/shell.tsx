import { SiteFooter } from './site-footer';
import { SiteHeader } from './site-header';
import { SkipLink } from './skip-link';
import type { ComponentProps, ReactElement, ReactNode } from 'react';

/**
 * The frame shared by every page in `(site)`: the skip link, the header (which
 * shows who is signed in), the page in `<main id="main">` (where the skip link
 * jumps), and the footer. The layout reads the signed-in person and their
 * connections on the server and passes them in, so this view stays free of the
 * session code (which a client component that imports the views must not pull in).
 */
export function SiteShell({
  user,
  state,
  children,
}: Readonly<
  Pick<ComponentProps<typeof SiteHeader>, 'user' | 'state'> & {
    children: ReactNode;
  }
>): ReactElement {
  return (
    <>
      <SkipLink />
      <SiteHeader user={user} {...(state ? { state } : {})} />
      <main id="main" className="flex-1">
        {children}
      </main>
      <SiteFooter />
    </>
  );
}
