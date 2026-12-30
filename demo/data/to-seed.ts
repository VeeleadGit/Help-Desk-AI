/**
 * Turns the sample lists (SharePoint column names) into the seed of the app's in-memory data store.
 * Pure function: the caller loads the JSON files. Types come from the app, so a changed type is found by the type check.
 */
import type {
  AiSessionOutcome, ArticleStatus, AuditAction, IArticle, IAttachment, ICategory, INotification, IPerson, IPublicThreadEntry, ISettingsMap, ITicket, ITicketLink, IUserStateMap, Role
} from '../../app/src/domain';
import type { IStoredComment } from '../../app/src/data/contracts';
import { defaultSettings, dueDate, WorkingCalendar } from '../../app/src/rules';
import type { IMemorySeed, ISeedArticle, ISeedArticleVersion, ISeedPerson } from '../../app/src/data/memory/seed';

/** One JSON row. Its shape is guaranteed by validate.mjs. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;

export interface ISampleData {
  site: { title: string; url: string; timeZone: string; referenceNow: string };
  users: Row[];
  groups: Row[];
  lists: Record<string, Row[]>;
  /** Text of the Word articles by server-relative address, as the app shows them. Without it, the summary is used. */
  documentHtml?: Record<string, string>;
}

const ROLE_GROUPS: [Role, string][] = [['requester', 'HD-Requesters'], ['agent', 'HD-Agents'], ['supervisor', 'HD-Supervisors']];

