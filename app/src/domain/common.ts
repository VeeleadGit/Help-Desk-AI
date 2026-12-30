/** Types shared by every area. This folder holds types and fixed value lists only: no logic, no SharePoint, no React. */

/** A person as the product needs it. `id` is the user's ID on the data site; 0 when only the e-mail address is known. */
export interface IPerson {
  id: number;
  name: string;
  email: string;
}

export type Role = 'requester' | 'agent' | 'supervisor';
export const ROLES: readonly Role[] = ['requester', 'agent', 'supervisor'];

/** All dates cross layer borders as ISO 8601 text in UTC. */
export type IsoDate = string;

/** One page of a list that can hold more than 5,000 items. */
export interface IPage<T> {
  items: T[];
  /** Pass this back to read the next page. Undefined on the last page. */
  nextCursor?: string;
}

export interface IPageRequest {
  /** 1 to 200. Services use 50 when it is missing. */
  pageSize?: number;
  cursor?: string;
}

/** Date limits. Both ends are included. */
export interface IDateRange {
  from?: IsoDate;
  to?: IsoDate;
}

/** The result of an action on several items: failures are shown to the user one by one. */
export interface IBulkResult {
  succeeded: number[];
  failed: { id: number; code: ErrorCode; message: string }[];
}

export type ErrorCode =
  | 'not_found'
  | 'access_denied'
  | 'conflict'
  | 'throttled'
  | 'offline'
  | 'validation'
  | 'rule'
  | 'not_configured'
  | 'unexpected';

/**
 * The only error type that leaves the data and service layers.
 * `rule` names the broken business rule or invalid field, so a screen can choose its own text.
 */
export class AppError extends Error {
  public readonly code: ErrorCode;
  public readonly rule?: string;
  /** Correlation ID of the failed request, for support. */
  public readonly reference?: string;
  public readonly retryAfterSeconds?: number;

  public constructor(
    code: ErrorCode,
    message: string,
    options: { rule?: string; reference?: string; retryAfterSeconds?: number } = {}
  ) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.rule = options.rule;
    this.reference = options.reference;
    this.retryAfterSeconds = options.retryAfterSeconds;
    Object.setPrototypeOf(this, AppError.prototype);
  }
}

export function toAppError(error: unknown): AppError {
  if (error instanceof AppError) {
    return error;
  }
  return new AppError('unexpected', error instanceof Error ? error.message : String(error));
}
