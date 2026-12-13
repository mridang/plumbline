import { CheckCatalogue } from '@/domain/modules/checks';
import { GlobMatcher } from '@/domain/modules/globs';
import { CheckRunText, ReportText } from '@/domain/modules/wording';
import { GitHubCalls } from '@/domain/modules/closing';
import { IssueReopener } from '@/domain/modules/reopening';
import { PreviewBaseline } from '@/domain/modules/findings';
import { graphOf } from './graph';
import type { CheckLookup } from '@/domain/modules/wording';
import type { SuitePublisher } from '@/domain/modules/publishing';
import type { IssuePublisher } from '@/domain/modules/following';
import type { Database } from '@/domain/db';

const checkCatalogue = new CheckCatalogue();

/** The checks of the catalogue, as the app gives them to the issues module. */
export const checkLookup: CheckLookup = {
  lookup: (id) => checkCatalogue.findCheck(id),
  has: (id) => checkCatalogue.isCheckId(id),
};

/**
 * The writer of check runs, built the way the app builds it.
 *
 * @returns the writer
 */
export function reportWriter(): CheckRunText {
  return new CheckRunText(
    new PreviewBaseline(new GlobMatcher()),
    checkLookup,
    new ReportText(),
  );
}

/**
 * The publisher of a database's issues and check runs, the one the app uses.
 *
 * @param db - the database
 * @returns the publisher
 */
export function publisherOf(db: Database): SuitePublisher {
  return graphOf(db).publishing;
}

/**
 * The publisher the following module reopens and closes issues through, built
 * the way the app builds it: the reopener and the publisher, behind one port.
 *
 * @param db - the database
 * @returns the issue publisher
 */
export function issuePublisherOf(db: Database): IssuePublisher {
  const graph = graphOf(db);
  const reopener = new IssueReopener(
    graph.issues.state,
    graph.narrative,
    new GitHubCalls(),
  );
  return {
    reopenIssue: async (api, input) => reopener.reopenIssue(api, input),
    closeUndeployed: async (api, input) =>
      graph.publishing.closeUndeployed(api, input),
    pauseBetweenWrites: async () => graph.publishing.pauseBetweenWrites(),
  };
}
