import {
  AppError, type IAttachment, type IFileUpload, type INewAuditEntry, type IPublicThreadEntry, type ITicket, type ITicketLink
} from '../domain';
import { format, serviceStrings } from '../loc';
import {
  addToThread, checkReopen, confirmsRaisedTicket, copiedFileName, copiedFromMark, expectedMainId, fieldAudit, type IActor,
  isOpen, linkedTicketAction, mirroredStatus, mirrorFields, planAnswer, planEscalation, planReopen, planStatusChange, replyTargets, writtenTime
} from '../rules';
import type { AuditService } from './basicServices';
import type { NotificationService } from './NotificationService';
import { sanitizeHtml, textToHtml } from './sanitizeHtml';
import { logProblem, type ServiceContext } from './ServiceContext';

const CONFLICT_ROUNDS = 3;
const ID_CHUNK = 100;

/**
 * Public threads and linked tickets (data model, sections 5 and 5.1). Only staff browsers use this class.
 * The rows of HD_TicketLinks decide who receives what; nothing here trusts a field that a requester can change.
 */
export class LinkedTickets {
  public constructor(
    private readonly _context: ServiceContext, private readonly _audit: AuditService,
    private readonly _notifications: NotificationService
  ) {}

  public async linksOf(primaryId: number): Promise<ITicketLink[]> {
    return this._context.data.links.query({ primaryIds: [primaryId] });
  }

  /** The row that makes this ticket a linked one. */
  public async linkTo(ticketId: number): Promise<ITicketLink | undefined> {
    return (await this._context.data.links.query({ linkedIds: [ticketId] }))[0];
  }

  /** Adds an entry to the thread of the main ticket and of its open linked tickets. Returns the tickets reached. */
  public async publish(primaryId: number, entry: IPublicThreadEntry, links?: ITicketLink[]): Promise<number[]> {
    const targets = replyTargets(primaryId, links ?? (await this.linksOf(primaryId)), entry.at);
    for (const id of targets) {
      await this.addEntries(id, [entry]);
    }
    return targets;
  }

  /** Writes with the ETag; after a conflict it reads and merges again. */
  public async addEntries(ticketId: number, entries: IPublicThreadEntry[]): Promise<void> {
    const { tickets } = this._context.data;
    const safe = entries.map(entry => ({ ...entry, html: sanitizeHtml(entry.html) }));
    for (let round = 1; ; round++) {
      const current = await tickets.getPublicThread(ticketId);
      const result = addToThread(current.entries, safe);
      try {
        if (result.overflow.length > 0) {
          await this._saveOverflow(ticketId, result.overflow);
        }
        await tickets.setPublicThread(ticketId, result.entries, current.etag);
        return;
      } catch (error) {
        if (!(error instanceof AppError) || error.code !== 'conflict' || round >= CONFLICT_ROUNDS) {
          throw error;
        }
      }
    }
  }

  /**
   * Copies status, agent and solution of the main ticket to its open linked tickets: only what staff wrote or what the app
   * did for the requester. `isStatusChecked`: this browser has just written the status.
   */
  public async mirror(main: ITicket, links: ITicketLink[] | undefined, isStatusChecked: boolean): Promise<ITicket[]> {
    const open = (links ?? (await this.linksOf(main.id))).filter(link => link.isOpen);
    const changed: ITicket[] = [];
    if (open.length === 0) {
      return changed;
    }
    const trust = await this._context.data.tickets.getTrust(main.id).catch(error => {
      logProblem('Read ticket history', error);
      return { status: false, solution: false, agent: false };
    });
    if (!isStatusChecked && !trust.status) {
      // The requester of the main ticket wrote the status directly in SharePoint. Staff see a warning on that ticket.
      return changed;
    }
    for (const link of open) {
      try {
        // The row first: if the ticket write fails, the next check sees the difference and repeats it.
        await this._context.data.links.update(
          link.id, { mirroredStatus: mirroredStatus(main.status), isOpen: main.status !== 'Closed' }, link.etag
        );
        if (link.linkedTicketId) {
          changed.push(await this._context.data.tickets.update(link.linkedTicketId, mirrorFields(main, trust)));
        }
      } catch (error) {
        logProblem('Update linked ticket', error);
      }
    }
    return changed;
  }

