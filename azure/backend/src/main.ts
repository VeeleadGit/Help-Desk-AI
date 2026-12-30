import { AsyncLocalStorage } from "node:async_hooks";
import { app, type HttpHandler, type InvocationContext } from "@azure/functions";
import { LogTelemetry } from "./core/telemetry";
import { createAskHandler } from "./functions/ask";
import { createConnectionTestHandler } from "./functions/connectionTest";
import { createHealthHandler } from "./functions/health";
import { createPrepareHandler } from "./functions/prepare";
import { createGetSettingsHandler, createPutSettingsHandler } from "./functions/settings";
import { createUsageCleanup } from "./functions/usageCleanup";
import type { Handler } from "./http/handler";
import { createRuntime } from "./runtime";

/** Connects each log line to its call: the host records only what is written through the context of the call. */
const calls = new AsyncLocalStorage<InvocationContext>();
const runtime = createRuntime(process.env, new LogTelemetry((line) => calls.getStore()?.log(line)));
const inCall = (handler: Handler): HttpHandler => (request, context) => calls.run(context, () => handler(request));

// "anonymous" means only that no function key is used. Every operation except health checks the user's token in our own code.
app.http("health", { route: "health", methods: ["GET"], authLevel: "anonymous", handler: inCall(createHealthHandler(runtime)) });
app.http("connection-test", { route: "connection-test", methods: ["GET"], authLevel: "anonymous", handler: inCall(createConnectionTestHandler(runtime)) });
app.http("ask", { route: "ask", methods: ["POST"], authLevel: "anonymous", handler: inCall(createAskHandler(runtime)) });
app.http("prepare", { route: "prepare", methods: ["POST"], authLevel: "anonymous", handler: inCall(createPrepareHandler(runtime)) });
app.http("settings-read", { route: "settings", methods: ["GET"], authLevel: "anonymous", handler: inCall(createGetSettingsHandler(runtime)) });
app.http("settings-update", { route: "settings", methods: ["PUT"], authLevel: "anonymous", handler: inCall(createPutSettingsHandler(runtime)) });

const cleanUp = createUsageCleanup(runtime);
app.timer("usage-cleanup", { schedule: "0 17 3 * * *", handler: (_timer, context) => calls.run(context, cleanUp) });
