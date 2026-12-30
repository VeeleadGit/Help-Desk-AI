/** Fixed limits, taken from the behaviour of the sample. */
export const TICKET_FILE_LIMITS = {
  maxFiles: 5,
  maxSizeMb: 5,
  extensions: ['pdf', 'png', 'jpg', 'jpeg', 'gif', 'doc', 'docx', 'xls', 'xlsx', 'csv', 'txt', 'log']
} as const;

export const ARTICLE_FILE_LIMITS = {
  maxFiles: 5,
  maxSizeMb: 10,
  extensions: ['doc', 'docx']
} as const;

export const TITLE_MAX_LENGTH = 200;
export const DEFAULT_PAGE_SIZE = 50;
export const MAX_PAGE_SIZE = 200;
