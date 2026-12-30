import {
  AppError, type IArticle, type IFileUpload, type IPerson, type ITicket, TICKET_FILE_LIMITS, TICKET_PRIORITIES, TICKET_STATUSES, TICKET_TYPES, TITLE_MAX_LENGTH
} from '../../domain';
import { statusText } from '../../components/format';
import { format, helpdeskModuleStrings as strings, plural, sharedStrings } from '../../loc';
import { parseRefNumber, plainText, refNumber, samePerson } from '../../rules';
import { textToHtml } from '../../services/sanitizeHtml';
import type { IAppParts } from '../../shell/context';
import { nextStage, toFields, toSummary, toTimeline } from './ticketViews';
import type {
  IAnswer, IAnswerTurn, ICreateRequestInput, ICreateRequestResult, IFieldOptions, IHelpdeskModule, IInlineFile, IMyRequests, IRequestDetail, IRequestFilter
} from './types';

const MOST_TICKETS = 500;
const FILTERS: readonly (keyof IRequestFilter)[] = ['ticketId', 'dateRaised', 'subject', 'description', 'status'];

/**
 * The six methods, on the same services as the screens. Always for the signed-in person as a requester: also staff receive
 * only their own tickets and no internal notes. The person is read from SharePoint, never taken from the chatbot.
 */
export class HelpdeskRequests implements IHelpdeskModule {
  public constructor(private readonly _parts: Pick<IAppParts, 'services' | 'ai'>) {}

  public async createRequest(input: ICreateRequestInput): Promise<ICreateRequestResult> {
    const { tickets } = this._parts.services;
    await this._getPerson();
    const title = clean(input?.title);
    if (!title) {
      throw new AppError('validation', strings.noTitle, { rule: 'titleRequired' });
    }
    if (title.length > TITLE_MAX_LENGTH) {
      throw new AppError('validation', format(sharedStrings.tooLong, TITLE_MAX_LENGTH), { rule: 'titleRequired' });
    }
    const priority = choose(TICKET_PRIORITIES, input.priority, 'Medium');
    const type = choose(TICKET_TYPES, input.ticketType, 'Incident');
    const place = await this._findCategory(input.department, input.subCategory);
    const { files, problems } = readFiles(input.attachments);
    const { ticket, failedFiles } = await tickets.create({
      title, descriptionHtml: textToHtml(clean(input.description)), priority, type, channel: 'Assistant', files, ...place
    });
    const left = [...problems, ...failedFiles];
    const uploaded = files.length - failedFiles.length;
    return {
      referenceNumber: ticket.number,
      status: ticket.status,
      statusText: statusText(ticket.status),
      submittedDate: ticket.createdAt,
      nextStage: nextStage(ticket.status),
      ...(uploaded > 0 ? { attachmentsUploaded: uploaded } : {}),
      ...(left.length > 0 ? { attachmentWarning: format(strings.filesLeft, left.join('; ')) } : {})
    };
  }

  public async getMyRequests(filter?: IRequestFilter): Promise<IMyRequests> {
    const { tickets } = this._parts.services;
    const person = await this._getPerson();
    const { items, isComplete } = await tickets.queryAll({ requesterEmail: person.email }, MOST_TICKETS);
    const applied = FILTERS.filter(key => !!clean(filter?.[key]));
    const found = items
      .filter(ticket => isOwn(ticket, person) && applied.every(key => matches(ticket, key, clean(filter?.[key]))))
      .sort((a, b) => Date.parse(b.modifiedAt) - Date.parse(a.modifiedAt));
    const sla = await tickets.getSlaMap(found);
    return { items: found.map(ticket => toSummary(ticket, sla[ticket.id])), isComplete, ...(filter ? { appliedFilters: applied } : {}) };
  }

