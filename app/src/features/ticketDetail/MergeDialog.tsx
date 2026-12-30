import * as React from 'react';
import {
  DefaultButton, ErrorMessage, IconButton, InlineMessage, Loading, Modal, PrimaryButton, ruleText, StatusBadge, TextInput, useAsync, useDebounced
} from '../../components';
import { type IBulkResult, type ITicket, OPEN_STATUSES } from '../../domain';
import { format, sharedStrings, ticketDetailStrings as strings } from '../../loc';
import { MERGE_REASON_MIN_LENGTH, parseRefNumber } from '../../rules';
import { useServices } from '../../shell/context';
import styles from './TicketDetail.module.scss';
import { useDialogAction } from './useDialogAction';

export interface IMergeDialogProps {
  /** Tickets that are chosen at the start. The first one is proposed as the main ticket. */
  ticketIds: number[];
  onClose: () => void;
  onMerged: (primary: ITicket, result: IBulkResult) => void;
}

/** Chooses tickets, the main ticket and the reason. The rules are checked while choosing, before anything is written. */
export const MergeDialog: React.FC<IMergeDialogProps> = ({ ticketIds, onClose, onMerged }) => {
  const services = useServices();
  const { isBusy, error, run } = useDialogAction();
  const [added, setAdded] = React.useState<ITicket[]>([]);
  const [removed, setRemoved] = React.useState<number[]>([]);
  const [wantedPrimary, setWantedPrimary] = React.useState(ticketIds[0]);
  const [reason, setReason] = React.useState('');
  const start = useAsync(async () => {
    const [settings, page] = await Promise.all([
      services.configuration.get('merge_settings'), services.tickets.query({ ids: ticketIds, pageSize: 200 })
    ]);
    // In the order in which they were chosen.
    return { settings, items: ticketIds.map(id => page.items.find(ticket => ticket.id === id)).filter((ticket): ticket is ITicket => !!ticket) };
  }, [services]);
  const tickets = [...(start.data?.items ?? []), ...added].filter(ticket => removed.indexOf(ticket.id) < 0);
  const primary = tickets.find(ticket => ticket.id === wantedPrimary) ?? tickets[0];
  const otherIds = tickets.filter(ticket => ticket !== primary).map(ticket => ticket.id);
  const check = useAsync(
    async () => (primary && otherIds.length > 0
      ? services.tickets.checkMerge({ primaryId: primary.id, otherIds, reason: 'x'.repeat(MERGE_REASON_MIN_LENGTH) }) : undefined),
    [services, primary?.id, otherIds.join()]
  );
  const problem = check.data && !check.data.allowed
    ? format(check.data.ticketId ? strings.mergeProblem : '{1}', `HD-${check.data.ticketId ?? ''}`, ruleText(check.data.reason) ?? sharedStrings.errorRule)
    : undefined;
  const isReady = !!primary && otherIds.length > 0 && !!check.data?.allowed && !check.isLoading && reason.trim().length >= MERGE_REASON_MIN_LENGTH;

  const add = (ticket: ITicket): void => {
    setRemoved(removed.filter(id => id !== ticket.id));
    if (![...(start.data?.items ?? []), ...added].some(item => item.id === ticket.id)) {
      setAdded([...added, ticket]);
    }
  };
  const isOff = start.data?.settings.enabled === false;

  return (
    <Modal title={strings.mergeTitle} text={strings.mergeText} isOpen onClose={onClose} isBusy={isBusy} footer={
      <>
        <PrimaryButton text={strings.mergeButton} disabled={!isReady || isBusy || isOff} onClick={() => primary && run(
          () => services.tickets.merge({ primaryId: primary.id, otherIds, reason: reason.trim() }), { onSuccess: result => onMerged(primary, result) }
        )} />
        <DefaultButton text={sharedStrings.cancel} disabled={isBusy} onClick={onClose} />
      </>
    }>
      {error && <ErrorMessage error={error} />}
      {!start.data ? (start.error ? <ErrorMessage error={start.error} onRetry={start.reload} /> : <Loading />)
        : isOff ? <InlineMessage kind="warning">{strings.mergeOff}</InlineMessage> : (
          <>
            <fieldset className={styles.group} disabled={isBusy}>
              <legend>{strings.mergeSelected}</legend>
              <p className={styles.meta}>{format(strings.mergeSelectedHint, start.data.settings.maxPerGroup)}</p>
              <ul className={styles.selectedTickets}>
                {tickets.map(ticket => (
                  <li key={ticket.id}>
                    <label>
                      <input type="radio" name="hd-merge-primary" checked={ticket === primary} onChange={() => setWantedPrimary(ticket.id)} />
                      <TicketName ticket={ticket} />
                    </label>
                    <IconButton iconProps={{ iconName: 'Cancel' }} ariaLabel={format(strings.mergeRemove, ticket.number)} title={format(strings.mergeRemove, ticket.number)}
                      onClick={() => {
                        setAdded(added.filter(item => item.id !== ticket.id));
                        setRemoved([...removed, ticket.id]);
                      }} />
                  </li>
                ))}
              </ul>
            </fieldset>
            <div role="status">{problem && <InlineMessage kind="error">{problem}</InlineMessage>}</div>
            {check.error && <ErrorMessage error={check.error} onRetry={check.reload} />}
            <MergeSearch chosen={tickets.map(ticket => ticket.id)} onAdd={add} disabled={isBusy} />
            <TextInput label={strings.mergeReason} hint={format(strings.mergeReasonHint, MERGE_REASON_MIN_LENGTH)} isRequired isMultiline rows={2} maxLength={500}
              value={reason} onChange={setReason} disabled={isBusy} />
            <InlineMessage kind="info">{strings.mergeCopies}</InlineMessage>
          </>
        )}
    </Modal>
  );
};

