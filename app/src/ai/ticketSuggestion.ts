import type { ICategory, ISubCategory, TicketPriority } from '../domain';
import { TICKET_PRIORITIES, TITLE_MAX_LENGTH } from '../domain';
import type { ITicketDraft } from '../services/ticketDraft';
import { answerToText } from './answerFormat';
import { shorten } from './askRequest';
import type { AskResponse } from './contract';

/** Only an active category, and only a sub-category that belongs to it; otherwise the field stays empty. */
export function matchCategory(
  suggestion: Pick<AskResponse, 'category' | 'subcategory'>, categories: ICategory[], subCategories: ISubCategory[]
): { categoryId?: number; subCategoryId?: number } {
  const equals = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();
  const category = suggestion.category ? categories.find(item => item.isActive && equals(item.name, suggestion.category)) : undefined;
  const subCategory = category && suggestion.subcategory
    ? subCategories.find(item => item.isActive && item.categoryId === category.id && equals(item.name, suggestion.subcategory)) : undefined;
  return { categoryId: category?.id, subCategoryId: subCategory?.id };
}

export interface ISuggestionInput {
  /** Every question of the session, oldest first. */
  questions: string[];
  /** The latest answer of the backend, if there is one. Its draft can be filled although no article was found. */
  response?: AskResponse;
  sessionId?: string;
  /** What the assistant read in the attached files. */
  fileTexts?: string[];
  categories: ICategory[];
  subCategories: ISubCategory[];
  texts: { questions: string; sources: string; files?: string };
}

/**
 * The ticket form filled with what the user already typed. The user sees and changes everything before sending.
 * A failure or "nothing found" is never passed on as an answer that was shown.
 */
export function buildTicketDraft({ questions, response, sessionId, fileTexts = [], categories, subCategories, texts }: ISuggestionInput): ITicketDraft {
  const last = questions[questions.length - 1] ?? '';
  const isAnswered = response?.status === 'answered';
  const description = response?.description.trim() || (questions.length === 1 ? last : '');
  const paragraphs = [
    ...(description ? description.split(/\n+/).map(line => `<p>${escapeHtml(line)}</p>`) : []),
    // The person who works on the ticket should not have to ask again.
    ...(response?.description.trim() || questions.length > 1
      ? [`<p>${escapeHtml(texts.questions)}</p><ul>${questions.map(text => `<li>${escapeHtml(text)}</li>`).join('')}</ul>`] : []),
    ...(fileTexts.length > 0 ? [`<p>${escapeHtml(texts.files ?? '')}</p><ul>${fileTexts.map(text => `<li>${escapeHtml(text)}</li>`).join('')}</ul>`] : [])
  ];
  const sources = isAnswered && response.sources.length > 0
    ? `\n\n${texts.sources}\n${response.sources.map(source => `[${source.ref}] ${source.title}`).join('\n')}` : '';
  return {
    title: shorten(response?.subject.trim() || last.replace(/\s+/g, ' ').trim(), TITLE_MAX_LENGTH),
    descriptionHtml: paragraphs.join(''),
    priority: TICKET_PRIORITIES.find((value: TicketPriority) => value === response?.suggested_priority),
    ...(response ? matchCategory(response, categories, subCategories) : {}),
    origin: 'assistant',
    aiSessionId: sessionId,
    aiAnswerText: isAnswered ? `${answerToText(response.answer)}${sources}` : undefined
  };
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
