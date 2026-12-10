/** A finished check to report on a commit. */
export type CheckRun = Readonly<{
  /** The check's name. */
  name: string;
  /** The commit the check ran on. */
  head_sha: string;
  /** How the check came out. */
  conclusion: 'success' | 'failure' | 'neutral';
  /** Where the full result can be read. */
  details_url?: string;
  /** Our own id for the run (the report's), so it can be found from the check. */
  external_id?: string;
  /** What the check says about itself. */
  output: {
    /** The one-line headline. */
    title: string;
    /** What was found, in a few lines. */
    summary: string;
    /** The details, when there are more to say. */
    text?: string;
  };
}>;
