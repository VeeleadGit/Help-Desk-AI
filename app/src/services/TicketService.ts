import {
  AppError, type AuditAction, type IArticle, type IBulkResult, type IConversationEntry, type IFileUpload, type INewAuditEntry, type INewTicket,
  type IPage, type IPerson, type IPublicThreadEntry, type ITicket, type ITicketClassification, type ITicketLink, type ITicketQuery, OPEN_STATUSES,
  type RequesterNews, type Role, TICKET_FILE_LIMITS, type TicketStatus, TITLE_MAX_LENGTH, toAppError
} from '../domain';
import type { IStoredComment, ITicketFields } from '../data/contracts';
import { format, serviceStrings, sharedStrings } from '../loc';
import {
  allowedActions, attachmentAudit, checkMerge, chooseAgent, createdAudit, dueDate, dueSlaAlerts, escapeHtml, followUpStage, type IActor,
  isAnswered, type IAssignmentChoice, type IRosterEntry, isAvailable, isLinked, isStaff, type ITicketPlan, linkedNotifyAudit, maySee,
  needsAutomaticAssignment, parseRefNumber, planAnswer, planAssignment, planAutomaticAssignment, planClassification, planCloseWithFeedback,
  planCloseWithoutAnswer, planEscalation, planFeedback, planMerge, planReopen, planRestoreFromSpam, planStatusChange, reopenDeadline,
  plainText, planUnassignment, refNumber, replyTakesOver, sameEmail, samePerson, suggestsReopening, threadEntryId, ticketTimes,
  urgentCommentAudit
} from '../rules';
import { buildHash } from '../shell/routing';
import type { AuditService } from './basicServices';
import type {
  BulkAction, IKnowledgeService, IMergeCheck, IMergeInput, IReplyInput, IResolveInput, ISlaInfo, ITicketActions, ITicketDetail, ITicketService
} from './contracts';
import { addUnderFreeName, LinkedTickets } from './LinkedTickets';
import type { NotificationService } from './NotificationService';
import { isEmptyHtml, sanitizeHtml, textToHtml } from './sanitizeHtml';
import { demandAllowed, logProblem, readAll, ruleError, type ServiceContext } from './ServiceContext';

const MINUTE = 60000;
const HOUR = 60 * MINUTE;
const QUERY_ALL_LIMIT = 20000;
/** More rows than this for one ticket were not written by the app. */
const AUDIT_ROWS_CHECKED = 1000;
/** A ticket without an agent is left to the requester's browser for this long. */
const ASSIGN_AFTER = 2 * MINUTE;
const ALERTS_EVERY = 5 * MINUTE;
/** Every change of the status that concerns the requester sends an e-mail. "Escalated", "Merged" and "Spam" are internal. */
const NEWS_OF_STATUS: Partial<Record<TicketStatus, RequesterNews>> = {
  Assigned: 'Assigned', InProgress: 'In Progress', Pending: 'Pending Info', Resolved: 'Resolved', Closed: 'Closed'
};
const LINKS_EVERY = HOUR;
const CONFIRMATIONS_EVERY = 2 * MINUTE;
const ANSWER_ROUNDS = 3;

export interface ITicketServiceOptions {
  getKnowledge: () => IKnowledgeService;
}

export class TicketService implements ITicketService {
  private readonly _links: LinkedTickets;
  private readonly _lastRun: Record<string, number> = {};
  /** Tickets without an agent that staff put back into the queue on purpose. */
  private readonly _leftAlone = new Set<number>();

  public constructor(
    private readonly _context: ServiceContext, private readonly _audit: AuditService,
    private readonly _notifications: NotificationService, private readonly _options: ITicketServiceOptions
  ) {
    this._links = new LinkedTickets(_context, _audit, _notifications);
  }

  // Reading ----------------------------------------------------------------------------------------------------------

  public async query(query: ITicketQuery): Promise<IPage<ITicket>> {
    return this._context.data.tickets.query(await this._scoped(query));
  }

  public async count(query: ITicketQuery): Promise<number> {
    return this._context.data.tickets.count(await this._scoped(query));
  }

  public async queryAll(
    query: ITicketQuery, limit: number = QUERY_ALL_LIMIT, onProgress?: (loaded: number) => void
  ): Promise<{ items: ITicket[]; isComplete: boolean }> {
    const scoped = await this._scoped(query);
    return readAll(request => this._context.data.tickets.query({ ...scoped, ...request }), limit, onProgress);
  }

  public async getDetail(id: number): Promise<ITicketDetail> {
    const actor = await this._context.getActor();
    const { data } = this._context;
    let ticket = await this._getVisible(id, actor);
    let primary: ITicketDetail['primary'];
    let links: ITicketLink[] = [];
    if (isStaff(actor)) {
      const [own, up] = await Promise.all([this._links.linksOf(id), this._links.linkTo(id)]);
      if (await this._links.syncLinks(own)) {
        ticket = await data.tickets.get(id);
        links = await this._links.linksOf(id);
      } else {
        links = own;
      }
      primary = up && { link: up, ticket: await data.tickets.get(up.primaryTicketId) };
      ticket = withLinkCount(ticket, links);
    }
    const linkedIds = links.map(link => link.linkedTicketId ?? 0).filter(linkedId => linkedId > 0);
    const [linkedTickets, attachments, requesterChanges] = await Promise.all([
      linkedIds.length > 0 ? data.tickets.query({ ids: linkedIds, pageSize: 200 }).then(page => page.items) : Promise.resolve([]),
      data.tickets.listAttachments(id),
      isStaff(actor) ? data.tickets.listRequesterChanges(id) : Promise.resolve([])
    ]);
    const linked = links.map(link => ({ link, ticket: linkedTickets.find(item => item.id === link.linkedTicketId) }));
    const reached = [ticket, ...linked.filter(item => item.link.isOpen && item.ticket).map(item => item.ticket as ITicket)];
    const recipients = isStaff(actor) ? await Promise.all(reached.map(item => this._context.getOwner(item))) : [];
    const isUnproven = isStaff(actor) && !samePerson(recipients[0], ticket.requester);
    const [sla, actions, reopening] = await Promise.all([this.getSla(ticket), this.getActions(ticket), this._context.getSetting('reopening')]);
    return {
      ticket: { ...ticket, descriptionHtml: sanitizeHtml(ticket.descriptionHtml, { imageOrigin: location.origin }) },
      sla, actions, primary, linked, attachments,
      // The version history has no change to show when the foreign name was there from the start.
      requesterChanges: isUnproven && !requesterChanges.some(change => change.field === 'Requester')
        ? [{ field: 'Requester', oldValue: ticket.createdBy.name, newValue: ticket.requester.name, at: ticket.createdAt, by: ticket.createdBy }, ...requesterChanges]
        : requesterChanges,
      unprovenRequester: isUnproven ? ticket.requester : undefined,
      reopenUntil: ticket.status === 'Resolved' ? reopenDeadline(ticket, reopening)?.toISOString() : undefined,
      replyRecipients: recipients.filter((person, index) => recipients.findIndex(other => samePerson(other, person)) === index)
    };
  }

