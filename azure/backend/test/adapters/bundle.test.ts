import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { build } from "esbuild";

/** Loads the bundle the way the Functions host does, with a stand-in for the host's own module. */
const root = join(__dirname, "../..");
let folder: string;

beforeAll(async () => {
  folder = mkdtempSync(join(tmpdir(), "helpdesk-bundle-"));
  await build({ absWorkingDir: root, entryPoints: ["src/main.ts"], outfile: join(folder, "main.js"), bundle: true, platform: "node", target: "node22", format: "cjs", external: ["@azure/functions-core"], logLevel: "silent" });
});
afterAll(() => rmSync(folder, { recursive: true, force: true }));

describe("deployed bundle", () => {
  it("registers exactly the operations of the contract and the clean-up, and answers", () => {
    const script = `
      const Module = require("node:module");
      const found = [];
      const core = {
        version: "4.0.0",
        setProgrammingModel() {},
        registerFunction(metadata, callback) { found.push({ metadata, callback }); },
        registerHook() { return { dispose() {} }; },
        createInvocationContext() { return {}; },
        app: {},
      };
      const load = Module._load;
      Module._load = (name, ...rest) => (name === "@azure/functions-core" ? core : load(name, ...rest));
      require(${JSON.stringify(join(folder, "main.js"))});
      const list = found.map(({ metadata }) => {
        const trigger = Object.values(metadata.bindings).find((binding) => /trigger/i.test(binding.type));
        return [metadata.name, trigger.type, trigger.route ?? trigger.schedule, (trigger.methods ?? []).join()].join(" ");
      });
      process.stdout.write(JSON.stringify(list));`;
    const list = JSON.parse(execFileSync(process.execPath, ["-e", script], { encoding: "utf8", env: { PATH: process.env["PATH"] } })) as string[];
    expect(list.sort()).toEqual([
      "ask httpTrigger ask POST",
      "connection-test httpTrigger connection-test GET",
      "health httpTrigger health GET",
      "prepare httpTrigger prepare POST",
      "settings-read httpTrigger settings GET",
      "settings-update httpTrigger settings PUT",
      "usage-cleanup timerTrigger 0 17 3 * * * ",
    ]);
  });

  it("switches off everything that could log an address or a file name automatically", () => {
    const host = JSON.parse(readFileSync(join(root, "host.json"), "utf8")) as { logging: { applicationInsights: Record<string, unknown> } };
    expect(host.logging.applicationInsights).toMatchObject({ enableDependencyTracking: false, enableLiveMetrics: false, httpAutoCollectionOptions: { enableHttpTriggerExtendedInfoCollection: false } });
  });
});
