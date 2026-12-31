import * as React from 'react';
import type { ITicket } from '../../domain';
import { Page, Section, Surface } from '../../components';
import { requesterStrings } from '../../loc';
import { useRouter } from '../../shell/router';
import { WayBack } from '../../shell/wayBack';
import { ConfirmTicket } from './ConfirmTicket';
import { SuggestedArticles } from './SuggestedArticles';
import styles from './Requester.module.scss';
import { TicketForm } from './TicketForm';

/** `/tickets/new`, and with `?confirm=HD-12` the confirmation of a ticket that the helpdesk raised. */
const NewTicketScreen: React.FC = () => {
  const { location, navigate } = useRouter();
  const [subject, setSubject] = React.useState('');
  const open = (ticket: ITicket): void => navigate(`/tickets/${ticket.id}`, { force: true, replace: true });
  if (location.query.confirm !== undefined) {
    return <ConfirmTicket ticketNumber={location.query.confirm} onConfirmed={open} />;
  }
  return (
    <Page title={requesterStrings.newTitle} subtitle={requesterStrings.newSubtitle} back={<WayBack usual={{ to: '/tickets' }} />}>
      <div className={styles.newTicket}>
        <Surface><TicketForm onCreated={open} onSubject={setSubject} /></Surface>
        <div><SuggestedArticles subject={subject} /><NextSteps /></div>
      </div>
    </Page>
  );
};
export default NewTicketScreen;

/** What happens after the ticket is sent. */
const NextSteps: React.FC = () => (
  <Section title={requesterStrings.stepsTitle}>
    <ol className={styles.steps}>
      {[requesterStrings.stepAssign, requesterStrings.stepUpdates, requesterStrings.stepReply].map(step => <li key={step}>{step}</li>)}
    </ol>
  </Section>
);
