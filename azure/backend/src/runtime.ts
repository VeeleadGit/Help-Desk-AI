import { readConfig } from "./config";
import { systemClock } from "./core/clock";
import type { Telemetry } from "./core/telemetry";
import type { Runtime, ServicesResult } from "./http/handler";
import { createAzureAdapters, createServices } from "./services/container";

export function createRuntime(env: Record<string, string | undefined>, telemetry: Telemetry): Runtime {
  let result: ServicesResult | undefined;
  return {
    telemetry,
    clock: systemClock,
    getServices() {
      if (result === undefined) {
        const read = readConfig(env);
        if (read.ok) result = { ok: true, services: createServices(read.config, createAzureAdapters(read.config), telemetry) };
        else {
          result = read;
          telemetry.write({ event: "configuration", code: "not_configured", invalid_settings: read.invalid.join(",") });
        }
      }
      return result;
    },
  };
}
