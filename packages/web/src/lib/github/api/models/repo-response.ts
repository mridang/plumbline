import { z } from 'zod';

/** A repository an installation can reach. */
export const RepoSchema = z.object({
  full_name: z.string(),
  default_branch: z.string().default('main'),
  homepage: z.string().nullish(),
  archived: z.boolean().optional(),
  fork: z.boolean().optional(),
});

/** One repository of an installation. */
export type Repo = z.infer<typeof RepoSchema>;

/** A page of the repositories an installation token can reach. */
export const RepositoriesPageSchema = z.object({
  repositories: z.array(RepoSchema),
});

/** A page of the repositories of an installation that a person can reach. */
export const AccessiblePageSchema = z.object({
  repositories: z.array(
    z.object({
      full_name: z.string(),
      archived: z.boolean().nullish(),
    }),
  ),
});
