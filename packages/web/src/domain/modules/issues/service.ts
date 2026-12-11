/**
 * @packageDocumentation
 *
 * The issues module's service: the stored issues and their history, the words
 * of a run on GitHub, and what puts them there.
 */

import { RunDispatcher } from './dispatcher';
import { IssueEventHandler } from './events';
import { IssueHistoryRepository } from './history';
import { RepoPauser } from './pauser';
import { SuitePublisher } from './publisher';
import { RunReportWriter } from './report-writer';
import { IssueRepository } from './state';
import type { Database } from '@/lib/cloudflare';
import type { IssuesPorts } from './ports';

/** The GitHub issues and check runs a run of the checks leaves. */
export class IssuesService {
  /** The issue of each check of each host. */
  public readonly state: IssueRepository;
  /** What was said of each issue over time. */
  public readonly history: IssueHistoryRepository;
  /** Writes the texts GitHub is given for a run. */
  public readonly report: RunReportWriter;
  /** Puts a run's findings on GitHub as issues and check runs. */
  public readonly publisher: SuitePublisher;
  /** Sends the events of a run to the repository's workflows. */
  public readonly dispatcher: RunDispatcher;
  /** Follows what people do to the issues the app opened. */
  public readonly events: IssueEventHandler;
  /** Turns the checks of a repository off and closes its issues. */
  public readonly pauser: RepoPauser;

  /**
   * Make the service.
   *
   * @param db - the database the issues are kept in
   * @param ports - what the module needs from outside it
   */
  public constructor(db: Database, ports: IssuesPorts) {
    this.history = new IssueHistoryRepository(db);
    this.state = new IssueRepository(db, this.history);
    this.report = new RunReportWriter(ports.comparisons, ports.checks);
    this.publisher = new SuitePublisher(this.state, this.report, ports.checks);
    this.dispatcher = new RunDispatcher(this.report);
    this.events = new IssueEventHandler(
      ports.disabled,
      this.state,
      this.publisher,
    );
    this.pauser = new RepoPauser(
      ports.disabled,
      ports.github,
      this.publisher,
      ports.background,
    );
  }
}
