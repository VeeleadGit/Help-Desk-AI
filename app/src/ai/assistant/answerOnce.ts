import type { IArticle } from '../../domain';
import { answerToText } from '../answerFormat';
import { checkQuestion, type IPreviousTurn, newGuid } from '../askRequest';
import { AiError, type AiProblem } from '../errors';
import { askAssistant } from './askAssistant';
import { AssistantController, type IAssistantDependencies } from './AssistantController';
import type { ISourceView } from './types';

export type SingleAnswer =
  /** From the AI backend, with at least one source. */
  | { kind: 'answer'; text: string; sources: ISourceView[]; reference: string }
  /** The backend found nothing it may use. */
  | { kind: 'not_found'; articles?: IArticle[] }
  /**
   * Knowledge search instead of AI. `notice`: the user has not read the AI notice in the helpdesk yet. `articles` is missing
   * when the search failed as well.
   */
  | { kind: 'search'; why: 'no_ai' | 'notice' | AiProblem; articles?: IArticle[] };

/**
 * One question without the panel, for a separate chatbot. Same rules as the panel: no call and no token unless AI is on for this
 * person and the notice was read, one try, and a knowledge search after every failure. Nothing goes into the session log,
 * because a chatbot has no "solved" button.
 */
export async function answerOnce(deps: IAssistantDependencies, question: string, history: IPreviousTurn[]): Promise<SingleAnswer> {
  if (checkQuestion(question)) {
    throw new AiError('invalid_request');
  }
  const search = (): Promise<IArticle[] | undefined> => deps.getServices().knowledge.search(question.trim(), 5).catch(() => undefined);
  const gate = new AssistantController(deps);
  await gate.refreshAccess();
  const { access, isNoticeNeeded } = gate.getState();
  if (access.mode !== 'ai' || isNoticeNeeded) {
    return { kind: 'search', why: isNoticeNeeded ? 'notice' : 'no_ai', articles: await search() };
  }
  try {
    const { host, connection, getServices } = deps;
    const services = getServices();
    const { configuration } = services;
    const [client, categories, subCategories] = await Promise.all([
      connection.getClient(), configuration.listCategories(), configuration.listSubCategories()
    ]);
    const result = await askAssistant({
      client, services, sharePointOrigin: host.sharePointOrigin, question, history, categories, subCategories, sessionId: newGuid(), requestId: newGuid(), appVersion: host.appVersion
    });
    return result.kind === 'answer'
      ? { kind: 'answer', text: answerToText(result.response.answer), sources: result.sources, reference: result.response.request_id }
      : { kind: 'not_found', articles: await search() };
  } catch (error) {
    return { kind: 'search', why: error instanceof AiError ? error.problem : 'unavailable', articles: await search() };
  }
}
