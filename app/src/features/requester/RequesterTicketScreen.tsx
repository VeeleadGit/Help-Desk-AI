import * as React from 'react';
import type { ITicket } from '../../domain';
import { DefaultButton, EmptyState, formatDateTime, InlineMessage, type MessageKind, Page, PrimaryButton, Row, Rows, Surface, useAsync } from '../../components';
import { format, requesterStrings } from '../../loc';
import type { ITicketDetail } from '../../services/contracts';
import { useServices } from '../../shell/context';
import { RouteLink, useRouter } from '../../shell/router';
import { WayBack } from '../../shell/wayBack';
import { TicketDetailView } from '../ticketDetail';
import { FeedbackDialog } from './FeedbackDialog';
import { loadRecentTickets } from './loadTickets';
import { progressText, RequesterStatus } from './progress';
import { ReasonDialog } from './ReasonDialog';
import styles from './Requester.module.scss';
import { noticesFor, type TicketNotice } from './ticketNotices';
import { usePins } from './usePins';

type OpenDialog = { kind: 'reopen' | 'escalate' | 'close' | 'rate'; ticket: ITicket; refresh: () => void };

/** The requester's own ticket: the shared ticket view with reopen, escalate, close and rating. */
const RequesterTicketScreen: React.FC = () => {
  const services = useServices();
  const { params } = useRouter();
  const pins = usePins();
  const [dialog, setDialog] = React.useState<OpenDialog | undefined>();
  const [isReopeningSuggested, setIsReopeningSuggested] = React.useState(false);
  /** Counts the changes made here, so that the list beside the ticket shows the new status. */
  const [changes, setChanges] = React.useState(0);
  const back = <WayBack usual={{ to: '/tickets' }} />;
  const id = /^[1-9]\d{0,9}$/.test(params.id) ? Number(params.id) : undefined;
  React.useEffect(() => setIsReopeningSuggested(false), [id]);

  if (!id) {
    return <Page title={requesterStrings.myTickets} back={back}><EmptyState icon="Ticket" title={requesterStrings.ticketMissing} text="" /></Page>;
  }

  const done = (): void => {
    setDialog(undefined);
    setIsReopeningSuggested(false);
    setChanges(count => count + 1);
    services.reports.refresh();
    dialog?.refresh();
  };
  const isPinned = !!pins.ids && pins.ids.indexOf(id) >= 0;

  return (
    <div className={styles.withList}>
      <OtherTickets currentId={id} changes={changes} />
      <div>
        <TicketDetailView
          ticketId={id}
          back={back}
          renderCommands={({ ticket, actions }, refresh) => (
            <>
              {actions.canEscalate && (
                <DefaultButton iconProps={{ iconName: 'Up' }} text={requesterStrings.escalate} onClick={() => setDialog({ kind: 'escalate', ticket, refresh })} />
              )}
              {/* While the ticket is resolved, "Yes, it is solved" asks for the rating. */}
              {actions.canRate && !actions.canClose && (
                <DefaultButton iconProps={{ iconName: 'FavoriteStar' }} onClick={() => setDialog({ kind: 'rate', ticket, refresh })}
                  text={ticket.satisfactionScore ? requesterStrings.changeFeedback : requesterStrings.giveFeedback} />
              )}
              {pins.ids && (
                <DefaultButton iconProps={{ iconName: isPinned ? 'PinnedSolid' : 'Pin' }} disabled={pins.isBusy} onClick={() => pins.toggle(id)}
                  text={format(isPinned ? requesterStrings.unpin : requesterStrings.pin, ticket.number)} />
              )}
            </>
          )}
          renderNotices={(detail, refresh) => (
            <>
              <Notices detail={detail} isReopeningSuggested={isReopeningSuggested} onOpen={kind => setDialog({ kind, ticket: detail.ticket, refresh })} />
            </>
          )}
          onReplySent={({ ticket, actions }, html) => setIsReopeningSuggested(actions.canReopen && services.tickets.suggestsReopening(ticket, html))}
        />
        {dialog && (dialog.kind === 'reopen' || dialog.kind === 'escalate') && (
          <ReasonDialog kind={dialog.kind} ticket={dialog.ticket} onClose={() => setDialog(undefined)} onDone={done} />
        )}
        {dialog && (dialog.kind === 'close' || dialog.kind === 'rate') && (
          <FeedbackDialog isClosing={dialog.kind === 'close'} ticket={dialog.ticket} onClose={() => setDialog(undefined)} onDone={done} />
        )}
      </div>
    </div>
  );
};
export default RequesterTicketScreen;

