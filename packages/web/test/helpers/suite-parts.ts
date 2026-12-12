import { CheckCatalogue } from '@/domain/modules/checks';
import { GlobMatcher } from '@/domain/modules/config';
import { RunReportWriter } from '@/domain/modules/issues';
import { PreviewBaseline } from '@/domain/modules/reports';
import { graphOf } from './graph';
import type { CheckLookup, SuitePublisher } from '@/domain/modules/issues';
import type { Database } from '@/domain/db';

const checkCatalogue = new CheckCatalogue();

/** The checks of the catalogue, as the app gives them to the issues module. */
export const checkLookup: CheckLookup = {
  lookup: (id) => checkCatalogue.findCheck(id),
  has: (id) => checkCatalogue.isCheckId(id),
};

/**
 * The writer of run reports, built the way the app builds it.
 *
 * @returns the writer
 */
export function reportWriter(): RunReportWriter {
  return new RunReportWriter(
    new PreviewBaseline(new GlobMatcher()),
    checkLookup,
  );
}

/**
 * The publisher of a database's issues and check runs, the one the app uses.
 *
 * @param db - the database
 * @returns the publisher
 */
export function publisherOf(db: Database): SuitePublisher {
  return graphOf(db).issues.publisher;
}
