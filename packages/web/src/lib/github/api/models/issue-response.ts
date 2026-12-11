import { z } from 'zod';

/** An issue as GitHub reports it back. */
export const IssueSchema = z.object({ number: z.number(), state: z.string() });

/** An issue as GitHub reports it back. */
export type IssueRef = z.infer<typeof IssueSchema>;
