import { handleProtected, type Handler, type Runtime } from "../http/handler";
import { MAX_ASK_BODY_BYTES, readAskInput, readJsonObject } from "../http/input";
import { TOTAL_TIME_MS } from "../services/ask";

export function createAskHandler(runtime: Runtime): Handler {
  return handleProtected(runtime, "ask", { timeLimitMs: TOTAL_TIME_MS, adminOnly: false }, async ({ request, requestId, caller, services, log, signal }) =>
    services.ask.ask(caller, readAskInput(await readJsonObject(request, MAX_ASK_BODY_BYTES), services.sharePointOrigin), requestId, log, signal),
  );
}
