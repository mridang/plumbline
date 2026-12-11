import { GlobMatcher } from '@/domain/modules/config';
import {
  PreviewBaseline,
  RunReportWriter,
  SuitePublisher,
} from '@/domain/suite';
import { graphOf } from './graph';
import type { Database } from '@/domain/db';

/**
 * The writer of run reports, built the way the suite builds it.
 *
 * @returns the writer
 */
export function reportWriter(): RunReportWriter {
  return new RunReportWriter(new PreviewBaseline(new GlobMatcher()));
}

/**
 * The publisher of a database's issues and check runs, built the way the suite builds it.
 *
 * @param db - the database
 * @returns the publisher
 */
export function publisherOf(db: Database): SuitePublisher {
  return new SuitePublisher(graphOf(db).suite.state, reportWriter());
}