  public async getRequestDetail(referenceNumber: string): Promise<IRequestDetail> {
    const { tickets } = this._parts.services;
    const id = parseRefNumber(clean(referenceNumber));
    if (!id) {
      throw new AppError('validation', strings.noReference);
    }
    if (!(await this.ownsReference(referenceNumber))) {
      // The same answer for "does not exist" and "belongs to somebody else".
      throw new AppError('not_found', format(strings.notYourTicket, refNumber(id)));
    }
    const [{ ticket, sla, attachments }, conversation] = await Promise.all([tickets.getDetail(id), tickets.getConversation(id)]);
    return {
      referenceNumber: ticket.number,
      title: ticket.title,
      status: ticket.status,
      fields: toFields(ticket, sla),
      timeline: toTimeline(ticket),
      comments: conversation.filter(entry => entry.visibility === 'public' && !entry.isForeign)
        .map(entry => ({ author: entry.by.name, text: plainText(entry.html), date: entry.at })),
      attachments: attachments.map(({ fileName, url, sizeInBytes }) => ({ name: fileName, url, size: sizeInBytes }))
    };
  }

  public async ownsReference(referenceNumber: string): Promise<boolean> {
    const id = parseRefNumber(clean(referenceNumber));
    if (!id) {
      return false;
    }
    const person = await this._getPerson();
    try {
      const { items } = await this._parts.services.tickets.query({ ids: [id], pageSize: 1 });
      return items.some(ticket => ticket.id === id && isOwn(ticket, person));
    } catch (error) {
      if (error instanceof AppError && (error.code === 'not_found' || error.code === 'access_denied')) {
        return false;
      }
      throw error;
    }
  }

  public async getFieldOptions(field: string, dependsOn?: { department?: string }): Promise<IFieldOptions> {
    const { configuration } = this._parts.services;
    const toItems = (values: readonly string[]): IFieldOptions => ({ items: values.map(value => ({ value })) });
    switch (clean(field)) {
      case 'department': {
        const categories = await configuration.listCategories();
        if (categories.length === 0) {
          throw new AppError('not_configured', strings.noCategories);
        }
        return toItems(categories.map(category => category.name));
      }
      case 'subCategory': {
        if (!clean(dependsOn?.department)) {
          throw new AppError('validation', strings.categoryFirst);
        }
        const { categoryId } = await this._findCategory(dependsOn?.department);
        return toItems((await configuration.listSubCategories(categoryId)).map(item => item.name));
      }
      case 'ticketType': return toItems(TICKET_TYPES);
      case 'priority': return toItems(TICKET_PRIORITIES);
      default: throw new AppError('validation', format(strings.unknownField, clean(field)));
    }
  }

  public async getAIAnswer(question: string, history: IAnswerTurn[] = []): Promise<IAnswer> {
    await this._getPerson();
    const text = clean(question);
    if (text.length < 3 || text.length > 2000) {
      throw new AppError('validation', strings.questionLength);
    }
    const turns = (Array.isArray(history) ? history : [])
      .map(turn => ({ question: clean(turn?.question), answer: clean(turn?.answer) })).filter(turn => turn.question && turn.answer);
    const result = await this._parts.ai.answerOnce(text, turns);
    if (result.kind === 'answer') {
      return {
        origin: 'ai', answer: result.text,
        citations: result.sources.map(({ ref, title, url }) => ({ ref, docId: String(ref), title, ...(url ? { url } : {}) }))
      };
    }
    return {
      origin: result.kind === 'search' && result.why === 'notice' ? 'notice_needed' : 'search',
      answer: [result.kind === 'not_found' ? strings.answerNotFound : '', describeArticles(result.articles)].filter(part => part).join(' '),
      citations: (result.articles ?? []).map(({ key, title, url }, index) => ({ ref: index + 1, docId: key, title, url }))
    };
  }

  private async _getPerson(): Promise<IPerson> {
    const { person, roles } = await this._parts.services.users.getCurrentUser();
    if (roles.length === 0) {
      throw new AppError('access_denied', strings.noAccess);
    }
    return person;
  }

  /** Active categories only. A wrong name is refused, so that no ticket lands in a place nobody chose. */
  private async _findCategory(category: string | undefined, subCategory?: string): Promise<{ categoryId?: number; subCategoryId?: number }> {
    const { configuration } = this._parts.services;
    const name = clean(category);
    const subName = clean(subCategory);
    if (!name) {
      if (subName) {
        throw new AppError('validation', strings.categoryFirst);
      }
      return {};
    }
    const found = (await configuration.listCategories()).find(item => sameText(item.name, name));
    if (!found) {
      throw new AppError('validation', format(strings.unknownCategory, name));
    }
    if (!subName) {
      return { categoryId: found.id };
    }
    const foundSub = (await configuration.listSubCategories(found.id)).find(item => sameText(item.name, subName));
    if (!foundSub) {
      throw new AppError('validation', format(strings.unknownSubCategory, subName, found.name));
    }
    return { categoryId: found.id, subCategoryId: foundSub.id };
  }
}

