/**
 * @packageDocumentation
 *
 * `POST /oauth/decision`: the approval screen's answer. It needs a signed-in
 * browser and a same-origin form post, narrows the grant to read-only when the
 * person chose that, and hands the decision to the OAuth server, which answers
 * with where to send the person next (back to the app, with a code or an
 * `access_denied`).
 */

import { NextResponse } from 'next/server';
import { services } from '@/domain/services';

import { appOrigins } from '@/lib/cloudflare';
import { SameOriginPolicy } from '@/domain/modules/identity';
import { SCOPE_WRITE } from '@/domain/mcp';

export async function POST(request: Request): Promise<Response> {
  if (!new SameOriginPolicy(appOrigins.of(request)).allows(request.headers)) {
    return new NextResponse('Cross-site request refused.', { status: 403 });
  }
  const form = await request.formData();
  const field = (name: string): string => {
    const value = form.get(name);
    return typeof value === 'string' ? value : '';
  };
  const readOnly = field('access') === 'read';
  const scope = field('scope')
    .split(' ')
    .filter((each) => !(readOnly && each === SCOPE_WRITE))
    .join(' ');
  try {
    const answer = await services().identity.instance.api.oauth2Consent({
      body: {
        accept: field('decision') === 'approve',
        scope,
        oauth_query: field('oauth_query'),
      },
      headers: request.headers,
    });
    return NextResponse.redirect(answer.url, 303);
  } catch {
    return new NextResponse(
      'This request has expired. Start again from the app.',
      {
        status: 400,
      },
    );
  }
}
