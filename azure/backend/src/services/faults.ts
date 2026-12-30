import { ModelError } from "../core/model/model";
import { ProblemError } from "../http/problem";

/** Turns faults of the model into the answer for the caller. Other errors pass unchanged. */
export function translateFault(error: unknown): unknown {
  if (error instanceof ModelError) {
    switch (error.fault) {
      case "busy":
        return new ProblemError("model_busy", { cause: error, retryAfterSeconds: error.retryAfterSeconds ?? 20 });
      case "retired":
        return new ProblemError("model_retired", { cause: error });
      case "role_missing":
      case "deployment_not_found":
      case "unavailable":
      case "unusable":
        return new ProblemError("model_unavailable", { cause: error, retryAfterSeconds: 30 });
    }
  }
  return error;
}
