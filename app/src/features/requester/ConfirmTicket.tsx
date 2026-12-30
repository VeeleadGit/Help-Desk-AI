import * as React from 'react';
import type { ITicket } from '../../domain';
import { EmptyState, FormButtons, Page, PrimaryButton, useAction } from '../../components';
import { format, requesterStrings } from '../../loc';
import { parseRefNumber, refNumber } from '../../rules';
import { useServices } from '../../shell/context';
import { RouteLink } from '../../shell/router';
import styles from './Requester.module.scss';

/**
 * Opened from the link that the helpdesk sends after it raised a ticket for somebody. Nothing is read about that ticket:
 * the link holds only its number, and a staff browser checks who may confirm it.
 */
export const ConfirmTicket: React.FC<{ ticketNumber: string; onConfirmed: (ticket: ITicket) => void }> = ({ ticketNumber, onConfirmed }) => {
  const services = useServices();
  const { isBusy, run } = useAction();
  const id = parseRefNumber(ticketNumber);
  if (!id) {
    return (
      <Page title={requesterStrings.confirmInvalid}>
        <EmptyState icon="Link" title={requesterStrings.confirmInvalid} text={requesterStrings.confirmInvalidText}>
          <RouteLink to="/tickets">{requesterStrings.myTickets}</RouteLink>
        </EmptyState>
      </Page>
    );
  }
  const number = refNumber(id);
  return (
    <Page title={format(requesterStrings.confirmTitle, number)}>
      <div className={styles.form}>
        <p>{format(requesterStrings.confirmText, number)}</p>
        <p>{requesterStrings.confirmHint}</p>
        <FormButtons>
          <PrimaryButton text={requesterStrings.confirmButton} disabled={isBusy} onClick={() => run(() => services.tickets.confirmRaisedTicket(number), {
            success: requesterStrings.confirmDone,
            onSuccess: ticket => {
              services.reports.refresh();
              onConfirmed(ticket);
            }
          })} />
        </FormButtons>
      </div>
    </Page>
  );
};
