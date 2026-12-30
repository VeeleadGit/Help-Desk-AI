import { randomUUID } from "node:crypto";
import type { HttpRequest, HttpResponseInit } from "@azure/functions";
import type { Caller } from "../core/auth/tokenValidator";
import type { Clock } from "../core/clock";
import { withDeadline } from "../core/deadline";
import { describeError, type Telemetry, type TelemetryEvent } from "../core/telemetry";
import type { CallKind } from "../core/state/stores";
import type { Services } from "../services/container";
import { ProblemError, toProblem } from "./problem";

export type ServicesResult = { ok: true; services: Services } | { ok: false; invalid: string[] };

export interface Runtime {
  /** Built at the first call and kept. A missing setting is an answer, not a crash. */
  getServices(): ServicesResult;
  telemetry: Telemetry;
  /** The only source of the time for limits, so that counters and their clean-up always agree. */
  clock: Clock;
}

export interface CallContext {
  request: HttpRequest;
  requestId: string;
  signal: AbortSignal;
  /** Measurements for the log entry of this call. */
  log: Partial<TelemetryEvent>;
}

export interface ProtectedContext extends CallContext {
  caller: Caller;
  services: Services;
}

export type Handler = (request: HttpRequest) => Promise<HttpResponseInit>;

/** For the administration operations. Questions and the connection test have their own limits. */
const ADMIN_CALLS = { limit: 60, windowSeconds: 600 };

const HEADERS = {
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
};

/** The frame around every operation: request ID, time limit, error answer and one log entry. */
export function handle(runtime: Runtime, operation: string, timeLimitMs: number, work: (context: CallContext) => Promise<unknown>): Handler {
  return async (request) => {
    const requestId = randomUUID();
    const started = performance.now();
    const log: Partial<TelemetryEvent> = {};
    let response: HttpResponseInit;
    try {
      const body = await withDeadline(timeLimitMs, (signal) => work({ request, requestId, signal, log }));
      response = { status: 200, headers: { ...HEADERS, "Content-Type": "application/json; charset=utf-8" }, body: JSON.stringify(body) };
    } catch (error) {
      const problem = toProblem(error);
      log.code = problem.code;
      if (problem.status >= 500) Object.assign(log, describeError(error));
      response = problemResponse(problem, requestId);
    }
    const status = response.status ?? 200;
    runtime.telemetry.write({ event: "request", operation, request_id: requestId, status, duration_ms: Math.round(performance.now() - started), ...log });
    return response;
  };
}

/** Adds the token check. No operation other than the health check may be registered without it. */
export function handleProtected(
  runtime: Runtime,
  operation: string,
  options: { timeLimitMs: number; adminOnly: boolean; countAs?: CallKind },
  work: (context: ProtectedContext) => Promise<unknown>,
): Handler {
  return handle(runtime, operation, options.timeLimitMs, async (context) => {
    const result = runtime.getServices();
    if (!result.ok) throw new ProblemError("not_configured");
    const caller = await result.services.tokens.validate(context.request.headers.get("authorization"));
    context.log.admin = caller.isAdmin;
    if (options.adminOnly && !caller.isAdmin) throw new ProblemError("role_missing");
    if (options.countAs !== undefined) {
      const wait = await result.services.usage.countCall(options.countAs, caller.objectId, ADMIN_CALLS.limit, ADMIN_CALLS.windowSeconds, runtime.clock());
      if (wait !== undefined) throw new ProblemError("rate_limited", { retryAfterSeconds: wait });
    }
    return work({ ...context, caller, services: result.services });
  });
}

function problemResponse(problem: ProblemError, requestId: string): HttpResponseInit {
  return {
    status: problem.status,
    headers: {
      ...HEADERS,
      "Content-Type": "application/problem+json",
      ...(problem.status === 401 ? { "WWW-Authenticate": "Bearer" } : {}),
      ...(problem.retryAfterSeconds === undefined ? {} : { "Retry-After": String(problem.retryAfterSeconds) }),
    },
    body: JSON.stringify(problem.toBody(requestId)),
  };
}
