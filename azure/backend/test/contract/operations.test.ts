import { describe, expect, it } from "vitest";
import { ModelError } from "../../src/core/model/model";
import { createRuntime } from "../../src/runtime";
import { createAskHandler } from "../../src/functions/ask";
import { createHealthHandler } from "../../src/functions/health";
import { HttpRequest } from "@azure/functions";
import { checkSchema, contract } from "../support/contract";
import { ADMIN, ALICE, BOB, World } from "../support/world";

describe("the contract file itself", () => {
  it("has examples that match its own schemas", () => {
    for (const [route, methods] of Object.entries(contract.paths)) {
      for (const [method, operation] of Object.entries(methods)) {
        for (const [status, response] of Object.entries(operation.responses)) {
          for (const media of Object.values(response.content ?? {})) {
            const examples = [media.example, ...Object.values(media.examples ?? {}).map((entry) => entry.value)].filter((entry) => entry !== undefined);
            examples.forEach((example) => checkSchema(`${method} ${route} ${status}`, media.schema, JSON.parse(JSON.stringify(example))));
          }
        }
      }
    }
  });
});

describe("GET /api/health", () => {
  it("answers without a token and touches nothing else", async () => {
    const world = new World();
    const answer = await world.call("health");
    expect(answer.body).toEqual({ status: "ok", backend_version: "2.0.0", contract_version: "2.0", min_client_version: "2.0.0" });
    expect(answer.headers["Cache-Control"]).toBe("no-store");
    expect(world.usageTable.rows.size).toBe(0);
  });

  it("is limited per caller", async () => {
    const world = new World();
    const codes: number[] = [];
    for (let count = 0; count < 31; count += 1) codes.push((await world.call("health")).status);
    expect(codes.filter((code) => code === 429)).toHaveLength(1);
  });

  it("reports missing settings, and every other call is refused", async () => {
    const lines: string[] = [];
    const runtime = createRuntime({ HELPDESK_TENANT_ID: "wrong-value-123" }, { write: (event) => lines.push(JSON.stringify(event)) });
    const health = await createHealthHandler(runtime)(new HttpRequest({ method: "GET", url: "https://b.example/api/health" }));
    expect(JSON.parse(String(health.body))).toMatchObject({ status: "not_configured" });
    const ask = await createAskHandler(runtime)(new HttpRequest({ method: "POST", url: "https://b.example/api/ask" }));
    expect([ask.status, JSON.parse(String(ask.body)).code]).toEqual([503, "not_configured"]);
    expect(lines.join()).toContain("HELPDESK_TENANT_ID");
    expect(lines.join()).not.toContain("wrong-value-123");
  });
});

describe("every AI state (BE-16)", () => {
  it.each(["off", "admins", "everyone"] as const)("%s: settings and test work, also after the monthly limit", async (state) => {
    const world = await new World({ monthlyQuestionCeiling: 0 }).open();
    await world.setState(state);
    expect((await world.call("get-settings", { user: ADMIN })).body.state).toBe(state);
    expect((await world.call("connection-test", { user: ADMIN })).body.overall).toBe("ok");
  });
});

describe("settings", () => {
  it("changes only what is sent and writes old and new value without the person", async () => {
    const world = new World();
    const changed = await world.call("put-settings", { user: ADMIN, body: { state: "admins", monthly_question_limit: 500 } });
    expect(changed.body).toEqual({
      state: "admins", monthly_questions_used: 0, monthly_question_limit: 500, monthly_question_ceiling: 2_000, daily_questions_per_user: 30, period_ends_at: "2027-01-01T00:00:00.000Z",
    });
    expect((await world.call("put-settings", { user: ADMIN, body: { daily_questions_per_user: 5 } })).body).toMatchObject({ state: "admins", monthly_question_limit: 500 });
    expect(world.events.find((event) => event["event"] === "settings_changed")).toMatchObject({ old_state: "off", new_state: "admins", old_monthly_limit: 2_000, new_monthly_limit: 500 });
    expect(world.logLines.join()).not.toContain(ADMIN);
  });

  it.each([
    [{ monthly_question_limit: 2_001 }, "limit_above_ceiling"],
    [{ monthly_question_limit: -1 }, "invalid_request"],
    [{ daily_questions_per_user: 0 }, "invalid_request"],
    [{ daily_questions_per_user: 201 }, "invalid_request"],
    [{ state: "paused" }, "invalid_request"],
    [{}, "invalid_request"],
    [{ monthly_question_ceiling: 99_999 }, "invalid_request"],
  ])("refuses %j", async (body, code) => {
    const answer = await new World().call("put-settings", { user: ADMIN, body });
    expect([answer.status, answer.body.code]).toEqual([400, code]);
  });

  it("follows a ceiling that Azure lowered later", async () => {
    const first = new World();
    await first.call("put-settings", { user: ADMIN, body: { monthly_question_limit: 1_500 } });
    const later = new World({ monthlyQuestionCeiling: 100 }, first);
    expect((await later.call("get-settings", { user: ADMIN })).body).toMatchObject({ monthly_question_limit: 100, monthly_question_ceiling: 100 });
  });

  it("allows 60 calls in ten minutes", async () => {
    const world = new World();
    let last = await world.call("get-settings", { user: ADMIN });
    for (let count = 0; count < 60; count += 1) last = await world.call("get-settings", { user: ADMIN });
    expect([last.status, last.body.code]).toEqual([429, "rate_limited"]);
  });
});

