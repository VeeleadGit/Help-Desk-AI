import * as React from 'react';
import { DefaultButton, ErrorMessage, InlineMessage, Modal, PrimaryButton, priorityText, ruleText, SelectInput, typeText } from '../../components';
import {
  type ITicket, type ITicketClassification, TICKET_PRIORITIES, TICKET_TYPES, type TicketPriority, type TicketType
} from '../../domain';
import { format, sharedStrings, ticketDetailStrings as strings } from '../../loc';
import { samePerson } from '../../rules';
import { useApp } from '../../shell/context';
import { CategoryFields, type ICategoryChoice, missingPart, useClassificationChoices } from './ClassificationFields';
import { demandUnchanged } from './demandUnchanged';
import { useDialogAction } from './useDialogAction';

/** The changed parts only, so that nothing else is overwritten. */
export function changedClassification(ticket: ITicket, value: Required<Pick<ITicketClassification, 'priority' | 'type'>> & ICategoryChoice): ITicketClassification {
  const change: ITicketClassification = {};
  if (value.priority !== ticket.priority) {
    change.priority = value.priority;
  }
  if (value.type !== ticket.type) {
    change.type = value.type;
  }
  if (value.categoryId !== ticket.categoryId) {
    change.categoryId = value.categoryId;
  }
  if (value.subCategoryId !== undefined && value.subCategoryId !== ticket.subCategoryId) {
    change.subCategoryId = value.subCategoryId;
  }
  return change;
}

/** Changes priority, type and category together. */
export const ClassificationDialog: React.FC<{ ticket: ITicket; onClose: () => void; onSaved: (ticket: ITicket) => void }> = ({ ticket, onClose, onSaved }) => {
  const { services, user, role } = useApp();
  const choices = useClassificationChoices();
  const { isBusy, error, run } = useDialogAction();
  const [priority, setPriority] = React.useState<TicketPriority>(ticket.priority);
  const [type, setType] = React.useState<TicketType>(ticket.type);
  const [category, setCategory] = React.useState<ICategoryChoice>({ categoryId: ticket.categoryId, subCategoryId: ticket.subCategoryId });
  const change = changedClassification(ticket, { priority, type, ...category });
  const isChanged = Object.keys(change).length > 0;
  const goesBack = role === 'agent' && change.categoryId !== undefined && samePerson(ticket.assignedAgent, user.person);

  return (
    <Modal title={format(strings.classifyTitle, ticket.number)} isOpen onClose={onClose} isBusy={isBusy} size="small" footer={
      <>
        <PrimaryButton text={sharedStrings.save} disabled={!isChanged || isBusy} onClick={() => run(
          async () => {
            await demandUnchanged(services.tickets, ticket, 'classification');
            return services.tickets.updateClassification(ticket.id, change);
          }, { success: strings.classifySaved, onSuccess: onSaved }
        )} />
        <DefaultButton text={sharedStrings.cancel} disabled={isBusy} onClick={onClose} />
      </>
    }>
      {error && <ErrorMessage error={error} />}
      {choices.error && <ErrorMessage error={choices.error} onRetry={choices.reload} />}
      <SelectInput<TicketPriority> label={strings.classifyPriority} value={priority} onChange={setPriority} disabled={isBusy}
        hint={ticket.isEscalated ? strings.classifyDueEscalated : strings.classifyDueHint}
        options={TICKET_PRIORITIES.map(key => ({ key, text: priorityText(key) }))} />
      <SelectInput<TicketType> label={strings.classifyType} value={type} onChange={setType} disabled={isBusy}
        options={TICKET_TYPES.map(key => ({ key, text: typeText(key) }))} />
      <CategoryFields value={category} onChange={setCategory} choices={choices.data} disabled={isBusy} />
      {goesBack && <InlineMessage kind="warning">{strings.classifyBackToQueue}</InlineMessage>}
    </Modal>
  );
};

/** Asks for the category that is missing before an agent takes a ticket or answers it for the first time. Goes on without a question when nothing is missing. */
export const TakeOverDialog: React.FC<{
  ticket: ITicket;
  confirmText?: string;
  onClose: () => void;
  onConfirm: (classification: ITicketClassification) => Promise<unknown>;
}> = ({ ticket, confirmText, onClose, onConfirm }) => {
  const choices = useClassificationChoices();
  const { isBusy, error, run } = useDialogAction();
  const [category, setCategory] = React.useState<ICategoryChoice>({ categoryId: ticket.categoryId, subCategoryId: ticket.subCategoryId });
  const [isChecked, setIsChecked] = React.useState(false);
  const missing = missingPart(category, choices.data);
  // Some categories have no sub-categories: then the ticket is already complete.
  const [isComplete, setIsComplete] = React.useState<boolean | undefined>();
  React.useEffect(() => {
    if (choices.data && isComplete === undefined) {
      setIsComplete(!missing);
      if (!missing) {
        run(() => onConfirm(category)).catch(() => undefined);
      }
    }
  }, [choices.data, isComplete, missing, category, onConfirm, run]);
  if (isComplete ? !error : isComplete === undefined && !choices.error) {
    return null;
  }
  return (
    <Modal title={format(strings.classifyTakeTitle, ticket.number)} text={strings.classifyTakeText} isOpen onClose={onClose} isBusy={isBusy} size="small" footer={
      <>
        <PrimaryButton text={confirmText ?? strings.take} disabled={isBusy || !choices.data} onClick={() => {
          setIsChecked(true);
          if (!missing) {
            run(() => onConfirm(category)).catch(() => undefined);
          }
        }} />
        <DefaultButton text={sharedStrings.cancel} disabled={isBusy} onClick={onClose} />
      </>
    }>
      {error && <ErrorMessage error={error} />}
      {choices.error && <ErrorMessage error={choices.error} onRetry={choices.reload} />}
      <CategoryFields value={category} onChange={setCategory} choices={choices.data} isRequired disabled={isBusy} errors={isChecked ? {
        category: missing === 'categoryRequired' ? ruleText(missing) : undefined,
        subCategory: missing === 'subCategoryRequired' ? ruleText(missing) : undefined
      } : undefined} />
    </Modal>
  );
};