const TicketName: React.FC<{ ticket: ITicket }> = ({ ticket }) => (
  <span>
    {format(strings.title, ticket.number, ticket.title)} <StatusBadge status={ticket.status} />
    <span className={styles.meta}> {ticket.requester.name}</span>
  </span>
);

const MergeSearch: React.FC<{ chosen: number[]; onAdd: (ticket: ITicket) => void; disabled?: boolean }> = ({ chosen, onAdd, disabled }) => {
  const services = useServices();
  const [text, setText] = React.useState('');
  const search = useDebounced(text.trim());
  const found = useAsync(async () => {
    if (!search) {
      return [];
    }
    const id = parseRefNumber(search);
    const filter = { statuses: [...OPEN_STATUSES], isLinked: false };
    const [byNumber, byText] = await Promise.all([
      id ? services.tickets.query({ ...filter, ids: [id], pageSize: 1 }) : Promise.resolve({ items: [] }),
      services.tickets.query({ ...filter, text: search, pageSize: 20 })
    ]);
    return [...byNumber.items, ...byText.items.filter(ticket => ticket.id !== id)];
  }, [services, search]);
  const results = (found.data ?? []).filter(ticket => chosen.indexOf(ticket.id) < 0);
  return (
    <div>
      <TextInput type="search" label={strings.mergeSearch} hint={strings.mergeSearchHint} value={text} onChange={setText} disabled={disabled} />
      {found.error && <ErrorMessage error={found.error} onRetry={found.reload} />}
      <div role="status">{search && !found.isLoading && !found.error && results.length === 0 && strings.mergeSearchNone}</div>
      {results.length > 0 && (
        <ul className={styles.searchResults} aria-label={strings.mergeSearch}>
          {results.map(ticket => (
            <li key={ticket.id}>
              <TicketName ticket={ticket} />
              <DefaultButton text={sharedStrings.add} ariaLabel={format(strings.mergeAdd, ticket.number)} disabled={disabled} onClick={() => onAdd(ticket)} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
