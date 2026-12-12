/**
 * @packageDocumentation
 *
 * `DELETE /api/sessions/self`: sign out of this browser. Answers 204.
 */

import { NextResponse } from 'next/server';
import { services } from '@/domain/services';

export async function DELETE(request: Request): Promise<NextResponse> {
  const refused = services().guards.request.crossSiteRefusal(request);
  if (refused) {
    return refused;
  }
  const ended = await services().identity.instance.api.signOut({
    headers: request.headers,
    asResponse: true,
  });
  return new NextResponse(null, {
    status: 204,
    headers: services().identity.cookiesOf(ended),
  });
}
