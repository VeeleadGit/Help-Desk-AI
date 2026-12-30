import type { IDataContext } from '../../data/contracts';
import type { AiSessionOutcome, IArticle, ICategory, IFileUpload, ISubCategory } from '../../domain';
import { findAppHelp, findSmallTalk } from '../../rules';
import type { IServices } from '../../services/contracts';
import type { ITicketDraft } from '../../services/ticketDraft';
import type { IHostContext } from '../../shell/hostContext';
import type { AiConnection } from '../AiConnection';
import { answerToText } from '../answerFormat';
import { checkQuestion, newGuid, type QuestionProblem } from '../askRequest';
import { FILE_LIMITS, FileError, FILES_SINCE_CONTRACT, prepareFile, releaseFiles, toAttachments } from '../attachments';
import { AiError } from '../errors';
import { buildTicketDraft } from '../ticketSuggestion';
import { compareVersions } from '../versions';
import { askAssistant } from './askAssistant';
import type {
  AssistantAccess, IAssistantState, IFailure, INotice, ISourceView, ITurn, NotHelpfulReason, Rating, TurnResult
} from './types';

const SLOW_MS = 10000;
/** The column holds one line. */
export const MAX_COMMENT = 200;
const FOUND_ARTICLES = 5;
const SAVED_KEY = 'helpdesk.assistant';
const SAVED_MINUTES = 60;

export interface IAssistantDependencies {
  host: IHostContext;
  data: Pick<IDataContext, 'userState'>;
  connection: AiConnection;
  getServices: () => IServices;
  now?: () => Date;
}

interface ISavedConversation {
  email: string;
  savedAt: number;
  turns: ITurn[];
  question: string;
  hadFiles?: boolean;
  sessionId: string;
}

type IQuestion = Pick<ITurn, 'id' | 'question' | 'requestId' | 'files'>;

/**
 * The conversation with the assistant: one per open page, independent of the screens. The panel only shows its state.
 *
 * Rules kept here: no backend call and no token unless AI is on for this person and the notice was confirmed; one try per
 * question, never repeated by itself; every failure is followed by a knowledge search; only the user's click counts as "solved".
 */
export class AssistantController {
  private _state: IAssistantState = {
    isOpen: false, access: { mode: 'loading' }, isNoticeNeeded: false, turns: [], text: '', files: [], canAttach: false, isRestored: false,
    announcement: 'none'
  };
  private readonly _listeners = new Set<() => void>();
  private _abort: AbortController | undefined;
  private _sessionId = '';
  /** Version of the notice that was confirmed in this page. */
  private _confirmedNotice: string | undefined;
  private _hasDeclined = false;
  private _logQueue: Promise<void> = Promise.resolve();
  private _started: Promise<void> | undefined;

  public constructor(private readonly _deps: IAssistantDependencies) {}

  // State for the screen ---------------------------------------------------------------------------------------------

  public readonly getState = (): IAssistantState => this._state;
  public readonly subscribe = (listener: () => void): (() => void) => {
    this._listeners.add(listener);
    return () => this._listeners.delete(listener);
  };

  /** Called when the panel is put on the page. Reads SharePoint only. */
  public start(): Promise<void> {
    this._started = this._started ?? this._restore().then(() => this.refreshAccess());
    return this._started;
  }

  /** Opens the panel, optionally with a question that the user can still change. */
  public open(question?: string): void {
    this._set({ isOpen: true, ...(question ? { text: question } : {}) });
    this.start().then(() => this.refreshAccess()).catch(() => undefined);
  }

  /** Text, answers and a running question stay as they are. */
  public close(): void {
    this._set({ isOpen: false });
  }

  public setText(text: string): void {
    this._set({ text });
  }

  /** Adds what fits, and returns why the other files were not taken. */
  public async addFiles(files: readonly File[]): Promise<FileError[]> {
    const refused: FileError[] = [];
    for (const file of files) {
      try {
        if (this._state.files.length >= FILE_LIMITS.maxFiles) {
          throw new FileError('count', file.name);
        }
        const ready = await prepareFile(file);
        const added = [...this._state.files, ready];
        if (added.length > FILE_LIMITS.maxFiles || added.reduce((sum, item) => sum + item.content.size, 0) > FILE_LIMITS.allBytes) {
          releaseFiles([ready]);
          throw new FileError(added.length > FILE_LIMITS.maxFiles ? 'count' : 'size', file.name);
        }
        this._set({ files: added, hasLostFiles: false });
      } catch (error) {
        refused.push(error instanceof FileError ? error : new FileError('unreadable', file.name));
      }
    }
    return refused;
  }

