import { AppError, type ErrorCode, type IErrorEntry, type IPage, type IPageRequest, toAppError } from '../domain';
import type { IErrorLogService } from './contracts';
import { logProblem, type ServiceContext } from './ServiceContext';

/** Faults of the app or its setup. Wrong input, broken rules and lost connections are explained on the screen and are no faults. */
const LOGGED: readonly ErrorCode[] = ['unexpected', 'access_denied', 'not_configured'];
const REPEAT_MINUTES = 10;
const MOST_PER_VISIT = 20;
const MESSAGE_LENGTH = 1000;
/** Pictures can show ticket data, so they are kept only as long as a fault is usually examined. `errorsPrivacy` names the number. */
const KEEP_DAYS = 90;
const MOST_REMOVED = 100;

export class ErrorLogService implements IErrorLogService {
  private readonly _last = new Map<string, number>();
  private _count = 0;
  private _isCleaned = false;

  public constructor(private readonly _context: ServiceContext, private readonly _appVersion: string) {}

  public async record(error: Error, page: string, capture: () => Promise<Blob | undefined>): Promise<void> {
    const { code, message, reference } = error instanceof AppError ? error : toAppError(error);
    // Search words can hold names, so only the path is kept.
    const path = page.split('?')[0];
    const key = `${code}|${message}|${path}`;
    const now = this._context.now().getTime();
    if (LOGGED.indexOf(code) < 0 || this._count >= MOST_PER_VISIT || now - (this._last.get(key) ?? -Infinity) < REPEAT_MINUTES * 60000) {
      return;
    }
    this._last.set(key, now);
    this._count++;
    try {
      const screenshot = await capture().catch(() => undefined);
      await this._context.data.errorLog.add({
        code, message: message.slice(0, MESSAGE_LENGTH), page: path, reference, appVersion: this._appVersion,
        browser: typeof navigator === 'undefined' ? '' : navigator.userAgent.slice(0, 250)
      }, screenshot);
    } catch (problem) {
      logProblem('Write error log', problem);
    }
  }

  public async cleanUp(): Promise<void> {
    if (this._isCleaned) {
      return;
    }
    this._isCleaned = true;
    try {
      const { isSiteOwner } = await this._context.getUser();
      if (isSiteOwner) {
        await this._context.data.errorLog.removeBefore(new Date(this._context.now().getTime() - KEEP_DAYS * 86400000).toISOString(), MOST_REMOVED);
      }
    } catch (problem) {
      logProblem('Clean error log', problem);
    }
  }

  public query(request: IPageRequest): Promise<IPage<IErrorEntry>> {
    return this._context.data.errorLog.query(request);
  }
}