  public async getSla(ticket: ITicket): Promise<ISlaInfo> {
    return ticketTimes(ticket, await this._context.getCalendar(), this._context.now());
  }

  public async getSlaMap(tickets: ITicket[]): Promise<Record<number, ISlaInfo>> {
    const calendar = await this._context.getCalendar();
    const now = this._context.now();
    const map: Record<number, ISlaInfo> = {};
    tickets.forEach(ticket => { map[ticket.id] = ticketTimes(ticket, calendar, now); });
    return map;
  }

  public async getActions(ticket: ITicket): Promise<ITicketActions> {
    const [actor, escalation, merge, reopening] = await Promise.all([
      this._context.getActor(), this._context.getSetting('escalation'), this._context.getSetting('merge_settings'), this._context.getSetting('reopening')
    ]);
    return allowedActions(ticket, actor, { escalation, merge, reopening }, this._context.now());
  }

  public async getConversation(ticketId: number): Promise<IConversationEntry[]> {
    const actor = await this._context.getActor();
    const ticket = await this._getVisible(ticketId, actor);
    const entries = isStaff(actor) ? await this._staffConversation(ticket) : await this._requesterConversation(ticket);
    return entries.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  }

  // Creating ---------------------------------------------------------------------------------------------------------

  public async create(input: INewTicket): Promise<{ ticket: ITicket; failedFiles: string[] }> {
    const actor = await this._context.getActor();
    const { data } = this._context;
    const title = input.title.trim();
    if (!title || title.length > TITLE_MAX_LENGTH) {
      throw ruleError('titleRequired');
    }
    checkFileRules(input.files);
    const person = input.raisedFor && isStaff(actor) ? await this._resolvePerson(input.raisedFor) : undefined;
    const raisedFor = person && !samePerson(person, actor) ? person : undefined;
    const now = this._context.now();
    const [calendar, targets] = await Promise.all([this._context.getCalendar(), this._context.getSetting('sla_targets')]);
    const isConfirmation = !!input.sourceTicketNumber && !raisedFor;
    let ticket = await this._createOnce({
      title,
      descriptionHtml: sanitizeHtml(input.descriptionHtml),
      priority: input.priority,
      type: input.type,
      status: 'New',
      requester: raisedFor ?? { id: actor.id, name: actor.name, email: actor.email },
      raisedFor: raisedFor ?? undefined,
      sourceTicketNumber: input.sourceTicketNumber,
      categoryId: input.categoryId,
      subCategoryId: input.subCategoryId,
      channel: input.channel,
      dueAt: isConfirmation ? undefined : dueDate(now, input.priority, targets, calendar),
      // A ticket raised by staff was answered in the same moment: the person was on the phone or at the desk.
      firstReplyDueAt: isConfirmation || raisedFor ? undefined : dueDate(now, input.priority, targets, calendar, 'firstReply'),
      aiAnswerShown: !!input.aiAnswerShown,
      aiAnswerText: input.aiAnswerText ?? ''
    }, now);
    await this._audit.record(createdAudit(ticket, 'New', input.channel) as INewAuditEntry);

    // From here on the ticket exists. A failure is not shown as "not created"; staff browsers complete what is missing.
    let choice: IAssignmentChoice = { source: 'none' };
    try {
      if (isConfirmation) {
        ticket = await data.tickets.update(ticket.id, { number: refNumber(ticket.id) });
      } else {
        ({ ticket, choice } = await this._assignAutomatically(ticket));
      }
    } catch (error) {
      logProblem('Assign new ticket', error);
    }
    if (raisedFor) {
      await data.links.add({
        primaryTicketId: ticket.id, kind: 'raisedFor', expectedPerson: raisedFor, linkedAt: now.toISOString(),
        mirroredStatus: ticket.status, isOpen: true
      });
    }
    const { stored, failed } = await this._links.addFiles(ticket.id, input.files ?? []);
    await this._audit.recordAll(stored.map(file => attachmentAudit(ticket, file.fileName) as INewAuditEntry));
    if (input.aiSessionId) {
      await data.aiLog.save({ sessionId: input.aiSessionId, outcome: 'ticket_created', ticketNumber: ticket.number })
        .catch(error => logProblem('Update assistant session', error));
    }
    if (!isConfirmation) {
      await this._notifications.notify({ kind: 'created', ticket, availableAgents: choice.agent ? [] : await this._availableAgents(ticket) });
      this._notifications.tellRequester(ticket, 'created').catch(() => undefined);
    }
    return { ticket: stored.length > 0 ? { ...ticket, hasAttachments: true } : ticket, failedFiles: failed };
  }

  public async getConfirmationLink(ticket: ITicket): Promise<string> {
    const { pageUrl } = await this._context.getSite();
    return `${pageUrl}${buildHash('requester', '/tickets/new', { confirm: ticket.number })}`;
  }

  public async confirmRaisedTicket(ticketNumber: string): Promise<ITicket> {
    const id = parseRefNumber(ticketNumber);
    if (!id) {
      throw new AppError('not_found', 'This is not a ticket number.');
    }
    const number = refNumber(id);
    const { person } = await this._context.getUser();
    const existing = await this._context.data.tickets.query({ requesterEmail: person.email, sourceTicketNumber: number, sortBy: 'id', sortDescending: false, pageSize: 5 });
    const first = existing.items.find(ticket => samePerson(ticket.createdBy, person));
    if (first) {
      return first;
    }
    const { ticket } = await this.create({
      title: format(serviceStrings.confirmationTitle, number), descriptionHtml: '', priority: 'Medium', type: 'Request',
      channel: 'Portal', sourceTicketNumber: number
    });
    return ticket;
  }

  // Conversation -----------------------------------------------------------------------------------------------------

  public async reply(ticketId: number, input: IReplyInput): Promise<{ failedFiles: string[] }> {
    const actor = await this._context.getActor();
    let ticket = await this._getVisible(ticketId, actor);
    const { data } = this._context;
    const html = sanitizeHtml(input.html);
    const files = input.files ?? [];
    checkFileRules(files);
    if (isEmptyHtml(html) && files.length === 0) {
      throw ruleError('emptyText');
    }
    if (isStaff(actor) && isLinked(ticket)) {
      throw ruleError('linkedTicket');
    }
    if (!(await this.getActions(ticket)).canReply) {
      throw ruleError('transition');
    }
    if (replyTakesOver(ticket, actor)) {
      ticket = await this.takeOver(ticketId, input.classification);
    }
    let commentId: number | undefined;
    if (!isEmptyHtml(html)) {
      const comment = await data.comments.add({ ticketId, html, isImportant: input.isImportant, isUrgent: input.isUrgent });
      commentId = comment.id;
      if (isStaff(actor)) {
        await this._links.publish(ticketId, threadEntryOf(comment));
        await this._noteFirstReply(ticket);
      }
      if (input.isUrgent) {
        await this._audit.record(urgentCommentAudit(ticket) as INewAuditEntry);
      }
    }
    const failedFiles = await this._storeFiles(ticket, files, actor);
    if (commentId !== undefined) {
      await this._notifications.notify({ kind: 'reply', ticket });
      if (isStaff(actor)) {
        this._notifications.tellRequester(ticket, 'reply').catch(() => undefined);
      }
    }
    if (commentId !== undefined || failedFiles.length < files.length) {
      await this._afterAnswer(ticketId, actor);
    }
    if (input.newStatus && isStaff(actor) && input.newStatus !== ticket.status) {
      await this.changeStatus(ticketId, input.newStatus);
    }
    return { failedFiles };
  }