  public removeFile(id: string): void {
    releaseFiles(this._state.files.filter(file => file.id === id));
    this._set({ files: this._state.files.filter(file => file.id !== id) });
  }

  public newConversation(): void {
    const { files, turns, working } = this._state;
    [files, working?.files ?? [], ...turns.map(turn => turn.files ?? [])].forEach(releaseFiles);
    this.cancel();
    this._abort = undefined;
    this._sessionId = '';
    this._hasDeclined = false;
    keepInTab(SAVED_KEY, undefined);
    this._set({ working: undefined, turns: [], text: '', files: [], isRestored: false, hasLostFiles: false, announcement: 'none' });
    this.refreshAccess().catch(() => undefined);
  }

  // Who may use AI ---------------------------------------------------------------------------------------------------

  public async refreshAccess(): Promise<void> {
    let access: AssistantAccess;
    let notice: INotice | undefined;
    let isNoticeNeeded = false;
    let canAttach = false;
    try {
      const { configuration, users } = this._deps.getServices();
      const info = await this._deps.connection.getInfo();
      if (info.status === 'connected' && info.connection) {
        const [pause, settings, user] = await Promise.all([
          configuration.get('ai_pause'), configuration.get('aibot_settings'), users.getCurrentUser()
        ]);
        const { storeQuestions, storeQuestionsDays } = settings;
        const area = info.connection.processingArea;
        canAttach = compareVersions(info.connection.code.contract, FILES_SINCE_CONTRACT) >= 0;
        notice = {
          area, storesQuestions: storeQuestions, storeDays: storeQuestionsDays, takesFiles: canAttach,
          version: `${canAttach ? 2 : 1}-${area}-${storeQuestions ? `stored${storeQuestionsDays}` : 'notStored'}`
        };
        if (pause.paused) {
          access = { mode: 'search', reason: 'paused', pause };
        } else if (info.state === 'off') {
          access = { mode: 'search', reason: 'off' };
        } else if (info.state === 'admins' && !user.isSiteOwner) {
          access = { mode: 'search', reason: 'admins' };
        } else if (this._hasDeclined) {
          access = { mode: 'search', reason: 'declined' };
        } else {
          access = { mode: 'ai' };
          isNoticeNeeded = !(await this._hasReadNotice(notice.version));
        }
      } else {
        access = { mode: 'search', reason: info.status === 'invalid' ? 'invalid' : 'none', problem: info.problem };
      }
    } catch {
      access = { mode: 'search', reason: 'unreadable' };
    }
    // The person can have answered while this was read; that answer counts.
    if (access.mode === 'ai' && this._hasDeclined) {
      access = { mode: 'search', reason: 'declined' };
      isNoticeNeeded = false;
    }
    this._set({ access, notice, canAttach: canAttach && access.mode === 'ai', isNoticeNeeded: isNoticeNeeded && this._confirmedNotice !== notice?.version });
  }

  public async confirmNotice(): Promise<void> {
    const { notice } = this._state;
    this._confirmedNotice = notice?.version;
    this._set({ isNoticeNeeded: false });
    if (notice) {
      const value = { version: notice.version, readAt: this._now().toISOString() };
      keepInTab(NOTICE_KEY, notice.version);
      // If it cannot be stored, the user sees the notice again in the next browser tab.
      await this._deps.data.userState.write('aiNotice', value).catch(() => undefined);
    }
  }

  /** The user prefers to search without AI. Holds until a new conversation or the end of the page. */
  public declineAi(): void {
    this._hasDeclined = true;
    this._set({ isNoticeNeeded: false, canAttach: false, access: { mode: 'search', reason: 'declined' } });
  }

  /** Supervisors: hides the AI from everybody. It does not switch the backend off. */
  public async setPaused(isPaused: boolean, reason?: string): Promise<void> {
    await this._deps.getServices().configuration.setAiPause(isPaused, reason);
    await this.refreshAccess();
  }

  private async _hasReadNotice(version: string): Promise<boolean> {
    if (readFromTab(NOTICE_KEY) === version) {
      return true;
    }
    const read = await this._deps.data.userState.read('aiNotice').catch(() => undefined);
    return read?.version === version;
  }

  // Questions --------------------------------------------------------------------------------------------------------

