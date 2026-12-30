import { type IAsyncState, useAsync } from '../../components';
import type { IConversationEntry } from '../../domain';
import type { ITicketDetail } from '../../services/contracts';
import { useApp } from '../../shell/context';
import { useAutoRefresh } from './useAutoRefresh';

export interface ILoadedTicket {
  detail: ITicketDetail;
  entries: IConversationEntry[];
}

/**
 * One ticket with its conversation, read again every 60 seconds. Data that is already on the screen stays there while it
 * is read, and forms are not touched.
 */
export function useTicket(ticketId: number): IAsyncState<ILoadedTicket> {
  const { services, role } = useApp();
  const state = useAsync<ILoadedTicket>(async () => {
    // One after the other: reading the detail first passes on what other people did on linked tickets.
    const detail = await services.tickets.getDetail(ticketId);
    return { detail, entries: await services.tickets.getConversation(ticketId) };
  }, [services, role, ticketId]);
  const isGone = state.error?.code === 'not_found' || state.error?.code === 'access_denied';
  useAutoRefresh({ ...state, isPaused: isGone });
  return state;
}