  /** Reports and the clock of the first reply need the moment. A failure must not undo a reply that was sent. */
  private async _noteFirstReply(ticket: ITicket): Promise<void> {
    if (!ticket.firstReplyAt && ticket.firstReplyDueAt) {
      await this._context.data.tickets.update(ticket.id, { firstReplyAt: this._context.now().toISOString() })
        .catch(error => logProblem('Note the first reply', error));
    }
  }

  public async addNote(ticketId: number, input: Pick<IReplyInput, 'html' | 'files' | 'isImportant' | 'isUrgent'>): Promise<{ failedFiles: string[] }> {
    await this._context.demandStaff();
    const { data } = this._context;
    const html = sanitizeHtml(input.html);
    const files = input.files ?? [];
    checkFileRules(files);
    if (isEmptyHtml(html) && files.length === 0) {
      throw ruleError('emptyText');
    }
    const ticket = await data.tickets.get(ticketId);
    const note = await data.notes.add({ ticketId, html, isImportant: input.isImportant, isUrgent: input.isUrgent });
    const failedFiles: string[] = [];
    for (const file of files) {
      try {
        await addUnderFreeName(name => data.notes.addAttachment(note.id, { ...file, fileName: name }), file.fileName);
      } catch (error) {
        logProblem('Upload file', error);
        failedFiles.push(file.fileName);
      }
    }
    if (input.isUrgent) {
      await this._audit.record(urgentCommentAudit(ticket) as INewAuditEntry);
    }
    await this._notifications.notify({ kind: 'internalNote', ticket });
    return { failedFiles };
  }

  public async flagEntry(ticketId: number, entryId: string, flags: { isImportant?: boolean; isUrgent?: boolean }): Promise<void> {
    await this._context.demandStaff();
    const { data } = this._context;
    // The conversation shows replies (c), replies on linked tickets (l) and notes (n).
    const entry = (await this.getConversation(ticketId)).find(item => item.id === entryId);
    if (!entry || entry.kind !== 'reply') {
      throw new AppError('not_found', 'The entry was not found.');
    }
    const id = Number(entryId.slice(1));
    const stored = await (entry.visibility === 'internal' ? data.notes : data.comments).setFlags(id, flags);
    if (entry.visibility === 'public' && !entry.fromRequester && !entry.isForeign) {
      // The requester reads the copy. The same ID replaces the entry.
      await this._links.publish(ticketId, threadEntryOf(stored));
    }
    if (flags.isUrgent && !entry.isUrgent) {
      await this._audit.record(urgentCommentAudit(await data.tickets.get(ticketId)) as INewAuditEntry);
    }
  }

  public async addFiles(ticketId: number, files: IFileUpload[]): Promise<{ failedFiles: string[] }> {
    const actor = await this._context.getActor();
    const ticket = await this._getVisible(ticketId, actor);
    checkFileRules(files);
    if (isStaff(actor) && isLinked(ticket)) {
      throw ruleError('linkedTicket');
    }
    if (!(await this.getActions(ticket)).canReply) {
      throw ruleError('transition');
    }
    const failedFiles = await this._storeFiles(ticket, files, actor);
    if (failedFiles.length < files.length) {
      await this._afterAnswer(ticketId, actor);
    }
    return { failedFiles };
  }

  /**
   * After an answer of the requester: a waiting ticket goes back to work and its clock runs again. Any other ticket is
   * written too, so that "Last change" names this moment: a comment alone does not change the row of the ticket.
   */
  private async _afterAnswer(ticketId: number, actor: IActor): Promise<void> {
    if (isStaff(actor)) {
      return;
    }
    const { data } = this._context;
    for (let round = 1; round <= ANSWER_ROUNDS; round++) {
      try {
        const ticket = await data.tickets.get(ticketId);
        const plan = planAnswer(ticket, actor, await this._context.getCalendar(), this._context.now());
        if (plan.allowed) {
          await data.tickets.update(ticketId, plan.change as ITicketFields, ticket.etag);
          await this._audit.recordAll(plan.audit as INewAuditEntry[]);
        } else {
          await data.tickets.update(ticketId, { title: ticket.title }, ticket.etag);
        }
        return;
      } catch (error) {
        // The answer is stored: it must not look lost. A staff browser repeats this step (`_resumeAnswered`).
        logProblem('Continue after an answer', error);
        if (toAppError(error).code !== 'conflict') {
          return;
        }
      }
    }
  }

  // Changes ----------------------------------------------------------------------------------------------------------

  public async changeStatus(ticketId: number, status: TicketStatus): Promise<ITicket> {
    const actor = await this._context.getActor();
    let ticket = await this._getVisible(ticketId, actor);
    if (status === 'Spam' && isStaff(actor)) {
      ticket = withLinkCount(ticket, await this._links.linksOf(ticketId));
    }
    const calendar = await this._context.getCalendar();
    const plan = ticket.status === 'Spam' && status === 'New'
      ? planRestoreFromSpam(ticket, actor, calendar, this._context.now())
      : planStatusChange(ticket, status, actor, calendar, this._context.now());
    return this._apply(ticket, demandAllowed(plan), actor);
  }

  public async updateClassification(ticketId: number, change: ITicketClassification): Promise<ITicket> {
    const actor = await this._context.demandStaff();
    const ticket = await this._context.data.tickets.get(ticketId);
    const [calendar, targets, names] = await Promise.all([
      this._context.getCalendar(), this._context.getSetting('sla_targets'), this._namesOf(change)
    ]);
    // Another category without a sub-category empties the old sub-category, which belongs to the old category.
    const dropsSub = change.categoryId !== undefined && change.categoryId !== ticket.categoryId && change.subCategoryId === undefined;
    const plan = demandAllowed(planClassification(
      ticket, { ...change, ...names, ...(dropsSub ? { subCategoryName: '' } : {}) }, actor, targets, calendar, this._context.now()
    ));
    return this._apply(ticket, plan, actor, {
      type: change.type, categoryId: change.categoryId, subCategoryId: dropsSub ? null : change.subCategoryId
    });
  }

  public async assign(ticketId: number, agent: IPerson): Promise<ITicket> {
    const actor = await this._context.demandStaff();
    const ticket = await this._context.data.tickets.get(ticketId);
    const plan = demandAllowed(planAssignment(ticket, agent, actor, await this._context.getCalendar(), this._context.now()));
    return this._apply(ticket, plan, actor);
  }