  /** Returns a problem of the text itself; then nothing was sent. Without a text of its own, it sends the field with its files. */
  public async ask(ready?: string): Promise<QuestionProblem | undefined> {
    const question = ready ?? this._state.text;
    const talk = this._state.files.length > 0 ? undefined : findSmallTalk(question);
    const problem = talk ? undefined : checkQuestion(question);
    if (problem || this._state.working) {
      return problem;
    }
    if (this._state.access.mode === 'loading') {
      await this.start();
    }
    const { access, isNoticeNeeded } = this._state;
    if (access.mode === 'ai' && isNoticeNeeded) {
      // The notice is on the screen; the text stays in the field.
      this._set({ text: question });
      return undefined;
    }
    if (talk) {
      this._set({ text: '' });
      this._add({ id: newGuid(), question: question.trim(), requestId: newGuid(), sessionId: '', result: { kind: 'search', articles: [], help: talk } });
      return undefined;
    }
    const files = ready === undefined && access.mode === 'ai' && this._state.files.length > 0 ? this._state.files : undefined;
    const turn: IQuestion = { id: newGuid(), question: question.trim(), requestId: newGuid(), files };
    if (access.mode === 'ai') {
      await this._askBackend(turn);
    } else {
      await this._search(turn);
    }
    return undefined;
  }

  /** The user's own "Try again" or "Sign in" on a failed question. Same request ID, so it is not counted twice. */
  public async retry(turnId: string): Promise<void> {
    const turn = this._state.turns.find(item => item.id === turnId);
    if (!turn || turn.result.kind !== 'failed' || this._state.working) {
      return;
    }
    const { claims } = turn.result.failure;
    this._set({ turns: this._state.turns.filter(item => item !== turn) });
    await this.refreshAccess();
    if (this._state.access.mode === 'ai' && !this._state.isNoticeNeeded) {
      await this._askBackend(turn, claims);
    } else {
      await this._search(turn);
    }
  }

  /** Stops waiting. The question goes back into the field. */
  public cancel(): void {
    this._abort?.abort();
  }

  private async _askBackend(turn: IQuestion, claims?: string): Promise<void> {
    const { question, files = [] } = turn;
    const abort = new AbortController();
    this._abort = abort;
    this._sessionId = this._sessionId || newGuid();
    const sessionId = this._sessionId;
    this._set({
      working: { question, files: turn.files, isSlow: false, usesAi: true }, text: '', files: this._state.files.filter(file => files.indexOf(file) < 0),
      isRestored: false, hasLostFiles: false, announcement: 'working'
    });
    const slow = setTimeout(() => this._state.working && this._set({ working: { ...this._state.working, isSlow: true } }), SLOW_MS);
    const questions = [...this._questionsOf(sessionId), question];
    this._log(sessionId, 'open', { question: questions.join('\n') });
    let result: TurnResult | undefined;
    try {
      const { host, connection } = this._deps;
      const [client, reference, attachments] = await Promise.all([connection.getClient(), this._readReference(), toAttachments(files)]);
      // Getting the token can open a sign-in page and reload this one.
      await this._saveForSignIn(question, files.length > 0);
      result = await askAssistant({
        client, services: this._deps.getServices(), sharePointOrigin: host.sharePointOrigin,
        question, history: this._history(), ...reference, sessionId, requestId: turn.requestId, appVersion: host.appVersion, attachments
      }, { claims, signal: abort.signal });
      if (result.kind === 'answer') {
        result = { ...result, sources: await Promise.all(result.sources.map(source => this._withArticle(source))) };
      }
      if (result.kind === 'not_found') {
        result = { ...result, help: findAppHelp(question) };
      }
      this._logAnswer(sessionId, result);
    } catch (caught) {
      const error = caught instanceof AiError ? caught : new AiError('unavailable');
      if (error.problem === 'cancelled') {
        this._finish(abort, turn, slow);
        return;
      }
      this._log(sessionId, isLimit(error) ? 'limit' : 'error', { reason: error.backendCode ?? error.problem, requestId: error.reference });
      const articles = await this._findArticles(question);
      if (error.problem === 'ai_off' || error.problem === 'not_connected') {
        // Switched off since this page was opened: a normal search, not an error.
        this._deps.connection.forget();
        this._set({ access: { mode: 'search', reason: 'off' }, canAttach: false });
        result = { kind: 'search', articles, help: findAppHelp(question) };
      } else {
        result = { kind: 'failed', failure: this._describe(error), articles };
      }
    }
    if (this._finish(abort, turn, slow)) {
      this._add({ ...turn, sessionId, result });
    }
  }

  private async _search(turn: IQuestion): Promise<void> {
    const abort = new AbortController();
    this._abort = abort;
    this._set({ working: { question: turn.question, isSlow: false, usesAi: false }, text: '', isRestored: false, announcement: 'working' });
    const articles = await this._findArticles(turn.question);
    if (this._finish(abort, turn)) {
      this._add({ ...turn, sessionId: '', result: { kind: 'search', articles, help: findAppHelp(turn.question) } });
    }
  }

