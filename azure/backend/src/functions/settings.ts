import { handleProtected, type Handler, type Runtime } from "../http/handler";
import { readJsonObject, readSettingsUpdate } from "../http/input";

export function createGetSettingsHandler(runtime: Runtime): Handler {
  return handleProtected(runtime, "settings-read", { timeLimitMs: 15_000, adminOnly: true, countAs: "settings" }, async ({ services }) => services.settings.read());
}

export function createPutSettingsHandler(runtime: Runtime): Handler {
  return handleProtected(runtime, "settings-update", { timeLimitMs: 15_000, adminOnly: true, countAs: "settings" }, async ({ request, requestId, services }) =>
    services.settings.update(readSettingsUpdate(await readJsonObject(request)), requestId),
  );
}