  public async takeOver(ticketId: number, classification: ITicketClassification = {}): Promise<ITicket> {
    const actor = await this._context.demandStaff();
    const ticket = await this._context.data.tickets.get(ticketId);
    const names = await this._namesOf(classification);
    const completed: ITicket = {
      ...ticket, ...classification, categoryName: names.categoryName ?? ticket.categoryName, subCategoryName: names.subCategoryName ?? ticket.subCategoryName
    };
    const me: IPerson = { id: actor.id, name: actor.name, email: actor.email };
    const subCategories = await this._context.data.reference.listSubCategories();
    const hasSubCategories = subCategories.some(item => item.isActive && item.categoryId === completed.categoryId);
    // Also for a supervisor: a ticket needs a category before work starts.
    const plan = demandAllowed(planAssignment(completed, me, actor, await this._context.getCalendar(), this._context.now(), hasSubCategories));
    if (!completed.categoryName) {
      throw ruleError('categoryRequired');
    }
    return this._apply(ticket, plan, actor, { categoryId: classification.categoryId, subCategoryId: classification.subCategoryId, type: classification.type });
  }

  public async unassign(ticketId: number): Promise<ITicket> {
    const actor = await this._context.demandStaff();
    const ticket = await this._context.data.tickets.get(ticketId);
    return this._apply(ticket, demandAllowed(planUnassignment(ticket, actor, await this._context.getCalendar(), this._context.now())), actor);
  }

  public async delegateMine(to: IPerson): Promise<IBulkResult> {
    const actor = await this._context.demandStaff();
    const { items } = await this.queryAll({ assignedTo: actor.email, statuses: [...OPEN_STATUSES], isLinked: false });
    return this._each(items.map(ticket => ticket.id), id => this.assign(id, to));
  }

  public async resolve(ticketId: number, input: IResolveInput): Promise<{ ticket: ITicket; article?: IArticle }> {
    const actor = await this._context.demandStaff();
    const ticket = await this._context.data.tickets.get(ticketId);
    const resolutionHtml = sanitizeHtml(input.resolutionHtml);
    const plan = demandAllowed(planStatusChange(ticket, 'Resolved', actor, await this._context.getCalendar(), this._context.now(), resolutionHtml));
    const updated = await this._apply(ticket, plan, actor, { knowledgeDraft: input.createKnowledgeDraft ? 'Pending' : 'No' });
    if (!input.createKnowledgeDraft) {
      return { ticket: updated };
    }
    // The ticket is resolved. When the draft fails, "Pending" stays and the user can create it again.
    try {
      const article = await this.createKnowledgeDraft(ticketId);
      return { ticket: await this._context.data.tickets.get(ticketId), article };
    } catch (error) {
      logProblem('Create article draft', error);
      return { ticket: updated };
    }
  }

  public async createKnowledgeDraft(ticketId: number): Promise<IArticle> {
    await this._context.demandStaff();
    const ticket = await this._context.data.tickets.get(ticketId);
    if (!(await this.getActions(ticket)).canCreateKnowledgeDraft) {
      throw ruleError('notResolved');
    }
    const knowledge = this._options.getKnowledge();
    // Creating the draft also marks the ticket.
    return knowledge.createDraft((await knowledge.draftFromTicket(ticketId)).input);
  }

  public async close(ticketId: number, feedback: { score?: number; comment?: string } = {}): Promise<ITicket> {
    const actor = await this._context.getActor();
    const ticket = await this._getVisible(ticketId, actor);
    const calendar = await this._context.getCalendar();
    const plan = actor.role === 'requester'
      ? planCloseWithFeedback(ticket, actor, feedback, calendar, this._context.now())
      : planStatusChange(ticket, 'Closed', actor, calendar, this._context.now());
    return this._apply(ticket, demandAllowed(plan), actor);
  }

  public async rate(ticketId: number, feedback: { score?: number; comment?: string }): Promise<ITicket> {
    const actor = await this._context.getActor();
    const ticket = await this._getVisible(ticketId, actor);
    return this._apply(ticket, demandAllowed(planFeedback(ticket, actor, feedback)), actor);
  }

  public async reopen(ticketId: number, reason: string): Promise<ITicket> {
    const actor = await this._context.getActor();
    const ticket = await this._getVisible(ticketId, actor);
    const plan = demandAllowed(planReopen(ticket, actor, await this._context.getCalendar(), this._context.now(), await this._context.getSetting('reopening'), escapeHtml(reason)));
    const updated = await this._apply(ticket, plan, actor);
    await this._saveReason(updated, actor, serviceStrings.reopenReason, reason);
    return updated;
  }

  public suggestsReopening(ticket: ITicket, text: string): boolean {
    return ticket.status === 'Resolved' && suggestsReopening(text);
  }

  public async escalate(ticketId: number, reason: string): Promise<ITicket> {
    const actor = await this._context.getActor();
    const ticket = await this._getVisible(ticketId, actor);
    const [calendar, settings] = await Promise.all([this._context.getCalendar(), this._context.getSetting('escalation')]);
    const updated = await this._apply(ticket, demandAllowed(planEscalation(ticket, actor, settings, calendar, this._context.now())), actor);
    await this._saveReason(updated, actor, serviceStrings.escalationReason, reason);
    return updated;
  }

  // Merging ----------------------------------------------------------------------------------------------------------

  public async checkMerge(input: IMergeInput): Promise<IMergeCheck> {
    const actor = await this._context.demandStaff();
    const [{ primary, others, links }, settings] = await Promise.all([this._mergeParts(input), this._context.getSetting('merge_settings')]);
    const { problems, linkedAfter } = checkMerge({ primary, others, links }, actor, settings);
    const problem = problems[0];
    return {
      allowed: problems.length === 0, reason: problem?.reason, ticketId: problem?.ticketId, maxPerGroup: settings.maxPerGroup,
      roomLeft: Math.max(0, settings.maxPerGroup - 1 - (linkedAfter - others.length))
    };
  }

  public async merge(input: IMergeInput): Promise<IBulkResult> {
    const actor = await this._context.demandStaff();
    const { data } = this._context;
    const [{ primary, others, links }, settings] = await Promise.all([this._mergeParts(input), this._context.getSetting('merge_settings')]);
    const plan = demandAllowed(planMerge({ primary, others, links, reason: input.reason, trust: await data.tickets.getTrust(primary.id) }, actor, settings, this._context.now()));
    const result = await this._each(plan.children.map(child => child.ticketId), async id => {
      const newLink = plan.newLinks.find(link => link.linkedTicketId === id) as Omit<ITicketLink, 'id' | 'etag'>;
      const child = plan.children.find(item => item.ticketId === id) as (typeof plan.children)[0];
      const ticket = others.find(other => other.id === id) as ITicket;
      // The row first: if the ticket write fails, the next check of linked tickets completes the merge.
      const link = await data.links.add(newLink);
      await data.tickets.update(id, child.change as ITicketFields);
      // Tickets that were linked to this one follow it to the new main ticket.
      for (const moved of links.filter(item => item.isOpen && item.primaryTicketId === id)) {
        await data.links.update(moved.id, { primaryTicketId: primary.id, mirroredStatus: newLink.mirroredStatus }, moved.etag);
        if (moved.linkedTicketId) {
          await data.tickets.update(moved.linkedTicketId, child.change as ITicketFields);
        }
      }
      await this._links.copyToMain(ticket, link);
      await this._links.addEntries(id, [this._threadEntry('merged', primary.status, actor, textToHtml(serviceStrings.mergedNotice))]);
      await this._audit.recordAll(plan.audit.filter(entry => entry.ticketId === id) as INewAuditEntry[]);
    });
    if (result.succeeded.length > 0) {
      const count = (await this._links.linksOf(primary.id)).filter(link => link.isOpen).length;
      await data.tickets.update(primary.id, { mergedCount: count });
      await this._audit.recordAll(plan.audit.filter(entry => entry.ticketId === primary.id) as INewAuditEntry[]);
      await this._notifications.notify({ kind: 'merged', primary, children: others.filter(other => result.succeeded.indexOf(other.id) >= 0) });
    }
    return result;
  }