/** The latest own tickets, to change between them. Only a help: hidden where there is no room, and silent when it cannot be read. */
const OtherTickets: React.FC<{ currentId: number; changes: number }> = ({ currentId, changes }) => {
  const services = useServices();
  const { data } = useAsync(() => loadRecentTickets(services, []), [services, currentId, changes]);
  return (
    <nav className={styles.otherTickets} aria-label={requesterStrings.otherTickets}>
      {!!data?.length && (
        <Surface>
          <Rows>
            {data.map(({ ticket }) => (
              <Row key={ticket.id} to={`/tickets/${ticket.id}`} title={ticket.title} text={progressText(ticket)} isCurrent={ticket.id === currentId}><RequesterStatus ticket={ticket} /></Row>
            ))}
          </Rows>
        </Surface>
      )}
    </nav>
  );
};

const noticeKind: Record<TicketNotice, MessageKind> = {
  pending: 'warning', resolved: 'success', reopenOver: 'info', closed: 'info', merged: 'info', confirmation: 'info', confirmationRefused: 'warning', linked: 'info', escalated: 'warning'
};

const Notices: React.FC<{ detail: ITicketDetail; isReopeningSuggested: boolean; onOpen: (kind: 'reopen' | 'close') => void }> = props => {
  const { detail: { ticket, actions, reopenUntil }, isReopeningSuggested, onOpen } = props;
  const text = (notice: TicketNotice): React.ReactNode => {
    switch (notice) {
      case 'pending': return requesterStrings.noticePending;
      case 'resolved': return `${requesterStrings.noticeResolved} ${format(requesterStrings.noticeResolvedUntil, formatDateTime(reopenUntil))}`;
      case 'reopenOver': return `${requesterStrings.noticeResolved} ${requesterStrings.noticeReopenOver}`;
      case 'closed': return requesterStrings.noticeClosed;
      case 'merged': return requesterStrings.noticeMerged;
      case 'confirmation': return requesterStrings.noticeConfirmation;
      case 'confirmationRefused': return format(requesterStrings.noticeConfirmationRefused, ticket.sourceTicketNumber ?? '');
      case 'linked': return requesterStrings.noticeLinked;
      case 'escalated': return requesterStrings.noticeEscalated;
    }
  };
  return (
    <>
      {isReopeningSuggested && actions.canReopen && (
        <InlineMessage kind="warning">
          {requesterStrings.noticeStillBroken}
          <div className={styles.noticeActions}><DefaultButton text={requesterStrings.reopen} onClick={() => onOpen('reopen')} /></div>
        </InlineMessage>
      )}
      {noticesFor(ticket, actions.canReopen).map(notice => (
        <InlineMessage key={notice} kind={noticeKind[notice]}>
          {text(notice)}
          {ticket.satisfactionScore && (notice === 'closed' || notice === 'merged') ? ` ${format(requesterStrings.yourRating, ticket.satisfactionScore)}` : ''}
          {(notice === 'resolved' || notice === 'reopenOver') && (
            <div className={styles.noticeActions}>
              {actions.canClose && <PrimaryButton text={requesterStrings.solved} onClick={() => onOpen('close')} />}
              {actions.canReopen && <DefaultButton text={requesterStrings.reopen} onClick={() => onOpen('reopen')} />}
              {notice === 'reopenOver' && <RouteLink to="/tickets/new">{requesterStrings.newTicket}</RouteLink>}
            </div>
          )}
        </InlineMessage>
      ))}
    </>
  );
};
