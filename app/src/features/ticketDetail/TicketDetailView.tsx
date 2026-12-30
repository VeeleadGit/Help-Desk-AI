import { Icon, Pivot, PivotItem } from '@fluentui/react';
import * as React from 'react';
import { EmptyState, ErrorMessage, formatDateTime, InlineMessage, Loading, Page, RichText, Segments, statusText, useAction } from '../../components';
import type { AppError, IConversationEntry, ITicket } from '../../domain';
import { format, ticketDetailStrings as strings } from '../../loc';
import type { ITicketDetail } from '../../services/contracts';
import { useApp } from '../../shell/context';
import { RouteLink } from '../../shell/router';
import { type ConversationFilter, countNewEntries, listFiles } from './entries';
import { Conversation } from './Conversation';
import { Facts } from './Facts';
import { FilesPanel } from './FilesPanel';
import { HistoryPanel } from './HistoryPanel';
import { LinkedPanel } from './LinkedPanel';
import { ReplyBox } from './ReplyBox';
import { SlaTrail } from './SlaTrail';
import styles from './TicketDetail.module.scss';
import { useFocusReturn } from './useFocusReturn';
import { type ILoadedTicket, useTicket } from './useTicket';

export interface ITicketDetailViewProps {
  ticketId: number;
  /** Link back to a list. */
  back?: React.ReactNode;
  /** Buttons beside the title. `refresh` reads the ticket again. */
  renderCommands?: (detail: ITicketDetail, refresh: () => void) => React.ReactNode;
  /** Messages above the ticket. */
  renderNotices?: (detail: ITicketDetail, refresh: () => void) => React.ReactNode;
  /** After a public reply was saved. */
  onReplySent?: (detail: ITicketDetail, html: string) => void;
  /** Staff: "Resolved" was chosen as the status after a reply. Without it the status is not offered. */
  onResolve?: (detail: ITicketDetail, html: string) => void;
}

type Tab = 'conversation' | 'files' | 'linked' | 'history';

/**
 * One ticket for every role: facts, description, conversation, files and reply box. Staff also see internal notes, linked
 * tickets and history. What is possible comes from `detail.actions`; the services check it again.
 */
export const TicketDetailView: React.FC<ITicketDetailViewProps> = ({ ticketId, back, renderCommands, renderNotices, onReplySent, onResolve }) => {
  const state = useTicket(ticketId);
  const { data, error, reload } = state;
  // A failed read also ends an action, and shows its error instead of new values.
  const focus = useFocusReturn(state.isLoading ? undefined : data ?? error);
  const refresh = (): void => {
    focus.expectChange();
    reload();
  };
  const ticket = data?.detail.ticket;
  const isMissing = error?.code === 'not_found' || !(ticketId > 0);
  // One page for both states: its title has the focus while the ticket is read, and must not be replaced then.
  return (
    <div ref={focus.container} onFocus={focus.onFocus} className={styles.frame}>
      <Page isFill back={back} commands={data && renderCommands?.(data.detail, refresh)}
        title={ticket ? format(strings.title, ticket.number, ticket.title) : ticketId > 0 ? format(strings.loadingTitle, ticketId) : strings.routeTitle}
        subtitle={ticket && format(strings.subtitle, formatDateTime(ticket.createdAt), ticket.createdBy.name || ticket.requester.name)}>
        {data ? (
          <LoadedTicket data={data} error={error} isLoading={state.isLoading} refresh={refresh} renderNotices={renderNotices} onReplySent={onReplySent}
            onResolve={onResolve} />
        ) : isMissing ? <EmptyState icon="PageRemove" title={strings.notFoundTitle} text={strings.notFoundText} />
          : error ? <ErrorMessage error={error} onRetry={reload} /> : <Loading label={strings.loading} shape="page" />}
      </Page>
    </div>
  );
};

