import { z } from 'zod';
import { Model } from '@/lib/core';

/** A pull request that contains a commit, as a model. */
export class PullRefModel extends Model({
  number: z.number(),
  merged_at: z.string().nullish(),
}) {}

/** A pull request that contains a commit, as GitHub reports it back. */
export type PullRef = z.output<typeof PullRefModel.schema>;
