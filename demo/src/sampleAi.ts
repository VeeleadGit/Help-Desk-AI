import { type IStoredConsent, type IStoredSetup, NOTICE_VERSION } from '../../app/src/ai/admin/AiAdminService';
import type { IStoredConnection, IStoredState } from '../../app/src/ai/AiConnection';
import { type IExpectedPlace, readConnectionCode } from '../../app/src/ai/codes';
import { AZURE_TIMES } from '../../app/src/ai/admin/AzureApi';
import { FakeAzure, type IFakeRun } from '../../app/src/ai/fake/FakeAzure';
import { FakeBackend } from '../../app/src/ai/fake/FakeBackend';
import type { IKnowledgeStore } from '../../app/src/data/contracts';
import type { ISeedPerson, MemoryDatabase } from '../../app/src/data/memory';
import { product } from '../../app/src/product';
import type { IHostContext } from '../../app/src/shell/hostContext';
import { fixtures } from './sampleData';

/** The helpdesk manager who may administer the AI, besides the site owner. */
const MANAGER_ID = 41;
/** Milliseconds between two looks at the pretended installation. A real one is asked every 15 seconds. */
const LOOK_MS = 4000;

interface IVisitor {
  db: MemoryDatabase;
  /** The article library with the rights of this person. */
  knowledge: IKnowledgeStore;
}

/** The AI team's fake backend, shared by all people of the demo, with the prepared answers of the samples in front. */
export class SampleAi {
  private readonly _backend: FakeBackend;
  private readonly _azure: FakeAzure;
  private _visitor: IVisitor | undefined;

  public constructor(private readonly _place: IExpectedPlace, now: () => Date) {
    this._backend = new FakeBackend({
      place: _place,
      now,
      getUser: () => {
        const person: ISeedPerson = this._current.db.user;
        return { id: String(person.id), isAdmin: !!person.isSiteOwner || person.id === MANAGER_ID };
      }
    });
    this._azure = new FakeAzure(this._backend, _place, now);
    // Azure would ask for the application of the publisher; the demo has a pretended one.
    product.apiAppId = this._backend.appId;
    AZURE_TIMES.poll = LOOK_MS;
    // The demo has no Azure: a pretended installation is finished with the third look.
    const looks = new Map<IFakeRun, number>();
    this._azure.onLook = run => {
      const count = (looks.get(run) ?? 0) + 1;
      looks.set(run, count);
      if (count === 3) {
        this._azure.finish(run);
      }
    };
  }

  /** Rows of HD_AIConnection of a helpdesk that has used AI for some weeks. */
  public connect(at: string): Record<string, unknown> {
    this._backend.settings = { ...this._backend.settings, state: 'everyone', monthly_questions_used: 212 };
    const by = 'Nadia Kowalczyk';
    const connection: IStoredConnection = {
      status: 'connected', code: readConnectionCode(this._backend.connectionCode, this._place), processingArea: 'eu', enteredBy: by, enteredAt: at, savedBy: by, savedAt: at
    };
    const state: IStoredState = { state: 'everyone', by, at };
    const done = { by, at };
    const setup: IStoredSetup = { approved: done };
    const consent: IStoredConsent = { ...done, version: NOTICE_VERSION };
    return { connection, state, setup, consent };
  }

  /** The host functions for the person who has just signed in. `next` gets all other addresses. */
  public signIn(visitor: IVisitor, next: IHostContext['fetch']): Pick<IHostContext, 'fetch' | 'getAccessToken'> {
    this._visitor = visitor;
    const { getAccessToken, fetch } = this._azure.connect(this._backend.connect(next));
    return {
      getAccessToken,
      fetch: async (url, init) => {
        const response = await fetch(url, init);
        if (!response.ok || !url.endsWith('/api/ask')) {
          return response;
        }
        const prepared = await this._findPrepared((JSON.parse(init?.body ?? '{}') as { question?: string }).question ?? '', visitor);
        if (!prepared) {
          return response;
        }
        const { request_id, usage } = JSON.parse(await response.text()) as Record<string, unknown>;
        const text = JSON.stringify({ ...prepared, request_id, usage });
        return { ok: true, status: 200, text: () => Promise.resolve(text) };
      }
    };
  }

  /** A prepared answer is used only when the person can open all its sources. */
  private async _findPrepared(question: string, { db, knowledge }: IVisitor): Promise<Record<string, unknown> | undefined> {
    const wanted = question.trim().toLowerCase();
    for (const { path, request, response } of fixtures) {
      if (path === '/api/ask' && response.status === 200 && response.body && request?.question?.toLowerCase() === wanted) {
        const sources = (response.body.sources ?? []) as { url: string }[];
        const ids = sources.map(source => db.tables.articles.find(article => article.url === source.url && !article.isArchived)?.id ?? 0);
        const canRead = await Promise.all(ids.map(id => knowledge.get(id).then(() => true, () => false)));
        if (canRead.every(Boolean)) {
          return response.body;
        }
      }
    }
    return undefined;
  }

  private get _current(): IVisitor {
    if (!this._visitor) {
      throw new Error('Nobody is signed in.');
    }
    return this._visitor;
  }
}
