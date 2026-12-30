import { describeError } from "../core/telemetry";
import type { Runtime } from "../http/handler";

export const KEEP_USAGE_DAYS = 40;

/**
 * Deletes personal usage counters after 40 days, also when nobody uses the assistant any more. It works on the backend's own
 * table only and has no access to SharePoint.
 */
export function createUsageCleanup(runtime: Runtime): () => Promise<void> {
  return async () => {
    const result = runtime.getServices();
    if (!result.ok) return;
    try {
      const before = new Date(runtime.clock().getTime() - KEEP_USAGE_DAYS * 24 * 60 * 60 * 1000);
      runtime.telemetry.write({ event: "usage_purged", rows_deleted: await result.services.usage.purge(before) });
    } catch (error) {
      runtime.telemetry.write({ event: "usage_purged", code: "storage_unavailable", ...describeError(error) });
    }
  };
}
