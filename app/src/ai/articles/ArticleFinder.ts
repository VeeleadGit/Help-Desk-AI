import type { IServices } from '../../services/contracts';
import { limited } from '../AiClient';
import type { ArticleText } from '../contract';
import { AiError } from '../errors';
import { blocksOfHtml, blocksOfText, type IPassage, pickPassages, splitIntoPassages } from './passages';

const FOUND = 8;
const TIME_LIMIT_MS = 20000;

interface ICandidate {
  title: string;
  url: string;
  modifiedAt?: string;
  read: () => Promise<IPassage[]>;
}

/**
 * Finds the parts of articles that answer a question: in the library of the helpdesk and in the libraries under "Knowledge sources".
 * It searches and reads as the signed-in person, so SharePoint decides what an answer can be made from. No copy is kept anywhere.
 */
export async function findArticles(services: Pick<IServices, 'knowledge' | 'sources'>, question: string, searchWords: readonly string[], signal?: AbortSignal): Promise<ArticleText[]> {
  const words = searchWords.length > 0 ? searchWords : [question];
  const text = words.join(' ');
  const work = async (): Promise<ArticleText[]> => {
    const { knowledge, sources } = services;
    const answers = await Promise.allSettled([
      knowledge.search(text, FOUND).then(articles => articles.filter(article => article.fileType !== 'other').map<ICandidate>(article => ({
        title: article.title, url: article.url, modifiedAt: article.publishedAt ?? article.modifiedAt,
        read: async () => splitIntoPassages(blocksOfHtml(await knowledge.getPublishedHtml(article)))
      }))),
      sources.search(text, FOUND).then(documents => documents.map<ICandidate>(document => ({
        title: document.title, url: document.url, modifiedAt: document.modifiedAt,
        read: async () => {
          const { kind, content } = await sources.read(document);
          return splitIntoPassages(kind === 'html' ? blocksOfHtml(content) : blocksOfText(content));
        }
      })))
    ]);
    if (answers.every(({ status }) => status === 'rejected')) {
      throw new AiError('articles_unavailable');
    }
    const candidates = answers.flatMap(answer => (answer.status === 'fulfilled' ? answer.value : []));
    // A document that cannot be read is left out; the others can still hold the answer.
    const passages = await Promise.all(candidates.map(candidate => candidate.read().catch(() => [])));
    if (candidates.length > 0 && passages.every(list => list.length === 0)) {
      throw new AiError('articles_unavailable');
    }
    const documents = candidates.map(({ title }, i) => ({ title, passages: passages[i] }));
    return pickPassages(documents, [...words, question]).map(({ index, passages: chosen }) => {
      const { title, url, modifiedAt } = candidates[index];
      return {
        title: title.slice(0, 300) || url, url, ...(modifiedAt ? { last_modified: modifiedAt } : {}),
        passages: chosen.map(({ heading, text: content }) => ({ text: content, ...(heading ? { heading } : {}) }))
      };
    });
  };
  return limited(work(), TIME_LIMIT_MS, signal, () => new AiError('articles_unavailable'));
}
