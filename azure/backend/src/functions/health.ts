import type { Health } from "../contract";
import { MemoryRateLimiter } from "../core/rateLimiter";
import { handle, type Handler, type Runtime } from "../http/handler";
import { ProblemError } from "../http/problem";
import { BACKEND_VERSION, CONTRACT_VERSION, MIN_CLIENT_VERSION } from "../version";

/** The only anonymous operation. Fixed text; it does not call the model, SharePoint, the index or the storage. */
export function createHealthHandler(runtime: Runtime): Handler {
  const perAddress = new MemoryRateLimiter(30, 60_000);
  const total = new MemoryRateLimiter(600, 60_000);
  return handle(runtime, "health", 5_000, ({ request }) => {
    const wait = perAddress.hit(clientAddress(request.headers.get("x-forwarded-for"))) ?? total.hit("all");
    if (wait !== undefined) throw new ProblemError("rate_limited", { retryAfterSeconds: wait });
    const body: Health = {
      status: runtime.getServices().ok ? "ok" : "not_configured",
      backend_version: BACKEND_VERSION,
      contract_version: CONTRACT_VERSION,
      min_client_version: MIN_CLIENT_VERSION,
    };
    return Promise.resolve(body);
  });
}

/** The last entry is written by Azure; earlier ones can be invented by the caller. Kept in memory only. */
function clientAddress(forwarded: string | null): string {
  return (forwarded?.split(",").at(-1)?.trim() ?? "").replace(/:\d+$/, "").slice(0, 64) || "unknown";
}
