/**
 * @packageDocumentation
 *
 * The store of the issues the app opened: which issue tracks which check of
 * which host and what became of it, and what was said of each issue over
 * time. Opening, updating and closing the issues on GitHub is the publishing
 * module's job; this one only remembers.
 */

import { IssueHistoryRepository, IssueRepository } from './repository';
import type { Database } from '@/lib/cloudflare';

/** The issues the app has opened, and their history. */
export class IssuesService {
  /** The issue of each check of each host. */
  public readonly state: IssueRepository;
  /** What was said of each issue over time. */
  public readonly history: IssueHistoryRepository;

  /**
   * Make the service.
   *
   * @param db - the database the issues are kept in
   */
  public constructor(db: Database) {
    this.history = new IssueHistoryRepository(db);
    this.state = new IssueRepository(db, this.history);
  }
}
