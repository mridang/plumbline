import { z } from 'zod';
import { Model } from '@/lib/core';

/** An issue as GitHub reports it back, as a model. */
export class IssueRefModel extends Model({
  number: z.number(),
  state: z.string(),
}) {}

/** An issue as GitHub reports it back. */
export type IssueRef = z.output<typeof IssueRefModel.schema>;
