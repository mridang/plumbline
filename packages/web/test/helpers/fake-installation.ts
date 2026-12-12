import { GitHubClient } from '@/lib/github';

/** A fake GitHub with these repositories: name → files (path → text) and website. */
export function githubWith(
  repos: Record<
    string,
    {
      files: Record<string, string>;
      homepage?: string;
      archived?: boolean;
      broken?: boolean;
      fork?: boolean;
    }
  >,
): GitHubClient {
  const fetcher = (async (input: unknown) => {
    const url = new URL(String(input));
    if (url.pathname === '/installation/repositories') {
      const size = Number(url.searchParams.get('per_page') ?? 100);
      const page = Number(url.searchParams.get('page') ?? 1);
      return Response.json({
        repositories: Object.entries(repos)
          .slice((page - 1) * size, page * size)
          .map(([fullName, r]) => ({
            full_name: fullName,
            default_branch: 'main',
            homepage: r.homepage,
            archived: r.archived,
            fork: r.fork,
          })),
      });
    }
    const [owner, name, kind, ...rest] = url.pathname.split('/').slice(2);
    const repo = repos[`${owner}/${name}`];
    if (!repo || repo.broken) {
      return new Response('no', { status: 404 });
    }
    if (kind === 'git') {
      return Response.json({
        tree: Object.keys(repo.files).map((path) => ({ path, type: 'blob' })),
      });
    }
    return new Response(repo.files[decodeURIComponent(rest.join('/'))] ?? '');
  }) as typeof fetch;
  return new GitHubClient('t', fetcher);
}
