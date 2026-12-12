import { services } from '@/domain/services';
import { getCurrentUser } from '@/domain/shell/session';
import { SiteShell } from '@/domain/views/site';
import type { ReactElement, ReactNode } from 'react';

/**
 * Every public and signed-in page shares the same header and footer. The layout
 * reads who is signed in, and their connections, for that header.
 */
export default async function SiteLayout({
  children,
}: Readonly<{ children: ReactNode }>): Promise<ReactElement> {
  const user = await getCurrentUser();
  const state = user
    ? await services().identity.account.state.connectionState(user.id)
    : undefined;
  return (
    <SiteShell user={user} {...(state ? { state } : {})}>
      {children}
    </SiteShell>
  );
}