const LoadedTicket: React.FC<Pick<ITicketDetailViewProps, 'renderNotices' | 'onReplySent' | 'onResolve'> & {
  data: ILoadedTicket;
  error: AppError | undefined;
  isLoading: boolean;
  refresh: () => void;
}> = ({ data, error, isLoading, refresh, renderNotices, onReplySent, onResolve }) => {
  const { services, role, user } = useApp();
  const { detail, entries } = data;
  const { ticket } = detail;
  const isStaff = role !== 'requester';
  const [tab, setTab] = React.useState<Tab>('conversation');
  const [filter, setFilter] = React.useState<ConversationFilter>('all');
  const [visited, setVisited] = React.useState<Tab[]>(['conversation']);
  const { isBusy, run } = useAction();
  const news = useNews(entries, user.person.email);
  const files = listFiles(detail.attachments, entries);

  const flag = (entry: IConversationEntry, flags: { isImportant?: boolean; isUrgent?: boolean }): void => {
    run(() => services.tickets.flagEntry(ticket.id, entry.id, flags), { success: strings.flagged, onSuccess: refresh }).catch(() => undefined);
  };
  const panel = (key: Tab, content: React.ReactNode): React.ReactNode => (
    // Panels stay on the page after the first visit, so that typed text and chosen files are kept.
    <div role="tabpanel" id={`hd-panel-${key}`} aria-labelledby={`hd-tab-${key}`} hidden={tab !== key}>
      {visited.indexOf(key) >= 0 && content}
    </div>
  );

  const open = (next: Tab): void => {
    setTab(next);
    setVisited(list => (list.indexOf(next) >= 0 ? list : [...list, next]));
  };

  return (
    <>
      {error && <ErrorMessage error={error} onRetry={refresh} />}
      <StageTrack status={ticket.status} isAssigned={!!ticket.assignedAgent} />
      <div role="status" className={styles.visuallyHidden}>
        {news > 0 && (news === 1 ? strings.newMessage : format(strings.newMessages, news))}
      </div>
      {isStaff && <StaffNotices detail={detail} />}
      {renderNotices?.(detail, refresh)}
      <div className={styles.layout} aria-busy={isLoading}>
        <div className={styles.side}>
          {isStaff && <SlaTrail detail={detail} onShowAll={() => open('history')} />}
          <Facts detail={detail} isStaff={isStaff} />
        </div>
        <div className={styles.main}>
          <div className={styles.tabLine}>
          <Pivot aria-label={strings.tabs} headersOnly selectedKey={tab} getTabId={key => `hd-tab-${key}`} styles={{ root: { display: 'flex', flexWrap: 'wrap' } }}
            onLinkClick={item => item && open(item.props.itemKey as Tab)}>
            <PivotItem itemKey="conversation" headerText={strings.tabConversation} itemCount={entries.filter(entry => entry.kind === 'reply').length} />
            <PivotItem itemKey="files" headerText={strings.tabFiles} itemCount={files.length} />
            {isStaff && <PivotItem itemKey="linked" headerText={strings.tabLinked} itemCount={detail.linked.length} />}
            {isStaff && <PivotItem itemKey="history" headerText={strings.tabHistory} />}
          </Pivot>
            {tab === 'conversation' && isStaff && entries.some(entry => entry.visibility === 'internal') && (
              <Segments<ConversationFilter> label={strings.conversationFilter} value={filter} onChange={setFilter} options={[
                { key: 'all', text: strings.showAll }, { key: 'replies', text: strings.showReplies }, { key: 'notes', text: strings.showNotes }
              ]} />
            )}
          </div>
          {panel('conversation', (
            <>
              <Results detail={detail} isStaff={isStaff} />
              <Conversation entries={entries} isStaff={isStaff} filter={filter}
                opening={{ name: ticket.requester.name, at: ticket.createdAt, html: ticket.descriptionHtml }} onFlag={isStaff && !detail.primary ? flag : undefined} isBusy={isBusy} />
              <ReplyBox detail={detail} isStaff={isStaff} onSaved={refresh} onReplySent={html => onReplySent?.(detail, html)}
                onResolve={onResolve && detail.actions.canResolve ? html => onResolve(detail, html) : undefined} />
            </>
          ))}
          {panel('files', <FilesPanel ticketId={ticket.id} files={files} canAdd={detail.actions.canReply} isStaff={isStaff} onSaved={refresh} />)}
          {isStaff && panel('linked', <LinkedPanel detail={detail} onChanged={refresh} />)}
          {isStaff && panel('history', <HistoryPanel ticketId={ticket.id} version={ticket.etag} />)}
        </div>
      </div>
    </>
  );
};

