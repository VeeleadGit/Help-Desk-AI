import type { Problem } from "../contract";

/** Every failure the API can return, with its HTTP status. Codes are stable: the app turns them into text. */
const PROBLEMS = {
  invalid_request: [400, "The request is not valid."],
  question_too_short: [400, "The question is too short."],
  question_too_long: [400, "The question is too long."],
  limit_above_ceiling: [400, "The limit is above the ceiling set in Azure."],
  token_missing: [401, "Sign-in is required."],
  token_invalid: [401, "The sign-in token is not valid for this service."],
  token_expired: [401, "The sign-in token has expired."],
  wrong_tenant: [403, "The account belongs to another organisation."],
  client_not_allowed: [403, "This application may not call the service."],
  scope_missing: [403, "The required permission is missing."],
  role_missing: [403, "The administrator role is missing."],
  ai_off: [403, "The assistant is switched off."],
  ai_admins_only: [403, "The assistant is available to administrators only."],
  request_too_large: [413, "The request is too large."],
  user_daily_limit: [429, "The daily limit of this user is reached."],
  monthly_limit: [429, "The monthly limit is reached."],
  rate_limited: [429, "Too many requests."],
  model_busy: [429, "The model is busy."],
  not_configured: [503, "The service is not completely set up."],
  model_unavailable: [503, "The model is not available."],
  model_retired: [503, "The model has been retired."],
  storage_unavailable: [503, "The service cannot reach its storage."],
  unexpected_error: [503, "Something went wrong."],
  time_limit: [504, "The request took too long."],
} as const satisfies Record<string, readonly [number, string]>;

export type ProblemCode = keyof typeof PROBLEMS;

export const PROBLEM_CODES = Object.keys(PROBLEMS) as ProblemCode[];

export interface ProblemOptions {
  retryAfterSeconds?: number;
  claims?: string;
  cause?: unknown;
}

/** The only error type that may decide what a caller sees. Anything else becomes `unexpected_error`. */
export class ProblemError extends Error {
  readonly status: number;
  readonly retryAfterSeconds: number | undefined;
  readonly claims: string | undefined;

  constructor(
    readonly code: ProblemCode,
    options: ProblemOptions = {},
  ) {
    super(code, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = "ProblemError";
    this.status = PROBLEMS[code][0];
    this.retryAfterSeconds = options.retryAfterSeconds;
    this.claims = options.claims;
  }

  toBody(requestId: string): Problem {
    return {
      type: "about:blank",
      title: PROBLEMS[this.code][1],
      status: this.status,
      code: this.code,
      request_id: requestId,
      ...(this.retryAfterSeconds === undefined ? {} : { retry_after_seconds: this.retryAfterSeconds }),
      ...(this.claims === undefined ? {} : { claims: this.claims }),
    };
  }
}

export function toProblem(error: unknown): ProblemError {
  if (error instanceof ProblemError) return error;
  if (isAbort(error)) return new ProblemError("time_limit", { cause: error });
  return new ProblemError("unexpected_error", { cause: error });
}

export function isAbort(error: unknown): boolean {
  return error instanceof Error && ["AbortError", "TimeoutError", "APIUserAbortError"].includes(error.name);
}
