/** Internal names of the lists, as in the data model. The address of a list is made from this name; its title may change. */
export const LIST = {
  tickets: 'HD_Tickets',
  links: 'HD_TicketLinks',
  comments: 'HD_TicketComments',
  notes: 'HD_TicketNotes',
  audit: 'HD_AuditLog',
  notifications: 'HD_Notification',
  userState: 'HD_UserState',
  categories: 'HD_Categories',
  subCategories: 'HD_SubCategories',
  agents: 'HD_Agents',
  knowledge: 'HD_KnowledgeDocuments',
  archive: 'HD_KnowledgeArchive',
  aiLog: 'HD_AIResolutionLog',
  aiConnection: 'HD_AIConnection',
  config: 'HD_SystemConfig',
  appSettings: 'HD_AppSettings',
  emailLog: 'HD_EmailLog',
  errorLog: 'HD_ErrorLog'
} as const;
export type ListName = (typeof LIST)[keyof typeof LIST];

export const ROLE_GROUP = { requester: 'HD-Requesters', agent: 'HD-Agents', supervisor: 'HD-Supervisors' } as const;

/** Folder in both knowledge libraries that holds the Word files attached to articles, one sub-folder per article key. */
export const FILES_FOLDER = '_files';