  public async notifyLinked(primaryId: number, html: string): Promise<IBulkResult> {
    const actor = await this._context.demandStaff();
    const safe = sanitizeHtml(html);
    if (isEmptyHtml(safe)) {
      throw ruleError('emptyText');
    }
    const links = (await this._links.linksOf(primaryId)).filter(link => link.isOpen && link.linkedTicketId);
    const entry = this._threadEntry('reply', 'notice', actor, safe);
    const result = await this._each(links.map(link => link.linkedTicketId as number), async id => {
      await this._links.addEntries(id, [entry]);
      await this._audit.record({ ...linkedNotifyAudit({ id }, primaryId), details: `Notice sent to the requester of this ticket.` } as INewAuditEntry);
    });
    return result;
  }

  // Several tickets --------------------------------------------------------------------------------------------------

  public async bulk(ticketIds: number[], action: BulkAction): Promise<IBulkResult> {
    await this._context.demandStaff();
    return this._each(ticketIds, id => {
      switch (action.kind) {
        case 'status': return this.changeStatus(id, action.status);
        case 'priority': return this.updateClassification(id, { priority: action.priority });
        case 'assign': return this.assign(id, action.agent);
        case 'resolve': return this.resolve(id, { resolutionHtml: action.resolutionHtml, createKnowledgeDraft: false });
      }
    });
  }

  public async getPins(role: Role): Promise<number[]> {
    return (await this._context.data.userState.read('pins'))?.[role] ?? [];
  }

  public async setPinned(role: Role, ticketId: number, pinned: boolean): Promise<number[]> {
    const pins = (await this._context.data.userState.read('pins')) ?? {};
    const others = (pins[role] ?? []).filter(id => id !== ticketId);
    const next = pinned ? [ticketId, ...others] : others;
    await this._context.data.userState.write('pins', { ...pins, [role]: next });
    return next;
  }

  public async listStalePending(): Promise<{ ticket: ITicket; pendingHours: number; stage: 'reminder1' | 'reminder2' | 'close' }[]> {
    await this._context.demandSupervisor();
    const [settings, pending] = await Promise.all([
      this._context.getSetting('pending_user'), this.queryAll({ statuses: ['Pending'], isLinked: false }, 5000)
    ]);
    const now = this._context.now();
    const rows: { ticket: ITicket; pendingHours: number; stage: 'reminder1' | 'reminder2' | 'close' }[] = [];
    pending.items.forEach(ticket => {
      const stage = followUpStage(ticket, settings, now);
      if (stage !== 'none') {
        rows.push({ ticket, stage, pendingHours: Math.floor((now.getTime() - Date.parse(ticket.pendingSince as string)) / HOUR) });
      }
    });
    return rows.sort((a, b) => b.pendingHours - a.pendingHours);
  }

  public async remindPending(ticketIds: number[]): Promise<IBulkResult> {
    await this._context.demandSupervisor();
    return this._each(ticketIds, async id => {
      const ticket = await this._context.data.tickets.get(id);
      if (ticket.status !== 'Pending') {
        throw ruleError('notPending');
      }
      await this.reply(id, { html: textToHtml(serviceStrings.reminder) });
    });
  }

  public async closeStalePending(ticketIds: number[]): Promise<IBulkResult> {
    const actor = await this._context.demandSupervisor();
    const [settings, calendar] = await Promise.all([this._context.getSetting('pending_user'), this._context.getCalendar()]);
    return this._each(ticketIds, async id => {
      // Somebody with a linked ticket can have answered there.
      await this._links.syncLinks(await this._links.linksOf(id));
      const ticket = await this._context.data.tickets.get(id);
      if (await this._isAnswered(ticket)) {
        await this._resume(ticket, actor);
        throw ruleError('answered');
      }
      const plan = planCloseWithoutAnswer(ticket, actor, settings, calendar, this._context.now(), textToHtml(serviceStrings.closedWithoutAnswer));
      await this._apply(ticket, demandAllowed(plan), actor);
    });
  }

  /** Asks for the comments again: the write that starts the clock after an answer can have failed. */
  private async _isAnswered(ticket: ITicket): Promise<boolean> {
    if (ticket.status !== 'Pending') {
      return false;
    }
    return isAnswered(ticket, answerTimes(ticket, await this._context.data.comments.listByTicket(ticket.id)));
  }

  private async _resume(ticket: ITicket, actor: IActor): Promise<void> {
    await this._apply(ticket, demandAllowed(planAnswer(ticket, actor, await this._context.getCalendar(), this._context.now())), actor, {}, true);
  }

  // Work for a staff browser -----------------------------------------------------------------------------------------

  public async runStaffTasks(): Promise<{ assigned: number; alerts: number; linked: number }> {
    const actor = await this._context.getActor();
    const result = { assigned: 0, alerts: 0, linked: 0 };
    if (!isStaff(actor)) {
      return result;
    }
    // One part that fails must not stop the others; the next round tries again.
    const run = async (name: string, everyMs: number, work: () => Promise<number>): Promise<number> => {
      const now = this._context.now().getTime();
      if (now - (this._lastRun[name] ?? -Infinity) < everyMs) {
        return 0;
      }
      this._lastRun[name] = now;
      try {
        return await work();
      } catch (error) {
        logProblem(name, error);
        return 0;
      }
    };
    result.linked = await run('Confirmations', CONFIRMATIONS_EVERY, () => this._completeConfirmations());
    result.linked += await run('Linked tickets', LINKS_EVERY, async () => {
      const count = await this._links.syncLinks(await this._context.data.links.query({ isOpen: true }));
      await this._links.repairMarks();
      const recent = await this._context.data.comments.listRecent(new Date(this._context.now().getTime() - 24 * HOUR).toISOString(), { pageSize: 200 });
      await this._copyMissingReplies(actor, recent.items);
      await this._resumeAnswered(actor, recent.items);
      return count;
    });
    result.assigned = await run('New tickets', 0, () => this._assignLeftTickets());
    result.alerts = await run('Due dates', ALERTS_EVERY, () => this._sendAlerts());
    return result;
  }

  private async _completeConfirmations(): Promise<number> {
    const open = await this._context.data.links.query({ isOpen: true });
    return this._links.syncLinks(open.filter(link => link.kind === 'raisedFor' && !link.linkedTicketId));
  }

