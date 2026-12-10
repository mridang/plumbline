/* eslint-disable tailwindcss/no-custom-classname -- the widget's classes are defined in src/domain/mcp/apps/styles.ts and injected at build; the plugin only reads a CSS entry, and the lint config cannot be changed here */

/**
 * @packageDocumentation
 *
 * The plumbline domain list, an MCP Apps View rendered when `list_domains`
 * runs. Each domain shows how many checks run for it and how its newest scan
 * went. Tapping one asks the assistant for its newest report (a follow-up turn
 * that fires `get_report`, which renders the report View); a host that offers
 * no way to message the chat but does run tools gets the report fetched and
 * shown right here instead.
 */

import { useCallback, useState } from 'react';

import { intl } from '@/utils/intl';
import { safeHttpUrl } from '../../apps/follow-up';
import { openReportPrompt } from '../../apps/open-report';
import { isDomainListData, isReportData } from '../../apps/guards';
import { ReportCard } from '../get-report/view';
import { Announcer, LoadingCard, MessageCard } from '../../apps/status-panels';
import { STYLES } from '../../apps/styles';
import { useWidgetData } from '../../apps/use-widget-data';
import type { ReactElement } from 'react';
import type { WidgetBridge } from '../../apps/use-widget-data';
import type { ViewState } from '../../apps/view-state';
import type {
  DomainListData,
  DomainListItem,
  ReportData,
} from '../../ui-types';

/** How a domain's newest scan went, in a few words. */
export function latestLine(item: Readonly<DomainListItem>): string {
  const { latest } = item;
  if (!latest) {
    return 'Not scanned yet';
  }
  return `${latest.failed} failed · ${latest.warned} warned · ${latest.passed} passed`;
}

/** The domains as a list of tiles. */
function DomainTiles({
  data,
  pendingId,
  onOpen,
}: Readonly<{
  data: DomainListData;
  pendingId: string | undefined;
  onOpen: (item: DomainListItem) => void;
}>): ReactElement {
  const count = intl.countOf(data.domains.length, 'domain');
  return (
    <>
      <div className="list-head">
        <h1>Your domains</h1>
        <span className="count">{count}</span>
      </div>
      {data.domains.length === 0 ? (
        <p className="empty">No domains yet. Ask to add one.</p>
      ) : (
        <ul className="grid">
          {data.domains.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                className="tile"
                aria-busy={pendingId === item.id ? 'true' : undefined}
                onClick={() => onOpen(item)}
              >
                <span className="name">
                  {item.host}
                  <span className="sub">
                    {item.checks} of {data.total_checks} checks ·{' '}
                    {latestLine(item)}
                  </span>
                </span>
                <span className="arrow" aria-hidden="true">
                  ›
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/** What the list screen shows besides the data. */
interface ListScreenProps {
  readonly state: ViewState<DomainListData>;
  readonly pendingId: string | undefined;
  readonly notice: string | undefined;
  readonly detail: ReportData | undefined;
  readonly onOpen: (item: DomainListItem) => void;
  readonly onBack: () => void;
  readonly onOpenLink: ((url: string) => void) | undefined;
}

/** What the screen shows for each state of the data. */
export function DomainListScreen({
  state,
  pendingId,
  notice,
  detail,
  onOpen,
  onBack,
  onOpenLink,
}: Readonly<ListScreenProps>): ReactElement {
  const body = (() => {
    if (detail) {
      return (
        <>
          <div className="toolbar wrap">
            <button type="button" className="btn ghost" onClick={onBack}>
              Back
            </button>
          </div>
          <ReportCard data={detail} onOpenLink={onOpenLink} />
        </>
      );
    }
    switch (state.phase) {
      case 'connecting':
      case 'waiting': {
        return <LoadingCard noun="your domains" />;
      }
      case 'failed': {
        return <MessageCard reason={state.reason} message={state.message} />;
      }
      default: {
        const link = safeHttpUrl(state.data.link);
        return (
          <div className="wrap">
            <DomainTiles
              data={state.data}
              pendingId={pendingId}
              onOpen={onOpen}
            />
            {link && onOpenLink ? (
              <div className="more-row">
                <button
                  type="button"
                  className="link"
                  onClick={() => onOpenLink(link)}
                >
                  Manage domains in Plumbline
                </button>
              </div>
            ) : null}
            {notice ? (
              <output className="status-line" style={{ display: 'block' }}>
                {notice}
              </output>
            ) : null}
          </div>
        );
      }
    }
  })();
  return (
    <>
      <style>{STYLES}</style>
      <Announcer
        message={
          state.phase === 'ready'
            ? `${intl.countOf(state.data.domains.length, 'domain')} loaded`
            : ''
        }
      />
      {body}
    </>
  );
}

/**
 * Open a domain's newest report: ask the assistant for it, or, when the host
 * takes no messages but runs tools, fetch it and show it in place. Resolves to
 * the report to show here, a notice to show instead, or nothing (the
 * assistant took the request).
 */
export async function openReport(
  item: Readonly<DomainListItem>,
  bridge: Pick<
    WidgetBridge<DomainListData>,
    'sendFollowUp' | 'canCallTools' | 'callTool'
  >,
): Promise<{ readonly report?: ReportData; readonly notice?: string }> {
  const prompt = openReportPrompt(item.host);
  if (prompt && (await bridge.sendFollowUp(prompt))) {
    return {};
  }
  if (!bridge.canCallTools) {
    return { notice: `Ask the assistant for the report on ${item.host}.` };
  }
  const outcome = await bridge.callTool(
    'get_report',
    { domain: item.host },
    isReportData,
  );
  return outcome.kind === 'data'
    ? { report: outcome.data }
    : { notice: outcome.text };
}

/** The View: connects to the host and draws the domain list. */
export function View(): ReactElement {
  const bridge = useWidgetData('plumbline-domain-list', isDomainListData);
  const [pendingId, setPendingId] = useState<string | undefined>();
  const [notice, setNotice] = useState<string | undefined>();
  const [detail, setDetail] = useState<ReportData | undefined>();
  const { sendFollowUp, canCallTools, callTool, state, openLink } = bridge;

  const open = useCallback(
    async (item: DomainListItem) => {
      setPendingId(item.id);
      setNotice(undefined);
      const result: { readonly report?: ReportData; readonly notice?: string } =
        await openReport(item, { sendFollowUp, canCallTools, callTool }).catch(
          () => ({ notice: 'That did not work. Try again.' }),
        );
      setPendingId(undefined);
      setNotice(result.notice);
      setDetail(result.report);
    },
    [sendFollowUp, canCallTools, callTool],
  );

  return (
    <DomainListScreen
      state={state}
      pendingId={pendingId}
      notice={notice}
      detail={detail}
      onOpen={(item) => {
        void open(item);
      }}
      onBack={() => setDetail(undefined)}
      onOpenLink={openLink}
    />
  );
}

/* eslint-enable tailwindcss/no-custom-classname -- the classes above come from src/domain/mcp/apps/styles.ts. */
