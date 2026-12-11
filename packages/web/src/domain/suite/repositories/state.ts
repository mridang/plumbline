/**
 * @packageDocumentation
 *
 * Repository for the server-side runs' issues and the webhook deliveries
 * already handled. Every read is scoped by the owner.
 */

import {
  and,
  asc,
  desc,
  eq,
  isNotNull,
  lt,
  lte,
  notInArray,
} from 'drizzle-orm';

import {
  configDisabledRepos,
  disabledRepos,
  domains,
} from '@/domain/db/schema';
import { suiteCheckIssues, suiteIssues, webhookDeliveries } from '../schema';
import type { IssueHistoryRepository } from './issue-history';
import type { Database } from '@/domain/db';

/** How long a delivery id is remembered, in milliseconds. */
const DELIVERY_MEMORY_MS = 7 * 24 * 60 * 60 * 1000;

/** A site found through GitHub, with the person it belongs to. */
export interface DueSite {
  readonly user_id: number;
  readonly host: string;
  readonly repo: string | null;
}

/**
 * What became of the issue of a check: open, closed by the app (the problem is
 * gone or the rules no longer ask for the check), closed by a person while the
 * problem was still there, or claimed by a delivery that is opening it.
 */
export type IssueState = 'open' | 'fixed' | 'dismissed' | 'opening';

/** The issue that tracks one check of one host, when one was opened. */
export interface StoredIssue {
  readonly number: number;
  readonly state: IssueState;
  /** A fingerprint of the problems it last reported. */
  readonly signature: string;
  /** How often the app reopened it after a person closed it. */
  readonly reopens: number;
}

/** A stored issue with the host and the check it is about. */
export interface IssueOfCheck extends StoredIssue {
  readonly host: string;
  readonly check: string;
}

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

/** How long a claim to open an issue holds, in milliseconds, before a delivery that died is forgotten. */
export const CLAIM_MS = 2 * 60 * 1000;

/** Reads and writes suite rows through one database. */
export class SuiteRepository {
  constructor(
    private readonly db: Database,
    private readonly issueHistory: IssueHistoryRepository,
  ) {}

  /**
   * Remember a delivery id. False when it was already remembered, which means
   * GitHub sent the delivery again. Ids older than a week are forgotten.
   */
  async claimDelivery(deliveryId: string, now = new Date()): Promise<boolean> {
    await this.db
      .delete(webhookDeliveries)
      .where(
        lt(
          webhookDeliveries.received_at,
          new Date(now.getTime() - DELIVERY_MEMORY_MS).toISOString(),
        ),
      );
    const claimed = await this.db
      .insert(webhookDeliveries)
      .values({ delivery_id: deliveryId, received_at: now.toISOString() })
      .onConflictDoNothing()
      .returning({ id: webhookDeliveries.delivery_id });
    return claimed.length > 0;
  }

  /**
   * The sites found through GitHub (those with a repository) that were last
   * checked before `cutoff` or never, the longest-waiting first. It reads the
   * few rows it returns: each domain keeps the time of its last check, in an
   * index of just these sites.
   */
  async dueSites(cutoff: string, limit: number): Promise<DueSite[]> {
    return this.db
      .select({
        user_id: domains.user_id,
        host: domains.host,
        repo: domains.repo,
      })
      .from(domains)
      .where(
        and(
          isNotNull(domains.repo),
          lt(domains.checked_at, cutoff),
          // A repository whose checks are off is never re-checked.
          notInArray(
            domains.repo,
            this.db.select({ repo: disabledRepos.repo }).from(disabledRepos),
          ),
          notInArray(
            domains.repo,
            this.db
              .select({ repo: configDisabledRepos.repo })
              .from(configDisabledRepos),
          ),
        ),
      )
      .orderBy(asc(domains.checked_at), asc(domains.host), asc(domains.user_id))
      .limit(limit);
  }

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
