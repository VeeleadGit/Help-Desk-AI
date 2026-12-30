import * as React from 'react';
import { ErrorMessage, InlineMessage, Loading, useAsync, useMessages } from '../../components';
import { AppError, OPEN_STATUSES } from '../../domain';
import { agentStrings as strings, format, sharedStrings } from '../../loc';
import { useApp } from '../../shell/context';
import { AssignDialog, bulkErrorText } from '../ticketDetail';

/** Hands all open tickets of the current agent to somebody else, for example before a holiday. */
export const DelegateDialog: React.FC<{ onClose: () => void; onDone: () => void }> = ({ onClose, onDone }) => {
  const { services, user } = useApp();
  const messages = useMessages();
  const count = useAsync(
    () => services.tickets.count({ assignedTo: user.person.email, statuses: [...OPEN_STATUSES], isLinked: false }), [services]
  );
  const placeholder = count.data ? undefined
    : count.error ? <ErrorMessage error={count.error} onRetry={count.reload} />
      : count.isLoading ? <Loading /> : <InlineMessage kind="info">{strings.delegateNone}</InlineMessage>;
  return (
    <AssignDialog title={strings.delegateTitle} text={count.data ? format(strings.delegateText, count.data) : undefined} current={user.person}
      confirmText={strings.delegateButton} placeholder={placeholder} onClose={onClose} onConfirm={async agent => {
        const { succeeded, failed } = await services.tickets.delegateMine(agent);
        if (succeeded.length === 0 && failed.length > 0) {
          throw new AppError(failed[0].code, failed[0].message, { rule: failed[0].message });
        }
        messages.show({ kind: 'success', text: format(strings.delegateDone, succeeded.length, agent.name) });
        if (failed.length > 0) {
          messages.show({
            kind: 'error', text: format(sharedStrings.bulkFailed, failed.length, failed.length + succeeded.length),
            details: failed.map(item => `HD-${item.id}: ${bulkErrorText(item)}`).join(' ')
          });
        }
        onDone();
      }} />
  );
};