  /** Applies what people did on their linked tickets. Of several browsers only one succeeds, because of the ETag. */
  public async syncLinks(links: ITicketLink[]): Promise<number> {
    let count = 0;
    for (const link of links.filter(item => item.isOpen)) {
      try {
        const isDone = link.linkedTicketId ? await this._syncLink(link, link.linkedTicketId) : await this._completeLink(link);
        count += isDone ? 1 : 0;
      } catch (error) {
        if (!(error instanceof AppError) || error.code !== 'conflict') {
          logProblem('Synchronise linked ticket', error);
        }
      }
    }
    return count;
  }

  /** Removes a "merged into" that has no row in the link list, and restores a missing one. */
  public async repairMarks(): Promise<void> {
    const { data } = this._context;
    const marked = await data.tickets.query({ isLinked: true, statuses: ['New', 'Assigned', 'InProgress', 'Pending', 'Escalated', 'Resolved'], pageSize: 200 });
    for (let start = 0; start < marked.items.length; start += ID_CHUNK) {
      const chunk = marked.items.slice(start, start + ID_CHUNK);
      const links = await data.links.query({ linkedIds: chunk.map(ticket => ticket.id) });
      for (const ticket of chunk) {
        await this._repairMark(ticket, expectedMainId(ticket.id, links));
      }
    }
    const openLinks = await data.links.query({ isOpen: true });
    const linkedIds = openLinks.map(link => link.linkedTicketId ?? 0).filter(id => id > 0);
    for (let start = 0; start < linkedIds.length; start += ID_CHUNK) {
      const unmarked = await data.tickets.query({ ids: linkedIds.slice(start, start + ID_CHUNK), isLinked: false, pageSize: ID_CHUNK });
      for (const ticket of unmarked.items) {
        await this._repairMark(ticket, expectedMainId(ticket.id, openLinks));
      }
    }
  }

  /** Copies comments, notes and files of a merged ticket to notes on the main ticket. Never copies one twice. */
  public async copyToMain(from: ITicket, link: ITicketLink): Promise<void> {
    const { data } = this._context;
    const until = this._context.now().toISOString();
    const [comments, notes, files, existing, timeZone] = await Promise.all([
      data.comments.listByTicket(from.id), data.notes.listByTicket(from.id), data.tickets.listAttachments(from.id),
      data.notes.listByTicket(link.primaryTicketId), this._context.getTimeZone()
    ]);
    const copied = new Set(existing.map(note => note.copiedFrom));
    for (const comment of [...comments, ...notes].sort((a, b) => a.at.localeCompare(b.at))) {
      // Comment and note IDs come from two lists and can be equal, so notes get their own mark.
      const mark = `${copiedFromMark(from.id, comment.id)}${notes.indexOf(comment) >= 0 ? 'n' : ''}`;
      if (copied.has(mark)) {
        continue;
      }
      const intro = textToHtml(format(serviceStrings.copiedFromTicket, from.number, comment.by.name, writtenTime(comment.at, timeZone)));
      const note = await data.notes.add({
        ticketId: link.primaryTicketId, html: `${intro}${sanitizeHtml(comment.html)}`, isImportant: comment.isImportant,
        isUrgent: comment.isUrgent, copiedFrom: mark
      });
      for (const file of comment.attachments) {
        await data.notes.addAttachment(note.id, { fileName: copiedFileName(from.id, file.fileName), content: await data.tickets.readAttachment(file) });
      }
    }
    const filesMark = `${from.number}#files`;
    if (files.length > 0 && !copied.has(filesMark)) {
      const names = files.map(file => file.fileName).join(', ');
      const note = await data.notes.add({
        ticketId: link.primaryTicketId, html: textToHtml(format(serviceStrings.copiedFile, from.number, names)), copiedFrom: filesMark
      });
      for (const file of files) {
        await data.notes.addAttachment(note.id, { fileName: copiedFileName(from.id, file.fileName), content: await data.tickets.readAttachment(file) });
      }
    }
    await data.links.update(link.id, { copiedUntil: until }, link.etag);
  }