  private async _assignLeftTickets(): Promise<number> {
    const { data } = this._context;
    const before = new Date(this._context.now().getTime() - ASSIGN_AFTER).toISOString();
    const page = await data.tickets.query({ statuses: ['New'], assignedTo: null, isLinked: false, created: { to: before }, pageSize: 50 });
    let count = 0;
    for (const ticket of page.items.filter(item => !this._leftAlone.has(item.id))) {
      if (!needsAutomaticAssignment(ticket, await this._assignmentsByStaff(ticket)) || (await this._waitsForLink(ticket))) {
        this._leftAlone.add(ticket.id);
        continue;
      }
      try {
        const current = await this._withDueDate(ticket);
        const { choice } = await this._assignAutomatically(current, current.etag);
        if (choice.agent) {
          count++;
          await this._notifications.notify({ kind: 'assigned', isAutomatic: true, ticket: { ...ticket, assignedAgent: choice.agent as IPerson } });
        } else {
          this._leftAlone.add(ticket.id);
        }
      } catch (error) {
        // `conflict`: another staff browser was faster.
        if (toAppError(error).code !== 'conflict') {
          throw error;
        }
      }
    }
    return count;
  }

  /**
   * Everybody may add rows to the audit log, for any ticket, so only rows of staff count. The last editor of a ticket
   * is staff too when he or she did not create it: requesters cannot change tickets of others.
   */
  private async _assignmentsByStaff(ticket: ITicket): Promise<AuditAction[]> {
    const { items } = await readAll(
      request => this._context.data.audit.query({ ticketId: ticket.id, actions: ['Assigned', 'Unassigned'], ...request }), AUDIT_ROWS_CHECKED
    );
    if (items.length === 0) {
      return [];
    }
    const staff = await this._context.getKnownStaff();
    const editor = samePerson(ticket.modifiedBy, ticket.createdBy) ? undefined : ticket.modifiedBy;
    return items.filter(entry => samePerson(entry.by, editor) || staff.some(person => samePerson(person, entry.by))).map(entry => entry.action);
  }

  /** A confirmation that belongs to nobody becomes an ordinary ticket, and staff see why. */
  private async _waitsForLink(ticket: ITicket): Promise<boolean> {
    const sourceId = parseRefNumber(ticket.sourceTicketNumber ?? '');
    if (!sourceId) {
      return false;
    }
    const links = await this._context.data.links.query({ primaryIds: [sourceId] });
    if (links.some(link => link.linkedTicketId === ticket.id)) {
      return true;
    }
    // Every new staff browser checks the ticket again, but one note is enough.
    const text = format(serviceStrings.confirmationRefused, refNumber(sourceId));
    const notes = await this._context.data.notes.listByTicket(ticket.id);
    // As text: SharePoint puts its own element around saved rich text.
    if (!notes.some(note => plainText(note.html) === text)) {
      await this._context.data.notes.add({ ticketId: ticket.id, html: textToHtml(text) });
    }
    return false;
  }

  /**
   * A confirmation has no due date while it waits for its link. Refused, it is an ordinary ticket and gets one. This is
   * also how its owner, who cannot read links and notes, learns that the check is over.
   */
  private async _withDueDate(ticket: ITicket): Promise<ITicket> {
    if (!ticket.sourceTicketNumber || ticket.dueAt) {
      return ticket;
    }
    const [calendar, targets] = await Promise.all([this._context.getCalendar(), this._context.getSetting('sla_targets')]);
    return this._context.data.tickets.update(ticket.id, {
      dueAt: dueDate(ticket.createdAt, ticket.priority, targets, calendar), firstReplyDueAt: dueDate(ticket.createdAt, ticket.priority, targets, calendar, 'firstReply')
    }, ticket.etag);
  }

  private async _sendAlerts(): Promise<number> {
    const { data } = this._context;
    const calendar = await this._context.getCalendar();
    const now = this._context.now();
    const soon = new Date(now.getTime() + 14 * 24 * HOUR).toISOString();
    const { items } = await this.queryAll({ statuses: OPEN_STATUSES.filter(status => status !== 'Pending'), isLinked: false, due: { to: soon } });
    let count = 0;
    for (const alert of dueSlaAlerts(items, [], calendar, now)) {
      const ticket = items.find(item => item.id === alert.ticketId) as ITicket;
      // "Overdue" can be sent only after the present due date, so a new due date allows a new alert.
      const from = alert.event === 'SLA Breached' ? (ticket.dueAt as string) : ticket.createdAt;
      if (!(await data.notifications.exists(ticket.id, alert.event, from, await this._context.getKnownStaff()))) {
        await this._notifications.notify({ kind: 'sla', ticket, event: alert.event });
        count++;
      }
    }
    return count;
  }

  /** The own replies of the last day whose copy for the requester is missing, for example because the tab was closed. */
  private async _copyMissingReplies(actor: IActor, recent: IStoredComment[]): Promise<void> {
    const { data } = this._context;
    const own = recent.filter(comment => sameEmail(comment.by.email, actor.email));
    const ticketIds = own.map(comment => comment.ticketId).filter((id, index, all) => all.indexOf(id) === index).slice(0, 100);
    if (ticketIds.length === 0) {
      return;
    }
    const threads = await data.tickets.listPublicThreads(ticketIds);
    for (const comment of own) {
      const thread = threads.find(item => item.ticketId === comment.ticketId);
      if (thread && !thread.entries.some(entry => entry.id === String(comment.id))) {
        const ticket = await data.tickets.get(comment.ticketId);
        // An own ticket of a staff member: the comment was written as requester and is no staff reply.
        if (!samePerson(ticket.createdBy, actor)) {
          await this._links.publish(comment.ticketId, threadEntryOf(comment));
        }
      }
    }
  }

  /** Tickets that still wait although their requester answered during the last day. */
  private async _resumeAnswered(actor: IActor, recent: IStoredComment[]): Promise<void> {
    const ids = recent.map(comment => comment.ticketId).filter((id, index, all) => all.indexOf(id) === index).slice(0, 100);
    if (ids.length === 0) {
      return;
    }
    const waiting = await this._context.data.tickets.query({ ids, statuses: ['Pending'], isLinked: false, pageSize: 100 });
    for (const ticket of waiting.items) {
      if (isAnswered(ticket, answerTimes(ticket, recent.filter(comment => comment.ticketId === ticket.id)))) {
        await this._resume(ticket, actor).catch(error => logProblem('Continue after an answer', error));
      }
    }
  }

  // Helpers ----------------------------------------------------------------------------------------------------------

  /** A supervisor who works as requester sees own tickets only, like everybody in that role. */
  private async _scoped(query: ITicketQuery): Promise<ITicketQuery> {
    const actor = await this._context.getActor();
    return actor.role === 'requester' ? { ...query, requesterEmail: actor.email } : query;
  }

  private async _getVisible(id: number, actor: IActor): Promise<ITicket> {
    const ticket = await this._context.data.tickets.get(id);
    if (!maySee(ticket, actor)) {
      throw new AppError('not_found', 'The ticket belongs to somebody else.');
    }
    return ticket;
  }

