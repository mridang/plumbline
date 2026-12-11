import { z } from 'zod';
import { Model } from '@/lib/core';

/** One repository of an installation: a repository an installation can reach. */
export class RepoModel extends Model({
  full_name: z.string(),
  default_branch: z.string().default('main'),
  homepage: z.string().nullish(),
  archived: z.boolean().optional(),
  fork: z.boolean().optional(),
}) {}

/** One repository of an installation, as the plain shape GitHub reports it. */
export type Repo = z.output<typeof RepoModel.schema>;

/** A page of the repositories an installation token can reach. */
export class RepositoriesPage extends Model({
  repositories: z.array(RepoModel.schema),
}) {}

/** One repository of an installation that a person can reach. */
export class AccessibleRepo extends Model({
  full_name: z.string(),
  archived: z.boolean().nullish(),
}) {}

/** A page of the repositories of an installation that a person can reach. */
export class AccessiblePage extends Model({
  repositories: z.array(AccessibleRepo.schema),
}) {}
