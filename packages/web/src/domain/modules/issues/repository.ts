/**
 * @packageDocumentation
 *
 * Repository for the issues the app opened on GitHub, one for each check of
 * each host of a repository.
 */

import { and, asc, eq, lte, desc, notInArray } from 'drizzle-orm';
import { suiteCheckIssues, suiteIssues, suiteIssueHistory } from './schema';
import { CLAIM_MS, ISSUES_LISTED } from './model';
import type { Database } from '@/lib/cloudflare';
import type {
  IssueHistoryState,
  IssueOfCheck,
  IssueRef,
  IssueState,
  StoredIssue,
} from './model';

/** The states a stored issue can have besides open. */
const STORED_STATES: readonly IssueState[] = ['fixed', 'dismissed', 'opening'];

/** A stored row as an issue; a state it does not know counts as open. */
function toIssue(row: typeof suiteCheckIssues.$inferSelect): IssueOfCheck {
  const state = STORED_STATES.find((known) => known === row.state) ?? 'open';
  return {
    number: row.number,
    state,
    signature: row.signature,
    reopens: row.reopens,
    host: row.host,
    check: row.check_id,
  };
}

/** Reads and writes the stored issues through one database. */
export class IssueRepository {
  /** How long a claim to open an issue holds, in milliseconds. */
  public readonly claimMs = CLAIM_MS;

  /**
   * Make the repository.
   *
   * @param db - the database the issues are kept in
   * @param issueHistory - records what happens to each issue
   */
  constructor(
    private readonly db: Database,
    private readonly issueHistory: IssueHistoryRepository,
  ) {}

  /** The issue that tracks one check of one host of a repository, if any. */
  async issueOf(
    repo: string,
    host: string,
    check: string,
  ): Promise<StoredIssue | undefined> {
    const [row] = await this.db
      .select()
      .from(suiteCheckIssues)
      .where(
        and(
          eq(suiteCheckIssues.repo, repo),
          eq(suiteCheckIssues.host, host),
          eq(suiteCheckIssues.check_id, check),
        ),
      );
    if (!row) {
      return undefined;
    }
    const found = toIssue(row);
    return {
      number: found.number,
      state: found.state,
      signature: found.signature,
      reopens: found.reopens,
    };
  }

  /** The issues of one host of a repository, whatever their state, by check. */
  async issuesOfHost(
    repo: string,
    host: string,
  ): Promise<Map<string, StoredIssue>> {
    const rows = await this.db
      .select()
      .from(suiteCheckIssues)
      .where(
        and(eq(suiteCheckIssues.repo, repo), eq(suiteCheckIssues.host, host)),
      );
    return new Map(rows.map((row) => [row.check_id, toIssue(row)]));
  }

  /** The issues of a repository that are open, with the host and check of each. */
  async openIssuesOf(repo: string): Promise<IssueOfCheck[]> {
    const rows = await this.db
      .select()
      .from(suiteCheckIssues)
      .where(
        and(
          eq(suiteCheckIssues.repo, repo),
          eq(suiteCheckIssues.state, 'open'),
        ),
      )
      .orderBy(asc(suiteCheckIssues.host), asc(suiteCheckIssues.check_id));
    return rows.map((row) => toIssue(row));
  }

  /** The issue of a repository with this number, with the host and check it is about. */
  async issueNumbered(
    repo: string,
    number: number,
  ): Promise<IssueOfCheck | undefined> {
    const [row] = await this.db
      .select()
      .from(suiteCheckIssues)
      .where(
        and(
          eq(suiteCheckIssues.repo, repo),
          eq(suiteCheckIssues.number, number),
        ),
      );
    return row && toIssue(row);
  }

  /**
   * Remember the issue that tracks a check of a host, replacing an earlier one
   * (the earlier one stays in the issue history).
   */
  async saveIssue(
    repo: string,
    host: string,
    check: string,
    issue: StoredIssue,
  ): Promise<void> {
    const values = {
      number: issue.number,
      state: issue.state,
      signature: issue.signature,
      reopens: issue.reopens,
    };
    await this.db
      .insert(suiteCheckIssues)
      .values({ repo, host, check_id: check, ...values })
      .onConflictDoUpdate({
        target: [
          suiteCheckIssues.repo,
          suiteCheckIssues.host,
          suiteCheckIssues.check_id,
        ],
        set: values,
      });
    await this.issueHistory.recordIssue(repo, host, check, issue);
  }

  /** Forget the issue of a repository with this number (it was deleted). */
  async forgetIssue(repo: string, number: number): Promise<void> {
    await this.db
      .delete(suiteCheckIssues)
      .where(
        and(
          eq(suiteCheckIssues.repo, repo),
          eq(suiteCheckIssues.number, number),
        ),
      );
    await this.db
      .delete(suiteIssues)
      .where(and(eq(suiteIssues.repo, repo), eq(suiteIssues.number, number)));
    await this.issueHistory.markIssueDeleted(repo, number);
  }

  /**
   * Claims the right to open the issue of a check of a host. True for the one
   * delivery that gets it; false when the check already has an issue, or another
   * delivery is opening it. A claim as old as {@link CLAIM_MS} or older was left
   * by a delivery that never finished and is taken over.
   */
  async claimNewIssue(
    repo: string,
    host: string,
    check: string,
    now = new Date(),
  ): Promise<boolean> {
    await this.db
      .delete(suiteCheckIssues)
      .where(
        and(
          eq(suiteCheckIssues.repo, repo),
          eq(suiteCheckIssues.host, host),
          eq(suiteCheckIssues.check_id, check),
          eq(suiteCheckIssues.state, 'opening'),
          lte(
            suiteCheckIssues.signature,
            new Date(now.getTime() - CLAIM_MS).toISOString(),
          ),
        ),
      );
    const claimed = await this.db
      .insert(suiteCheckIssues)
      .values({
        repo,
        host,
        check_id: check,
        number: 0,
        state: 'opening',
        signature: now.toISOString(),
      })
      .onConflictDoNothing()
      .returning({ number: suiteCheckIssues.number });
    return claimed.length > 0;
  }

