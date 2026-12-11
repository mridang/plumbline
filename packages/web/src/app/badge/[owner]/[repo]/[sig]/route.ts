/**
 * A repository's badge, to paste into its README.
 *
 *   GET /badge/{owner}/{repo}/{signature}.svg → 200 image/svg+xml.
 *
 * Shows one score for how the repository's sites stand. The signature is the
 * one the app handed out for that repository (see `domain/badge/signer.ts`); any
 * other address answers 404, so a private repository's standing cannot be read
 * by guessing its name. The image is never kept by age: it is checked with the
 * server each time and answers 304 when the score has not changed.
 */

import { createHash } from 'node:crypto';
import { services } from '@/domain/services';

export const dynamic = 'force-dynamic';

/** The `.svg` extension at the end of the signature segment. */
const SVG_EXTENSION = /\.svg$/u;

/** The dynamic segments of the badge address. */
interface Context {
  readonly params: Promise<{
    readonly owner: string;
    readonly repo: string;
    readonly sig: string;
  }>;
}

/** The badge image. */
export async function GET(request: Request, { params }: Context) {
  const { owner, repo, sig } = await params;
  const repository = `${decodeURIComponent(owner)}/${decodeURIComponent(repo)}`;
  const signature = sig.replace(SVG_EXTENSION, '');
  const { badges } = services();
  if (!(await badges.verify(repository, signature))) {
    return new Response('Not found', { status: 404 });
  }
  const image = badges.image(await badges.repository.sitesOfRepo(repository));
  // Nothing is kept by age: the image is checked with the server every time
  // (`no-cache`), and costs a 304 when the score has not changed.
  const tag = `"${createHash('sha256').update(image).digest('hex').slice(0, 16)}"`;
  const headers = {
    'Cache-Control': 'no-cache',
    ETag: tag,
  };
  if (request.headers.get('if-none-match') === tag) {
    return new Response(null, { status: 304, headers });
  }
  return new Response(image, {
    headers: { ...headers, 'Content-Type': 'image/svg+xml; charset=utf-8' },
  });
}
