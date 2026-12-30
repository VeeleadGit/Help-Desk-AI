import { handleProtected, type Handler, type Runtime } from "../http/handler";

export function createConnectionTestHandler(runtime: Runtime): Handler {
  return handleProtected(runtime, "connection-test", { timeLimitMs: 60_000, adminOnly: false }, async ({ requestId, caller, services, signal, log }) => {
    const result = await services.connectionTest.run(caller, requestId, signal);
    log.outcome = result.overall;
    return result;
  });
}
