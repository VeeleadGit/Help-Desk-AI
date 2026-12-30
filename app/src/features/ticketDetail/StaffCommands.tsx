import { type IContextualMenuItem } from '@fluentui/react';
import * as React from 'react';
import { DefaultButton, PrimaryButton, statusText, useAction, useAsync, useConfirm, useMessages } from '../../components';
import type { TicketStatus } from '../../domain';
import { format, ticketDetailStrings as strings } from '../../loc';
import type { ITicketDetail } from '../../services/contracts';
import { useApp } from '../../shell/context';
import { useRouter } from '../../shell/router';
import { ClassificationDialog, TakeOverDialog } from './ClassificationDialog';
import { demandUnchanged } from './demandUnchanged';
import { MergeDialog } from './MergeDialog';
import { mergeMessage } from './mergeMessage';
import { AssignDialog, ReasonDialog, ResolveDialog } from './TicketDialogs';

export type TicketDialog =
  | { name: 'take' | 'assign' | 'classify' | 'merge' | 'escalate' | 'reopen' }
  | { name: 'resolve'; html?: string };

/** Everything staff can do with one ticket. Shows only what the rules allow now. */
export const StaffCommands: React.FC<{
  detail: ITicketDetail;
  refresh: () => void;
  dialog: TicketDialog | undefined;
  setDialog: (dialog: TicketDialog | undefined) => void;
}> = ({ detail, refresh, dialog, setDialog }) => {
  const { services, role } = useApp();
  const { navigate } = useRouter();
  const messages = useMessages();
  const confirm = useConfirm();
  const { isBusy, run } = useAction();
  const pins = useAsync(() => services.tickets.getPins(role), [services, role]);
  const { ticket, actions } = detail;
  const close = (): void => setDialog(undefined);
  /** After "somebody else changed this item" the screen has to show the new values. */
  const closeAndRead = (): void => {
    close();
    refresh();
  };
  const isPinned = (pins.data ?? []).indexOf(ticket.id) >= 0;

  /** After a failure the ticket is read again too: most often somebody else changed it. */
  const perform = <T,>(work: () => Promise<T>, success?: string): void => {
    run(work, { success, onSuccess: refresh, onError: refresh }).catch(() => undefined);
  };
  /** For dialogs, which show errors themselves. */
  const finish = async (work: Promise<unknown>, success: string): Promise<void> => {
    await work;
    messages.show({ kind: 'success', text: success });
    close();
    refresh();
  };
  const ask = async (title: string, text: string, confirmText: string, isDanger: boolean, work: () => Promise<unknown>, success: string): Promise<void> => {
    if (await confirm({ title, text, confirmText, isDanger })) {
      perform(work, success);
    }
  };
  const start = (question: Promise<void>): void => {
    question.catch(() => undefined);
  };

  const canTakeNow = actions.canTakeOver && !!ticket.categoryId && !!ticket.subCategoryId;
  const choices = actions.nextStatuses.filter(status => status !== 'Resolved' && status !== 'Closed' && status !== 'Spam' && ticket.status !== 'Spam');
  const setStatus = (status: TicketStatus): void =>
    perform(() => services.tickets.changeStatus(ticket.id, status), format(strings.statusChanged, statusText(status)));
  const item = (key: string, text: string, iconName: string, isShown: boolean, onClick: () => void): IContextualMenuItem[] =>
    (isShown ? [{ key, text, iconProps: { iconName }, onClick }] : []);

  const more: IContextualMenuItem[] = [
    ...item('classify', strings.editClassification, 'Edit', actions.canEditClassification, () => setDialog({ name: 'classify' })),
    ...item('escalate', strings.escalate, 'Up', actions.canEscalate, () => setDialog({ name: 'escalate' })),
    ...item('merge', strings.merge, 'BranchMerge', actions.canMerge, () => setDialog({ name: 'merge' })),
    ...item('unassign', strings.unassign, 'UserRemove', actions.canUnassign, () => start(ask(
      strings.confirmUnassignTitle, strings.confirmUnassignText, strings.unassign, false, () => services.tickets.unassign(ticket.id), strings.unassigned
    ))),
    ...item('spam', strings.spam, 'Blocked', actions.nextStatuses.indexOf('Spam') >= 0, () => start(ask(
      strings.confirmSpamTitle, strings.confirmSpamText, strings.spam, true, () => services.tickets.changeStatus(ticket.id, 'Spam'), strings.spamDone
    ))),
    ...item('pin', isPinned ? strings.unpin : strings.pin, isPinned ? 'Unpin' : 'Pin', !!pins.data, () => {
      run(() => services.tickets.setPinned(role, ticket.id, !isPinned), {
        success: isPinned ? strings.unpinned : strings.pinned, onSuccess: pins.setData
      }).catch(() => undefined);
    })
  ];

  return (
    <>
      {actions.canTakeOver && (
        <PrimaryButton text={strings.take} disabled={isBusy} onClick={() => (canTakeNow
          ? perform(() => services.tickets.takeOver(ticket.id), strings.taken) : setDialog({ name: 'take' }))} />
      )}
      {actions.canResolve && !actions.canTakeOver && <PrimaryButton text={strings.resolve} disabled={isBusy} onClick={() => setDialog({ name: 'resolve' })} />}
      {actions.canAssign && (
        <DefaultButton text={ticket.assignedAgent ? strings.reassign : strings.assign} disabled={isBusy} onClick={() => setDialog({ name: 'assign' })} />
      )}
      {actions.canClose && (
        <PrimaryButton text={strings.closeTicket} disabled={isBusy} onClick={() => start(ask(
          strings.confirmCloseTitle, strings.confirmCloseText, strings.closeTicket, false, () => services.tickets.close(ticket.id), strings.closed
        ))} />
      )}
      {actions.canReopen && <DefaultButton text={strings.reopen} disabled={isBusy} onClick={() => setDialog({ name: 'reopen' })} />}
      {ticket.status === 'Spam' && actions.nextStatuses.indexOf('New') >= 0 && (
        <PrimaryButton text={strings.notSpam} disabled={isBusy} onClick={() => perform(() => services.tickets.changeStatus(ticket.id, 'New'), strings.notSpamDone)} />
      )}
      {choices.length > 0 && (
        <DefaultButton text={strings.changeStatus} disabled={isBusy}
          menuProps={{ items: choices.map(status => ({ key: status, text: statusText(status), onClick: () => setStatus(status) })) }} />
      )}
      {/* Keeps the focus while it works: a pin does not read the ticket again, so nothing else would bring the focus back. */}
      {more.length > 0 && <DefaultButton text={strings.moreActions} disabled={isBusy} allowDisabledFocus menuProps={{ items: more }} />}

      {dialog?.name === 'take' && (
        <TakeOverDialog ticket={ticket} onClose={close} onConfirm={choice => finish(services.tickets.takeOver(ticket.id, choice), strings.taken)} />
      )}
      {dialog?.name === 'assign' && (
        <AssignDialog title={format(ticket.assignedAgent ? strings.reassignTitle : strings.assignTitle, ticket.number)} current={ticket.assignedAgent} onClose={closeAndRead}
          onConfirm={async agent => {
            await demandUnchanged(services.tickets, ticket, 'agent');
            await finish(services.tickets.assign(ticket.id, agent), format(strings.assignDone, agent.name));
          }} />
      )}
      {dialog?.name === 'classify' && (
        <ClassificationDialog ticket={ticket} onClose={closeAndRead} onSaved={closeAndRead} />
      )}
      {dialog?.name === 'escalate' && (
        <ReasonDialog title={format(strings.escalateTitle, ticket.number)} text={strings.escalateText} confirmText={strings.escalate} onClose={close}
          onConfirm={reason => finish(services.tickets.escalate(ticket.id, reason), strings.escalateDone)} />
      )}
      {dialog?.name === 'reopen' && (
        <ReasonDialog title={format(strings.reopenTitle, ticket.number)} text={strings.reopenText} confirmText={strings.reopen} onClose={close}
          onConfirm={reason => finish(services.tickets.reopen(ticket.id, reason), strings.reopenDone)} />
      )}
      {dialog?.name === 'resolve' && (
        <ResolveDialog ticket={ticket} linkedCount={detail.linked.filter(entry => entry.link.isOpen && entry.ticket).length} initialHtml={dialog.html} onClose={close}
          onResolved={() => {
            messages.show({ kind: 'success', text: strings.resolveDone });
            close();
            refresh();
          }} />
      )}
      {dialog?.name === 'merge' && (
        <MergeDialog ticketIds={[ticket.id]} onClose={close} onMerged={(primary, result) => {
          messages.show(mergeMessage(primary, result));
          close();
          if (primary.id === ticket.id || result.succeeded.indexOf(ticket.id) < 0) {
            refresh();
          } else {
            navigate(`/tickets/${primary.id}`);
          }
        }} />
      )}
    </>
  );
};