export function toMemorySeed(data: ISampleData): IMemorySeed {
  const { lists, users, groups, site, documentHtml = {} } = data;
  const host = new URL(site.url).origin;
  const member = (group: string, id: number): boolean => groups.some(item => item.Title === group && [...item.members, ...item.viaEntraGroup].includes(id));

  const people: ISeedPerson[] = users.map(user => ({
    id: user.Id, name: user.Title, email: user.EMail, isSiteOwner: member('Site Owners', user.Id),
    roles: ROLE_GROUPS.filter(([, group]) => member(group, user.Id)).map(([role]) => role)
  }));
  const person = (id: number): IPerson => {
    const { name, email } = people.find(item => item.id === id)!;
    return { id, name, email };
  };
  const optionalPerson = (id: number | null): IPerson | undefined => (id ? person(id) : undefined);
  const files = (row: Row): IAttachment[] => (row.AttachmentFiles ?? []).map((file: Row) => ({ fileName: file.FileName, url: host + file.ServerRelativeUrl, sizeInBytes: file.Length }));
  const categoryName = (id: number | null): string => lists.HD_Categories.find(row => row.Id === id)?.CategoryName ?? '';
  const subCategoryName = (id: number | null): string => lists.HD_SubCategories.find(row => row.Id === id)?.SubCategoryName ?? '';

  const ticket = (row: Row): ITicket => ({
    id: row.Id, number: `HD-${row.Id}`, isNumberStored: !!row.TicketID0, etag: '1', title: row.Title, descriptionHtml: row.Description, priority: row.Priority, status: row.Status, type: row.TicketType,
    requester: person(row.RequesterId), createdBy: person(row.AuthorId), assignedAgent: optionalPerson(row.AssignedAgentId), categoryId: row.DepartmentId, categoryName: categoryName(row.DepartmentId),
    subCategoryId: row.SubCategoryId, subCategoryName: subCategoryName(row.SubCategoryId), createdAt: row.CreatedDate, modifiedAt: row.Modified, modifiedBy: person(row.EditorId),
    assignedAt: row.AssignedDate ?? undefined, inProgressAt: row.InProgressDate ?? undefined, resolvedAt: row.ResolvedDate ?? undefined, closedAt: row.ClosedDate ?? undefined,
    dueAt: row.SLADueDate ?? undefined, pendingSince: row.PendingSince ?? undefined, isEscalated: row.IsEscalated, reopenCount: row.ReopenCount, resolutionHtml: row.ResolutionNotes,
    satisfactionScore: row.SatisfactionScore ?? undefined, satisfactionComment: row.SatisfactionComment, channel: row.SourceChannel, aiAnswerShown: row.AIResolutionShown, aiAnswerText: row.AIResolutionText,
    mergedIntoId: row.MergedIntoTicketID ?? undefined, mergedCount: row.MergedTicketCount, knowledgeDraft: row.ConvertToKB, raisedFor: optionalPerson(row.RaisedForId),
    sourceTicketNumber: row.SourceTicketNumber || undefined, hasAttachments: row.Attachments
  });

  /** The sample lists know no first replies. The first answer of the staff is one; the target follows from the standard rules. */
  const { sla_config: hours, sla_targets: targets } = defaultSettings();
  const calendar = new WorkingCalendar(hours, site.timeZone, ['Critical']);
  const withFirstReply = (item: ITicket): ITicket => {
    if (!item.dueAt || item.raisedFor) {
      return item;
    }
    const answers = lists.HD_TicketComments.filter(row => row.TicketLookupId === item.id && row.AuthorId !== item.requester.id).map(row => row.Created as string).sort();
    return { ...item, firstReplyDueAt: dueDate(item.createdAt, item.priority, targets, calendar, 'firstReply'), firstReplyAt: answers[0] ?? item.resolvedAt };
  };

  const link = (row: Row): ITicketLink => ({
    id: row.Id, etag: '1', primaryTicketId: row.PrimaryTicketId, linkedTicketId: row.LinkedTicketId ?? undefined, kind: row.Kind, expectedPerson: optionalPerson(row.ExpectedPersonId),
    linkedAt: row.LinkedAt ?? row.Created, copiedUntil: row.CopiedUntil ?? undefined, mirroredStatus: row.MirroredStatus, isOpen: row.IsOpen
  });

  const comment = (row: Row): IStoredComment => ({
    id: row.Id, ticketId: row.TicketLookupId, html: row.CommentText, at: row.Created, by: person(row.AuthorId), isImportant: row.IsImportant, isUrgent: row.IsUrgent,
    copiedFrom: row.CopiedFrom || undefined, attachments: files(row)
  });

  const article = (row: Row, isArchived: boolean): ISeedArticle => {
    const textOf = (version: Row): string => version.Html ?? documentHtml[row.FileRef] ?? `<p>${row.Summary}</p>`;
    const versions: ISeedArticleVersion[] = row.Versions.map((version: Row) => ({
      version: version.VersionLabel, modifiedAt: version.Created, modifiedBy: person(version.EditorId), isPublished: version.VersionLabel.endsWith('.0'),
      comment: version.CheckInComment, title: row.ArticleTitle, html: textOf(version)
    }));
    const readableBy: string[] | undefined = row.ReadableBy
      && people.filter(item => row.ReadableBy.some((group: string) => member(group, item.id))).map(item => item.email);
    const attached = lists[isArchived ? 'HD_KnowledgeArchive' : 'HD_KnowledgeDocuments'].filter(item => item.FileRef.includes(`/_files/${row.ArticleKey}/`));
    return {
      // The archive is a library of its own, so its item IDs can repeat. The in-memory store keeps both in one table.
      id: isArchived ? 1000 + row.Id : row.Id, key: row.ArticleKey, etag: '1', title: row.ArticleTitle, summary: row.Summary, status: row.ArticleStatus as ArticleStatus, categoryId: row.KBCategoryId ?? undefined, categoryName: categoryName(row.KBCategoryId),
      subCategoryId: row.KBSubCategoryId ?? undefined, subCategoryName: subCategoryName(row.KBSubCategoryId), tags: row.Tags ? row.Tags.split(', ') : [], author: person(row.AuthorId),
      createdAt: row.Created, modifiedAt: row.Modified, publishedAt: row.PublishDate ?? undefined, approvedBy: optionalPerson(row.ApprovedById), sourceTicketId: row.SourceTicketID ?? undefined,
      rejectionReason: row.RejectionReason, fileName: row.FileLeafRef, url: host + row.FileRef, fileType: row.FileLeafRef.endsWith('.docx') ? 'docx' : 'html', version: row.Version,
      hasPublishedVersion: !isArchived && row.Versions.some((version: Row) => version.VersionLabel.endsWith('.0')), isArchived,
      html: versions[versions.length - 1].html, versions, readableBy, attachments: attached.map(item => ({ fileName: item.FileLeafRef, url: host + item.FileRef }))
    } satisfies ISeedArticle & IArticle;
  };

  /** Several rows of the list make one category; the first row gives the ID that tickets use. */
  const categories: ICategory[] = [];
  for (const row of [...lists.HD_Categories].sort((a, b) => a.SortOrder - b.SortOrder)) {
    let category = categories.find(item => item.name === row.CategoryName);
    if (!category) {
      category = { id: row.Id, name: row.CategoryName, description: row.CategoryDescription, iconName: row.IconName, sortOrder: row.SortOrder, isActive: row.IsActive, agents: [] };
      categories.push(category);
    }
    if (row.DefaultAgentId) {
      category.agents.push({ rowId: row.Id, agent: person(row.DefaultAgentId), stage: row.Stage, subCategoryIds: row.SubCategoryId });
    }
  }

  const userState: Record<string, Partial<IUserStateMap>> = {};
  for (const row of lists.HD_UserState) {
    const { email } = person(row.AuthorId);
    userState[email] = { ...userState[email], [row.Title]: JSON.parse(row.StateValue) };
  }

  return {
    people,
    tickets: lists.HD_Tickets.map(row => withFirstReply(ticket(row))),
    links: lists.HD_TicketLinks.map(link),
    publicThreads: Object.fromEntries(lists.HD_Tickets.filter(row => row.PublicThread).map(row => [row.Id, JSON.parse(row.PublicThread) as IPublicThreadEntry[]])),
    ticketFiles: Object.fromEntries(lists.HD_Tickets.filter(row => row.Attachments).map(row => [row.Id, files(row)])),
    comments: lists.HD_TicketComments.map(comment),
    notes: lists.HD_TicketNotes.map(comment),
    articles: [
      ...lists.HD_KnowledgeDocuments.filter(row => !row.FileRef.includes('/_files/')).map(row => article(row, false)),
      ...lists.HD_KnowledgeArchive.map(row => article(row, true))
    ],
    categories,
    subCategories: lists.HD_SubCategories.map(row => ({ id: row.Id, name: row.SubCategoryName, categoryId: row.ParentCategoryId, isActive: row.IsActive })),
    agents: lists.HD_Agents.map(row => ({ id: row.Id, person: person(row.AgentId), availability: row.AvailabilityStatus, specializations: row.Specializations.split(', '), maxOpenTickets: row.MaxOpenTickets, isActive: row.IsActive })),
    settings: Object.fromEntries(lists.HD_SystemConfig.filter(row => row.Title !== 'sla_days').map(row => [row.Title, JSON.parse(row.ConfigValue)])) as Partial<ISettingsMap>,
    notifications: lists.HD_Notification.map(row => ({
      id: String(row.Id), event: row.NotificationType as INotification['event'], message: row.Message, createdAt: row.CreatedDate, isRead: row.IsRead, ticketId: row.TicketIDId ?? undefined, articleKey: row.KBArticleKey || undefined,
      toRole: row.RecipientEmail ? undefined : (row.HD_Role.toLowerCase() as Role), recipientEmail: row.RecipientEmail
    })),
    audit: lists.HD_AuditLog.map(row => ({
      id: row.Id, action: row.Action as AuditAction, title: row.Title, oldValue: row.OldValue, newValue: row.NewValue, details: row.ActionDetails, ticketId: row.TicketId ?? undefined,
      articleId: row.KBArticleId ?? undefined, articleKey: row.KBArticleKey || undefined, at: row.ActionDate, by: person(row.ActionById)
    })),
    aiSessions: lists.HD_AIResolutionLog.map(row => ({
      id: row.Id, sessionId: row.SessionId, requester: person(row.RequesterId), startedAt: row.QueryDate, endedAt: row.EndedAt ?? undefined, outcome: row.Outcome as AiSessionOutcome,
      question: row.QueryText, answer: row.AISummary, reason: row.Reason, requestId: row.RequestId, ticketNumber: row.TicketNumber
    })),
    userState,
    site: { siteUrl: site.url, siteTitle: site.title, timeZone: { id: site.timeZone, label: '(UTC) Coordinated Universal Time' }, pageUrl: `${site.url}/SitePages/Helpdesk.aspx` }
  };
}