  /** Adds files to a ticket under free names. Returns stored files and the names that failed. */
  public async addFiles(ticketId: number, files: readonly IFileUpload[]): Promise<{ stored: IAttachment[]; failed: string[] }> {
    const { tickets } = this._context.data;
    const stored: IAttachment[] = [];
    const failed: string[] = [];
    for (const file of files) {
      try {
        stored.push(await addUnderFreeName(name => tickets.addAttachment(ticketId, { ...file, fileName: name }), file.fileName));
      } catch (error) {
        logProblem('Upload file', error);
        failed.push(file.fileName);
      }
    }
    return { stored, failed };
  }

  private async _syncLink(link: ITicketLink, linkedId: number): Promise<boolean> {
    const { data } = this._context;
    const [linked, main] = await Promise.all([data.tickets.get(linkedId), data.tickets.get(link.primaryTicketId)]);
    const action = linkedTicketAction(link, linked.status);
    if (action === 'none') {
      // The requester of the main ticket closed or reopened it: that browser cannot write to other people's tickets.
      if (link.mirroredStatus !== mirroredStatus(main.status)) {
        return (await this.mirror(main, [link], false)).length > 0;
      }
      return false;
    }
    if (action === 'endLink') {
      await data.links.update(link.id, { mirroredStatus: 'Merged', isOpen: false }, link.etag);
      if (linked.status !== 'Merged') {
        await data.tickets.update(linkedId, { status: 'Merged' });
      }
      return true;
    }
    // Take the row before changing the main ticket, so that no other browser does the same.
    const taken = await data.links.update(link.id, { mirroredStatus: linked.status }, link.etag);
    const plan = action === 'restoreMirror' ? undefined : await this._planForMain(action, main, linked);
    if (!plan?.allowed) {
      await this._restoreMirror(main, linked, taken, link.mirroredStatus);
      return true;
    }
    const updated = await data.tickets.update(main.id, plan.change, main.etag);
    await this._audit.recordAll(plan.audit);
    const others = await this.linksOf(main.id);
    await this.mirror(updated, others, true);
    const at = this._context.now().toISOString();
    if (action === 'reopenMain') {
      await this.publish(main.id, { id: `reopened:New:${at}`, at, by: linked.requester.name, kind: 'reopened', html: textToHtml(serviceStrings.reopenedNotice) }, others);
      await this._notifications.notify({ kind: 'reopened', ticket: updated });
    } else if (action === 'escalateMain') {
      await this._notifications.notify({ kind: 'escalated', ticket: updated });
    }
    return true;
  }

  private async _planForMain(
    action: 'closeMain' | 'reopenMain' | 'resumeMain' | 'escalateMain', main: ITicket, linked: ITicket
  ): Promise<ReturnType<typeof planStatusChange>> {
    const calendar = await this._context.getCalendar();
    const now = this._context.now();
    // The rules ask for the owner of the ticket. For the main ticket the linked person counts as its owner.
    const owner: IActor = { ...main.requester, role: 'requester' };
    if (action === 'closeMain') {
      return planStatusChange(main, 'Closed', owner, calendar, now);
    }
    if (action === 'resumeMain') {
      return planAnswer(main, owner, calendar, now);
    }
    if (action === 'reopenMain') {
      // The moment of the person's action decides, not the moment a staff browser finds it.
      const reopening = await this._context.getSetting('reopening');
      const check = checkReopen(main, owner, new Date(linked.modifiedAt), reopening);
      return check.allowed ? planReopen(main, { ...owner, role: 'supervisor' }, calendar, now, reopening) : check;
    }
    return planEscalation(main, owner, await this._context.getSetting('escalation'), calendar, now);
  }