describe("connection test", () => {
  const partsOf = (body: { parts: { part: string }[] }): Record<string, Record<string, unknown>> => Object.fromEntries(body.parts.map((part) => [part.part, part]));

  it("reports every part, model version and retirement date", async () => {
    const { body } = await (await new World().open()).call("connection-test", { user: ADMIN });
    expect(body).toMatchObject({ overall: "ok", caller_is_admin: true, chat_model_version: "gpt-6-luna-2026-09-22", model_retirement_date: "2028-03-11" });
    expect(body.parts.map((part: { part: string }) => part.part)).toEqual(["sign_in", "chat_model", "storage"]);
  });

  it("does not spend tokens for ordinary users while AI is off", async () => {
    const world = new World();
    const { body } = await world.call("connection-test", { user: ALICE });
    expect(world.model.costlyCalls).toBe(0);
    expect(partsOf(body)["chat_model"]).toMatchObject({ result: "skipped", code: "not_tested" });
    expect(body.overall).toBe("warning");
    expect(JSON.stringify(body)).not.toContain('"detail"');
  });

  const faults: [string, (world: World) => void, string, string, string][] = [
    ["chat quota", (world) => void (world.model.chatError = new ModelError("busy")), "chat_model", "model_quota", "azure_admin"],
    ["chat retired", (world) => void (world.model.chatError = new ModelError("retired")), "chat_model", "model_retired", "azure_admin"],
    ["chat name", (world) => void (world.model.chatError = new ModelError("deployment_not_found")), "chat_model", "deployment_not_found", "azure_admin"],
    ["storage role", (world) => void ((world.stateTable.broken = 403), (world.usageTable.broken = 403)), "storage", "role_assignment_missing", "azure_admin"],
    ["storage", (world) => void ((world.stateTable.broken = 500), (world.usageTable.broken = 500)), "storage", "storage_unreachable", "azure_admin"],
  ];
  it.each(faults)("names the failed part: %s", async (_name, breakIt, part, code, owner) => {
    const world = await new World().open();
    breakIt(world);
    const { status, body } = await world.call("connection-test", { user: ADMIN });
    expect([status, body.overall]).toEqual([200, "failed"]);
    expect(partsOf(body)[part]).toMatchObject({ result: "failed", code, fix_owner: owner, detail: expect.any(String) as string });
  });

  it("runs ten times an hour per person, also while the storage is broken", async () => {
    for (const broken of [undefined, 500]) {
      const world = new World();
      world.usageTable.broken = broken;
      const codes: number[] = [];
      for (let count = 0; count < 11; count += 1) codes.push((await world.call("connection-test", { user: ALICE })).status);
      expect(codes).toEqual([...Array<number>(10).fill(200), 429]);
      expect((await world.call("connection-test", { user: BOB })).status).toBe(200);
    }
  });
});

describe("daily clean-up", () => {
  it("deletes personal counters after 40 days and keeps settings and monthly totals", async () => {
    const world = await new World().open();
    await world.ask(ALICE, "VPN down", { client_request_id: "7c9e6679-7425-40de-944b-e07fc1f90ae7" });
    const personal = (): string[] => [...world.usageTable.rows.keys()].filter((key) => !key.startsWith("m"));
    const start = world.now.getTime();
    world.now = new Date(start + 40 * 86_400_000);
    await world.cleanup();
    expect(personal().length).toBeGreaterThan(0);
    world.now = new Date(start + 41 * 86_400_000);
    await world.cleanup();
    expect(personal()).toEqual([]);
    expect(world.usageTable.rows.size).toBe(1);
    expect(world.stateTable.rows.size).toBeGreaterThan(0);
  });

  it("does not depend on the day on which the tests run (D5)", async () => {
    for (const day of ["2020-02-29T23:59:59Z", "2031-01-01T00:00:00Z"]) {
      const world = new World();
      world.now = new Date(day);
      await world.call("get-settings", { user: ADMIN });
      expect([...world.usageTable.rows.keys()]).toEqual([expect.stringMatching(`^c${day.slice(0, 10).replaceAll("-", "")}\\|`)]);
    }
  });

  it("logs a storage fault instead of stopping the host", async () => {
    const world = new World();
    world.usageTable.broken = 500;
    await expect(world.cleanup()).resolves.toBeUndefined();
    expect(world.events.at(-1)).toMatchObject({ event: "usage_purged", code: "storage_unavailable" });
  });
});
