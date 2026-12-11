/**
 * @packageDocumentation
 *
 * The repositories an installation can reach, and what is in them: the list of
 * repositories, the paths of a branch's files and the text of one file.
 */

import { RepositoriesPageSchema, TreeSchema } from '../models';
import type { Repo } from '../models';
import type { Calls } from './calls';

/**
 * The repositories an installation token can reach.
 *
 * @param api - the calls to make
 * @returns the repositories
 */
export async function installationRepositories(api: Calls): Promise<Repo[]> {
  return api.list(
    '/installation/repositories',
    RepositoriesPageSchema,
    (page) => page.repositories,
  );
}

/**
 * The paths of every file of a repository's branch.
 *
 * @param api - the calls to make
 * @param fullName - the repository, as `owner/name`
 * @param branch - the branch
 * @returns the paths of its files
 */
export async function filePaths(
  api: Calls,
  fullName: string,
  branch: string,
): Promise<string[]> {
  const tree = await api.json(
    `/repos/${fullName}/git/trees/${encodeURIComponent(branch)}?recursive=1`,
    TreeSchema,
  );
  return tree.tree
    .filter((entry) => entry.type === 'blob')
    .map((entry) => entry.path);
}

/**
 * One file of a repository, as text, at most `maxBytes` long when that is given.
 *
 * @param api - the calls to make
 * @param fullName - the repository, as `owner/name`
 * @param path - the file's path in the repository
 * @param branch - the branch to read it from
 * @param maxBytes - the most bytes to read
 * @returns the file's text
 */
export async function fileText(
  api: Calls,
  fullName: string,
  path: string,
  branch: string,
  maxBytes?: number,
): Promise<string> {
  const encoded = path
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
  return api.text(
    `/repos/${fullName}/contents/${encoded}?ref=${encodeURIComponent(branch)}`,
    maxBytes,
  );
}