  /**
   * Writes a permitted change with everything that belongs to it: audit, public thread, linked tickets, messages.
   * Requesters write only to their own ticket; a staff browser passes the change on.
   */
  private async _apply(
    ticket: ITicket, plan: ITicketPlan, actor: IActor, extra: ITicketFields = {}, isAutomatic: boolean = false
  ): Promise<ITicket> {
    const { data } = this._context;
    // A solution is an answer too.
    const firstReply: ITicketFields = isStaff(actor) && plan.change.status === 'Resolved' && ticket.firstReplyDueAt && !ticket.firstReplyAt
      ? { firstReplyAt: this._context.now().toISOString() } : {};
    let updated = await data.tickets.update(ticket.id, { ...extra, ...firstReply, ...(plan.change as ITicketFields) }, ticket.etag);
    await this._audit.recordAll(plan.audit as INewAuditEntry[]);
    const isNewStatus = updated.status !== ticket.status;
    const isNewAgent = !!updated.assignedAgent && !samePerson(updated.assignedAgent, ticket.assignedAgent);
    if (isStaff(actor) && !isLinked(ticket) && (isNewStatus || isNewAgent || plan.change.resolutionHtml !== undefined)) {
      const links = await this._links.linksOf(ticket.id);
      if (isNewStatus && updated.status !== 'Spam') {
        const isReopened = ticket.status === 'Resolved' && updated.status === 'New';
        const html = isReopened ? textToHtml(serviceStrings.reopenedNotice)
          : textToHtml(format(serviceStrings.statusNotice, sharedStrings[`status${updated.status}` as const]));
        const solution = updated.status === 'Resolved' ? updated.resolutionHtml : '';
        await this._links.publish(ticket.id, this._threadEntry(isReopened ? 'reopened' : 'status', updated.status, actor, html + solution), links);
      }
      const linked = await this._links.mirror(updated, links, isNewStatus);
      if (updated.status === 'Resolved') {
        await this._audit.recordAll(linked.map(item => linkedNotifyAudit(item, ticket.id) as INewAuditEntry));
      }
      // The thread is a column of the ticket, so the version has moved on.
      updated = await data.tickets.get(ticket.id);
    }
    if (!isAutomatic) {
      await this._announce(ticket, updated, isNewStatus, isNewAgent);
    }
    const news = isNewStatus && isStaff(actor) ? NEWS_OF_STATUS[updated.status] : undefined;
    if (news) {
      this._notifications.tellRequester(updated, news).catch(() => undefined);
    }
    return updated;
  }

  private async _announce(before: ITicket, after: ITicket, isNewStatus: boolean, isNewAgent: boolean): Promise<void> {
    if (isNewStatus && after.status === 'Escalated') {
      await this._notifications.notify({ kind: 'escalated', ticket: after });
    } else if (isNewStatus && before.status === 'Resolved' && after.status === 'New') {
      await this._notifications.notify({ kind: 'reopened', ticket: after });
    } else if (isNewAgent) {
      await this._notifications.notify({ kind: 'assigned', ticket: after });
    }
  }

  private _threadEntry(kind: 'reply' | 'status' | 'merged' | 'reopened' | 'file', detail: string, actor: IActor, html: string): ReturnType<typeof threadEntryOf> {
    const at = this._context.now().toISOString();
    return { id: threadEntryId(kind, detail, at), at, by: actor.name, kind, html };
  }

  private async _saveReason(ticket: ITicket, actor: IActor, text: string, reason: string): Promise<void> {
    if (reason.trim()) {
      const store = isStaff(actor) ? this._context.data.notes : this._context.data.comments;
      await store.add({ ticketId: ticket.id, html: textToHtml(format(text, reason.trim())) });
    }
  }

  /** Files go to the ticket itself, and files from staff also to its linked tickets. */
  private async _storeFiles(ticket: ITicket, files: readonly IFileUpload[], actor: IActor): Promise<string[]> {
    if (files.length === 0) {
      return [];
    }
    const { stored, failed } = await this._links.addFiles(ticket.id, files);
    await this._audit.recordAll(stored.map(file => attachmentAudit(ticket, file.fileName) as INewAuditEntry));
    if (stored.length > 0) {
      if (isStaff(actor)) {
        const names = stored.map(file => file.fileName).join(', ');
        const targets = await this._links.publish(ticket.id, this._threadEntry('file', 'staff', actor, textToHtml(format(serviceStrings.filesNotice, names))));
        for (const id of targets.filter(target => target !== ticket.id)) {
          await this._links.addFiles(id, files.filter(file => failed.indexOf(file.fileName) < 0));
        }
      }
      await this._notifications.notify({ kind: 'attachment', ticket });
    }
    return failed;
  }

  /** After an uncertain failure the ticket may exist. Look for it before the user tries again and creates a second one. */
  private async _createOnce(fields: ITicketFields, startedAt: Date): Promise<ITicket> {
    const { tickets } = this._context.data;
    try {
      return await tickets.create(fields);
    } catch (error) {
      const { code } = toAppError(error);
      if (code !== 'offline' && code !== 'unexpected') {
        throw error;
      }
      const { person } = await this._context.getUser();
      const from = new Date(startedAt.getTime() - MINUTE).toISOString();
      const recent = await tickets.query({ requesterEmail: fields.requester?.email, created: { from }, pageSize: 10 }).catch(() => undefined);
      const found = recent?.items.find(ticket => ticket.title === fields.title && samePerson(ticket.createdBy, person) && !ticket.isNumberStored);
      if (!found) {
        throw error;
      }
      return found;
    }
  }

  private async _assignAutomatically(ticket: ITicket, etag?: string): Promise<{ ticket: ITicket; choice: IAssignmentChoice }> {
    const { data } = this._context;
    const [settings, categories, roster, calendar] = await Promise.all([
      this._context.getSetting('auto_assignment'), data.reference.listCategories(), this._roster(), this._context.getCalendar()
    ]);
    const category = categories.find(item => item.id === ticket.categoryId);
    const choice = chooseAgent({
      ticketId: ticket.id, subCategoryId: ticket.subCategoryId, rotation: category?.agents ?? [], roster, settings
    });
    const plan = planAutomaticAssignment(ticket, choice, calendar, this._context.now());
    if (!plan.allowed) {
      // Without a needed change nothing is written: a new version would refuse a colleague who takes the ticket right now.
      return { choice, ticket: ticket.isNumberStored ? ticket : await data.tickets.update(ticket.id, { number: refNumber(ticket.id) }, etag) };
    }
    const updated = await data.tickets.update(ticket.id, { ...(plan.change as ITicketFields), number: refNumber(ticket.id) }, etag);
    await this._audit.recordAll(plan.audit as INewAuditEntry[]);
    return { choice, ticket: updated };
  }

  private async _roster(): Promise<IRosterEntry[]> {
    return this._context.data.reference.listAgents();
  }

  /** Who is told about a ticket without an agent: available agents of the category, otherwise all available agents. */
  private async _availableAgents(ticket: ITicket): Promise<IPerson[]> {
    try {
      const { reference } = this._context.data;
      const [categories, agents] = await Promise.all([reference.listCategories(), reference.listAgents()]);
      const available = agents.filter(isAvailable).map(agent => agent.person);
      const mapped = categories.find(item => item.id === ticket.categoryId)?.agents ?? [];
      const inCategory = available.filter(person => mapped.some(entry => samePerson(entry.agent, person)));
      return inCategory.length > 0 ? inCategory : available;
    } catch (error) {
      logProblem('Find available agents', error);
      return [];
    }
  }