  /** False when the user cancelled in the meantime: the question then goes back into the field, unless a new conversation began. */
  private _finish(abort: AbortController, { question, files = [] }: IQuestion, slow?: ReturnType<typeof setTimeout>): boolean {
    clearTimeout(slow);
    if (this._abort !== abort) {
      return false;
    }
    keepInTab(SAVED_KEY, undefined);
    this._abort = undefined;
    if (abort.signal.aborted) {
      const rest = this._state.files;
      this._set({ working: undefined, text: this._state.text || question, files: rest.length > 0 ? rest : files, announcement: 'cancelled' });
      return false;
    }
    this._set({ working: undefined });
    return true;
  }

  private _add(turn: ITurn): void {
    this._set({ turns: [...this._state.turns, turn], announcement: turn.result.kind === 'failed' ? 'failed' : 'ready' });
  }

  private async _findArticles(question: string): Promise<IArticle[] | undefined> {
    try {
      return await this._deps.getServices().knowledge.search(question, FOUND_ARTICLES);
    } catch {
      return undefined;
    }
  }

  private async _withArticle(source: ISourceView): Promise<ISourceView> {
    if (!source.url || !/\.html?$/i.test(new URL(source.url).pathname)) {
      return source;
    }
    const article = await this._deps.getServices().knowledge.findByUrl(source.url).catch(() => undefined);
    return { ...source, articleKey: article?.key };
  }

  private async _readReference(): Promise<{ categories: ICategory[]; subCategories: ISubCategory[] }> {
    try {
      const { configuration } = this._deps.getServices();
      const [categories, subCategories] = await Promise.all([configuration.listCategories(), configuration.listSubCategories()]);
      return { categories, subCategories };
    } catch {
      // The answer works without categories; only the suggestion for the ticket is missing.
      return { categories: [], subCategories: [] };
    }
  }

  private _history(): { question: string; answer: string }[] {
    const history: { question: string; answer: string }[] = [];
    this._state.turns.forEach(({ question, result }) => {
      if (result.kind === 'answer') {
        const { answer, attachment_summary: shown } = result.response;
        // The files are not sent again, so a later question can only refer to what was read in them.
        history.push({ question: shown ? `${question}\n[Attached files: ${shown}]` : question, answer });
      }
    });
    return history;
  }

  private _questionsOf(sessionId: string): string[] {
    return this._state.turns.filter(turn => turn.sessionId === sessionId).map(turn => turn.question);
  }

  private _describe(error: AiError): IFailure {
    return {
      problem: error.problem,
      reference: error.reference,
      claims: error.claims,
      retryAt: error.retryAfterSeconds === undefined ? undefined : new Date(this._now().getTime() + error.retryAfterSeconds * 1000).toISOString()
    };
  }

  // Outcome ----------------------------------------------------------------------------------------------------------

  /** The user's verdict on an answer. There is none for failures and "nothing found". */
  public async rate(turnId: string, rating: Rating, reason?: NotHelpfulReason, comment: string = ''): Promise<void> {
    const turn = this._state.turns.find(item => item.id === turnId);
    if (!turn || turn.result.kind !== 'answer') {
      return;
    }
    const result: TurnResult = { ...turn.result, rating, reason };
    this._set({ turns: this._state.turns.map(item => (item === turn ? { ...turn, result } : item)) });
    const { sessionId } = turn;
    // The comment is written by the user for the supervisors, so it is stored also when questions are not.
    const details = { requestId: result.response.request_id, reason: reason ?? comment.replace(/\s+/g, ' ').trim().slice(0, MAX_COMMENT) };
    if (rating === 'reported') {
      this._endSession(sessionId);
      await this._logQueue;
      await this._deps.getServices().aiLog.report({ sessionId, outcome: 'reported_harmful', ...details });
      return;
    }
    if (rating === 'solved') {
      this._endSession(sessionId);
    }
    this._log(sessionId, rating, details);
  }

  /** The next question starts a new row in the log, so that a final outcome is not replaced. */
  private _endSession(sessionId: string): void {
    if (this._sessionId === sessionId) {
      this._sessionId = '';
    }
  }

  private _logAnswer(sessionId: string, result: TurnResult): void {
    if (result.kind === 'answer') {
      this._log(sessionId, 'open', { answer: answerToText(result.response.answer), requestId: result.response.request_id, reason: '' });
    } else if (result.kind === 'not_found' || result.kind === 'blocked') {
      this._log(sessionId, result.kind, { requestId: result.response.request_id, reason: '' });
    }
  }

