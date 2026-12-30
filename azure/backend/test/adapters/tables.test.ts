import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { TableClient, TableServiceClient } from "@azure/data-tables";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { STATE_TABLE, TableStateStore, TableUsageStore, USAGE_TABLE } from "../../src/core/state/tableStores";

/** The real Azure Tables SDK against Microsoft's storage emulator, which runs locally for this file only. */
let emulator: ChildProcess;
let folder: string;
let connection: string;

beforeAll(async () => {
  const port = await new Promise<number>((resolve) => {
    const probe = createServer().listen(0, "127.0.0.1", () => {
      const address = probe.address();
      probe.close(() => resolve(typeof address === "object" && address ? address.port : 0));
    });
  });
  folder = mkdtempSync(join(tmpdir(), "helpdesk-tables-"));
  const script = join(__dirname, "../../node_modules/azurite/dist/src/table/main.js");
  emulator = spawn(process.execPath, [script, "--tableHost", "127.0.0.1", "--tablePort", String(port), "--location", folder, "--silent", "--skipApiVersionCheck", "--disableTelemetry"], { stdio: "ignore" });
  // Name and key of the emulator are fixed and published by Microsoft. They open nothing else.
  connection = `DefaultEndpointsProtocol=http;AccountName=devstoreaccount1;AccountKey=Eby8vdM02xNOcqFlqUwJPLlmEtlCDXJ1OUzFT50uSRZ6IFsuFq2UVErCz4I6tq/K1SZFPTOtr/KBHBeksoGMGw==;TableEndpoint=http://127.0.0.1:${port}/devstoreaccount1;`;
  const service = TableServiceClient.fromConnectionString(connection, { allowInsecureConnection: true, retryOptions: { maxRetries: 0 } });
  // A busy computer needs up to half a minute to start the emulator.
  const end = Date.now() + 55_000;
  for (;;) {
    try {
      await service.createTable(STATE_TABLE);
      await service.createTable(USAGE_TABLE);
      return;
    } catch (error) {
      if (Date.now() > end) throw error;
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }
}, 60_000);
afterAll(() => {
  emulator.kill();
  rmSync(folder, { recursive: true, force: true });
});

const table = (name: string): TableClient => TableClient.fromConnectionString(connection, name, { allowInsecureConnection: true });
const now = new Date("2026-12-25T10:00:00Z");
const limits = { perUserAndDay: 3, perMonth: 1_000 };

describe("counters", () => {
  it("allow exactly the limit when 12 questions arrive at the same moment", async () => {
    const store = new TableUsageStore(table(USAGE_TABLE));
    const answers = await Promise.all(Array.from({ length: 12 }, () => store.reserveQuestion("anna", undefined, limits, now)));
    expect(answers.filter((answer) => answer.ok)).toHaveLength(3);
    expect(await store.questionsThisMonth(now)).toBe(3);
    expect(await store.reserveQuestion("anna", undefined, limits, now)).toEqual({ ok: false, limit: "user_daily_limit" });
    expect(await store.reserveQuestion("anna", undefined, limits, new Date("2026-12-26T00:00:00Z"))).toMatchObject({ ok: true, remainingToday: 2 });
  });

  it("know repeated requests, give questions back and count calls", async () => {
    const store = new TableUsageStore(table(USAGE_TABLE));
    const id = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
    expect(await store.reserveQuestion("ben", id, limits, now)).toEqual({ ok: true, replay: false, remainingToday: 2 });
    expect(await store.reserveQuestion("ben", id, limits, now)).toEqual({ ok: true, replay: true, remainingToday: 2 });
    await store.releaseQuestion("ben", id, now);
    expect(await store.reserveQuestion("ben", id, limits, now)).toEqual({ ok: true, replay: false, remainingToday: 2 });
    expect(await store.countCall("test", "ben", 1, 3_600, now)).toBeUndefined();
    expect(await store.countCall("test", "ben", 1, 3_600, now)).toBe(3_600);
  });

  it("delete old rows with a key-range query", async () => {
    const store = new TableUsageStore(table(USAGE_TABLE));
    await store.reserveQuestion("carl", "7c9e6679-7425-40de-944b-e07fc1f90ae7", limits, new Date("2026-11-01T10:00:00Z"));
    expect(await store.purge(new Date("2026-11-15T00:00:00Z"))).toBe(2);
    expect(await store.purge(new Date("2026-11-15T00:00:00Z"))).toBe(0);
    expect(await store.questionsThisMonth(new Date("2026-11-20T00:00:00Z"))).toBe(1);
  });
});

describe("state", () => {
  const store = (): TableStateStore => new TableStateStore(table(STATE_TABLE), { ceiling: 1_000, defaultDaily: 30 });

  it("starts as off and keeps both changes of two administrators", async () => {
    expect(await store().readSettings()).toEqual({ state: "off", monthlyQuestionLimit: 1_000, dailyQuestionsPerUser: 30 });
    await store().updateSettings((current) => ({ ...current, state: "admins" }));
    await Promise.all([store().updateSettings((current) => ({ ...current, state: "everyone" })), store().updateSettings((current) => ({ ...current, dailyQuestionsPerUser: 7 }))]);
    expect(await store().readSettings()).toEqual({ state: "everyone", monthlyQuestionLimit: 1_000, dailyQuestionsPerUser: 7 });
  });

  it("reports a missing table as a storage fault, not as 'no settings'", async () => {
    await expect(new TableStateStore(table("nothere"), { ceiling: 1, defaultDaily: 1 }).readSettings()).rejects.toMatchObject({ code: "storage_unavailable" });
  });
});
