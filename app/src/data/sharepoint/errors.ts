import { AppError, type ErrorCode } from '../../domain';

/** `rule` of the error that SharePoint gives when a query would touch more than 5,000 rows. */
export const LIST_THRESHOLD = 'listThreshold';

interface IHttpError {
  isHttpRequestError: true;
  message: string;
  status: number;
  response?: { headers?: { get(name: string): string | null } };
}

/** SharePoint's own numbers say more than the HTTP status, which is often 400 or 500 for ordinary situations. */
const CODES: Record<string, ErrorCode> = {
  '-2130575338': 'not_found', // the item does not exist
  '-2130575340': 'not_found', // the item was deleted
  '-2130575305': 'conflict', // save conflict
  '-2130575306': 'conflict', // the file was changed by somebody
  '-2130575257': 'conflict', // the name is already in use
  '-2130246326': 'conflict', // the ETag does not match
  '-2147018894': 'conflict', // the file is locked
  '-2147024891': 'access_denied',
  '-2147024894': 'not_found', // file not found
  '-2147024860': 'throttled'
};

function isHttpError(error: unknown): error is IHttpError {
  return typeof error === 'object' && !!error && (error as Partial<IHttpError>).isHttpRequestError === true;
}

function readBody(message: string): { code: string; text: string } {
  const body = message.slice(message.indexOf('::>') + 3);
  try {
    const parsed = JSON.parse(body) as Record<string, { code?: string; message?: { value?: string } | string }>;
    const error = parsed['odata.error'] ?? parsed.error;
    const text = typeof error?.message === 'string' ? error.message : error?.message?.value;
    return { code: String(error?.code ?? '').split(',')[0].trim(), text: text ?? '' };
  } catch {
    return { code: /-21\d{8}/.exec(body)?.[0] ?? '', text: '' };
  }
}

function codeForStatus(status: number): ErrorCode {
  switch (status) {
    case 401: case 403: return 'access_denied';
    case 404: case 410: return 'not_found';
    case 409: case 412: case 423: return 'conflict';
    case 429: case 503: case 504: return 'throttled';
    default: return 'unexpected';
  }
}

/** Translates every failure of a request into the error type of the product. */
export function translateError(error: unknown): AppError {
  if (error instanceof AppError) {
    return error;
  }
  if (isHttpError(error)) {
    const { code, text } = readBody(error.message);
    const header = (name: string): string | undefined => error.response?.headers?.get(name) ?? undefined;
    const retryAfter = Number(header('Retry-After'));
    return new AppError(CODES[code] ?? codeForStatus(error.status), text || `SharePoint answered with ${error.status}.`, {
      reference: header('SPRequestGuid') ?? header('request-id'),
      retryAfterSeconds: retryAfter > 0 ? retryAfter : undefined,
      rule: code === '-2147024860' ? LIST_THRESHOLD : undefined
    });
  }
  if (error instanceof TypeError || (error as Error | undefined)?.name === 'AbortError') {
    // `fetch` reports every network problem as a TypeError. A mistake in our own code can look the same, so the text is kept.
    return new AppError('offline', (error as Error).message);
  }
  return new AppError('unexpected', error instanceof Error ? error.message : String(error));
}

/** Runs a piece of work whose failures must leave the data layer as `AppError`. */
export async function guard<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    throw translateError(error);
  }
}

export function hasCode(error: unknown, code: ErrorCode): boolean {
  return translateError(error).code === code;
}

export function isThresholdError(error: unknown): boolean {
  return translateError(error).rule === LIST_THRESHOLD;
}

/** Turns "not found" into `undefined`; every other failure stays a failure. */
export async function orUndefined<T>(work: Promise<T>): Promise<T | undefined> {
  try {
    return await work;
  } catch (error) {
    if (hasCode(error, 'not_found')) {
      return undefined;
    }
    throw error;
  }
}
