import * as React from 'react';
import {
  Badge, DataTable, DefaultButton, EmptyState, ErrorMessage, formatDate, FormButtons, type IColumn, Modal, PrimaryButton, RichTextEditor,
  StatusBadge, TicketName, useAction, useMessages
} from '../../components';
import type { ITicket, ITicketLink } from '../../domain';
import { format, sharedStrings, ticketDetailStrings as strings } from '../../loc';
import type { ITicketDetail } from '../../services/contracts';
import { useServices } from '../../shell/context';
import { useDialogAction } from './useDialogAction';

/** Copies the address of the confirmation, or shows it when the browser refuses. */
export function useConfirmationLink(ticket: ITicket): { copy: () => void; isBusy: boolean } {
  const services = useServices();
  const messages = useMessages();
  const { isBusy, run } = useAction();
  return {
    isBusy,
    copy: () => {
      run(async () => {
        const address = await services.tickets.getConfirmationLink(ticket);
        try {
          await navigator.clipboard.writeText(address);
          messages.show({ kind: 'success', text: strings.linkCopied });
        } catch {
          messages.show({ kind: 'warning', text: format(strings.linkCopyFailed, address) });
        }
      }).catch(() => undefined);
    }
  };
}

type LinkRow = { link: ITicketLink; ticket?: ITicket };

/** Tickets of other people that follow this one. Staff only. */
export const LinkedPanel: React.FC<{ detail: ITicketDetail; onChanged: () => void }> = ({ detail, onChanged }) => {
  const { ticket, linked } = detail;
  const confirmation = useConfirmationLink(ticket);
  const [isWriting, setIsWriting] = React.useState(false);
  const reachable = linked.filter(item => item.link.isOpen && item.ticket).length;

  const columns: IColumn<LinkRow>[] = [
    {
      key: 'ticket', header: strings.linkedTicket, width: '38%', isRowHeader: true,
      render: item => (item.ticket
        ? <TicketName ticket={item.ticket} meta={item.ticket.categoryName} />
        : <Badge tone="warning">{strings.linkedNotConfirmed}</Badge>)
    },
    { key: 'requester', header: strings.linkedRequester, render: item => item.ticket?.requester.name ?? item.link.expectedPerson?.name ?? '' },
    { key: 'kind', header: strings.linkedKind, isOptional: true, render: item => (item.link.kind === 'merge' ? strings.linkedKindMerge : strings.linkedKindRaisedFor) },
    { key: 'since', header: strings.linkedSince, isShort: true, isOptional: true, render: item => formatDate(item.link.linkedAt) },
    { key: 'status', header: strings.linkedStatus, render: item => item.ticket && <StatusBadge status={item.ticket.status} /> },
    {
      key: 'score', header: strings.linkedScore, isOptional: true,
      render: item => item.ticket && (
        <>
          {item.ticket.satisfactionScore ? format(strings.scoreOf, item.ticket.satisfactionScore) : ''}
          {item.ticket.satisfactionComment && <div>{item.ticket.satisfactionComment}</div>}
        </>
      )
    }
  ];
  const waiting = linked.find(item => !item.ticket && item.link.kind === 'raisedFor' && item.link.isOpen);
  return (
    <div>
      {waiting && (
        <div>
          <p>{format(strings.linkedNotConfirmedHint, waiting.link.expectedPerson?.name ?? '')}</p>
          <FormButtons>
            <DefaultButton iconProps={{ iconName: 'Copy' }} text={strings.copyLink} disabled={confirmation.isBusy} onClick={confirmation.copy} />
          </FormButtons>
        </div>
      )}
      <DataTable label={strings.tabLinked} items={linked} columns={columns} getKey={item => item.link.id}
        empty={<EmptyState icon="Link" title={strings.linkedEmpty} text={strings.linkedEmptyHint} />} />
      {reachable > 0 && (
        <FormButtons>
          <DefaultButton iconProps={{ iconName: 'Message' }} text={strings.notifyLinked} onClick={() => setIsWriting(true)} />
        </FormButtons>
      )}
      {isWriting && (
        <NotifyDialog ticketId={ticket.id} count={reachable} onClose={() => setIsWriting(false)} onSent={() => {
          setIsWriting(false);
          onChanged();
        }} />
      )}
    </div>
  );
};

const NotifyDialog: React.FC<{ ticketId: number; count: number; onClose: () => void; onSent: () => void }> = ({ ticketId, count, onClose, onSent }) => {
  const services = useServices();
  const messages = useMessages();
  const { isBusy, error, run } = useDialogAction();
  const [html, setHtml] = React.useState('');
  return (
    <Modal title={strings.notifyLinked} text={format(strings.notifyLinkedHint, count)} isOpen onClose={onClose} isBusy={isBusy} footer={
      <>
        <PrimaryButton text={strings.notifyLinkedSend} disabled={!html || isBusy} onClick={() => run(
          () => services.tickets.notifyLinked(ticketId, html), {
            success: result => (result.succeeded.length > 0 ? format(strings.notifyLinkedDone, result.succeeded.length) : undefined),
            onSuccess: result => {
              if (result.failed.length > 0) {
                messages.show({ kind: 'error', text: format(sharedStrings.bulkFailed, result.failed.length, result.failed.length + result.succeeded.length) });
              }
              onSent();
            }
          }
        )} />
        <DefaultButton text={sharedStrings.cancel} disabled={isBusy} onClick={onClose} />
      </>
    }>
      {error && <ErrorMessage error={error} />}
      <RichTextEditor label={strings.notifyLinkedLabel} value={html} onChange={setHtml} disabled={isBusy} />
    </Modal>
  );
};
