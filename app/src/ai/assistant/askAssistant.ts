import type { IServices } from '../../services/contracts';
import type { AiClient, ICallOptions } from '../AiClient';
import { findArticles } from '../articles/ArticleFinder';
import { buildAskRequest, buildPrepareRequest, type IAskInput } from '../askRequest';
import type { AskResponse, PrepareResponse } from '../contract';
import { readAnswer } from './readAnswer';
import type { TurnResult } from './types';

export interface IAssistantQuestion extends IAskInput {
  client: Pick<AiClient, 'prepare' | 'ask'>;
  services: Pick<IServices, 'knowledge' | 'sources'>;
  sharePointOrigin: string;
}

/**
 * One question: the backend names search words and reads the files, the app finds the matching parts of articles in SharePoint, and the
 * backend answers from these parts only. Both calls have the same request ID, so they count as one question. Nothing is repeated.
 */
export async function askAssistant({ client, services, sharePointOrigin, ...input }: IAssistantQuestion, options: ICallOptions = {}): Promise<TurnResult> {
  const prepared = await client.prepare(buildPrepareRequest(input), options);
  const summary = typeof prepared.attachment_summary === 'string' ? prepared.attachment_summary.slice(0, 1500) : undefined;
  if (prepared.outcome === 'blocked') {
    return { kind: 'blocked', response: emptyAnswer(prepared, 'blocked', summary) };
  }
  const words = prepared.search_words.filter(word => typeof word === 'string' && !!word.trim());
  const articles = await findArticles(services, input.question, words, options.signal);
  if (articles.length === 0) {
    // Without an article there is nothing to answer from, so the model is not asked.
    return { kind: 'not_found', response: emptyAnswer(prepared, 'no_match', summary) };
  }
  const answer = await client.ask(buildAskRequest(input, articles, summary, words), { signal: options.signal });
  return readAnswer(answer, sharePointOrigin, summary);
}

function emptyAnswer({ request_id, contract_version, usage }: PrepareResponse, outcome: AskResponse['outcome'], summary: string | undefined): AskResponse & { attachment_summary?: string } {
  return {
    status: 'not_found', outcome, answer: '', sources: [], follow_up_questions: [], subject: '', description: '', category: '', subcategory: '',
    show_resolution_buttons: false, request_id, contract_version, usage, attachment_summary: summary
  };
}