function clean(value: unknown): string {
  return value === undefined || value === null ? '' : String(value).trim();
}

function sameText(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

/** Missing = the standard value. A text that is not in the list is refused. */
function choose<T extends string>(values: readonly T[], text: string | undefined, standard: T): T {
  const wanted = clean(text);
  const found = values.find(value => sameText(value, wanted));
  if (wanted && !found) {
    throw new AppError('validation', `"${wanted}": ${values.join(', ')}`);
  }
  return found ?? standard;
}

/** Created By is the trusted owner. Tickets an agent raised for this person become own tickets when the person confirms them. */
function isOwn(ticket: ITicket, person: IPerson): boolean {
  return samePerson(ticket.requester, person) && samePerson(ticket.createdBy, person);
}

function matches(ticket: ITicket, key: keyof IRequestFilter, value: string): boolean {
  const contains = (text: string): boolean => text.toLowerCase().indexOf(value.toLowerCase()) >= 0;
  const letters = (text: string): string => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  switch (key) {
    case 'ticketId': return parseRefNumber(value) === ticket.id;
    case 'subject': return contains(ticket.title);
    case 'description': return contains(plainText(ticket.descriptionHtml));
    case 'status': return TICKET_STATUSES.some(status => status === ticket.status && (letters(status) === letters(value) || letters(statusText(status)) === letters(value)));
    default: {
      const created = new Date(ticket.createdAt);
      const two = (part: number): string => String(part).padStart(2, '0');
      return value.slice(0, 10) === `${created.getFullYear()}-${two(created.getMonth() + 1)}-${two(created.getDate())}`;
    }
  }
}

function describeArticles(articles: IArticle[] | undefined): string {
  if (!articles) {
    return strings.answerSearchFailed;
  }
  return articles.length === 0 ? strings.answerNoArticles : format(strings.answerArticles, articles.map((article, index) => `${article.title} [${index + 1}]`).join('; '));
}

/** Files that break a rule are named and left out; the ticket is created without them. */
export function readFiles(input: IInlineFile | IInlineFile[] | undefined): { files: IFileUpload[]; problems: string[] } {
  const files: IFileUpload[] = [];
  const problems: string[] = [];
  const list = input === undefined || input === null ? [] : Array.isArray(input) ? input : [input];
  const { maxFiles, maxSizeMb } = TICKET_FILE_LIMITS;
  const extensions: readonly string[] = TICKET_FILE_LIMITS.extensions;
  list.forEach(item => {
    const fileName = clean(item?.name);
    const encoded = clean(item?.base64).replace(/^data:[^,]*,/, '').replace(/\s+/g, '');
    const extension = fileName.split('.').pop()?.toLowerCase() ?? '';
    if (extensions.indexOf(extension) < 0) {
      problems.push(format(sharedStrings.filesType, fileName));
    } else if (files.length >= maxFiles) {
      problems.push(`${fileName}: ${plural(maxFiles, sharedStrings.filesTooManyOne, sharedStrings.filesTooMany)}`);
    } else if (encoded.length * 0.75 > maxSizeMb * 1024 * 1024 + 2) {
      // Checked before decoding: a huge text would stop the browser.
      problems.push(format(sharedStrings.filesTooLarge, fileName, maxSizeMb));
    } else {
      try {
        const bytes = Uint8Array.from(atob(encoded), character => character.charCodeAt(0));
        if (bytes.length === 0) {
          problems.push(format(sharedStrings.filesEmpty, fileName));
        } else if (bytes.length > maxSizeMb * 1024 * 1024) {
          problems.push(format(sharedStrings.filesTooLarge, fileName, maxSizeMb));
        } else {
          files.push({ fileName, content: new Blob([bytes], { type: clean(item.contentType) || 'application/octet-stream' }) });
        }
      } catch {
        problems.push(format(strings.fileUnreadable, fileName));
      }
    }
  });
  return { files, problems };
}