  /** Gives up a claim to open an issue (opening it failed). */
  async releaseIssueClaim(
    repo: string,
    host: string,
    check: string,
  ): Promise<void> {
    await this.db
      .delete(suiteCheckIssues)
      .where(
        and(
          eq(suiteCheckIssues.repo, repo),
          eq(suiteCheckIssues.host, host),
          eq(suiteCheckIssues.check_id, check),
          eq(suiteCheckIssues.state, 'opening'),
        ),
      );
  }

  /** The issues of the old kind of a repository, one for each host that has one. */
  async legacyIssuesOf(
    repo: string,
  ): Promise<{ host: string; number: number; state: string }[]> {
    return this.db
      .select({
        host: suiteIssues.host,
        number: suiteIssues.number,
        state: suiteIssues.state,
      })
      .from(suiteIssues)
      .where(eq(suiteIssues.repo, repo));
  }

  /**
   * The issue of the old kind, one for all of a host's problems, if it has one.
   * Only the issues of the old kind are read here; each is closed and forgotten
   * the first time its host is checked under one issue per check.
   */
  async legacyIssueOf(
    repo: string,
    host: string,
  ): Promise<{ number: number; state: string } | undefined> {
    const [row] = await this.db
      .select({ number: suiteIssues.number, state: suiteIssues.state })
      .from(suiteIssues)
      .where(and(eq(suiteIssues.repo, repo), eq(suiteIssues.host, host)));
    return row;
  }

  /** Forgets the issue of the old kind of a host, and marks it replaced in the history. */
  async retireLegacyIssue(
    repo: string,
    host: string,
    number: number,
  ): Promise<void> {
    await this.db
      .delete(suiteIssues)
      .where(and(eq(suiteIssues.repo, repo), eq(suiteIssues.host, host)));
    await this.issueHistory.markIssueReplaced(repo, number);
  }
}

/** The states whose issues are not listed. */
const NOT_LISTED: IssueHistoryState[] = ['deleted', 'replaced'];

/** A stored list of check ids, or none when it is not a list of strings. */
function checksOf(raw: string): string[] {
  try {
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value)
      ? value.filter((id): id is string => typeof id === 'string')
      : [];
  } catch {
    return [];
  }
}

/** Reads and writes issue history rows through one database. */
export class IssueHistoryRepository {
  /**
   * Make the repository.
   *
   * @param db - the database the history is kept in
   */
  constructor(private readonly db: Database) {}

  /**
   * Records the issue that tracks one check of a site: the first time adds it
   * (opened now), a later one updates how it stands. A claim that is not an issue
   * yet (number 0) is not recorded.
   */
  async recordIssue(
    repo: string,
    host: string,
    check: string,
    issue: Readonly<{ number: number; state: string }>,
    now = new Date(),
  ): Promise<void> {
    if (issue.number <= 0 || issue.state === 'opening') {
      return;
    }
    await this.db
      .insert(suiteIssueHistory)
      .values({
        repo,
        host,
        number: issue.number,
        state: issue.state,
        opened_at: now.toISOString(),
        checks: JSON.stringify([check]),
        check_id: check,
      })
      .onConflictDoUpdate({
        target: [
          suiteIssueHistory.repo,
          suiteIssueHistory.host,
          suiteIssueHistory.number,
        ],
        set: { state: issue.state },
      });
  }

  /** Marks an issue of the old kind (one per site) as replaced; its row stays but is not listed. */
  async markIssueReplaced(repo: string, number: number): Promise<void> {
    await this.db
      .update(suiteIssueHistory)
      .set({ state: 'replaced' })
      .where(
        and(
          eq(suiteIssueHistory.repo, repo),
          eq(suiteIssueHistory.number, number),
        ),
      );
  }

  /** Marks an issue of a repository as gone from GitHub; its row stays. */
  async markIssueDeleted(repo: string, number: number): Promise<void> {
    await this.db
      .update(suiteIssueHistory)
      .set({ state: 'deleted' })
      .where(
        and(
          eq(suiteIssueHistory.repo, repo),
          eq(suiteIssueHistory.number, number),
        ),
      );
  }

  /** The issues of a site, newest first, without the ones deleted on GitHub or replaced. */
  async issuesOf(repo: string, host: string): Promise<IssueRef[]> {
    const rows = await this.db
      .select({
        number: suiteIssueHistory.number,
        state: suiteIssueHistory.state,
        opened_at: suiteIssueHistory.opened_at,
        checks: suiteIssueHistory.checks,
        check_id: suiteIssueHistory.check_id,
      })
      .from(suiteIssueHistory)
      .where(
        and(
          eq(suiteIssueHistory.repo, repo),
          eq(suiteIssueHistory.host, host),
          notInArray(suiteIssueHistory.state, NOT_LISTED),
        ),
      )
      .orderBy(
        desc(suiteIssueHistory.opened_at),
        desc(suiteIssueHistory.number),
      )
      .limit(ISSUES_LISTED);
    return rows.map((row) => ({
      number: row.number,
      state:
        row.state === 'fixed' || row.state === 'dismissed' ? row.state : 'open',
      opened_at: row.opened_at,
      checks: row.check_id === '' ? checksOf(row.checks) : [row.check_id],
    }));
  }
}