  /** One after the other, so that a session gets one row. A log that fails never disturbs the user. */
  private _log(sessionId: string, outcome: AiSessionOutcome, details: { question?: string; answer?: string; reason?: string; requestId?: string }): void {
    this._logQueue = this._logQueue.then(() => this._deps.getServices().aiLog.save({ sessionId, outcome, ...details })).catch(() => undefined);
  }

  /** For tests, and before the ticket form writes to the same row. */
  public async whenLogged(): Promise<void> {
    await this._logQueue;
  }

  // Ticket -----------------------------------------------------------------------------------------------------------

  /** Form values from the conversation. `undefined` when nothing was asked yet: the form then opens empty. */
  public async createTicketDraft(texts: { questions: string; sources: string; files?: string }): Promise<ITicketDraft | undefined> {
    const { turns, text, working } = this._state;
    const last = turns[turns.length - 1];
    const typed = working?.question ?? (text.trim() || undefined);
    if (!last && !typed) {
      return undefined;
    }
    await this._logQueue;
    const open = this._openTurns();
    const questions = [...open.map(turn => turn.question), ...(typed ? [typed] : [])];
    if (questions.length === 0) {
      return undefined;
    }
    const newest = open[open.length - 1];
    const response = !typed && newest && 'response' in newest.result ? newest.result.response : undefined;
    const isReported = newest?.result.kind === 'answer' && newest.result.rating === 'reported';
    return buildTicketDraft({
      questions, response, texts,
      fileTexts: open.map(({ result }) => ('response' in result ? result.response.attachment_summary : undefined) ?? '').filter(item => !!item),
      // A reported answer keeps its row: the ticket must not replace the report.
      sessionId: isReported ? undefined : newest?.sessionId || undefined,
      ...(await this._readReference())
    });
  }

  /** Files of the conversation, for the ticket: the person should not have to choose them a second time. */
  public getTicketFiles(): IFileUpload[] {
    const { files, working } = this._state;
    return [...this._openTurns().map(turn => turn.files ?? []), working?.files ?? [], files].flat().map(({ name, content }) => ({ fileName: name, content }));
  }

  /** Questions since the last solved problem belong to one ticket. */
  private _openTurns(): ITurn[] {
    const { turns } = this._state;
    let start = turns.length;
    while (start > 0 && !(turns[start - 1].result.kind === 'answer' && (turns[start - 1].result as { rating?: Rating }).rating === 'solved')) {
      start--;
    }
    return turns.slice(start);
  }

  // Sign-in page -----------------------------------------------------------------------------------------------------

  private async _saveForSignIn(question: string, hadFiles: boolean): Promise<void> {
    const { person } = await this._deps.getServices().users.getCurrentUser();
    const saved: ISavedConversation = {
      email: person.email, savedAt: this._now().getTime(), turns: this._state.turns.map(turn => ({ ...turn, files: undefined })), question, hadFiles, sessionId: this._sessionId
    };
    keepInTab(SAVED_KEY, JSON.stringify(saved));
  }

  private async _restore(): Promise<void> {
    const stored = readFromTab(SAVED_KEY);
    if (!stored) {
      return;
    }
    keepInTab(SAVED_KEY, undefined);
    try {
      const saved = JSON.parse(stored) as Partial<ISavedConversation>;
      const { person } = await this._deps.getServices().users.getCurrentUser();
      const age = this._now().getTime() - Number(saved.savedAt);
      if (saved.email !== person.email || !(age >= 0 && age < SAVED_MINUTES * 60000) || !Array.isArray(saved.turns)) {
        return;
      }
      this._sessionId = typeof saved.sessionId === 'string' ? saved.sessionId : '';
      this._set({ isOpen: true, isRestored: true, turns: saved.turns, text: String(saved.question ?? ''), hasLostFiles: saved.hadFiles === true });
    } catch {
      // Not usable: start empty.
    }
  }

  private _now(): Date {
    return this._deps.now ? this._deps.now() : new Date();
  }

  private _set(change: Partial<IAssistantState>): void {
    this._state = { ...this._state, ...change };
    this._listeners.forEach(listener => listener());
  }
}

const NOTICE_KEY = 'helpdesk.aiNotice';

function isLimit(error: AiError): boolean {
  return error.problem === 'user_limit' || error.problem === 'monthly_limit';
}

function keepInTab(key: string, value: string | undefined): void {
  try {
    if (value === undefined) {
      sessionStorage.removeItem(key);
    } else {
      sessionStorage.setItem(key, value);
    }
  } catch {
    // Storage can be full or blocked. Then only a sign-in page costs the user the conversation.
  }
}

function readFromTab(key: string): string | null {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}
