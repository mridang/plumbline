/**
 * @packageDocumentation
 *
 * `DELETE /api/sessions`: sign the person out everywhere, ending every session
 * they have on every device. Answers 204.
 */

import { NextResponse } from 'next/server';
import { services } from '@/domain/services';

export async function DELETE(request: Request): Promise<NextResponse> {
  const caller = await services().auth.requireSignedIn(request);
  if (!caller.ok) {
    return caller.response;
  }
  const ended = await services().auth.instance.api.revokeSessions({
    headers: request.headers,
    asResponse: true,
  });
  return new NextResponse(null, {
    status: 204,
    headers: services().auth.cookiesOf(ended),
  });
}
