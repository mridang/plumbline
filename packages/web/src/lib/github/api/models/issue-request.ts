/** An issue to open. */
export type NewIssue = Readonly<{
  /** The issue's title. */
  title: string;
  /** The issue's text. */
  body: string;
  /** The labels to put on it. */
  labels?: string[];
}>;

/** A change to an issue: its text, or whether it is open. */
export type IssueChange = Readonly<{
  /** The new title. */
  title?: string;
  /** The new text. */
  body?: string;
  /** Whether the issue is open. */
  state?: 'open' | 'closed';
  /** Why it was closed or reopened. */
  state_reason?: 'completed' | 'not_planned' | 'reopened';
}>;