  private async _restoreMirror(main: ITicket, linked: ITicket, link: ITicketLink, writtenBefore: ITicketLink['mirroredStatus']): Promise<void> {
    let [restored] = await this.mirror(main, [link], false);
    if (!restored) {
      // Neither status can be used: the linked ticket gets back what staff wrote last.
      restored = await this._context.data.tickets.update(linked.id, { status: writtenBefore });
      await this._context.data.links.update(link.id, { mirroredStatus: writtenBefore }, link.etag);
    }
    await this._audit.record(fieldAudit(linked, 'Linked ticket status', linked.status, restored.status) as INewAuditEntry);
  }

  /** Looks for the confirmation of a ticket that was raised for somebody. */
  private async _completeLink(link: ITicketLink): Promise<boolean> {
    const { data } = this._context;
    const main = await data.tickets.get(link.primaryTicketId);
    const candidates = await data.tickets.query({ sourceTicketNumber: main.number, isLinked: false, sortBy: 'id', sortDescending: false, pageSize: 20 });
    const match = candidates.items.find(ticket => isOpen(ticket) && confirmsRaisedTicket(link, ticket.createdBy));
    if (!match) {
      return false;
    }
    await data.links.update(link.id, { linkedTicketId: match.id, linkedAt: this._context.now().toISOString(), mirroredStatus: mirroredStatus(main.status) }, link.etag);
    await data.tickets.update(match.id, {
      ...mirrorFields(main), title: main.title, descriptionHtml: main.descriptionHtml, priority: main.priority, type: main.type,
      categoryId: main.categoryId ?? null, subCategoryId: main.subCategoryId ?? null, mergedIntoId: main.id, dueAt: null,
      number: match.number
    });
    await this.addEntries(match.id, (await data.tickets.getPublicThread(main.id)).entries);
    await this._audit.record(fieldAudit(match, 'Linked ticket', '', main.number) as INewAuditEntry);
    return true;
  }

  private async _repairMark(ticket: ITicket, expected: number | undefined): Promise<void> {
    if (ticket.mergedIntoId === expected) {
      return;
    }
    try {
      await this._context.data.tickets.update(ticket.id, { mergedIntoId: expected ?? null }, ticket.etag);
      const name = (id: number | undefined): string => (id ? `HD-${id}` : '');
      await this._audit.record(fieldAudit(ticket, 'Linked ticket', name(ticket.mergedIntoId), name(expected)) as INewAuditEntry);
    } catch (error) {
      logProblem('Repair linked ticket', error);
    }
  }

  private async _saveOverflow(ticketId: number, entries: IPublicThreadEntry[]): Promise<void> {
    const timeZone = await this._context.getTimeZone();
    const title = textToHtml(format(serviceStrings.earlierRepliesTitle, `HD-${ticketId}`));
    const body = entries.map(entry => `${textToHtml(`${entry.by}, ${writtenTime(entry.at, timeZone)}`)}${entry.html}<hr>`).join('');
    const content = new Blob([`<!DOCTYPE html><html><head><meta charset="utf-8"></head><body>${title}${body}</body></html>`], { type: 'text/html' });
    await addUnderFreeName(name => this._context.data.tickets.addAttachment(ticketId, { fileName: name, content }), 'earlier-replies.html');
  }
}

/** "report.pdf", then "report (2).pdf" and so on, when the name is taken. */
export async function addUnderFreeName(add: (name: string) => Promise<IAttachment>, fileName: string): Promise<IAttachment> {
  const dot = fileName.lastIndexOf('.');
  const [base, extension] = dot > 0 ? [fileName.slice(0, dot), fileName.slice(dot)] : [fileName, ''];
  for (let round = 1; ; round++) {
    try {
      return await add(round === 1 ? fileName : `${base} (${round})${extension}`);
    } catch (error) {
      if (!(error instanceof AppError) || error.code !== 'conflict' || round >= 20) {
        throw error;
      }
    }
  }
}