  private async _resolvePerson(raisedFor: { email: string; name: string }): Promise<IPerson> {
    const person = await this._context.data.identity.resolvePerson(raisedFor.email);
    if (!person || person.id <= 0) {
      throw new AppError('validation', 'The person was not found.', { rule: 'raisedFor' });
    }
    return person;
  }

  private async _namesOf(change: ITicketClassification): Promise<{ categoryName?: string; subCategoryName?: string }> {
    const { reference } = this._context.data;
    const names: { categoryName?: string; subCategoryName?: string } = {};
    if (change.categoryId !== undefined) {
      names.categoryName = (await reference.listCategories()).find(item => item.id === change.categoryId)?.name ?? '';
    }
    if (change.subCategoryId !== undefined) {
      names.subCategoryName = (await reference.listSubCategories()).find(item => item.id === change.subCategoryId)?.name ?? '';
    }
    return names;
  }

  private async _mergeParts(input: Pick<IMergeInput, 'primaryId' | 'otherIds'>): Promise<{ primary: ITicket; others: ITicket[]; links: ITicketLink[] }> {
    const { data } = this._context;
    const ids = input.otherIds.filter((id, index, all) => id !== input.primaryId && all.indexOf(id) === index);
    const [primary, others, links] = await Promise.all([
      data.tickets.get(input.primaryId),
      ids.length > 0 ? data.tickets.query({ ids, pageSize: 200 }).then(page => page.items) : Promise.resolve([]),
      data.links.query({ primaryIds: [input.primaryId, ...ids] })
    ]);
    if (others.length < ids.length) {
      throw new AppError('not_found', 'One of the tickets was not found.');
    }
    return { primary, others, links };
  }

  private async _requesterConversation(ticket: ITicket): Promise<IConversationEntry[]> {
    const { data } = this._context;
    const [thread, own] = await Promise.all([data.tickets.getPublicThread(ticket.id), data.comments.listByTicket(ticket.id)]);
    return [
      ...thread.entries.map((entry): IConversationEntry => ({
        id: `t${entry.id}`, ticketId: ticket.id, at: entry.at, by: { id: 0, name: entry.by, email: '' }, html: sanitizeHtml(entry.html),
        visibility: 'public', kind: entry.kind, isImportant: !!entry.isImportant, isUrgent: !!entry.isUrgent, fromRequester: false, attachments: []
      })),
      // An answer that the requester gave as staff is already in the thread.
      ...own.filter(comment => samePerson(comment.by, ticket.requester) && !thread.entries.some(entry => entry.id === String(comment.id)))
        .map(comment => toEntry(comment, 'public', true))
    ];
  }

  private async _staffConversation(ticket: ITicket): Promise<IConversationEntry[]> {
    const { data } = this._context;
    const links = (await this._links.linksOf(ticket.id)).filter(link => link.linkedTicketId);
    const linkedIds = links.map(link => link.linkedTicketId as number);
    const [comments, notes, linkedTickets, staff, ...linkedComments] = await Promise.all([
      data.comments.listByTicket(ticket.id), data.notes.listByTicket(ticket.id),
      linkedIds.length > 0 ? data.tickets.query({ ids: linkedIds, pageSize: 200 }).then(page => page.items) : Promise.resolve([]),
      this._context.getKnownStaff(),
      ...linkedIds.map(id => data.comments.listByTicket(id))
    ]);
    const mark = (comment: IStoredComment, owner: ITicket): IConversationEntry => {
      const isOwner = samePerson(comment.by, owner.createdBy) || samePerson(comment.by, owner.requester);
      return {
        ...toEntry(comment, 'public', isOwner),
        // Anybody could add a row that names a stranger's ticket, so other writers are marked.
        isForeign: !isOwner && !staff.some(person => samePerson(person, comment.by))
      };
    };
    const entries = comments.map(comment => mark(comment, ticket));
    links.forEach((link, index) => {
      const owner = linkedTickets.find(item => item.id === link.linkedTicketId);
      (owner ? linkedComments[index] : [])
        .filter(comment => !link.copiedUntil || comment.at > link.copiedUntil)
        .forEach(comment => entries.push({ ...mark(comment, owner as ITicket), id: `l${comment.id}`, copiedFrom: (owner as ITicket).number }));
    });
    return entries.concat(notes.map(note => ({ ...toEntry(note, 'internal', false), id: `n${note.id}`, copiedFrom: note.copiedFrom?.split('#')[0] })));
  }

  /** One after the other, so that SharePoint is not flooded and every failure is named. */
  private async _each(ids: number[], work: (id: number) => Promise<unknown>): Promise<IBulkResult> {
    const result: IBulkResult = { succeeded: [], failed: [] };
    for (const id of ids) {
      try {
        await work(id);
        result.succeeded.push(id);
      } catch (caught) {
        const error = toAppError(caught);
        result.failed.push({ id, code: error.code, message: error.rule ?? error.message });
      }
    }
    return result;
  }
}

/** The number of linked tickets comes from the staff-only list, because a requester can change the column on the ticket. */
function withLinkCount(ticket: ITicket, links: ITicketLink[]): ITicket {
  return { ...ticket, mergedCount: links.filter(link => link.isOpen).length };
}

function threadEntryOf(comment: IStoredComment): IPublicThreadEntry {
  return {
    id: String(comment.id), at: comment.at, by: comment.by.name, kind: 'reply', html: comment.html,
    ...(comment.isImportant ? { isImportant: true } : {}), ...(comment.isUrgent ? { isUrgent: true } : {})
  };
}

/** Moments at which the owner of the ticket wrote. Comments of strangers and of staff are no answer. */
function answerTimes(ticket: ITicket, comments: readonly IStoredComment[]): string[] {
  // The creator of a ticket raised for somebody else is a member of the staff.
  const owners = ticket.raisedFor ? [ticket.requester] : [ticket.requester, ticket.createdBy];
  return comments.filter(comment => owners.some(owner => samePerson(comment.by, owner))).map(comment => comment.at);
}

function toEntry(comment: IStoredComment, visibility: IConversationEntry['visibility'], fromRequester: boolean): IConversationEntry {
  return {
    id: `c${comment.id}`, ticketId: comment.ticketId, at: comment.at, by: comment.by, html: sanitizeHtml(comment.html), visibility, kind: 'reply',
    isImportant: comment.isImportant, isUrgent: comment.isUrgent, fromRequester, copiedFrom: comment.copiedFrom, attachments: comment.attachments
  };
}

function checkFileRules(files: readonly IFileUpload[] | undefined): void {
  const list = files ?? [];
  const isBad = list.some(file => {
    const extension = file.fileName.split('.').pop()?.toLowerCase() ?? '';
    return (TICKET_FILE_LIMITS.extensions as readonly string[]).indexOf(extension) < 0
      || file.content.size === 0 || file.content.size > TICKET_FILE_LIMITS.maxSizeMb * 1024 * 1024;
  });
  if (isBad || list.length > TICKET_FILE_LIMITS.maxFiles) {
    throw ruleError('files');
  }
}

