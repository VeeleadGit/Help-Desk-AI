import { TICKET_PRIORITIES, TICKET_TYPES, type TicketPriority, type TicketType } from '../domain';

/**
 * The unsent ticket form. It survives errors, a reload and the redirect to the sign-in page, because session storage is
 * emptied only when the tab closes.
 */
export interface ITicketDraft {
  title: string;
  descriptionHtml: string;
  priority?: TicketPriority;
  type?: TicketType;
  categoryId?: number;
  subCategoryId?: number;
}

const KEY = 'helpdesk.ticketDraft';

export function saveTicketDraft(draft: ITicketDraft): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(draft));
  } catch {
    // Storage can be full or blocked. The form itself still holds the text.
  }
}

export function readTicketDraft(): ITicketDraft | undefined {
  try {
    const stored = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as Partial<ITicketDraft> | null;
    if (!stored || typeof stored !== 'object') {
      return undefined;
    }
    const text = (value: unknown): string => (typeof value === 'string' ? value : '');
    const id = (value: unknown): number | undefined => (typeof value === 'number' && value > 0 ? value : undefined);
    return {
      title: text(stored.title),
      descriptionHtml: text(stored.descriptionHtml),
      priority: TICKET_PRIORITIES.find(value => value === stored.priority),
      type: TICKET_TYPES.find(value => value === stored.type),
      categoryId: id(stored.categoryId),
      subCategoryId: id(stored.subCategoryId)
    };
  } catch {
    return undefined;
  }
}

export function clearTicketDraft(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // Nothing to clear.
  }
}
