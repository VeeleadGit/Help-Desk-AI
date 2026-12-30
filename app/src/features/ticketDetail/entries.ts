import { formatNumber } from '../../components';
import type { IAttachment, IConversationEntry } from '../../domain';
import { format, ticketDetailStrings } from '../../loc';

export type ConversationFilter = 'all' | 'replies' | 'notes';

export function filterEntries(entries: readonly IConversationEntry[], filter: ConversationFilter): IConversationEntry[] {
  return entries.filter(entry => filter === 'all' || (filter === 'notes') === (entry.visibility === 'internal'));
}

/** Entries that were not there before and that somebody else wrote. */
export function countNewEntries(before: readonly IConversationEntry[] | undefined, after: readonly IConversationEntry[], ownEmail: string): number {
  if (!before) {
    return 0;
  }
  const known = new Set(before.map(entry => entry.id));
  return after.filter(entry => !known.has(entry.id) && entry.by.email.toLowerCase() !== ownEmail.toLowerCase()).length;
}

export interface IListedFile {
  key: string;
  file: IAttachment;
  /** Missing for files of the ticket itself. */
  entry?: IConversationEntry;
}

/** Files of the ticket, then files that belong to notes and replies. */
export function listFiles(ticketFiles: readonly IAttachment[], entries: readonly IConversationEntry[]): IListedFile[] {
  const listed: IListedFile[] = ticketFiles.map(file => ({ key: `t:${file.fileName}`, file }));
  entries.forEach(entry => entry.attachments.forEach(file => listed.push({ key: `${entry.id}:${file.fileName}`, file, entry })));
  return listed;
}

/** "640 KB", "1.2 MB". Empty when SharePoint did not say how large the file is. */
export function fileSizeText(bytes: number | undefined): string {
  if (bytes === undefined) {
    return '';
  }
  return bytes < 1024 * 1024
    ? format(ticketDetailStrings.sizeKb, formatNumber(Math.max(1, Math.round(bytes / 1024))))
    : format(ticketDetailStrings.sizeMb, formatNumber(bytes / 1024 / 1024, 1));
}