/** Number of entries by other people that came with the last refresh. */
function useNews(entries: readonly IConversationEntry[], ownEmail: string): number {
  const previous = React.useRef<readonly IConversationEntry[] | undefined>(undefined);
  const [count, setCount] = React.useState(0);
  React.useEffect(() => {
    if (previous.current !== entries) {
      setCount(countNewEntries(previous.current, entries, ownEmail));
      previous.current = entries;
    }
  }, [entries, ownEmail]);
  return count;
}

/** Above the chat: what the assistant had said, the solution, and what the requester thinks of it. */
const Results: React.FC<{ detail: ITicketDetail; isStaff: boolean }> = ({ detail, isStaff }) => {
  const { ticket } = detail;
  return (
    <>
      {isStaff && ticket.aiAnswerShown && ticket.aiAnswerText && (
        <details className={styles.assistant}>
          <summary>{strings.assistantAnswer}</summary>
          <p className={styles.meta}>{strings.assistantAnswerHint}</p>
          <div className={styles.plainText}>{ticket.aiAnswerText}</div>
        </details>
      )}
      {ticket.resolutionHtml && (ticket.status === 'Resolved' || ticket.status === 'Closed' || ticket.status === 'Merged') && (
        <section className={styles.resolution} aria-labelledby="hd-resolution-title">
          <h2 id="hd-resolution-title" className={styles.factsTitle}>{strings.resolution}</h2>
          <RichText html={ticket.resolutionHtml} />
        </section>
      )}
      {(!!ticket.satisfactionScore || ticket.satisfactionComment) && (
        <section className={styles.description} aria-labelledby="hd-feedback-title">
          <h2 id="hd-feedback-title" className={styles.factsTitle}>{strings.feedback}</h2>
          {!!ticket.satisfactionScore && <p>{format(strings.scoreOf, ticket.satisfactionScore)}</p>}
          {ticket.satisfactionComment && <p className={styles.plainText}>{ticket.satisfactionComment}</p>}
        </section>
      )}
    </>
  );
};

const StaffNotices: React.FC<{ detail: ITicketDetail }> = ({ detail }) => {
  const { primary, requesterChanges } = detail;
  return (
    <>
      {primary && (
        <InlineMessage kind="info">
          {format(strings.linkedTo, primary.ticket.number)}{' '}
          <RouteLink to={`/tickets/${primary.ticket.id}`}>{format(strings.linkedOpenMain, primary.ticket.number)}</RouteLink>
        </InlineMessage>
      )}
      {detail.unprovenRequester && (
        <InlineMessage kind="warning">{format(strings.requesterUnproven, detail.unprovenRequester.name, detail.ticket.createdBy.name)}</InlineMessage>
      )}
      {requesterChanges.length > 0 && (
        <InlineMessage kind="warning">
          {strings.requesterChanged}
          <ul className={styles.changes}>
            {requesterChanges.map((change, index) => (
              <li key={index}>{format(strings.requesterChange, change.field, change.oldValue, change.newValue, formatDateTime(change.at))}</li>
            ))}
          </ul>
        </InlineMessage>
      )}
    </>
  );
};

const STAGES = ['New', 'Assigned', 'InProgress', 'Resolved', 'Closed'] as const;

/** The usual way of a ticket, with the current step marked. "Pending" and "Escalated" are work in progress. */
const StageTrack: React.FC<{ status: ITicket['status']; isAssigned: boolean }> = ({ status, isAssigned }) => {
  const current = STAGES.indexOf(status === 'Pending' || status === 'Escalated' ? 'InProgress' : status as typeof STAGES[number]);
  // Merged and spam tickets have left this way.
  return current < 0 ? null : (
    <ol className={styles.stages} aria-label={strings.progressLabel}>
      {STAGES.map((stage, index) => {
        // An escalated ticket can still wait for its agent.
        const isDone = index < current && (stage !== 'Assigned' || isAssigned);
        return (
          <li key={stage} className={isDone ? styles.stageDone : index === current ? styles.stageNow : ''} aria-current={index === current ? 'step' : undefined}>
            {isDone && <Icon iconName="Accept" aria-hidden />}
            {statusText(index === current ? status : stage)}
          </li>
        );
      })}
    </ol>
  );
};
