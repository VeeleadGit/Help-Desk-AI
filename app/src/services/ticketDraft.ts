import { type IFileUpload, TICKET_PRIORITIES, TICKET_TYPES, type TicketPriority, type TicketType } from '../domain';

/**
 * The unsent ticket form. It survives errors, a reload and the redirect to the sign-in page, because session storage is
 * emptied only when the tab closes. The assistant and the new-ticket form exchange their values here.
 */
export interface ITicketDraft {
  title: string;
  descriptionHtml: string;
  priority?: TicketPriority;
  type?: TicketType;
  categoryId?: number;
  subCategoryId?: number;
  /** Where the values come from. The form shows a hint for `assistant`. */
  origin: 'user' | 'assistant';
  aiSessionId?: string;
  aiAnswerText?: string;
}

const KEY = 'helpdesk.ticketDraft';

export function saveTicketDraft(draft: ITicketDraft): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(draft));
  } catch {
    // Storage can be full or blocked. The form itself still holds the text.
  }
}

const signals = new EventTarget();
const OFFERED = 'offered';

/** The assistant fills the form. A form that is open already hears it through `onTicketDraftOffered`. */
export function offerTicketDraft(draft: ITicketDraft): void {
  saveTicketDraft(draft);
  signals.dispatchEvent(new Event(OFFERED));
}

let offeredFiles: IFileUpload[] = [];

/** Files cannot be stored with the draft, so they wait in this page until the form takes them. Call it before `offerTicketDraft`. */
export function offerTicketFiles(files: IFileUpload[]): void {
  offeredFiles = files;
}

export function takeOfferedFiles(): IFileUpload[] {
  const files = offeredFiles;
  offeredFiles = [];
  return files;
}

/** For the ticket form: read the draft again when this fires. Returns the function that ends it. */
export function onTicketDraftOffered(listener: () => void): () => void {
  signals.addEventListener(OFFERED, listener);
  return () => signals.removeEventListener(OFFERED, listener);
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
      subCategoryId: id(stored.subCategoryId),
      origin: stored.origin === 'assistant' ? 'assistant' : 'user',
      aiSessionId: text(stored.aiSessionId) || undefined,
      aiAnswerText: text(stored.aiAnswerText) || undefined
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
