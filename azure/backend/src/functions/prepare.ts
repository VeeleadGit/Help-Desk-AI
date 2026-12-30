import { handleProtected, type Handler, type Runtime } from "../http/handler";
import { MAX_PREPARE_BODY_BYTES, readJsonObject, readPrepareInput } from "../http/input";
import { PREPARE_TIME_MS } from "../services/prepare";

export function createPrepareHandler(runtime: Runtime): Handler {
  return handleProtected(runtime, "prepare", { timeLimitMs: PREPARE_TIME_MS, adminOnly: false }, async ({ request, requestId, caller, services, log, signal }) =>
    services.prepare.prepare(caller, readPrepareInput(await readJsonObject(request, MAX_PREPARE_BODY_BYTES)), requestId, log, signal),
  );
}
