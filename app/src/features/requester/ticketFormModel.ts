import {
  type ICategory, type INewTicket, type ISubCategory, type TicketPriority, type TicketType, TITLE_MAX_LENGTH
} from '../../domain';
import { format, requesterStrings, sharedStrings } from '../../loc';
import { isEmptyHtml, type ITicketDraft } from '../../services';

/** What the user enters. Files are not part of it, because a browser cannot keep them after a reload. */
export interface ITicketForm {
  title: string;
  descriptionHtml: string;
  priority: TicketPriority;
  type: TicketType;
  categoryId?: number;
  subCategoryId?: number;
  origin: ITicketDraft['origin'];
  aiSessionId?: string;
  aiAnswerText?: string;
}

export interface ITicketFormOptions {
  categories: ICategory[];
  subCategories: ISubCategory[];
}

export type TicketFormErrors = Partial<Record<'title' | 'descriptionHtml' | 'categoryId' | 'subCategoryId', string>>;

export const EMPTY_FORM: ITicketForm = { title: '', descriptionHtml: '', priority: 'Medium', type: 'Incident', origin: 'user' };

export function isBlank(form: ITicketForm): boolean {
  return !form.title.trim() && isEmptyHtml(form.descriptionHtml) && !form.categoryId;
}

/** Values of the assistant or of an earlier visit. Categories that no longer exist are left empty, so the user chooses. */
export function fromDraft(draft: ITicketDraft | undefined, options: ITicketFormOptions): ITicketForm {
  if (!draft) {
    return EMPTY_FORM;
  }
  const category = options.categories.find(item => item.id === draft.categoryId);
  const subCategory = category && options.subCategories.find(item => item.id === draft.subCategoryId && item.categoryId === category.id);
  return {
    title: draft.title.slice(0, TITLE_MAX_LENGTH),
    descriptionHtml: draft.descriptionHtml,
    priority: draft.priority ?? EMPTY_FORM.priority,
    type: draft.type ?? EMPTY_FORM.type,
    categoryId: category?.id,
    subCategoryId: subCategory?.id,
    origin: draft.origin,
    aiSessionId: draft.aiSessionId,
    aiAnswerText: draft.aiAnswerText
  };
}

/** Words that are too short say too little: "in", "the", "PC". */
const MIN_WORD = 3;
const wordsOf = (text: string): string[] => text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(word => word.length >= MIN_WORD);

/** The category whose name, or the name of a sub-category, occurs in the subject. Nothing when several fit equally well. */
export function guessCategory(title: string, options: ITicketFormOptions): Pick<ITicketForm, 'categoryId' | 'subCategoryId'> | undefined {
  const subject = wordsOf(title);
  const hits = (name: string): number => wordsOf(name).filter(word => subject.some(part => part === word || (word.length > 4 && part.indexOf(word) === 0) || (part.length > 4 && word.indexOf(part) === 0))).length;
  const found = [
    ...options.subCategories.map(item => ({ categoryId: item.categoryId, subCategoryId: item.id as number | undefined, score: hits(item.name) * 2 })),
    ...options.categories.map(item => ({ categoryId: item.id, subCategoryId: undefined, score: hits(item.name) }))
  ].filter(item => item.score > 0 && options.categories.some(category => category.id === item.categoryId)).sort((a, b) => b.score - a.score);
  if (found.length === 0 || (found.length > 1 && found[1].score === found[0].score && found[1].categoryId !== found[0].categoryId)) {
    return undefined;
  }
  const { categoryId, subCategoryId, score } = found[0];
  const isClear = found.filter(item => item.score === score && !!item.subCategoryId).length < 2;
  return { categoryId, subCategoryId: isClear ? subCategoryId : undefined };
}

export function subCategoriesOf(form: Pick<ITicketForm, 'categoryId'>, options: ITicketFormOptions): ISubCategory[] {
  return form.categoryId ? options.subCategories.filter(item => item.categoryId === form.categoryId) : [];
}

/** Texts by field; empty when the form can be sent. A sub-category is needed only where the category has some. */
export function validate(form: ITicketForm, options: ITicketFormOptions): TicketFormErrors {
  const errors: TicketFormErrors = {};
  if (!form.title.trim()) {
    errors.title = requesterStrings.errorTitle;
  } else if (form.title.trim().length > TITLE_MAX_LENGTH) {
    errors.title = format(sharedStrings.tooLong, TITLE_MAX_LENGTH);
  }
  if (isEmptyHtml(form.descriptionHtml)) {
    errors.descriptionHtml = requesterStrings.errorDescription;
  }
  if (options.categories.length > 0 && !form.categoryId) {
    errors.categoryId = requesterStrings.errorCategory;
  }
  if (subCategoriesOf(form, options).length > 0 && !form.subCategoryId) {
    errors.subCategoryId = requesterStrings.errorSubCategory;
  }
  return errors;
}

export function toNewTicket(form: ITicketForm, files: INewTicket['files']): INewTicket {
  const fromAssistant = form.origin === 'assistant';
  return {
    title: form.title.trim(),
    descriptionHtml: form.descriptionHtml,
    priority: form.priority,
    type: form.type,
    categoryId: form.categoryId,
    subCategoryId: form.subCategoryId,
    channel: fromAssistant ? 'Assistant' : 'Portal',
    files,
    aiAnswerShown: fromAssistant && !!form.aiAnswerText,
    aiAnswerText: fromAssistant ? form.aiAnswerText : undefined,
    aiSessionId: fromAssistant ? form.aiSessionId : undefined
  };
}
